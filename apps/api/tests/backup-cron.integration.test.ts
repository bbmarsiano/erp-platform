import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { uniqueSuffix } from './helpers/ids'

const ENCRYPTION_KEY = 'd'.repeat(64)

describe('Backup and integrations cron validation', () => {
  let app: FastifyInstance
  const createdTenantIds: string[] = []
  const originalKey = process.env.INTEGRATION_ENCRYPTION_KEY

  beforeAll(async () => {
    process.env.INTEGRATION_ENCRYPTION_KEY = ENCRYPTION_KEY
    app = await createTestApp()
  })

  afterEach(async () => {
    while (createdTenantIds.length > 0) {
      const tenantId = createdTenantIds.pop()
      if (!tenantId) {
        continue
      }
      const policies = await prisma.backupPolicy.findMany({
        where: { tenantId },
        select: { id: true }
      })
      for (const policy of policies) {
        await app.scheduler.unregister(`backup:policy:${policy.id}`)
      }
      const connections = await prisma.integrationConnection.findMany({
        where: { tenantId },
        select: { id: true }
      })
      for (const connection of connections) {
        await app.scheduler.unregister(`integrations:barsy:${connection.id}`)
      }
      await prisma.backupJob.deleteMany({ where: { tenantId } })
      await prisma.backupPolicy.deleteMany({ where: { tenantId } })
      await prisma.integrationSyncRun.deleteMany({ where: { tenantId } })
      await prisma.integrationConnection.deleteMany({ where: { tenantId } })
      await prisma.user.deleteMany({ where: { tenantId } })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
    }
  })

  afterAll(async () => {
    if (originalKey === undefined) {
      delete process.env.INTEGRATION_ENCRYPTION_KEY
    } else {
      process.env.INTEGRATION_ENCRYPTION_KEY = originalKey
    }
    await app.close()
    await prisma.$disconnect()
  })

  async function createFixture() {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Backup cron ${suffix}`,
        slug: `backup-cron-${suffix}`,
        enabledModules: ['backup', 'integrations']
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

  it('rejects an invalid backup policy cron with 400 before saving', async () => {
    const fixture = await createFixture()
    const created = await app.inject({
      method: 'POST',
      url: '/api/backup/policies',
      headers: authHeader(fixture.adminToken),
      payload: {
        name: 'Нощен архив',
        schedule: 'not a cron'
      }
    })

    expect(created.statusCode).toBe(400)
    expect(created.json().error).toMatch(/cron/i)
    expect(await prisma.backupPolicy.count({ where: { tenantId: fixture.tenantId } })).toBe(0)

    const valid = await app.inject({
      method: 'POST',
      url: '/api/backup/policies',
      headers: authHeader(fixture.adminToken),
      payload: {
        name: 'Нощен архив',
        schedule: '0 2 * * *'
      }
    })
    expect(valid.statusCode).toBe(200)
    const policyId = valid.json().data.id as string

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/backup/policies/${policyId}`,
      headers: authHeader(fixture.adminToken),
      payload: { schedule: 'every night' }
    })
    expect(updated.statusCode).toBe(400)
    expect(updated.json().error).toMatch(/cron/i)
    const stored = await prisma.backupPolicy.findUniqueOrThrow({ where: { id: policyId } })
    expect(stored.schedule).toBe('0 2 * * *')
  })

  it('rejects an invalid integration sync cron with 400 before saving', async () => {
    const fixture = await createFixture()
    const created = await app.inject({
      method: 'POST',
      url: '/api/integrations/connections',
      headers: authHeader(fixture.adminToken),
      payload: {
        baseUrl: 'https://demo.barsy.bg',
        externalId: 'bid-1',
        username: 'sync-user',
        password: 'barsy-route-password',
        syncCron: 'not a cron'
      }
    })

    expect(created.statusCode).toBe(400)
    expect(created.json().error).toMatch(/cron/i)
    expect(await prisma.integrationConnection.count({ where: { tenantId: fixture.tenantId } })).toBe(0)

    const valid = await app.inject({
      method: 'POST',
      url: '/api/integrations/connections',
      headers: authHeader(fixture.adminToken),
      payload: {
        baseUrl: 'https://demo.barsy.bg',
        externalId: 'bid-1',
        username: 'sync-user',
        password: 'barsy-route-password',
        syncCron: '*/15 * * * *'
      }
    })
    expect(valid.statusCode).toBe(200)
    const connectionId = valid.json().data.id as string

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/integrations/connections/${connectionId}`,
      headers: authHeader(fixture.adminToken),
      payload: { syncCron: 'every 15 minutes' }
    })
    expect(updated.statusCode).toBe(400)
    expect(updated.json().error).toMatch(/cron/i)
    const stored = await prisma.integrationConnection.findUniqueOrThrow({ where: { id: connectionId } })
    expect(stored.syncCron).toBe('*/15 * * * *')
  })
})
