import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { cleanupTenant } from './helpers/cleanup'
import {
  createBomWithComponent,
  createMesFixture,
  seedComponentStock,
  type MesFixture
} from './helpers/mes-fixture'

describe('MES work orders current behavior', () => {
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

  async function createDraftOrder(current: MesFixture, plannedQty = 3) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/mes/orders',
      headers: authHeader(current.token),
      payload: {
        productId: current.finishedProductId,
        warehouseId: current.warehouseId,
        outputLocationId: current.outputLocationId,
        plannedQty
      }
    })
    return response
  }

  it('creates a work order and fills bomId through resolveBomId', async () => {
    fixture = await createMesFixture(app)
    const { bomId } = await createBomWithComponent(app, fixture)
    await seedComponentStock(fixture, 50)

    const created = await createDraftOrder(fixture)
    expect(created.statusCode).toBe(200)

    const order = created.json().data
    expect(order.status).toBe('DRAFT')
    expect(order.bomId).toBe(bomId)
    expect(order.productId).toBe(fixture.finishedProductId)

    const stored = await prisma.workOrder.findUnique({ where: { id: order.id } })
    expect(stored?.bomId).toBe(bomId)

    const consumptions = await prisma.materialConsumption.findMany({ where: { workOrderId: order.id } })
    expect(consumptions).toHaveLength(1)
    expect(consumptions[0]?.productId).toBe(fixture.componentProductId)
    expect(consumptions[0]?.plannedQty).toBe(6)
  })

  it('moves status through /orders/:id/release and /orders/:id/start', async () => {
    fixture = await createMesFixture(app)
    await createBomWithComponent(app, fixture)
    await seedComponentStock(fixture, 50)

    const created = await createDraftOrder(fixture)
    const orderId = created.json().data.id as string

    const released = await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/release`,
      headers: authHeader(fixture.token)
    })
    expect(released.statusCode).toBe(200)
    expect(released.json().data.status).toBe('RELEASED')

    const started = await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/start`,
      headers: authHeader(fixture.token)
    })
    expect(started.statusCode).toBe(200)
    expect(started.json().data.status).toBe('IN_PROGRESS')
    expect(started.json().data.actualStart).toBeTruthy()
  })

  it('completes a work order by consuming recipe materials, posting finished goods, and writing StockMovement rows', async () => {
    fixture = await createMesFixture(app)
    await createBomWithComponent(app, fixture, 2)
    await seedComponentStock(fixture, 20)

    const created = await createDraftOrder(fixture, 3)
    const orderId = created.json().data.id as string

    await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/release`,
      headers: authHeader(fixture.token)
    })
    await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/start`,
      headers: authHeader(fixture.token)
    })

    const completed = await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/complete`,
      headers: authHeader(fixture.token)
    })

    expect(completed.statusCode).toBe(200)
    expect(completed.json().data.status).toBe('COMPLETED')
    expect(completed.json().data.producedQty).toBe(3)

    const componentStock = await prisma.stockItem.findFirst({
      where: {
        tenantId: fixture.tenantId,
        productId: fixture.componentProductId,
        locationId: fixture.storageLocationId
      }
    })
    expect(componentStock?.quantity).toBe(14)

    const finishedStock = await prisma.stockItem.findFirst({
      where: {
        tenantId: fixture.tenantId,
        productId: fixture.finishedProductId,
        locationId: fixture.outputLocationId
      }
    })
    expect(finishedStock?.quantity).toBe(3)

    const movements = await prisma.stockMovement.findMany({
      where: { tenantId: fixture.tenantId, referenceType: 'WORK_ORDER', referenceId: orderId },
      orderBy: { createdAt: 'asc' }
    })
    expect(movements).toHaveLength(2)
    expect(movements[0]?.movementType).toBe('OUT')
    expect(movements[0]?.productId).toBe(fixture.componentProductId)
    expect(movements[0]?.quantity).toBe(6)
    expect(movements[1]?.movementType).toBe('IN')
    expect(movements[1]?.productId).toBe(fixture.finishedProductId)
    expect(movements[1]?.quantity).toBe(3)
  })

  it('rejects complete with INSUFFICIENT_STOCK when raw materials are missing', async () => {
    fixture = await createMesFixture(app)
    await createBomWithComponent(app, fixture, 2)
    await seedComponentStock(fixture, 1)

    const created = await createDraftOrder(fixture, 3)
    const orderId = created.json().data.id as string

    await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/release`,
      headers: authHeader(fixture.token)
    })
    await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/start`,
      headers: authHeader(fixture.token)
    })

    const completed = await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/complete`,
      headers: authHeader(fixture.token)
    })

    expect(completed.statusCode).toBe(400)
    expect(completed.json().code).toBe('INSUFFICIENT_STOCK')

    const stored = await prisma.workOrder.findUnique({ where: { id: orderId } })
    expect(stored?.status).toBe('IN_PROGRESS')

    const componentStock = await prisma.stockItem.findFirst({
      where: {
        tenantId: fixture.tenantId,
        productId: fixture.componentProductId,
        locationId: fixture.storageLocationId
      }
    })
    expect(componentStock?.quantity).toBe(1)
  })

  it('resolveBomId returns the active recipe when the product also has inactive versions', async () => {
    fixture = await createMesFixture(app)
    const { bomId: inactiveBomId } = await createBomWithComponent(app, fixture)

    const deactivated = await app.inject({
      method: 'PUT',
      url: `/api/mes/bom/${inactiveBomId}`,
      headers: authHeader(fixture.token),
      payload: { isActive: false }
    })
    expect(deactivated.statusCode).toBe(200)

    const active = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '2.0', isActive: true }
    })
    expect(active.statusCode).toBe(200)
    const activeBomId = active.json().data.id as string

    await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${activeBomId}/items`,
      headers: authHeader(fixture.token),
      payload: { componentId: fixture.componentProductId, quantity: 2, unit: 'кг.' }
    })
    await seedComponentStock(fixture, 50)

    const created = await createDraftOrder(fixture)
    expect(created.statusCode).toBe(200)
    expect(created.json().data.bomId).toBe(activeBomId)
    expect(created.json().data.bomId).not.toBe(inactiveBomId)
  })

  it('keeps a work order pointing at version A after version B becomes active', async () => {
    fixture = await createMesFixture(app)
    const { bomId: versionAId } = await createBomWithComponent(app, fixture)
    await seedComponentStock(fixture, 50)

    const created = await createDraftOrder(fixture)
    expect(created.statusCode).toBe(200)
    const orderId = created.json().data.id as string
    expect(created.json().data.bomId).toBe(versionAId)

    const deactivated = await app.inject({
      method: 'PUT',
      url: `/api/mes/bom/${versionAId}`,
      headers: authHeader(fixture.token),
      payload: { isActive: false }
    })
    expect(deactivated.statusCode).toBe(200)

    const versionB = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '2.0', isActive: true }
    })
    expect(versionB.statusCode).toBe(200)
    expect(versionB.json().data.id).not.toBe(versionAId)

    const stored = await prisma.workOrder.findUnique({ where: { id: orderId } })
    expect(stored?.bomId).toBe(versionAId)
  })

  it('completes a work order for a product that already has one active 1.0 recipe after migration', async () => {
    fixture = await createMesFixture(app)
    const bom = await prisma.billOfMaterials.create({
      data: {
        tenantId: fixture.tenantId,
        productId: fixture.finishedProductId,
        version: '1.0',
        isActive: true,
        items: {
          create: [{ componentId: fixture.componentProductId, quantity: 2, unit: 'кг.' }]
        }
      }
    })
    await seedComponentStock(fixture, 20)

    const created = await createDraftOrder(fixture, 3)
    const orderId = created.json().data.id as string
    expect(created.json().data.bomId).toBe(bom.id)

    await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/release`,
      headers: authHeader(fixture.token)
    })
    await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/start`,
      headers: authHeader(fixture.token)
    })

    const completed = await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/complete`,
      headers: authHeader(fixture.token)
    })

    expect(completed.statusCode).toBe(200)
    expect(completed.json().data.status).toBe('COMPLETED')
    expect(completed.json().data.producedQty).toBe(3)

    const componentStock = await prisma.stockItem.findFirst({
      where: {
        tenantId: fixture.tenantId,
        productId: fixture.componentProductId,
        locationId: fixture.storageLocationId
      }
    })
    expect(componentStock?.quantity).toBe(14)

    const finishedStock = await prisma.stockItem.findFirst({
      where: {
        tenantId: fixture.tenantId,
        productId: fixture.finishedProductId,
        locationId: fixture.outputLocationId
      }
    })
    expect(finishedStock?.quantity).toBe(3)
  })

  it('rejects complete when the work order status is not IN_PROGRESS', async () => {
    fixture = await createMesFixture(app)
    await createBomWithComponent(app, fixture)
    await seedComponentStock(fixture, 50)

    const created = await createDraftOrder(fixture)
    const orderId = created.json().data.id as string

    const completed = await app.inject({
      method: 'POST',
      url: `/api/mes/orders/${orderId}/complete`,
      headers: authHeader(fixture.token)
    })

    expect(completed.statusCode).toBe(400)
    expect(completed.json().code).toBe('INVALID_STATUS')

    const stored = await prisma.workOrder.findUnique({ where: { id: orderId } })
    expect(stored?.status).toBe('DRAFT')
  })
})
