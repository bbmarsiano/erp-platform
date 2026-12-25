import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { uniqueSuffix } from './helpers/ids'

type TenantFixture = {
  tenantId: string
  adminToken: string
}

describe('Backup policy edit', () => {
  let app: FastifyInstance
  const createdTenantIds: string[] = []

  beforeAll(async () => {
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
      await prisma.backupJob.deleteMany({ where: { tenantId } })
      await prisma.backupPolicy.deleteMany({ where: { tenantId } })
      await prisma.user.deleteMany({ where: { tenantId } })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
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
        name: `Backup edit ${suffix}`,
        slug: `backup-edit-${suffix}`,
        enabledModules: ['backup']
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

  async function createPolicy(token: string, schedule = '0 2 * * *') {
    return app.inject({
      method: 'POST',
      url: '/api/backup/policies',
      headers: authHeader(token),
      payload: {
        name: 'Нощен архив',
        schedule
      }
    })
  }

  function policyJob(policyId: string) {
    return app.scheduler.status().find((job) => job.name === `backup:policy:${policyId}`)
  }

  it('reregisters the scheduler job when the cron expression changes', async () => {
    const fixture = await createFixture()
    const created = await createPolicy(fixture.adminToken)
    expect(created.statusCode).toBe(200)
    const policyId = created.json().data.id as string
    expect(policyJob(policyId)?.cron).toBe('0 2 * * *')

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/backup/policies/${policyId}`,
      headers: authHeader(fixture.adminToken),
      payload: { schedule: '0 4 * * *' }
    })

    expect(updated.statusCode).toBe(200)
    expect(updated.json().data.schedule).toBe('0 4 * * *')
    expect(policyJob(policyId)?.cron).toBe('0 4 * * *')
    expect(app.scheduler.status().some((job) => job.name === 'backup:stale-jobs')).toBe(true)
    expect(app.scheduler.status().some((job) => job.name === 'backup:retention')).toBe(true)
  })

  it('unregisters the job when a policy is disabled and registers it again when enabled', async () => {
    const fixture = await createFixture()
    const created = await createPolicy(fixture.adminToken)
    const policyId = created.json().data.id as string
    expect(policyJob(policyId)).toBeDefined()

    const disabled = await app.inject({
      method: 'PUT',
      url: `/api/backup/policies/${policyId}`,
      headers: authHeader(fixture.adminToken),
      payload: { isActive: false }
    })
    expect(disabled.statusCode).toBe(200)
    expect(disabled.json().data.isActive).toBe(false)
    expect(policyJob(policyId)).toBeUndefined()

    const enabled = await app.inject({
      method: 'PUT',
      url: `/api/backup/policies/${policyId}`,
      headers: authHeader(fixture.adminToken),
      payload: { isActive: true }
    })
    expect(enabled.statusCode).toBe(200)
    expect(enabled.json().data.isActive).toBe(true)
    expect(policyJob(policyId)?.cron).toBe('0 2 * * *')
  })

  it('returns 400 BACKUP_SCHEDULE_INVALID for an invalid cron and does not change the record', async () => {
    const fixture = await createFixture()
    const created = await createPolicy(fixture.adminToken)
    const policyId = created.json().data.id as string

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/backup/policies/${policyId}`,
      headers: authHeader(fixture.adminToken),
      payload: { schedule: 'every night', name: 'Променено име' }
    })

    expect(updated.statusCode).toBe(400)
    expect(updated.json().code).toBe('BACKUP_SCHEDULE_INVALID')
    const stored = await prisma.backupPolicy.findUniqueOrThrow({ where: { id: policyId } })
    expect(stored.schedule).toBe('0 2 * * *')
    expect(stored.name).toBe('Нощен архив')
    expect(policyJob(policyId)?.cron).toBe('0 2 * * *')
  })

  it('returns 404 when updating a policy that belongs to another tenant', async () => {
    const owner = await createFixture()
    const stranger = await createFixture()
    const created = await createPolicy(owner.adminToken)
    const policyId = created.json().data.id as string

    const response = await app.inject({
      method: 'PUT',
      url: `/api/backup/policies/${policyId}`,
      headers: authHeader(stranger.adminToken),
      payload: { schedule: '0 5 * * *', isActive: false }
    })

    expect(response.statusCode).toBe(404)
    const stored = await prisma.backupPolicy.findUniqueOrThrow({ where: { id: policyId } })
    expect(stored.schedule).toBe('0 2 * * *')
    expect(stored.isActive).toBe(true)
    expect(stored.tenantId).toBe(owner.tenantId)
    expect(policyJob(policyId)?.cron).toBe('0 2 * * *')
  })
})
