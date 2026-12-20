import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { cleanupTenant } from './helpers/cleanup'
import { createBomWithComponent, createMesFixture, type MesFixture } from './helpers/mes-fixture'

describe('MES BOM current behavior', () => {
  let app: FastifyInstance
  let fixture: MesFixture | null = null

  beforeAll(async () => {
    app = await createTestApp()
  })

  afterEach(async () => {
    if (fixture) {
      await cleanupTenant(fixture.tenantId)
      fixture = null
    }
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('creates a BOM with components through POST /api/mes/bom and POST /api/mes/bom/:id/items', async () => {
    fixture = await createMesFixture(app)

    const created = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '1.0' }
    })

    expect(created.statusCode).toBe(200)
    const bom = created.json().data
    expect(bom.productId).toBe(fixture.finishedProductId)
    expect(bom.version).toBe('1.0')
    expect(bom.isActive).toBe(true)

    const item = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${bom.id}/items`,
      headers: authHeader(fixture.token),
      payload: {
        componentId: fixture.componentProductId,
        quantity: 2,
        unit: 'кг.',
        note: 'Основна суровина'
      }
    })

    expect(item.statusCode).toBe(200)
    expect(item.json().data.componentId).toBe(fixture.componentProductId)
    expect(item.json().data.quantity).toBe(2)

    const storedItems = await prisma.bomItem.findMany({ where: { bomId: bom.id } })
    expect(storedItems).toHaveLength(1)
    expect(storedItems[0]?.componentId).toBe(fixture.componentProductId)
  })

  it('rejects a second BOM for the same product because productId is unique today', async () => {
    fixture = await createMesFixture(app)
    await createBomWithComponent(app, fixture)

    const second = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '2.0' }
    })

    expect(second.statusCode).toBeGreaterThanOrEqual(400)

    const rows = await prisma.billOfMaterials.findMany({
      where: { tenantId: fixture.tenantId, productId: fixture.finishedProductId }
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.version).toBe('1.0')

    await expect(
      prisma.billOfMaterials.create({
        data: {
          tenantId: fixture.tenantId,
          productId: fixture.finishedProductId,
          version: '2.0'
        }
      })
    ).rejects.toMatchObject({ code: 'P2002' })
  })

  it('returns the recipe with components from GET /api/mes/bom/:productId', async () => {
    fixture = await createMesFixture(app)
    const { bomId } = await createBomWithComponent(app, fixture, 3)

    const response = await app.inject({
      method: 'GET',
      url: `/api/mes/bom/${fixture.finishedProductId}`,
      headers: authHeader(fixture.token)
    })

    expect(response.statusCode).toBe(200)
    const bom = response.json().data
    expect(bom.id).toBe(bomId)
    expect(bom.productId).toBe(fixture.finishedProductId)
    expect(bom.items).toHaveLength(1)
    expect(bom.items[0].componentId).toBe(fixture.componentProductId)
    expect(bom.items[0].quantity).toBe(3)
    expect(bom.items[0].component.id).toBe(fixture.componentProductId)
  })
})
