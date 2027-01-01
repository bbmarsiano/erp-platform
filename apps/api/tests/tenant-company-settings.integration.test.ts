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
  slug: string
  name: string
}

describe('Tenant company settings', () => {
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

  async function createFixture(role: 'ADMIN' | 'SUPER_ADMIN' = 'ADMIN'): Promise<TenantFixture> {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Company ${suffix}`,
        slug: `company-${suffix}`,
        eik: '123456789',
        enabledModules: ['wms', 'backup']
      }
    })
    createdTenantIds.push(tenant.id)

    const user = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: `${role.toLowerCase()}-${suffix}@test.local`,
        hashedPassword: await bcrypt.hash('test-password', 4),
        firstName: role,
        lastName: 'User',
        role,
        isActive: true
      }
    })

    return {
      tenantId: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      adminToken: app.jwt.sign({
        id: user.id,
        email: user.email,
        role: user.role,
        tenantId: tenant.id
      })
    }
  }

  it('lets ADMIN save allowed company fields for their own tenant', async () => {
    const fixture = await createFixture('ADMIN')
    const response = await app.inject({
      method: 'PUT',
      url: '/api/tenant',
      headers: authHeader(fixture.adminToken),
      payload: {
        name: 'Металконструкт ООД',
        mol: 'Иван Иванов',
        eik: '203456789',
        vatNumber: 'BG203456789',
        vatRegistered: true,
        address: 'ул. Индустриална 1',
        city: 'Пловдив',
        country: 'България',
        phone: '+359 32 000 000',
        email: 'office@example.com',
        bankName: 'ОББ',
        bankIban: 'BG80BNBG96611020345678',
        logoUrl: '/logo.png',
        posInvoiceStartNumber: 12
      }
    })

    expect(response.statusCode).toBe(200)
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: fixture.tenantId } })
    expect(tenant.name).toBe('Металконструкт ООД')
    expect(tenant.mol).toBe('Иван Иванов')
    expect(tenant.eik).toBe('203456789')
    expect(tenant.vatRegistered).toBe(true)
    expect(tenant.city).toBe('Пловдив')
    expect(tenant.bankIban).toBe('BG80BNBG96611020345678')
    expect(tenant.logoUrl).toBe('/logo.png')
    expect(tenant.posInvoiceStartNumber).toBe(12)
    expect(tenant.slug).toBe(fixture.slug)
  })

  it('blocks ADMIN from writing SUPER_ADMIN identity and license fields', async () => {
    const fixture = await createFixture('ADMIN')
    const response = await app.inject({
      method: 'PUT',
      url: '/api/tenant',
      headers: authHeader(fixture.adminToken),
      payload: {
        name: 'Опит за смяна',
        slug: 'hijacked-slug',
        enabledModules: ['wms', 'finance'],
        isActive: false
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({
      success: false,
      error: 'Само SUPER_ADMIN може да променя самоличността и лиценза на наемателя'
    })
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: fixture.tenantId } })
    expect(tenant.name).toBe(fixture.name)
    expect(tenant.slug).toBe(fixture.slug)
    expect(tenant.enabledModules).toEqual(['wms', 'backup'])
    expect(tenant.isActive).toBe(true)
  })

  it('does not let ADMIN change another tenant', async () => {
    const owner = await createFixture('ADMIN')
    const other = await createFixture('ADMIN')
    const otherBefore = await prisma.tenant.findUniqueOrThrow({ where: { id: other.tenantId } })

    const response = await app.inject({
      method: 'PUT',
      url: '/api/tenant',
      headers: authHeader(owner.adminToken),
      payload: {
        id: other.tenantId,
        tenantId: other.tenantId,
        name: 'Чужда фирма',
        eik: '999999999'
      }
    })

    expect(response.statusCode).toBe(403)
    const ownerAfter = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } })
    const otherAfter = await prisma.tenant.findUniqueOrThrow({ where: { id: other.tenantId } })
    expect(ownerAfter.name).not.toBe('Чужда фирма')
    expect(otherAfter.name).toBe(otherBefore.name)
    expect(otherAfter.eik).toBe(otherBefore.eik)
  })
})
