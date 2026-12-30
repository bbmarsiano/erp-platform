import { describe, expect, it, vi } from 'vitest'
import { BarsyClient } from '../src/clients/barsy.client'
import { BarsyHttpError, BarsyPermissionError } from '../src/errors/barsy.errors'

const USERNAME = 'barsy-user'
const PASSWORD = 'super-secret-password'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

function createClient(fetchFn: typeof fetch) {
  return new BarsyClient({
    baseUrl: 'https://demo.barsy.bg/',
    bid: 'bid-42',
    username: USERNAME,
    password: PASSWORD,
    fetchFn,
    timeoutMs: 1000
  })
}

describe('BarsyClient', () => {
  it('builds the Barsy URL and sends Basic auth with a JSON body', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(1))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.ping()).resolves.toBe(true)

    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://demo.barsy.bg/endpoints/json/Misc_ping?bid=bid-42')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{}')
    const headers = init.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('application/json')
    expect(headers.Authorization).toBe(
      `Basic ${Buffer.from(`${USERNAME}:${PASSWORD}`, 'utf8').toString('base64')}`
    )
  })

  it('returns articles from a successful Articles_getlist response', async () => {
    const articles = [{ article_id: 1827, code: '1827', barcode: '123', last_update: '2026-12-01' }]
    const fetchFn = vi.fn(async () => jsonResponse(articles))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listArticles()).resolves.toEqual(articles)
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://demo.barsy.bg/endpoints/json/Articles_getlist?bid=bid-42')
    expect(init.body).toBe('{}')
  })

  it('sends extra_properties on Articles_getlist when requested', async () => {
    const fetchFn = vi.fn(async () => jsonResponse([]))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await client.listArticles({ common: 'all' })
    const [, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({
      extra_properties: { common: 'all' }
    })
  })

  it('sends offset and limit on Articles_getlist when requested', async () => {
    const fetchFn = vi.fn(async () => jsonResponse([]))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await client.listArticles({ common: 'all' }, 1000, 1000)
    const [, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({
      extra_properties: { common: 'all' },
      offset: 1000,
      limit: 1000
    })
  })

  it('walks two full pages and one short page and returns every article', async () => {
    const pageSize = 2
    const pages = [
      [{ article_id: 1 }, { article_id: 2 }],
      [{ article_id: 3 }, { article_id: 4 }],
      [{ article_id: 5 }]
    ]
    const fetchFn = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { offset: number; limit: number }
      const pageIndex = body.offset / pageSize
      return jsonResponse(pages[pageIndex] ?? [])
    })
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listAllArticles({ common: 'all' }, pageSize)).resolves.toEqual([
      { article_id: 1 },
      { article_id: 2 },
      { article_id: 3 },
      { article_id: 4 },
      { article_id: 5 }
    ])
    expect(fetchFn).toHaveBeenCalledTimes(3)
    expect(fetchFn.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)))).toEqual([
      { extra_properties: { common: 'all' }, offset: 0, limit: 2 },
      { extra_properties: { common: 'all' }, offset: 2, limit: 2 },
      { extra_properties: { common: 'all' }, offset: 4, limit: 2 }
    ])
  })

  it('stops after a single short page', async () => {
    const fetchFn = vi.fn(async () => jsonResponse([{ article_id: 11 }, { article_id: 12 }]))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listAllArticles({ common: 'all' }, 1000)).resolves.toEqual([
      { article_id: 11 },
      { article_id: 12 }
    ])
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({
      extra_properties: { common: 'all' },
      offset: 0,
      limit: 1000
    })
  })

  it('returns no articles after an empty first page and makes one request', async () => {
    const fetchFn = vi.fn(async () => jsonResponse([]))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listAllArticles({ common: 'all' }, 1000)).resolves.toEqual([])
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('stops with a clear error when the server ignores offset and repeats the same page', async () => {
    const samePage = [{ article_id: 1827 }, { article_id: 2185 }]
    const fetchFn = vi.fn(async () => jsonResponse(samePage))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listAllArticles({ common: 'all' }, 2)).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(BarsyHttpError)
      expect((error as BarsyHttpError).message).toMatch(/страницирането не се спазва/)
      return true
    })
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('sends Storeamounts_getlist with barsy_id filters, extra properties, offset and length', async () => {
    const rows = [
      {
        article_id: 1827,
        article_name: 'ТИРАМИСУ',
        amount: -1.5,
        amount_type_name_short: 'бр',
        amount_last_update: '2026-12-01 10:00:00',
        code: null
      }
    ]
    const fetchFn = vi.fn(async () => jsonResponse(rows))
    const client = new BarsyClient({
      baseUrl: 'https://demo.barsy.bg/',
      bid: '7',
      username: USERNAME,
      password: PASSWORD,
      fetchFn: fetchFn as unknown as typeof fetch,
      timeoutMs: 1000
    })

    await expect(client.listStoreAmounts(0, 1000)).resolves.toEqual(rows)
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://demo.barsy.bg/endpoints/json/Storeamounts_getlist?bid=7')
    expect(JSON.parse(String(init.body))).toEqual({
      filters: { barsy_id: 7 },
      extra_properties: { amount_type_name_short: true, amount_last_update: true },
      offset: 0,
      length: 1000
    })
  })

  it('walks Storeamounts_getlist pages with offset and length and returns every row', async () => {
    const pageSize = 2
    const pages = [
      [{ article_id: 1, amount: 1 }, { article_id: 2, amount: 2 }],
      [{ article_id: 3, amount: 3 }, { article_id: 4, amount: 4 }],
      [{ article_id: 5, amount: -5 }]
    ]
    const fetchFn = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { offset: number; length: number }
      const pageIndex = body.offset / pageSize
      return jsonResponse(pages[pageIndex] ?? [])
    })
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listAllStoreAmounts(pageSize)).resolves.toEqual([
      { article_id: 1, amount: 1 },
      { article_id: 2, amount: 2 },
      { article_id: 3, amount: 3 },
      { article_id: 4, amount: 4 },
      { article_id: 5, amount: -5 }
    ])
    expect(fetchFn).toHaveBeenCalledTimes(3)
    expect(fetchFn.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)))).toEqual([
      {
        filters: { barsy_id: 'bid-42' },
        extra_properties: { amount_type_name_short: true, amount_last_update: true },
        offset: 0,
        length: 2
      },
      {
        filters: { barsy_id: 'bid-42' },
        extra_properties: { amount_type_name_short: true, amount_last_update: true },
        offset: 2,
        length: 2
      },
      {
        filters: { barsy_id: 'bid-42' },
        extra_properties: { amount_type_name_short: true, amount_last_update: true },
        offset: 4,
        length: 2
      }
    ])
  })

  it('stops Storeamounts_getlist with a clear error when the server ignores offset and repeats the same page', async () => {
    const samePage = [{ article_id: 1827, amount: 4 }, { article_id: 2185, amount: 8 }]
    const fetchFn = vi.fn(async () => jsonResponse(samePage))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listAllStoreAmounts(2)).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(BarsyHttpError)
      expect((error as BarsyHttpError).message).toMatch(/страницирането не се спазва/)
      return true
    })
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('requests Articles_get with recipe extra_properties', async () => {
    const article = { article_id: 1827, recipe: [{ id: 2185, qty: 0.02 }] }
    const fetchFn = vi.fn(async () => jsonResponse(article))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.getArticle(1827)).resolves.toEqual(article)
    const [, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({
      article_id: 1827,
      extra_properties: { common: 'all', recipe: 1 }
    })
  })

  it('maps HTTP 501 to a typed permission error that carries the method and rights list', async () => {
    const rights = 'Нужни права: Articles_getlist, Articles_get'
    const fetchFn = vi.fn(async () => jsonResponse({ message: rights }, 501))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.listArticles()).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(BarsyPermissionError)
      const permissionError = error as BarsyPermissionError
      expect(permissionError.method).toBe('Articles_getlist')
      expect(permissionError.rights).toContain('Articles_getlist')
      expect(permissionError.rights).toContain('Articles_get')
      return true
    })
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('retries a network error once and then rethrows', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockRejectedValueOnce(new TypeError('fetch failed again'))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.ping()).rejects.toThrow(/fetch failed again/)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('does not retry when Barsy returns an HTTP error status', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ message: 'unavailable' }, 503))
    const client = createClient(fetchFn as unknown as typeof fetch)

    await expect(client.ping()).rejects.toBeInstanceOf(BarsyHttpError)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('never includes the password or Authorization header in error messages', async () => {
    const encoded = Buffer.from(`${USERNAME}:${PASSWORD}`, 'utf8').toString('base64')
    const fetchFn = vi.fn(async () =>
      jsonResponse(
        {
          message: `denied for ${USERNAME} ${PASSWORD} Authorization: Basic ${encoded}`
        },
        403
      )
    )
    const client = createClient(fetchFn as unknown as typeof fetch)

    try {
      await client.ping()
      throw new Error('expected ping to fail')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      expect(message).not.toContain(PASSWORD)
      expect(message).not.toContain(encoded)
      expect(message).not.toMatch(/Authorization:\s*Basic\s+[A-Za-z0-9+/=]+/)
    }
  })
})
