import { prisma } from '@dflow/db'
import type { IntegrationConnection } from '@prisma/client'
import { createBarsyClient } from '../clients/barsy-client.factory'
import {
  UNKNOWN_STOCK_SAMPLE_LIMIT,
  type BarsyStockClient,
  type StockMirrorChange,
  type StockMirrorDeps,
  type StockMirrorOutcome
} from '../types/stock-mirror.types'
import { decryptSecret } from './secret-encryption.service'

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return null
}

function articleCode(row: Record<string, unknown>): string | null {
  const id = row.article_id ?? row.id
  if (id === undefined || id === null || id === '') {
    return null
  }
  return String(id)
}

function readAmount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function defaultCreateClient(options: {
  baseUrl: string
  bid: string
  username: string
  password: string
}): BarsyStockClient {
  return createBarsyClient(options)
}

async function resolveMirrorTarget(tenantId: string): Promise<{ warehouseId: string; locationId: string }> {
  const warehouses = await prisma.warehouse.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'asc' },
    include: {
      locations: {
        orderBy: { createdAt: 'asc' }
      }
    }
  })
  const warehouse = warehouses[0]
  const location = warehouse?.locations[0]
  if (!warehouse || !location) {
    throw new Error('Няма склад и локация, в които да се огледат наличностите от Barsy.')
  }
  return { warehouseId: warehouse.id, locationId: location.id }
}

async function writeMirroredQuantity(
  tenantId: string,
  productId: string,
  locationId: string,
  quantity: number
): Promise<'updated' | 'unchanged'> {
  const existing = await prisma.stockItem.findFirst({
    where: { tenantId, productId, locationId, lotNumber: null }
  })
  if (!existing) {
    await prisma.stockItem.create({
      data: {
        tenantId,
        productId,
        locationId,
        quantity
      }
    })
    return 'updated'
  }
  if (existing.quantity === quantity) {
    return 'unchanged'
  }
  await prisma.stockItem.update({
    where: { id: existing.id },
    data: { quantity }
  })
  return 'updated'
}

export async function mirrorBarsyStock(
  connection: IntegrationConnection,
  deps: StockMirrorDeps = {}
): Promise<StockMirrorOutcome> {
  const createClient = deps.createBarsyClient ?? defaultCreateClient

  try {
    const password = decryptSecret(connection.secretCipher)
    const client = createClient({
      baseUrl: connection.baseUrl,
      bid: connection.externalId ?? '',
      username: connection.username,
      password
    })
    const listed = await client.listAllStoreAmounts()
    const rows = listed
      .map((row) => asRecord(row))
      .filter((row): row is Record<string, unknown> => row !== null)

    const { locationId } = await resolveMirrorTarget(connection.tenantId)
    const productsByCode = new Map(
      (await prisma.product.findMany({ where: { tenantId: connection.tenantId } })).map((product) => [
        product.code,
        product
      ])
    )

    let updated = 0
    let unchanged = 0
    const unknownCodes: string[] = []

    for (const row of rows) {
      const code = articleCode(row)
      if (!code) {
        continue
      }
      const product = productsByCode.get(code)
      if (!product) {
        unknownCodes.push(code)
        continue
      }
      const amount = readAmount(row.amount)
      if (amount === null) {
        continue
      }
      const result = await writeMirroredQuantity(connection.tenantId, product.id, locationId, amount)
      if (result === 'updated') {
        updated += 1
      } else {
        unchanged += 1
      }
    }

    unknownCodes.sort()
    const stockChanges: StockMirrorChange[] = [
      {
        type: 'stock_mirror_summary',
        updated,
        unchanged,
        unknown: unknownCodes.length
      }
    ]
    if (unknownCodes.length > 0) {
      stockChanges.push({
        type: 'unknown_stock_articles',
        count: unknownCodes.length,
        sample: unknownCodes.slice(0, UNKNOWN_STOCK_SAMPLE_LIMIT)
      })
    }

    return { changes: stockChanges, error: null }
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error)
    return { changes: [], error: raw }
  }
}
