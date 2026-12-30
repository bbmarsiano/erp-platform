import {
  BarsyHttpError,
  BarsyNetworkError,
  BarsyPermissionError
} from '../errors/barsy.errors'

const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_ARTICLE_PAGE_SIZE = 1000
const MAX_ARTICLE_LIST_PAGES = 100

export type BarsyFetch = typeof fetch

export type BarsyClientOptions = {
  baseUrl: string
  bid: string
  username: string
  password: string
  fetchFn?: BarsyFetch
  timeoutMs?: number
}

export type BarsyArticle = {
  article_id?: number | string
  id?: number | string
  article_name?: string
  current_price?: number | string
  actual_price?: number | string
  amount_type_name_short?: string
  stream_name?: string
  composite?: number | string | boolean
  code?: string | null
  barcode?: string
  last_update?: string
  recipe?: unknown
  [key: string]: unknown
}

export type BarsyStoreAmount = {
  article_id?: number | string
  article_name?: string
  amount?: number | string
  amount_type_name_short?: string
  amount_last_update?: string
  code?: string | null
  [key: string]: unknown
}

const STORE_AMOUNT_EXTRA_PROPERTIES = {
  amount_type_name_short: true,
  amount_last_update: true
}

function storeAmountIdentity(row: BarsyStoreAmount): string {
  const id = row.article_id
  if (id === undefined || id === null || id === '') {
    return ''
  }
  return String(id)
}

function barsyIdFilter(bid: string): string | number {
  const trimmed = bid.trim()
  const numeric = Number(trimmed)
  if (trimmed && Number.isFinite(numeric) && String(numeric) === trimmed) {
    return numeric
  }
  return bid
}

export type BarsyListExtraProperties = Record<string, unknown>

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '')
}

function articleIdentity(article: BarsyArticle): string {
  const id = article.article_id ?? article.id
  if (id === undefined || id === null || id === '') {
    return ''
  }
  return String(id)
}

function redactSecrets(text: string, username: string, password: string): string {
  let redacted = text
  if (username) {
    redacted = redacted.split(username).join('[redacted]')
  }
  if (password) {
    redacted = redacted.split(password).join('[redacted]')
  }
  redacted = redacted.replace(/Authorization:\s*Basic\s+[A-Za-z0-9+/=]+/gi, 'Authorization: [redacted]')
  redacted = redacted.replace(/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic [redacted]')
  return redacted
}

function readErrorText(payload: unknown, fallback: string): string {
  if (typeof payload === 'string' && payload.trim()) {
    return payload.trim()
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    for (const key of ['message', 'error', 'msg', 'description']) {
      const value = record[key]
      if (typeof value === 'string' && value.trim()) {
        return value.trim()
      }
    }
    try {
      return JSON.stringify(payload)
    } catch {
      return fallback
    }
  }
  return fallback
}

export class BarsyClient {
  private readonly baseUrl: string
  private readonly bid: string
  private readonly username: string
  private readonly password: string
  private readonly fetchFn: BarsyFetch
  private readonly timeoutMs: number

  constructor(options: BarsyClientOptions) {
    this.baseUrl = stripTrailingSlash(options.baseUrl)
    this.bid = options.bid
    this.username = options.username
    this.password = options.password
    this.fetchFn = options.fetchFn ?? fetch
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  }

  async ping(): Promise<true> {
    const payload = await this.request('Misc_ping', {})
    if (payload === 1 || payload === '1') {
      return true
    }
    throw new BarsyHttpError('Misc_ping', 200, 'неочакван отговор от Misc_ping')
  }

  async listArticles(
    extraProperties?: BarsyListExtraProperties,
    offset?: number,
    limit?: number
  ): Promise<BarsyArticle[]> {
    const body: Record<string, unknown> = extraProperties ? { extra_properties: extraProperties } : {}
    if (offset !== undefined) {
      body.offset = offset
    }
    if (limit !== undefined) {
      body.limit = limit
    }
    const payload = await this.request('Articles_getlist', body)
    if (Array.isArray(payload)) {
      return payload as BarsyArticle[]
    }
    if (payload && typeof payload === 'object') {
      const record = payload as Record<string, unknown>
      for (const key of ['articles', 'data', 'items', 'list']) {
        if (Array.isArray(record[key])) {
          return record[key] as BarsyArticle[]
        }
      }
    }
    throw new BarsyHttpError('Articles_getlist', 200, 'неочакван отговор от Articles_getlist')
  }

  async listAllArticles(
    extraProperties?: BarsyListExtraProperties,
    pageSize = DEFAULT_ARTICLE_PAGE_SIZE
  ): Promise<BarsyArticle[]> {
    const articles: BarsyArticle[] = []
    let offset = 0
    let previousFirstId: string | null = null

    for (let page = 1; page <= MAX_ARTICLE_LIST_PAGES; page += 1) {
      const batch = await this.listArticles(extraProperties, offset, pageSize)
      if (batch.length === 0) {
        return articles
      }

      const firstId = articleIdentity(batch[0] ?? {})
      if (previousFirstId !== null && firstId === previousFirstId) {
        throw new BarsyHttpError(
          'Articles_getlist',
          200,
          'страницирането не се спазва: сървърът върна същата страница при нов offset'
        )
      }

      articles.push(...batch)
      if (batch.length < pageSize) {
        return articles
      }

      previousFirstId = firstId
      offset += pageSize
    }

    throw new BarsyHttpError(
      'Articles_getlist',
      200,
      `надхвърлен е лимитът от ${MAX_ARTICLE_LIST_PAGES} страници; синхронизацията е прекратена, за да не се върти безкрайно`
    )
  }

  async listStoreAmounts(offset?: number, length?: number): Promise<BarsyStoreAmount[]> {
    const body: Record<string, unknown> = {
      filters: { barsy_id: barsyIdFilter(this.bid) },
      extra_properties: { ...STORE_AMOUNT_EXTRA_PROPERTIES }
    }
    if (offset !== undefined) {
      body.offset = offset
    }
    if (length !== undefined) {
      body.length = length
    }
    const payload = await this.request('Storeamounts_getlist', body)
    if (Array.isArray(payload)) {
      return payload as BarsyStoreAmount[]
    }
    if (payload && typeof payload === 'object') {
      const record = payload as Record<string, unknown>
      for (const key of ['storeamounts', 'amounts', 'data', 'items', 'list']) {
        if (Array.isArray(record[key])) {
          return record[key] as BarsyStoreAmount[]
        }
      }
    }
    throw new BarsyHttpError('Storeamounts_getlist', 200, 'неочакван отговор от Storeamounts_getlist')
  }

  async listAllStoreAmounts(pageSize = DEFAULT_ARTICLE_PAGE_SIZE): Promise<BarsyStoreAmount[]> {
    const rows: BarsyStoreAmount[] = []
    let offset = 0
    let previousFirstId: string | null = null

    for (let page = 1; page <= MAX_ARTICLE_LIST_PAGES; page += 1) {
      const batch = await this.listStoreAmounts(offset, pageSize)
      if (batch.length === 0) {
        return rows
      }

      const firstId = storeAmountIdentity(batch[0] ?? {})
      if (previousFirstId !== null && firstId === previousFirstId) {
        throw new BarsyHttpError(
          'Storeamounts_getlist',
          200,
          'страницирането не се спазва: сървърът върна същата страница при нов offset'
        )
      }

      rows.push(...batch)
      if (batch.length < pageSize) {
        return rows
      }

      previousFirstId = firstId
      offset += pageSize
    }

    throw new BarsyHttpError(
      'Storeamounts_getlist',
      200,
      `надхвърлен е лимитът от ${MAX_ARTICLE_LIST_PAGES} страници; синхронизацията е прекратена, за да не се върти безкрайно`
    )
  }

  async getArticle(id: number | string): Promise<BarsyArticle> {
    const payload = await this.request('Articles_get', {
      article_id: id,
      extra_properties: { common: 'all', recipe: 1 }
    })
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      return payload as BarsyArticle
    }
    throw new BarsyHttpError('Articles_get', 200, 'неочакван отговор от Articles_get')
  }

  buildUrl(method: string): string {
    const bid = encodeURIComponent(this.bid)
    return `${this.baseUrl}/endpoints/json/${method}?bid=${bid}`
  }

  private authorizationHeader(): string {
    return `Basic ${Buffer.from(`${this.username}:${this.password}`, 'utf8').toString('base64')}`
  }

  private async request(method: string, body: Record<string, unknown>): Promise<unknown> {
    try {
      return await this.requestOnce(method, body)
    } catch (error) {
      if (error instanceof BarsyPermissionError || error instanceof BarsyHttpError) {
        throw error
      }
      try {
        return await this.requestOnce(method, body)
      } catch (retryError) {
        throw this.toSafeError(method, retryError)
      }
    }
  }

  private async requestOnce(method: string, body: Record<string, unknown>): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      const response = await this.fetchFn(this.buildUrl(method), {
        method: 'POST',
        headers: {
          Authorization: this.authorizationHeader(),
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(body),
        signal: controller.signal
      })

      const rawText = await response.text()
      const payload = this.parseBody(rawText)

      if (response.status === 501) {
        const rights = redactSecrets(
          readErrorText(payload, rawText || 'липсват права'),
          this.username,
          this.password
        )
        throw new BarsyPermissionError(method, rights)
      }

      if (!response.ok) {
        const message = redactSecrets(
          readErrorText(payload, rawText || response.statusText),
          this.username,
          this.password
        )
        throw new BarsyHttpError(method, response.status, message)
      }

      return payload
    } finally {
      clearTimeout(timer)
    }
  }

  private parseBody(rawText: string): unknown {
    const trimmed = rawText.trim()
    if (!trimmed) {
      return null
    }
    try {
      return JSON.parse(trimmed) as unknown
    } catch {
      return trimmed
    }
  }

  private toSafeError(method: string, error: unknown): Error {
    if (
      error instanceof BarsyPermissionError ||
      error instanceof BarsyHttpError ||
      error instanceof BarsyNetworkError
    ) {
      return error
    }
    const raw = error instanceof Error ? error.message : String(error)
    return new BarsyNetworkError(
      method,
      redactSecrets(raw, this.username, this.password)
    )
  }
}
