import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { cleanupTenant } from './helpers/cleanup'
import { uniqueSuffix } from './helpers/ids'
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

  it('creates a second inactive BOM for the same product and rejects a second active BOM with 409', async () => {
    fixture = await createMesFixture(app)
    await createBomWithComponent(app, fixture)

    const inactive = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '2.0', isActive: false }
    })

    expect(inactive.statusCode).toBe(200)
    expect(inactive.json().data.version).toBe('2.0')
    expect(inactive.json().data.isActive).toBe(false)

    const secondActive = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '3.0' }
    })

    expect(secondActive.statusCode).toBe(409)
    expect(secondActive.json().success).toBe(false)
    expect(secondActive.json().error).toMatch(/активна рецепта/)

    const rows = await prisma.billOfMaterials.findMany({
      where: { tenantId: fixture.tenantId, productId: fixture.finishedProductId },
      orderBy: { version: 'asc' }
    })
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.version)).toEqual(['1.0', '2.0'])
    expect(rows.filter((row) => row.isActive)).toHaveLength(1)
  })

  it('rejects two BOM versions of the same product that share the same version string', async () => {
    fixture = await createMesFixture(app)
    await prisma.billOfMaterials.create({
      data: {
        tenantId: fixture.tenantId,
        productId: fixture.finishedProductId,
        version: '1.0',
        isActive: true
      }
    })

    await expect(
      prisma.billOfMaterials.create({
        data: {
          tenantId: fixture.tenantId,
          productId: fixture.finishedProductId,
          version: '1.0',
          isActive: false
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

  it('lists every BOM version with component count and marks the active one', async () => {
    fixture = await createMesFixture(app)
    const { bomId } = await createBomWithComponent(app, fixture, 4)

    const inactive = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '2.0', isActive: false }
    })
    expect(inactive.statusCode).toBe(200)

    const versions = await app.inject({
      method: 'GET',
      url: `/api/mes/bom/${fixture.finishedProductId}/versions`,
      headers: authHeader(fixture.token)
    })

    expect(versions.statusCode).toBe(200)
    const rows = versions.json().data as Array<{
      id: string
      version: string
      isActive: boolean
      componentCount: number
    }>
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.version).sort()).toEqual(['1.0', '2.0'])
    const active = rows.find((row) => row.isActive)
    const draft = rows.find((row) => !row.isActive)
    expect(active?.id).toBe(bomId)
    expect(active?.componentCount).toBe(1)
    expect(draft?.version).toBe('2.0')
    expect(draft?.componentCount).toBe(0)
  })

  it('clones a BOM into an inactive version and copies its components', async () => {
    fixture = await createMesFixture(app)
    const { bomId } = await createBomWithComponent(app, fixture, 5)

    const cloned = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${bomId}/clone`,
      headers: authHeader(fixture.token),
      payload: { version: '2.0' }
    })

    expect(cloned.statusCode).toBe(200)
    expect(cloned.json().data.isActive).toBe(false)
    expect(cloned.json().data.version).toBe('2.0')
    expect(cloned.json().data.id).not.toBe(bomId)

    const clonedItems = await prisma.bomItem.findMany({ where: { bomId: cloned.json().data.id } })
    expect(clonedItems).toHaveLength(1)
    expect(clonedItems[0]?.componentId).toBe(fixture.componentProductId)
    expect(clonedItems[0]?.quantity).toBe(5)

    const sourceItems = await prisma.bomItem.findMany({ where: { bomId } })
    expect(sourceItems).toHaveLength(1)
  })

  it('activates a version by deactivating the current active recipe in one transaction', async () => {
    fixture = await createMesFixture(app)
    const { bomId: versionAId } = await createBomWithComponent(app, fixture)

    const cloned = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${versionAId}/clone`,
      headers: authHeader(fixture.token),
      payload: { version: '2.0' }
    })
    expect(cloned.statusCode).toBe(200)
    const versionBId = cloned.json().data.id as string

    const activated = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${versionBId}/activate`,
      headers: authHeader(fixture.token)
    })
    expect(activated.statusCode).toBe(200)
    expect(activated.json().data.id).toBe(versionBId)
    expect(activated.json().data.isActive).toBe(true)

    const rows = await prisma.billOfMaterials.findMany({
      where: { tenantId: fixture.tenantId, productId: fixture.finishedProductId }
    })
    expect(rows.find((row) => row.id === versionAId)?.isActive).toBe(false)
    expect(rows.find((row) => row.id === versionBId)?.isActive).toBe(true)
    expect(rows.filter((row) => row.isActive)).toHaveLength(1)
  })

  it('keeps a single active BOM when activate is called twice in a row', async () => {
    fixture = await createMesFixture(app)
    const { bomId: versionAId } = await createBomWithComponent(app, fixture)

    const cloned = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${versionAId}/clone`,
      headers: authHeader(fixture.token),
      payload: { version: '2.0' }
    })
    const versionBId = cloned.json().data.id as string

    const first = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${versionBId}/activate`,
      headers: authHeader(fixture.token)
    })
    const second = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${versionBId}/activate`,
      headers: authHeader(fixture.token)
    })

    expect(first.statusCode).toBe(200)
    expect(second.statusCode).toBe(200)

    const active = await prisma.billOfMaterials.findMany({
      where: { tenantId: fixture.tenantId, productId: fixture.finishedProductId, isActive: true }
    })
    expect(active).toHaveLength(1)
    expect(active[0]?.id).toBe(versionBId)
  })

  it('returns 409 when creating a BOM with a duplicate version string', async () => {
    fixture = await createMesFixture(app)
    await createBomWithComponent(app, fixture)

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId, version: '1.0', isActive: false }
    })

    expect(duplicate.statusCode).toBe(409)
    expect(duplicate.json().success).toBe(false)
    expect(duplicate.json().error).toMatch(/версия/)
  })

  it('returns 400 when POST /api/mes/bom is missing version', async () => {
    fixture = await createMesFixture(app)

    const created = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(fixture.token),
      payload: { productId: fixture.finishedProductId }
    })

    expect(created.statusCode).toBe(400)
    expect(created.json().success).toBe(false)
    expect(created.json().error).toMatch(/version/)
  })

  it('forbids OPERATOR from creating or activating a recipe', async () => {
    fixture = await createMesFixture(app)
    const { bomId } = await createBomWithComponent(app, fixture)
    const cloned = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${bomId}/clone`,
      headers: authHeader(fixture.token),
      payload: { version: '2.0' }
    })
    const versionBId = cloned.json().data.id as string

    const operator = await prisma.user.create({
      data: {
        tenantId: fixture.tenantId,
        email: `operator-${uniqueSuffix()}@test.local`,
        hashedPassword: await bcrypt.hash('test-password', 4),
        firstName: 'Op',
        lastName: 'Erator',
        role: 'OPERATOR',
        isActive: true
      }
    })
    const operatorToken = app.jwt.sign({
      id: operator.id,
      email: operator.email,
      role: operator.role,
      tenantId: fixture.tenantId
    })

    const created = await app.inject({
      method: 'POST',
      url: '/api/mes/bom',
      headers: authHeader(operatorToken),
      payload: { productId: fixture.finishedProductId, version: '3.0', isActive: false }
    })
    expect(created.statusCode).toBe(403)

    const activated = await app.inject({
      method: 'POST',
      url: `/api/mes/bom/${versionBId}/activate`,
      headers: authHeader(operatorToken)
    })
    expect(activated.statusCode).toBe(403)
  })

  it('rejects MES API access when the tenant does not have the MES module enabled', async () => {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `No MES ${suffix}`,
        slug: `no-mes-${suffix}`,
        enabledModules: ['wms', 'scm', 'pos', 'backup']
      }
    })
    fixture = {
      tenantId: tenant.id,
      userId: '',
      token: '',
      warehouseId: '',
      storageLocationId: '',
      outputLocationId: '',
      finishedProductId: '',
      componentProductId: ''
    }

    const user = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: `nomes-${suffix}@test.local`,
        hashedPassword: await bcrypt.hash('test-password', 4),
        firstName: 'No',
        lastName: 'Mes',
        role: 'ADMIN',
        isActive: true
      }
    })
    const token = app.jwt.sign({
      id: user.id,
      email: user.email,
      role: user.role,
      tenantId: tenant.id
    })

    const response = await app.inject({
      method: 'GET',
      url: '/api/mes/bom',
      headers: authHeader(token)
    })

    expect(response.statusCode).toBe(403)
    expect(response.json().code).toBe('MODULE_DISABLED')
  })
})
