import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { uniqueSuffix } from './ids'

export type MesFixture = {
  tenantId: string
  userId: string
  token: string
  warehouseId: string
  storageLocationId: string
  outputLocationId: string
  finishedProductId: string
  componentProductId: string
}

export async function createMesFixture(app: FastifyInstance): Promise<MesFixture> {
  const suffix = uniqueSuffix()
  const tenant = await prisma.tenant.create({
    data: {
      name: `Test Tenant ${suffix}`,
      slug: `test-tenant-${suffix}`,
      enabledModules: ['wms', 'scm', 'mes', 'pos', 'backup']
    }
  })

  const user = await prisma.user.create({
    data: {
      tenantId: tenant.id,
      email: `mes-${suffix}@test.local`,
      hashedPassword: await bcrypt.hash('test-password', 4),
      firstName: 'Test',
      lastName: 'User',
      role: 'ADMIN',
      isActive: true
    }
  })

  const warehouse = await prisma.warehouse.create({
    data: {
      tenantId: tenant.id,
      code: `WH-${suffix}`,
      name: 'Test Warehouse'
    }
  })

  const storage = await prisma.location.create({
    data: {
      warehouseId: warehouse.id,
      code: `ST-${suffix}`,
      name: 'Storage',
      locationType: 'STORAGE'
    }
  })

  const output = await prisma.location.create({
    data: {
      warehouseId: warehouse.id,
      code: `FG-${suffix}`,
      name: 'Finished goods',
      locationType: 'PRODUCTION'
    }
  })

  const finished = await prisma.product.create({
    data: {
      tenantId: tenant.id,
      code: `FG-${suffix}`,
      name: 'Finished product',
      unit: 'бр.',
      category: 'Готова продукция'
    }
  })

  const component = await prisma.product.create({
    data: {
      tenantId: tenant.id,
      code: `RM-${suffix}`,
      name: 'Raw material',
      unit: 'кг.',
      category: 'Суровини'
    }
  })

  const token = app.jwt.sign({
    id: user.id,
    email: user.email,
    role: user.role,
    tenantId: tenant.id
  })

  return {
    tenantId: tenant.id,
    userId: user.id,
    token,
    warehouseId: warehouse.id,
    storageLocationId: storage.id,
    outputLocationId: output.id,
    finishedProductId: finished.id,
    componentProductId: component.id
  }
}

export async function createBomWithComponent(
  app: FastifyInstance,
  fixture: MesFixture,
  quantity = 2
): Promise<{ bomId: string }> {
  const created = await app.inject({
    method: 'POST',
    url: '/api/mes/bom',
    headers: { authorization: `Bearer ${fixture.token}` },
    payload: { productId: fixture.finishedProductId, version: '1.0' }
  })

  if (created.statusCode !== 200) {
    throw new Error(`BOM create failed: ${created.statusCode} ${created.body}`)
  }

  const bomId = created.json().data.id as string

  const item = await app.inject({
    method: 'POST',
    url: `/api/mes/bom/${bomId}/items`,
    headers: { authorization: `Bearer ${fixture.token}` },
    payload: {
      componentId: fixture.componentProductId,
      quantity,
      unit: 'кг.'
    }
  })

  if (item.statusCode !== 200) {
    throw new Error(`BOM item create failed: ${item.statusCode} ${item.body}`)
  }

  return { bomId }
}

export async function seedComponentStock(fixture: MesFixture, quantity: number): Promise<void> {
  await prisma.stockItem.create({
    data: {
      tenantId: fixture.tenantId,
      productId: fixture.componentProductId,
      locationId: fixture.storageLocationId,
      quantity,
      lotNumber: null
    }
  })
}
