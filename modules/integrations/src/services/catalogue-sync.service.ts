import { prisma } from '@dflow/db'
import type { BillOfMaterials, BomItem, IntegrationConnection, IntegrationSyncRun, Product } from '@prisma/client'
import { createBarsyClient } from '../clients/barsy-client.factory'
import {
  CATALOGUE_SYNC_KIND,
  DEFAULT_FULL_RECIPE_SWEEP_HOURS,
  DEFAULT_SYNC_STREAMS,
  MAX_SYNC_CHANGES,
  MISSING_PRODUCTS_SAMPLE_LIMIT,
  QUANTITY_TOLERANCE,
  type BarsyCatalogueClient,
  type CatalogueSyncCursor,
  type CatalogueSyncDeps,
  type CatalogueSyncSettings,
  type CatalogueSyncSkipped,
  type SyncChange
} from '../types/catalogue-sync.types'
import { decryptSecret } from './secret-encryption.service'

type BomWithItems = BillOfMaterials & { items: BomItem[] }

type ResolvedRecipeItem = {
  componentId: string
  quantity: number
  unit: string
}

type SyncState = {
  productsCreated: number
  productsUpdated: number
  recipesCreated: number
  recipeVersionsCreated: number
  skippedCount: number
  changes: SyncChange[]
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return null
}

function readString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }
  return null
}

function readNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function normalizeUnit(unit: string): string {
  return unit === 'бр' ? 'бр.' : unit
}

function isComposite(value: unknown): boolean {
  return value === 1 || value === '1' || value === true
}

function articleCode(article: Record<string, unknown>): string | null {
  const id = article.article_id ?? article.id
  if (id === undefined || id === null || id === '') {
    return null
  }
  return String(id)
}

function articleName(article: Record<string, unknown>, code: string): string {
  return readString(article.article_name) ?? code
}

function articlePrice(article: Record<string, unknown>): number | null {
  return readNumber(article.current_price) ?? readNumber(article.actual_price)
}

function articleUnit(article: Record<string, unknown>): string {
  const raw = readString(article.amount_type_name_short) ?? 'бр.'
  return normalizeUnit(raw)
}

function articleCategory(article: Record<string, unknown>): string | null {
  return readString(article.stream_name)
}

function parseSettings(raw: unknown): CatalogueSyncSettings {
  const record = asRecord(raw) ?? {}
  const streams = Array.isArray(record.streams)
    ? record.streams.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
  const hours = readNumber(record.fullRecipeSweepHours)
  return {
    streams: streams.length > 0 ? streams : [...DEFAULT_SYNC_STREAMS],
    fullRecipeSweepHours: hours && hours > 0 ? hours : DEFAULT_FULL_RECIPE_SWEEP_HOURS
  }
}

function parseCursor(raw: unknown): CatalogueSyncCursor {
  const record = asRecord(raw) ?? {}
  return {
    lastUpdate: readString(record.lastUpdate) ?? undefined,
    lastFullSweepAt: readString(record.lastFullSweepAt) ?? undefined
  }
}

function versionPrefix(version: string): number {
  const match = /^(\d+)/.exec(version.trim())
  return match ? Number(match[1]) : 0
}

function newestBom(boms: BomWithItems[]): BomWithItems | null {
  if (boms.length === 0) {
    return null
  }
  return [...boms].sort((left, right) => {
    const prefixDiff = versionPrefix(right.version) - versionPrefix(left.version)
    if (prefixDiff !== 0) {
      return prefixDiff
    }
    return right.createdAt.getTime() - left.createdAt.getTime()
  })[0] ?? null
}

function nextVersion(boms: BomWithItems[]): string {
  const existing = new Set(boms.map((bom) => bom.version))
  let candidate = boms.reduce((max, bom) => Math.max(max, versionPrefix(bom.version)), 0) + 1
  while (existing.has(`${candidate}.0`)) {
    candidate += 1
  }
  return `${candidate}.0`
}

function truncateChanges(changes: SyncChange[]): SyncChange[] {
  if (changes.length <= MAX_SYNC_CHANGES) {
    return changes
  }
  return [
    ...changes.slice(0, MAX_SYNC_CHANGES),
    { type: 'changes_truncated', omitted: changes.length - MAX_SYNC_CHANGES }
  ]
}

function compositionsMatch(existing: BomItem[], incoming: ResolvedRecipeItem[]): boolean {
  if (existing.length !== incoming.length) {
    return false
  }
  const existingByComponent = new Map(existing.map((item) => [item.componentId, item]))
  for (const item of incoming) {
    const current = existingByComponent.get(item.componentId)
    if (!current) {
      return false
    }
    if (Math.abs(current.quantity - item.quantity) > QUANTITY_TOLERANCE) {
      return false
    }
    if (normalizeUnit(current.unit ?? '') !== item.unit) {
      return false
    }
  }
  return true
}

function recipeLines(article: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(article.recipe)
    ? article.recipe.filter((line): line is Record<string, unknown> => asRecord(line) !== null)
    : []
}

function needsFullRecipeSweep(cursor: CatalogueSyncCursor, settings: CatalogueSyncSettings, now: Date): boolean {
  // It is not known whether a recipe change in Barsy bumps last_update on the
  // article itself. Until that is verified, a full recipe sweep once per
  // fullRecipeSweepHours is the safety net.
  if (!cursor.lastFullSweepAt) {
    return true
  }
  const lastSweep = Date.parse(cursor.lastFullSweepAt)
  if (!Number.isFinite(lastSweep)) {
    return true
  }
  return now.getTime() - lastSweep > settings.fullRecipeSweepHours * 60 * 60 * 1000
}

function shouldFetchRecipe(
  article: Record<string, unknown>,
  cursor: CatalogueSyncCursor,
  fullSweep: boolean
): boolean {
  if (!isComposite(article.composite)) {
    return false
  }
  if (fullSweep || !cursor.lastUpdate) {
    return true
  }
  const lastUpdate = readString(article.last_update)
  if (!lastUpdate) {
    return true
  }
  return lastUpdate > cursor.lastUpdate
}

function maxLastUpdate(articles: Record<string, unknown>[], previous?: string): string | undefined {
  let newest = previous
  for (const article of articles) {
    const lastUpdate = readString(article.last_update)
    if (lastUpdate && (!newest || lastUpdate > newest)) {
      newest = lastUpdate
    }
  }
  return newest
}

function sanitizeText(text: string, secrets: string[]): string {
  let redacted = text
  for (const secret of secrets) {
    if (secret) {
      redacted = redacted.split(secret).join('[redacted]')
    }
  }
  return redacted
}

function defaultCreateClient(options: {
  baseUrl: string
  bid: string
  username: string
  password: string
}): BarsyCatalogueClient {
  return createBarsyClient(options)
}

async function persistRun(
  runId: string,
  status: 'SUCCESS' | 'FAILED',
  state: SyncState,
  error?: string
): Promise<IntegrationSyncRun> {
  return prisma.integrationSyncRun.update({
    where: { id: runId },
    data: {
      status,
      finishedAt: new Date(),
      productsCreated: state.productsCreated,
      productsUpdated: state.productsUpdated,
      recipesCreated: state.recipesCreated,
      recipeVersionsCreated: state.recipeVersionsCreated,
      skippedCount: state.skippedCount,
      changes: truncateChanges(state.changes),
      error: error ?? null
    }
  })
}

function catalogueRunSnapshot(
  run: IntegrationSyncRun,
  status: 'SUCCESS' | 'FAILED',
  state: SyncState,
  error?: string
): IntegrationSyncRun {
  return {
    ...run,
    status,
    productsCreated: state.productsCreated,
    productsUpdated: state.productsUpdated,
    recipesCreated: state.recipesCreated,
    recipeVersionsCreated: state.recipeVersionsCreated,
    skippedCount: state.skippedCount,
    changes: truncateChanges(state.changes),
    error: error ?? null
  }
}

async function completeCatalogueRun(
  run: IntegrationSyncRun,
  status: 'SUCCESS' | 'FAILED',
  state: SyncState,
  finalize: boolean,
  error?: string
): Promise<IntegrationSyncRun> {
  if (!finalize) {
    return catalogueRunSnapshot(run, status, state, error)
  }
  return persistRun(run.id, status, state, error)
}

async function upsertInScopeProduct(
  tenantId: string,
  article: Record<string, unknown>,
  productsByCode: Map<string, Product>,
  state: SyncState
): Promise<Product | null> {
  const code = articleCode(article)
  if (!code) {
    return null
  }

  const name = articleName(article, code)
  const unit = articleUnit(article)
  const price = articlePrice(article)
  const category = articleCategory(article)
  const existing = productsByCode.get(code)

  if (!existing) {
    const created = await prisma.product.create({
      data: {
        tenantId,
        code,
        name,
        unit,
        price,
        category,
        isActive: true
      }
    })
    productsByCode.set(code, created)
    state.productsCreated += 1
    state.changes.push({ type: 'product_created', code, name })
    return created
  }

  const updates: Array<{
    field: 'name' | 'unit' | 'price' | 'category'
    from: string | number | null
    to: string | number | null
  }> = []

  if (existing.name !== name) {
    updates.push({ field: 'name', from: existing.name, to: name })
  }
  if (existing.unit !== unit) {
    updates.push({ field: 'unit', from: existing.unit, to: unit })
  }
  if ((existing.price ?? null) !== (price ?? null)) {
    updates.push({ field: 'price', from: existing.price ?? null, to: price ?? null })
  }
  if ((existing.category ?? null) !== (category ?? null)) {
    updates.push({ field: 'category', from: existing.category ?? null, to: category ?? null })
  }

  if (updates.length === 0) {
    return existing
  }

  const updated = await prisma.product.update({
    where: { id: existing.id },
    data: { name, unit, price, category }
  })
  productsByCode.set(code, updated)
  state.productsUpdated += 1
  for (const change of updates) {
    state.changes.push({
      type: 'product_updated',
      code,
      name: updated.name,
      field: change.field,
      from: change.from,
      to: change.to
    })
  }
  return updated
}

function resolveRecipe(
  recipe: Record<string, unknown>[],
  inScopeCodes: Set<string>,
  productsByCode: Map<string, Product>
): { items: ResolvedRecipeItem[] } | { reason: string } {
  if (recipe.length === 0) {
    return { reason: 'Рецептата е празна и няма да бъде записана.' }
  }

  const items: ResolvedRecipeItem[] = []
  for (const line of recipe) {
    const componentCode = articleCode(line)
    if (!componentCode) {
      return { reason: 'Ред от рецептата няма article_id на компонента.' }
    }
    if (!inScopeCodes.has(componentCode)) {
      return {
        reason: `Компонент ${componentCode} е извън синхронизираните потоци или липсва в Barsy.`
      }
    }
    const component = productsByCode.get(componentCode)
    if (!component) {
      return { reason: `Компонент ${componentCode} липсва в каталога на DFlowERP.` }
    }
    const quantity = readNumber(line.part)
    if (quantity === null) {
      return { reason: `Компонент ${componentCode} няма валидно количество (part).` }
    }
    const unit = normalizeUnit(readString(line.amount_type_name_short) ?? component.unit)
    items.push({ componentId: component.id, quantity, unit })
  }
  return { items }
}

async function syncRecipeForProduct(
  tenantId: string,
  product: Product,
  items: ResolvedRecipeItem[],
  state: SyncState
): Promise<void> {
  const boms = await prisma.billOfMaterials.findMany({
    where: { tenantId, productId: product.id },
    include: { items: true }
  })
  const latest = newestBom(boms)

  if (!latest) {
    await prisma.billOfMaterials.create({
      data: {
        tenantId,
        productId: product.id,
        version: '1.0',
        isActive: true,
        items: {
          create: items.map((item) => ({
            componentId: item.componentId,
            quantity: item.quantity,
            unit: item.unit
          }))
        }
      }
    })
    state.recipesCreated += 1
    state.changes.push({
      type: 'recipe_created',
      code: product.code,
      name: product.name,
      version: '1.0'
    })
    return
  }

  if (compositionsMatch(latest.items, items)) {
    return
  }

  const version = nextVersion(boms)
  await prisma.billOfMaterials.create({
    data: {
      tenantId,
      productId: product.id,
      version,
      isActive: false,
      items: {
        create: items.map((item) => ({
          componentId: item.componentId,
          quantity: item.quantity,
          unit: item.unit
        }))
      }
    }
  })
  state.recipeVersionsCreated += 1
  state.changes.push({
    type: 'recipe_version_created',
    code: product.code,
    name: product.name,
    version
  })
}

export function isCatalogueSyncSkipped(
  result: IntegrationSyncRun | CatalogueSyncSkipped
): result is CatalogueSyncSkipped {
  return 'skipped' in result && result.skipped === true
}

export type CatalogueSyncStart =
  | { alreadyRunning: true; runId: string }
  | { alreadyRunning: false; run: IntegrationSyncRun }

export type CatalogueSyncLogger = {
  error: (...args: unknown[]) => void
}

const beginLocks = new Map<string, Promise<void>>()

async function withConnectionBeginLock<T>(connectionId: string, work: () => Promise<T>): Promise<T> {
  const previous = beginLocks.get(connectionId) ?? Promise.resolve()
  let release!: () => void
  const current = new Promise<void>((resolve) => {
    release = resolve
  })
  const chained = previous.then(() => current)
  beginLocks.set(connectionId, chained)
  await previous
  try {
    return await work()
  } finally {
    release()
    if (beginLocks.get(connectionId) === chained) {
      beginLocks.delete(connectionId)
    }
  }
}

export async function beginBarsyCatalogueSyncRun(
  connection: IntegrationConnection
): Promise<CatalogueSyncStart> {
  return withConnectionBeginLock(connection.id, async () => {
    const running = await prisma.integrationSyncRun.findFirst({
      where: { connectionId: connection.id, status: 'RUNNING' },
      select: { id: true }
    })
    if (running) {
      return { alreadyRunning: true, runId: running.id }
    }

    const run = await prisma.integrationSyncRun.create({
      data: {
        connectionId: connection.id,
        tenantId: connection.tenantId,
        kind: CATALOGUE_SYNC_KIND,
        status: 'RUNNING'
      }
    })
    return { alreadyRunning: false, run }
  })
}

async function failRunningSyncRun(runId: string, error: unknown, secrets: string[]): Promise<void> {
  const current = await prisma.integrationSyncRun.findUnique({
    where: { id: runId },
    select: { status: true }
  })
  if (current?.status !== 'RUNNING') {
    return
  }
  const raw = error instanceof Error ? error.message : String(error)
  await persistRun(
    runId,
    'FAILED',
    {
      productsCreated: 0,
      productsUpdated: 0,
      recipesCreated: 0,
      recipeVersionsCreated: 0,
      skippedCount: 0,
      changes: []
    },
    sanitizeText(raw, secrets)
  )
}

export type CatalogueSyncExecuteOptions = {
  finalize?: boolean
}

export async function executeBarsyCatalogueSyncRun(
  connection: IntegrationConnection,
  run: IntegrationSyncRun,
  deps: CatalogueSyncDeps = {},
  options: CatalogueSyncExecuteOptions = {}
): Promise<IntegrationSyncRun> {
  const finalize = options.finalize !== false
  const now = deps.now ?? (() => new Date())
  const createClient = deps.createBarsyClient ?? defaultCreateClient
  const settings = parseSettings(connection.settings)
  const cursor = parseCursor(connection.cursor)
  const secrets: string[] = [connection.secretCipher]
  const state: SyncState = {
    productsCreated: 0,
    productsUpdated: 0,
    recipesCreated: 0,
    recipeVersionsCreated: 0,
    skippedCount: 0,
    changes: []
  }

  try {
    const password = decryptSecret(connection.secretCipher)
    secrets.push(password)
    const client = createClient({
      baseUrl: connection.baseUrl,
      bid: connection.externalId ?? '',
      username: connection.username,
      password
    })

    const listed = await client.listAllArticles({ common: 'all' })
    const articles = listed
      .map((row) => asRecord(row))
      .filter((row): row is Record<string, unknown> => row !== null)

    const barsyCodes = new Set(
      articles.map((article) => articleCode(article)).filter((code): code is string => Boolean(code))
    )
    const inScopeArticles = articles.filter((article) => {
      const stream = articleCategory(article)
      return stream !== null && settings.streams.includes(stream)
    })
    const inScopeCodes = new Set(
      inScopeArticles
        .map((article) => articleCode(article))
        .filter((code): code is string => Boolean(code))
    )

    const productsByCode = new Map(
      (await prisma.product.findMany({ where: { tenantId: connection.tenantId } })).map((product) => [
        product.code,
        product
      ])
    )

    for (const article of inScopeArticles) {
      await upsertInScopeProduct(connection.tenantId, article, productsByCode, state)
    }

    const fullSweep = needsFullRecipeSweep(cursor, settings, now())
    for (const article of inScopeArticles) {
      if (!shouldFetchRecipe(article, cursor, fullSweep)) {
        continue
      }
      const code = articleCode(article)
      if (!code) {
        continue
      }
      const product = productsByCode.get(code)
      if (!product) {
        continue
      }

      const detailed = await client.getArticle(article.article_id ?? article.id ?? code)
      const resolved = resolveRecipe(recipeLines(detailed), inScopeCodes, productsByCode)
      if ('reason' in resolved) {
        state.skippedCount += 1
        state.changes.push({
          type: 'recipe_skipped',
          code,
          name: product.name,
          reason: resolved.reason
        })
        continue
      }

      await syncRecipeForProduct(connection.tenantId, product, resolved.items, state)
    }

    const missingCodes = [...productsByCode.values()]
      .filter((product) => !barsyCodes.has(product.code))
      .map((product) => product.code)
      .sort()
    if (missingCodes.length > 0) {
      state.changes.push({
        type: 'products_missing_in_barsy',
        count: missingCodes.length,
        sample: missingCodes.slice(0, MISSING_PRODUCTS_SAMPLE_LIMIT)
      })
    }

    const finishedAt = now()
    const nextCursor: CatalogueSyncCursor = {
      lastUpdate: maxLastUpdate(inScopeArticles, cursor.lastUpdate),
      lastFullSweepAt: fullSweep ? finishedAt.toISOString() : cursor.lastFullSweepAt
    }

    const saved = await completeCatalogueRun(run, 'SUCCESS', state, finalize)
    await prisma.integrationConnection.update({
      where: { id: connection.id },
      data: {
        lastSuccessAt: finishedAt,
        cursor: nextCursor
      }
    })
    return saved
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error)
    return completeCatalogueRun(run, 'FAILED', state, finalize, sanitizeText(raw, secrets))
  }
}

export function executeBarsyCatalogueSyncRunInBackground(
  connection: IntegrationConnection,
  run: IntegrationSyncRun,
  logger: CatalogueSyncLogger = console,
  deps: CatalogueSyncDeps = {}
): void {
  void executeBarsyCatalogueSyncRun(connection, run, deps).catch(async (error) => {
    logger.error(
      { err: error, connectionId: connection.id, runId: run.id },
      'Фоновата синхронизация с Barsy завърши с необработена грешка'
    )
    try {
      await failRunningSyncRun(run.id, error, [connection.secretCipher])
    } catch (persistError) {
      logger.error(
        { err: persistError, connectionId: connection.id, runId: run.id },
        'Неуспешен запис на FAILED след грешка във фоновата синхронизация'
      )
    }
  })
}

export async function syncBarsyCatalogueConnection(
  connection: IntegrationConnection,
  deps: CatalogueSyncDeps = {}
): Promise<IntegrationSyncRun | CatalogueSyncSkipped> {
  const started = await beginBarsyCatalogueSyncRun(connection)
  if (started.alreadyRunning) {
    return { skipped: true, runningRunId: started.runId }
  }
  return executeBarsyCatalogueSyncRun(connection, started.run, deps)
}

export async function syncActiveBarsyCatalogues(
  deps: CatalogueSyncDeps = {}
): Promise<Array<IntegrationSyncRun | CatalogueSyncSkipped>> {
  const connections = await prisma.integrationConnection.findMany({
    where: { provider: 'barsy', isActive: true },
    orderBy: { createdAt: 'asc' }
  })

  const runs: Array<IntegrationSyncRun | CatalogueSyncSkipped> = []
  for (const connection of connections) {
    runs.push(await syncBarsyCatalogueConnection(connection, deps))
  }
  return runs
}
