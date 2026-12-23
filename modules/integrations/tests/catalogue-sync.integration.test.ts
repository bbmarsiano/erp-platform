import { prisma } from '@dflow/db'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  isCatalogueSyncSkipped,
  syncBarsyCatalogueConnection
} from '../src/services/catalogue-sync.service'
import { cleanupStaleIntegrationSyncRuns } from '../src/services/stale-sync-runs.service'
import { encryptSecret } from '../src/services/secret-encryption.service'
import type { BarsyCatalogueClient, SyncChange } from '../src/types/catalogue-sync.types'
import type { IntegrationSyncRun } from '@prisma/client'
import { cleanupIntegrationsTenant } from './helpers/cleanup'

const ENCRYPTION_KEY = 'b'.repeat(64)
const PASSWORD = 'barsy-live-password'
const PASTRY_STREAM = 'СЛАДКАРСКИ ЦЕХ'
const OTHER_STREAM = 'БАР'

type FakeArticle = {
  article_id: number
  article_name: string
  current_price: number
  amount_type_name_short: string
  stream_name: string
  composite: number
  last_update: string
  code: null
}

type FakeRecipeLine = {
  article_id: number
  part: number
  amount_type_name_short: string
}

class FakeBarsyClient implements BarsyCatalogueClient {
  articles: FakeArticle[] = []
  recipes = new Map<number, FakeRecipeLine[]>()
  listCalls = 0
  getCalls: number[] = []
  failOnGetArticleId: number | null = null

  async listAllArticles(): Promise<FakeArticle[]> {
    this.listCalls += 1
    return this.articles.map((article) => ({ ...article }))
  }

  async getArticle(id: number | string): Promise<Record<string, unknown>> {
    const articleId = Number(id)
    this.getCalls.push(articleId)
    if (this.failOnGetArticleId === articleId) {
      throw new Error('Barsy Articles_get failed mid-sync')
    }
    const article = this.articles.find((row) => row.article_id === articleId)
    if (!article) {
      throw new Error(`Unknown article ${articleId}`)
    }
    return {
      ...article,
      recipe: this.recipes.get(articleId) ?? []
    }
  }
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function asCompletedRun(
  result: Awaited<ReturnType<typeof syncBarsyCatalogueConnection>>
): IntegrationSyncRun {
  if (isCatalogueSyncSkipped(result)) {
    throw new Error(`Expected a completed sync run, got skip for ${result.runningRunId}`)
  }
  return result
}

function pastryCatalog(): { articles: FakeArticle[]; recipes: Map<number, FakeRecipeLine[]> } {
  return {
    articles: [
      {
        article_id: 1827,
        article_name: 'ТИРАМИСУ',
        current_price: 2.58,
        amount_type_name_short: 'бр',
        stream_name: PASTRY_STREAM,
        composite: 1,
        last_update: '2026-12-01 10:00:00',
        code: null
      },
      {
        article_id: 2185,
        article_name: 'МАСКАРПОНЕ',
        current_price: 12.4,
        amount_type_name_short: 'кг',
        stream_name: PASTRY_STREAM,
        composite: 0,
        last_update: '2026-12-01 09:00:00',
        code: null
      },
      {
        article_id: 3001,
        article_name: 'КАФЕ',
        current_price: 3.2,
        amount_type_name_short: 'бр',
        stream_name: OTHER_STREAM,
        composite: 0,
        last_update: '2026-12-01 11:00:00',
        code: null
      }
    ],
    recipes: new Map([
      [
        1827,
        [{ article_id: 2185, part: 0.02, amount_type_name_short: 'кг' }]
      ]
    ])
  }
}

describe('Barsy catalogue sync', () => {
  const createdTenantIds: string[] = []
  const originalKey = process.env.INTEGRATION_ENCRYPTION_KEY
  let fake: FakeBarsyClient

  beforeAll(() => {
    process.env.INTEGRATION_ENCRYPTION_KEY = ENCRYPTION_KEY
  })

  afterEach(async () => {
    while (createdTenantIds.length > 0) {
      const tenantId = createdTenantIds.pop()
      if (tenantId) {
        await cleanupIntegrationsTenant(tenantId)
      }
    }
  })

  afterAll(async () => {
    if (originalKey === undefined) {
      delete process.env.INTEGRATION_ENCRYPTION_KEY
    } else {
      process.env.INTEGRATION_ENCRYPTION_KEY = originalKey
    }
    await prisma.$disconnect()
  })

  async function setupConnection(settings: Record<string, unknown> = {}) {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Sync ${suffix}`,
        slug: `sync-${suffix}`
      }
    })
    createdTenantIds.push(tenant.id)

    const connection = await prisma.integrationConnection.create({
      data: {
        tenantId: tenant.id,
        provider: 'barsy',
        baseUrl: 'https://demo.barsy.bg',
        externalId: 'bid-1',
        username: 'sync-user',
        secretCipher: encryptSecret(PASSWORD),
        settings
      }
    })

    fake = new FakeBarsyClient()
    const catalog = pastryCatalog()
    fake.articles = catalog.articles
    fake.recipes = catalog.recipes

    return { tenant, connection }
  }

  function deps() {
    return {
      createBarsyClient: () => fake
    }
  }

  async function reloadConnection(id: string) {
    return prisma.integrationConnection.findUniqueOrThrow({ where: { id } })
  }

  it('creates products and active recipe version 1.0 on the first run against an empty database', async () => {
    const { tenant, connection } = await setupConnection()

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))

    expect(run.status).toBe('SUCCESS')
    expect(run.productsCreated).toBe(2)
    expect(run.productsUpdated).toBe(0)
    expect(run.recipesCreated).toBe(1)
    expect(run.recipeVersionsCreated).toBe(0)

    const products = await prisma.product.findMany({
      where: { tenantId: tenant.id },
      orderBy: { code: 'asc' }
    })
    expect(products.map((product) => product.code)).toEqual(['1827', '2185'])
    expect(products.find((product) => product.code === '1827')).toMatchObject({
      name: 'ТИРАМИСУ',
      unit: 'бр.',
      price: 2.58,
      category: PASTRY_STREAM,
      isActive: true
    })

    const bom = await prisma.billOfMaterials.findFirstOrThrow({
      where: { tenantId: tenant.id, product: { code: '1827' } },
      include: { items: { include: { component: true } } }
    })
    expect(bom.version).toBe('1.0')
    expect(bom.isActive).toBe(true)
    expect(bom.items).toHaveLength(1)
    expect(bom.items[0]?.component.code).toBe('2185')
    expect(bom.items[0]?.quantity).toBe(0.02)
    expect(bom.items[0]?.unit).toBe('кг')

    const saved = await reloadConnection(connection.id)
    expect(saved.lastSuccessAt).not.toBeNull()
    expect(saved.cursor).toMatchObject({ lastUpdate: '2026-12-01 10:00:00' })
    expect(JSON.stringify(run.changes)).not.toContain(PASSWORD)
    expect(JSON.stringify(run.changes)).not.toContain(connection.secretCipher)
  })

  it('creates nothing on a second run without Barsy changes and keeps the same recipe ids', async () => {
    const { tenant, connection } = await setupConnection()
    await syncBarsyCatalogueConnection(connection, deps())

    const beforeProducts = await prisma.product.findMany({
      where: { tenantId: tenant.id },
      orderBy: { code: 'asc' }
    })
    const beforeBom = await prisma.billOfMaterials.findFirstOrThrow({
      where: { tenantId: tenant.id }
    })

    fake.getCalls = []
    const second = asCompletedRun(await syncBarsyCatalogueConnection(await reloadConnection(connection.id), deps()))

    expect(second.status).toBe('SUCCESS')
    expect(second.productsCreated).toBe(0)
    expect(second.productsUpdated).toBe(0)
    expect(second.recipesCreated).toBe(0)
    expect(second.recipeVersionsCreated).toBe(0)
    expect(fake.getCalls).toEqual([])

    const afterProducts = await prisma.product.findMany({
      where: { tenantId: tenant.id },
      orderBy: { code: 'asc' }
    })
    expect(afterProducts.map((product) => product.id)).toEqual(beforeProducts.map((product) => product.id))

    const boms = await prisma.billOfMaterials.findMany({ where: { tenantId: tenant.id } })
    expect(boms).toHaveLength(1)
    expect(boms[0]?.id).toBe(beforeBom.id)
    expect(boms[0]?.version).toBe('1.0')
    expect(boms[0]?.isActive).toBe(true)
  })

  it('creates an inactive 2.0 recipe when the Barsy recipe changes and leaves active 1.0 untouched', async () => {
    const { tenant, connection } = await setupConnection()
    await syncBarsyCatalogueConnection(connection, deps())
    const activeBefore = await prisma.billOfMaterials.findFirstOrThrow({
      where: { tenantId: tenant.id, isActive: true },
      include: { items: true }
    })

    fake.recipes.set(1827, [{ article_id: 2185, part: 0.03, amount_type_name_short: 'кг' }])
    fake.articles = fake.articles.map((article) =>
      article.article_id === 1827 ? { ...article, last_update: '2026-12-02 10:00:00' } : article
    )

    const run = asCompletedRun(await syncBarsyCatalogueConnection(await reloadConnection(connection.id), deps()))
    expect(run.status).toBe('SUCCESS')
    expect(run.recipeVersionsCreated).toBe(1)
    expect(run.recipesCreated).toBe(0)

    const versions = await prisma.billOfMaterials.findMany({
      where: { tenantId: tenant.id },
      include: { items: true },
      orderBy: { version: 'asc' }
    })
    expect(versions).toHaveLength(2)
    expect(versions[0]).toMatchObject({ id: activeBefore.id, version: '1.0', isActive: true })
    expect(versions[0]?.items[0]?.quantity).toBe(0.02)
    expect(versions[1]).toMatchObject({ version: '2.0', isActive: false })
    expect(versions[1]?.items[0]?.quantity).toBe(0.03)

    const changes = run.changes as SyncChange[]
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'recipe_version_created',
          code: '1827',
          name: 'ТИРАМИСУ',
          version: '2.0'
        })
      ])
    )
  })

  it('does not create version 3.0 when the newest recipe already matches Barsy', async () => {
    const { tenant, connection } = await setupConnection()
    await syncBarsyCatalogueConnection(connection, deps())

    fake.recipes.set(1827, [{ article_id: 2185, part: 0.03, amount_type_name_short: 'кг' }])
    fake.articles = fake.articles.map((article) =>
      article.article_id === 1827 ? { ...article, last_update: '2026-12-02 10:00:00' } : article
    )
    await syncBarsyCatalogueConnection(await reloadConnection(connection.id), deps())

    const afterChange = await reloadConnection(connection.id)
    await prisma.integrationConnection.update({
      where: { id: connection.id },
      data: {
        cursor: {
          ...(afterChange.cursor as Record<string, unknown>),
          lastFullSweepAt: '2026-12-01T00:00:00.000Z'
        }
      }
    })

    const third = asCompletedRun(await syncBarsyCatalogueConnection(await reloadConnection(connection.id), deps()))
    expect(third.status).toBe('SUCCESS')
    expect(third.recipeVersionsCreated).toBe(0)
    expect(third.recipesCreated).toBe(0)

    const versions = await prisma.billOfMaterials.findMany({
      where: { tenantId: tenant.id },
      orderBy: { version: 'asc' }
    })
    expect(versions.map((bom) => bom.version)).toEqual(['1.0', '2.0'])
    expect(versions.find((bom) => bom.version === '1.0')?.isActive).toBe(true)
    expect(versions.find((bom) => bom.version === '2.0')?.isActive).toBe(false)
  })

  it('updates a product name and price and records each field change', async () => {
    const { tenant, connection } = await setupConnection()
    await syncBarsyCatalogueConnection(connection, deps())

    fake.articles = fake.articles.map((article) =>
      article.article_id === 1827
        ? { ...article, article_name: 'ТИРАМИСУ ПЛАСТИКА', current_price: 2.9 }
        : article
    )

    const run = asCompletedRun(await syncBarsyCatalogueConnection(await reloadConnection(connection.id), deps()))
    expect(run.status).toBe('SUCCESS')
    expect(run.productsUpdated).toBe(1)

    const product = await prisma.product.findUniqueOrThrow({
      where: { tenantId_code: { tenantId: tenant.id, code: '1827' } }
    })
    expect(product.name).toBe('ТИРАМИСУ ПЛАСТИКА')
    expect(product.price).toBe(2.9)

    const changes = run.changes as SyncChange[]
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'product_updated',
          code: '1827',
          field: 'name',
          from: 'ТИРАМИСУ',
          to: 'ТИРАМИСУ ПЛАСТИКА'
        }),
        expect.objectContaining({
          type: 'product_updated',
          code: '1827',
          field: 'price',
          from: 2.58,
          to: 2.9
        })
      ])
    )
  })

  it('does not touch articles outside the synchronized streams', async () => {
    const { tenant, connection } = await setupConnection()
    await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: '3001',
        name: 'СТАРО КАФЕ',
        unit: 'бр.',
        price: 1,
        category: OTHER_STREAM,
        isActive: true
      }
    })

    await syncBarsyCatalogueConnection(connection, deps())

    const coffee = await prisma.product.findUniqueOrThrow({
      where: { tenantId_code: { tenantId: tenant.id, code: '3001' } }
    })
    expect(coffee.name).toBe('СТАРО КАФЕ')
    expect(coffee.price).toBe(1)
    expect(await prisma.product.count({ where: { tenantId: tenant.id, code: '3001' } })).toBe(1)
  })

  it('skips the whole recipe when a component cannot be resolved and creates no BOM version', async () => {
    const { tenant, connection } = await setupConnection()
    fake.recipes.set(1827, [
      { article_id: 2185, part: 0.02, amount_type_name_short: 'кг' },
      { article_id: 3001, part: 1, amount_type_name_short: 'бр' }
    ])

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('SUCCESS')
    expect(run.recipesCreated).toBe(0)
    expect(run.skippedCount).toBeGreaterThanOrEqual(1)

    expect(await prisma.billOfMaterials.count({ where: { tenantId: tenant.id } })).toBe(0)
    const changes = run.changes as SyncChange[]
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'recipe_skipped',
          code: '1827',
          name: 'ТИРАМИСУ'
        })
      ])
    )
    const skipped = changes.find((change) => change.type === 'recipe_skipped')
    expect(skipped && 'reason' in skipped ? skipped.reason : '').toMatch(/3001/)
  })

  it('leaves a local product that is missing from Barsy active and unchanged', async () => {
    const { tenant, connection } = await setupConnection()
    const local = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: 'LOCAL-1',
        name: 'Ръчен продукт',
        unit: 'бр.',
        price: 9.5,
        category: 'Ръчни',
        isActive: true
      }
    })

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('SUCCESS')

    const unchanged = await prisma.product.findUniqueOrThrow({ where: { id: local.id } })
    expect(unchanged).toMatchObject({
      name: 'Ръчен продукт',
      price: 9.5,
      category: 'Ръчни',
      isActive: true
    })

    const changes = run.changes as SyncChange[]
    expect(run.skippedCount).toBe(0)
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'products_missing_in_barsy',
          count: 1,
          sample: ['LOCAL-1']
        })
      ])
    )
    expect(changes.filter((change) => change.type === 'products_missing_in_barsy')).toHaveLength(1)
  })

  it('records one summary when twenty local products are missing from Barsy and does not bump skippedCount', async () => {
    const { tenant, connection } = await setupConnection()
    const localCodes = Array.from({ length: 20 }, (_, index) => `LOCAL-${String(index + 1).padStart(2, '0')}`)
    await prisma.product.createMany({
      data: localCodes.map((code) => ({
        tenantId: tenant.id,
        code,
        name: `Местен ${code}`,
        unit: 'бр.',
        isActive: true
      }))
    })

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('SUCCESS')
    expect(run.skippedCount).toBe(0)

    const changes = run.changes as SyncChange[]
    const missing = changes.filter((change) => change.type === 'products_missing_in_barsy')
    expect(missing).toHaveLength(1)
    expect(missing[0]).toMatchObject({
      type: 'products_missing_in_barsy',
      count: 20
    })
    expect(missing[0] && 'sample' in missing[0] ? missing[0].sample : []).toHaveLength(20)
    expect(missing[0] && 'sample' in missing[0] ? missing[0].sample : []).toEqual(localCodes)
  })

  it('does not record a missing-products summary when every local product is present in Barsy', async () => {
    const { connection } = await setupConnection()
    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('SUCCESS')

    const changes = run.changes as SyncChange[]
    expect(changes.some((change) => change.type === 'products_missing_in_barsy')).toBe(false)
  })

  it('stores at most 500 change records plus a truncation marker while counters keep the full totals', async () => {
    const { connection } = await setupConnection()
    fake.articles = Array.from({ length: 501 }, (_, index) => ({
      article_id: 4000 + index,
      article_name: `АРТИКУЛ ${index + 1}`,
      current_price: 1,
      amount_type_name_short: 'бр',
      stream_name: PASTRY_STREAM,
      composite: 0,
      last_update: '2026-12-01 10:00:00',
      code: null
    }))
    fake.recipes = new Map()

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('SUCCESS')
    expect(run.productsCreated).toBe(501)

    const changes = run.changes as SyncChange[]
    expect(changes).toHaveLength(501)
    expect(changes.slice(0, 500).every((change) => change.type === 'product_created')).toBe(true)
    expect(changes[500]).toEqual({ type: 'changes_truncated', omitted: 1 })
  })

  it('assigns a free recipe version when the product already has 1.0 and a non-numeric version', async () => {
    const { tenant, connection } = await setupConnection()
    const finished = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: '1827',
        name: 'ТИРАМИСУ',
        unit: 'бр.',
        price: 2.58,
        category: PASTRY_STREAM
      }
    })
    const component = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: '2185',
        name: 'МАСКАРПОНЕ',
        unit: 'кг',
        price: 12.4,
        category: PASTRY_STREAM
      }
    })
    await prisma.billOfMaterials.create({
      data: {
        tenantId: tenant.id,
        productId: finished.id,
        version: '1.0',
        isActive: true,
        items: {
          create: [{ componentId: component.id, quantity: 0.02, unit: 'кг' }]
        }
      }
    })
    await prisma.billOfMaterials.create({
      data: {
        tenantId: tenant.id,
        productId: finished.id,
        version: 'чернова',
        isActive: false,
        items: {
          create: [{ componentId: component.id, quantity: 0.01, unit: 'кг' }]
        }
      }
    })

    fake.recipes.set(1827, [{ article_id: 2185, part: 0.04, amount_type_name_short: 'кг' }])

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('SUCCESS')
    expect(run.error).toBeNull()
    expect(run.recipeVersionsCreated).toBe(1)

    const versions = await prisma.billOfMaterials.findMany({
      where: { tenantId: tenant.id, productId: finished.id },
      orderBy: { createdAt: 'asc' }
    })
    const versionNames = versions.map((bom) => bom.version)
    expect(versionNames).toContain('1.0')
    expect(versionNames).toContain('чернова')
    expect(versionNames).toHaveLength(3)
    const created = versions.find((bom) => bom.version !== '1.0' && bom.version !== 'чернова')
    expect(created?.isActive).toBe(false)
    expect(created?.version).toMatch(/^\d+\.0$/)
    expect(versions.find((bom) => bom.version === '1.0')?.isActive).toBe(true)
  })

  it('marks the run FAILED on a mid-sync Barsy error, keeps written products, and does not advance the cursor', async () => {
    const { tenant, connection } = await setupConnection()
    fake.articles.push({
      article_id: 1900,
      article_name: 'ЧИЙЗКЕЙК',
      current_price: 3.1,
      amount_type_name_short: 'бр',
      stream_name: PASTRY_STREAM,
      composite: 1,
      last_update: '2026-12-01 12:00:00',
      code: null
    })
    fake.recipes.set(1900, [{ article_id: 2185, part: 0.05, amount_type_name_short: 'кг' }])
    fake.failOnGetArticleId = 1900

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('FAILED')
    expect(run.error).toMatch(/Articles_get failed mid-sync/)
    expect(run.error).not.toContain(PASSWORD)
    expect(run.error).not.toContain(connection.secretCipher)

    const products = await prisma.product.findMany({ where: { tenantId: tenant.id } })
    expect(products.map((product) => product.code).sort()).toEqual(['1827', '1900', '2185'])

    const saved = await reloadConnection(connection.id)
    expect(saved.cursor).toEqual({})
    expect(saved.lastSuccessAt).toBeNull()
  })

  it('marks a stale RUNNING sync run as FAILED', async () => {
    const { tenant, connection } = await setupConnection()
    const stale = await prisma.integrationSyncRun.create({
      data: {
        connectionId: connection.id,
        tenantId: tenant.id,
        kind: 'catalogue',
        status: 'RUNNING',
        startedAt: new Date(Date.now() - 60 * 60 * 1000)
      }
    })

    const updated = await cleanupStaleIntegrationSyncRuns(30 * 60 * 1000, tenant.id)
    expect(updated).toBe(1)

    const saved = await prisma.integrationSyncRun.findUniqueOrThrow({ where: { id: stale.id } })
    expect(saved.status).toBe('FAILED')
    expect(saved.error).toMatch(/RUNNING/)
    expect(saved.finishedAt).not.toBeNull()
  })

  it('syncs every in-scope article across more than one Barsy page and reports none as missing', async () => {
    const { tenant, connection } = await setupConnection()
    fake.articles = Array.from({ length: 1001 }, (_, index) => ({
      article_id: 5000 + index,
      article_name: `АРТИКУЛ ${index + 1}`,
      current_price: 1,
      amount_type_name_short: 'бр',
      stream_name: PASTRY_STREAM,
      composite: 0,
      last_update: '2026-12-01 10:00:00',
      code: null
    }))
    fake.recipes = new Map()

    await prisma.product.createMany({
      data: fake.articles.map((article) => ({
        tenantId: tenant.id,
        code: String(article.article_id),
        name: article.article_name,
        unit: 'бр.',
        price: article.current_price,
        category: PASTRY_STREAM,
        isActive: true
      }))
    })

    const run = asCompletedRun(await syncBarsyCatalogueConnection(connection, deps()))
    expect(run.status).toBe('SUCCESS')
    expect(run.productsCreated).toBe(0)
    expect(await prisma.product.count({ where: { tenantId: tenant.id } })).toBe(1001)

    const changes = run.changes as SyncChange[]
    expect(changes.some((change) => change.type === 'products_missing_in_barsy')).toBe(false)
  })

  it('skips a second sync when a RUNNING row already exists and does not create another run', async () => {
    const { tenant, connection } = await setupConnection()
    const running = await prisma.integrationSyncRun.create({
      data: {
        connectionId: connection.id,
        tenantId: tenant.id,
        kind: 'catalogue',
        status: 'RUNNING'
      }
    })

    const result = await syncBarsyCatalogueConnection(connection, deps())
    expect(result).toEqual({ skipped: true, runningRunId: running.id })
    expect(await prisma.integrationSyncRun.count({ where: { connectionId: connection.id } })).toBe(1)
    expect(await prisma.product.count({ where: { tenantId: tenant.id } })).toBe(0)
  })
})
