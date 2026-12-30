import { prisma } from '@dflow/db'
import type { IntegrationSyncRun } from '@prisma/client'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { isCatalogueSyncSkipped, syncBarsyConnection } from '../src/services/barsy-sync.service'
import { encryptSecret } from '../src/services/secret-encryption.service'
import type { BarsyCatalogueClient } from '../src/types/catalogue-sync.types'
import type { BarsyStockClient, StockMirrorChange } from '../src/types/stock-mirror.types'
import { cleanupIntegrationsTenant } from './helpers/cleanup'

const ENCRYPTION_KEY = 'c'.repeat(64)
const PASSWORD = 'barsy-stock-password'
const PASTRY_STREAM = 'СЛАДКАРСКИ ЦЕХ'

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

type FakeStoreAmount = {
  article_id: number
  article_name: string
  amount: number
  amount_type_name_short: string
  amount_last_update: string
  code: null
}

class FakeBarsyClient implements BarsyCatalogueClient, BarsyStockClient {
  articles: FakeArticle[] = []
  storeAmounts: FakeStoreAmount[] = []
  failStoreAmounts: Error | null = null

  async listAllArticles(): Promise<FakeArticle[]> {
    return this.articles.map((article) => ({ ...article }))
  }

  async getArticle(id: number | string): Promise<Record<string, unknown>> {
    const articleId = Number(id)
    const article = this.articles.find((row) => row.article_id === articleId)
    if (!article) {
      throw new Error(`Unknown article ${articleId}`)
    }
    return { ...article, recipe: [] }
  }

  async listAllStoreAmounts(): Promise<FakeStoreAmount[]> {
    if (this.failStoreAmounts) {
      throw this.failStoreAmounts
    }
    return this.storeAmounts.map((row) => ({ ...row }))
  }
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function asCompletedRun(
  result: Awaited<ReturnType<typeof syncBarsyConnection>>
): IntegrationSyncRun {
  if (isCatalogueSyncSkipped(result)) {
    throw new Error(`Expected a completed sync run, got skip for ${result.runningRunId}`)
  }
  return result
}

function pastryArticle(articleId: number, name: string): FakeArticle {
  return {
    article_id: articleId,
    article_name: name,
    current_price: 2.5,
    amount_type_name_short: 'бр',
    stream_name: PASTRY_STREAM,
    composite: 0,
    last_update: '2026-12-01 10:00:00',
    code: null
  }
}

function storeAmount(articleId: number, name: string, amount: number): FakeStoreAmount {
  return {
    article_id: articleId,
    article_name: name,
    amount,
    amount_type_name_short: 'бр',
    amount_last_update: '2026-12-01 12:00:00',
    code: null
  }
}

describe('Barsy stock mirror', () => {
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

  async function setupTenant(options: { withWarehouse?: boolean } = {}) {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Stock ${suffix}`,
        slug: `stock-${suffix}`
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
        settings: { streams: [PASTRY_STREAM] }
      }
    })

    let locationId: string | null = null
    if (options.withWarehouse !== false) {
      const warehouse = await prisma.warehouse.create({
        data: {
          tenantId: tenant.id,
          code: 'WH-01',
          name: 'Основен склад'
        }
      })
      const location = await prisma.location.create({
        data: {
          warehouseId: warehouse.id,
          code: 'A-01',
          name: 'Основна локация'
        }
      })
      locationId = location.id
    }

    fake = new FakeBarsyClient()
    return { tenant, connection, locationId }
  }

  function deps() {
    return {
      createBarsyClient: () => fake
    }
  }

  it('writes a Barsy quantity onto an existing product without creating movements', async () => {
    const { tenant, connection, locationId } = await setupTenant()
    const product = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: '1827',
        name: 'ТИРАМИСУ',
        unit: 'бр.'
      }
    })
    await prisma.stockItem.create({
      data: {
        tenantId: tenant.id,
        productId: product.id,
        locationId: locationId!,
        quantity: 4
      }
    })
    fake.articles = [pastryArticle(1827, 'ТИРАМИСУ')]
    fake.storeAmounts = [storeAmount(1827, 'ТИРАМИСУ', 11)]

    const run = asCompletedRun(await syncBarsyConnection(connection, deps()))

    expect(run.status).toBe('SUCCESS')
    const stock = await prisma.stockItem.findFirstOrThrow({
      where: { tenantId: tenant.id, productId: product.id }
    })
    expect(stock.quantity).toBe(11)
    expect(await prisma.stockMovement.count({ where: { tenantId: tenant.id } })).toBe(0)
    expect(await prisma.goodsReceipt.count({ where: { tenantId: tenant.id } })).toBe(0)
    expect(await prisma.goodsIssue.count({ where: { tenantId: tenant.id } })).toBe(0)

    const changes = run.changes as StockMirrorChange[]
    expect(changes).toEqual(
      expect.arrayContaining([
        { type: 'stock_mirror_summary', updated: 1, unchanged: 0, unknown: 0 }
      ])
    )
  })

  it('stores a negative Barsy quantity as a negative stock quantity', async () => {
    const { tenant, connection, locationId } = await setupTenant()
    const product = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: '1827',
        name: 'ТИРАМИСУ',
        unit: 'бр.'
      }
    })
    await prisma.stockItem.create({
      data: {
        tenantId: tenant.id,
        productId: product.id,
        locationId: locationId!,
        quantity: 3
      }
    })
    fake.articles = [pastryArticle(1827, 'ТИРАМИСУ')]
    fake.storeAmounts = [storeAmount(1827, 'ТИРАМИСУ', -2.5)]

    const run = asCompletedRun(await syncBarsyConnection(connection, deps()))

    expect(run.status).toBe('SUCCESS')
    const stock = await prisma.stockItem.findFirstOrThrow({
      where: { tenantId: tenant.id, productId: product.id }
    })
    expect(stock.quantity).toBe(-2.5)
  })

  it('skips a Barsy article without a matching product and records one unknown summary', async () => {
    const { tenant, connection } = await setupTenant()
    fake.articles = [pastryArticle(1827, 'ТИРАМИСУ')]
    fake.storeAmounts = [
      storeAmount(1827, 'ТИРАМИСУ', 6),
      storeAmount(9999, 'НЕПОЗНАТ', 4)
    ]

    const run = asCompletedRun(await syncBarsyConnection(connection, deps()))

    expect(run.status).toBe('SUCCESS')
    expect(await prisma.product.count({ where: { tenantId: tenant.id } })).toBe(1)
    expect(await prisma.product.findFirst({ where: { tenantId: tenant.id, code: '9999' } })).toBeNull()
    expect(await prisma.stockItem.count({ where: { tenantId: tenant.id } })).toBe(1)

    const changes = run.changes as Array<StockMirrorChange>
    const unknown = changes.filter((change) => change.type === 'unknown_stock_articles')
    expect(unknown).toHaveLength(1)
    expect(unknown[0]).toEqual({
      type: 'unknown_stock_articles',
      count: 1,
      sample: ['9999']
    })
    expect(changes).toEqual(
      expect.arrayContaining([
        { type: 'stock_mirror_summary', updated: 1, unchanged: 0, unknown: 1 }
      ])
    )
  })

  it('keeps catalogue products when reading Barsy stock amounts fails', async () => {
    const { tenant, connection } = await setupTenant()
    fake.articles = [pastryArticle(1827, 'ТИРАМИСУ'), pastryArticle(2185, 'МАСКАРПОНЕ')]
    fake.failStoreAmounts = new Error('Storeamounts_getlist unavailable')

    const run = asCompletedRun(await syncBarsyConnection(connection, deps()))

    expect(run.status).toBe('FAILED')
    expect(run.error).toMatch(/Storeamounts_getlist unavailable/)
    expect(run.productsCreated).toBe(2)
    expect(await prisma.product.count({ where: { tenantId: tenant.id } })).toBe(2)
    expect(await prisma.stockItem.count({ where: { tenantId: tenant.id } })).toBe(0)
  })

  it('does not change stock that belongs to another tenant', async () => {
    const owner = await setupTenant()
    const stranger = await setupTenant()
    const ownerProduct = await prisma.product.create({
      data: {
        tenantId: owner.tenant.id,
        code: '1827',
        name: 'ТИРАМИСУ',
        unit: 'бр.'
      }
    })
    const strangerProduct = await prisma.product.create({
      data: {
        tenantId: stranger.tenant.id,
        code: '1827',
        name: 'ТИРАМИСУ',
        unit: 'бр.'
      }
    })
    await prisma.stockItem.create({
      data: {
        tenantId: owner.tenant.id,
        productId: ownerProduct.id,
        locationId: owner.locationId!,
        quantity: 1
      }
    })
    await prisma.stockItem.create({
      data: {
        tenantId: stranger.tenant.id,
        productId: strangerProduct.id,
        locationId: stranger.locationId!,
        quantity: 50
      }
    })
    fake.articles = [pastryArticle(1827, 'ТИРАМИСУ')]
    fake.storeAmounts = [storeAmount(1827, 'ТИРАМИСУ', 9)]

    const run = asCompletedRun(await syncBarsyConnection(owner.connection, deps()))

    expect(run.status).toBe('SUCCESS')
    const ownerStock = await prisma.stockItem.findFirstOrThrow({
      where: { tenantId: owner.tenant.id, productId: ownerProduct.id }
    })
    const strangerStock = await prisma.stockItem.findFirstOrThrow({
      where: { tenantId: stranger.tenant.id, productId: strangerProduct.id }
    })
    expect(ownerStock.quantity).toBe(9)
    expect(strangerStock.quantity).toBe(50)
  })
})
