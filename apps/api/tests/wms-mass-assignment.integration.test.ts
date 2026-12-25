import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { cleanupTenant } from './helpers/cleanup'
import { uniqueSuffix } from './helpers/ids'

type TenantFixture = {
  tenantId: string
  adminToken: string
}

describe('WMS mass assignment', () => {
  let app: FastifyInstance
  const createdTenantIds: string[] = []

  beforeAll(async () => {
    app = await createTestApp()
  })

  afterEach(async () => {
    while (createdTenantIds.length > 0) {
      const tenantId = createdTenantIds.pop()
      if (tenantId) {
        await cleanupTenant(tenantId)
      }
    }
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  async function createFixture(): Promise<TenantFixture> {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `WMS mass ${suffix}`,
        slug: `wms-mass-${suffix}`,
        enabledModules: ['wms']
      }
    })
    createdTenantIds.push(tenant.id)

    const admin = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: `admin-${suffix}@test.local`,
        hashedPassword: await bcrypt.hash('test-password', 4),
        firstName: 'Admin',
        lastName: 'User',
        role: 'ADMIN',
        isActive: true
      }
    })

    return {
      tenantId: tenant.id,
      adminToken: app.jwt.sign({
        id: admin.id,
        email: admin.email,
        role: admin.role,
        tenantId: tenant.id
      })
    }
  }

  async function createWarehouse(token: string, code: string, name: string) {
    return app.inject({
      method: 'POST',
      url: '/api/wms/warehouses',
      headers: authHeader(token),
      payload: { code, name }
    })
  }

  it('updates a warehouse name from PUT without changing tenantId', async () => {
    const owner = await createFixture()
    const stranger = await createFixture()
    const created = await createWarehouse(owner.adminToken, 'WH-1', 'Основен склад')
    expect(created.statusCode).toBe(200)
    const warehouseId = created.json().data.id as string

    const response = await app.inject({
      method: 'PUT',
      url: `/api/wms/warehouses/${warehouseId}`,
      headers: authHeader(owner.adminToken),
      payload: {
        name: 'Преименуван склад',
        tenantId: stranger.tenantId
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().data).toEqual({ updated: true })
    const stored = await prisma.warehouse.findUniqueOrThrow({ where: { id: warehouseId } })
    expect(stored.name).toBe('Преименуван склад')
    expect(stored.tenantId).toBe(owner.tenantId)
  })

  it('updates a location name from PUT without moving it to another tenant warehouse', async () => {
    const owner = await createFixture()
    const stranger = await createFixture()
    const ownerWarehouse = await createWarehouse(owner.adminToken, 'WH-OWN', 'Склад на собственика')
    const strangerWarehouse = await createWarehouse(stranger.adminToken, 'WH-OTH', 'Чужд склад')
    const ownerWarehouseId = ownerWarehouse.json().data.id as string
    const strangerWarehouseId = strangerWarehouse.json().data.id as string

    const createdLocation = await app.inject({
      method: 'POST',
      url: `/api/wms/warehouses/${ownerWarehouseId}/locations`,
      headers: authHeader(owner.adminToken),
      payload: { code: 'A-01', name: 'Клетка A-01' }
    })
    expect(createdLocation.statusCode).toBe(200)
    const locationId = createdLocation.json().data.id as string

    const response = await app.inject({
      method: 'PUT',
      url: `/api/wms/locations/${locationId}`,
      headers: authHeader(owner.adminToken),
      payload: {
        name: 'Клетка A-01 обновена',
        warehouseId: strangerWarehouseId
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().data.name).toBe('Клетка A-01 обновена')
    const stored = await prisma.location.findUniqueOrThrow({ where: { id: locationId } })
    expect(stored.name).toBe('Клетка A-01 обновена')
    expect(stored.warehouseId).toBe(ownerWarehouseId)
  })

  it('returns 404 and changes nothing when updating a warehouse that belongs to another tenant', async () => {
    const owner = await createFixture()
    const stranger = await createFixture()
    const created = await createWarehouse(owner.adminToken, 'WH-KEEP', 'Склад за пазене')
    const warehouseId = created.json().data.id as string

    const response = await app.inject({
      method: 'PUT',
      url: `/api/wms/warehouses/${warehouseId}`,
      headers: authHeader(stranger.adminToken),
      payload: {
        name: 'Откраднато име',
        tenantId: stranger.tenantId
      }
    })

    expect(response.statusCode).toBe(404)
    const stored = await prisma.warehouse.findUniqueOrThrow({ where: { id: warehouseId } })
    expect(stored.name).toBe('Склад за пазене')
    expect(stored.tenantId).toBe(owner.tenantId)
  })
})
