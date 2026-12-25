import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { uniqueSuffix } from './helpers/ids'

describe('Backup restore points and restore test', () => {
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

  async function createFixture() {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Backup restore ${suffix}`,
        slug: `backup-restore-${suffix}`,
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

    const policy = await prisma.backupPolicy.create({
      data: {
        tenantId: tenant.id,
        name: 'Restore policy',
        schedule: '0 2 * * *',
        isEncrypted: false,
        targetPath: await mkdtemp(join(tmpdir(), 'dflow-restore-points-'))
      }
    })

    return {
      tenantId: tenant.id,
      policy,
      adminToken: app.jwt.sign({
        id: admin.id,
        email: admin.email,
        role: admin.role,
        tenantId: tenant.id
      })
    }
  }

  it('excludes restore points whose backup file is gone', async () => {
    const fixture = await createFixture()
    const visible = await prisma.backupJob.create({
      data: {
        tenantId: fixture.tenantId,
        policyId: fixture.policy.id,
        status: 'COMPLETED',
        filePath: '/tmp/visible-backup.sql',
        sizeBytes: BigInt(10),
        checksum: 'keep-me',
        completedAt: new Date()
      }
    })
    await prisma.backupJob.create({
      data: {
        tenantId: fixture.tenantId,
        policyId: fixture.policy.id,
        status: 'COMPLETED',
        filePath: null,
        sizeBytes: BigInt(10),
        checksum: 'expired',
        completedAt: new Date(),
        note: 'Файлът е изтрит по изтекъл срок на 25.12.2026 г., 12:00:00.'
      }
    })
    await prisma.backupJob.create({
      data: {
        tenantId: fixture.tenantId,
        policyId: fixture.policy.id,
        status: 'VERIFIED',
        isVerified: true,
        filePath: null
      }
    })

    const response = await app.inject({
      method: 'GET',
      url: '/api/backup/restore/points',
      headers: authHeader(fixture.adminToken)
    })

    expect(response.statusCode).toBe(200)
    const ids = (response.json().data as Array<{ id: string }>).map((row) => row.id)
    expect(ids).toEqual([visible.id])
  })

  it('updates the original backup job after a restore test and does not create a new job', async () => {
    const fixture = await createFixture()
    const dumpPath = join(fixture.policy.targetPath!, 'restore-source.sql')
    await writeFile(
      dumpPath,
      [
        'CREATE TABLE restore_probe (id integer PRIMARY KEY);',
        'INSERT INTO restore_probe (id) VALUES (1);',
        ''
      ].join('\n')
    )

    const job = await prisma.backupJob.create({
      data: {
        tenantId: fixture.tenantId,
        policyId: fixture.policy.id,
        status: 'COMPLETED',
        filePath: dumpPath,
        sizeBytes: BigInt(100),
        checksum: 'restore-checksum',
        completedAt: new Date()
      }
    })

    const beforeCount = await prisma.backupJob.count({ where: { tenantId: fixture.tenantId } })
    const response = await app.inject({
      method: 'POST',
      url: '/api/backup/restore/test',
      headers: authHeader(fixture.adminToken),
      payload: { jobId: job.id }
    })

    expect(response.statusCode).toBe(200)
    expect(await prisma.backupJob.count({ where: { tenantId: fixture.tenantId } })).toBe(beforeCount)

    const updated = await prisma.backupJob.findUniqueOrThrow({ where: { id: job.id } })
    expect(updated.isVerified).toBe(true)
    expect(updated.note).toMatch(/Тест на възстановяване: успешно/)
    expect(updated.note).toMatch(/таблици/)
    expect(updated.filePath).toBe(dumpPath)
    expect(response.json().data.id).toBe(job.id)
  })
})
