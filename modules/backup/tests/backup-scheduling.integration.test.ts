import { Scheduler } from '@dflow/core'
import { prisma } from '@dflow/db'
import { access, mkdtemp, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanupExpiredBackupFiles } from '../src/services/backup-retention.service'
import { startBackupForPolicy } from '../src/services/backup-run.service'
import * as backupRunner from '../src/services/backup-runner.service'
import {
  bindBackupScheduler,
  policyJobName,
  registerActivePolicyJobs,
  registerPolicyJob,
  runBackupPolicyJob
} from '../src/services/scheduler-jobs.service'
import { cleanupBackupTenant } from './helpers/cleanup'
import { ensureCompatiblePgDump } from './helpers/pg-dump'

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function createLogger() {
  return {
    info: () => undefined,
    warn: vi.fn(),
    error: () => undefined
  }
}

describe('Backup scheduling', () => {
  const createdTenantIds: string[] = []
  let scheduler: Scheduler

  beforeEach(() => {
    scheduler = new Scheduler(createLogger())
    bindBackupScheduler(scheduler)
    vi.spyOn(backupRunner, 'scheduleBackupJob').mockImplementation(() => undefined)
    vi.spyOn(backupRunner, 'getBackupAgentStatus').mockResolvedValue({
      connected: true,
      status: 'ready',
      message: 'Backup агентът е готов'
    })
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await scheduler.stop()
    while (createdTenantIds.length > 0) {
      const tenantId = createdTenantIds.pop()
      if (tenantId) {
        await cleanupBackupTenant(tenantId)
      }
    }
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  async function createPolicy(overrides: Partial<{
    name: string
    schedule: string
    isActive: boolean
    retentionDays: number
    targetPath: string | null
  }> = {}) {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Backup ${suffix}`,
        slug: `backup-sched-${suffix}`
      }
    })
    createdTenantIds.push(tenant.id)

    const policy = await prisma.backupPolicy.create({
      data: {
        tenantId: tenant.id,
        name: overrides.name ?? `Policy ${suffix}`,
        schedule: overrides.schedule ?? '0 2 * * *',
        retentionDays: overrides.retentionDays ?? 30,
        targetPath: overrides.targetPath ?? null,
        isActive: overrides.isActive ?? true
      }
    })

    return { tenant, policy }
  }

  it('registers a job for an active policy and removes it when the policy is deactivated', async () => {
    const { policy } = await createPolicy()
    await registerPolicyJob(policy)

    expect(scheduler.status().some((job) => job.name === policyJobName(policy.id))).toBe(true)

    const deactivated = await prisma.backupPolicy.update({
      where: { id: policy.id },
      data: { isActive: false }
    })
    await registerPolicyJob(deactivated)

    expect(scheduler.status().some((job) => job.name === policyJobName(policy.id))).toBe(false)
  })

  it('does nothing when the scheduled policy is missing or inactive', async () => {
    const { policy } = await createPolicy()
    await prisma.backupPolicy.update({
      where: { id: policy.id },
      data: { isActive: false }
    })

    await expect(runBackupPolicyJob(policy.id)).resolves.toEqual({
      skipped: true,
      reason: 'inactive-or-missing'
    })
    expect(await prisma.backupJob.count({ where: { policyId: policy.id } })).toBe(0)

    await prisma.backupPolicy.delete({ where: { id: policy.id } })
    await expect(runBackupPolicyJob(policy.id)).resolves.toEqual({
      skipped: true,
      reason: 'inactive-or-missing'
    })
    expect(await prisma.backupJob.count({ where: { policyId: policy.id } })).toBe(0)
  })

  it('skips a new run when a PENDING or RUNNING job already exists for the policy', async () => {
    const { tenant, policy } = await createPolicy()

    for (const status of ['PENDING', 'RUNNING'] as const) {
      await prisma.backupJob.deleteMany({ where: { policyId: policy.id } })
      const existing = await prisma.backupJob.create({
        data: {
          tenantId: tenant.id,
          policyId: policy.id,
          status
        }
      })

      const result = await startBackupForPolicy(policy)
      expect(result).toMatchObject({ skipped: true, reason: 'overlap' })
      expect(await prisma.backupJob.count({ where: { policyId: policy.id } })).toBe(1)
      expect((await prisma.backupJob.findMany({ where: { policyId: policy.id } }))[0]?.id).toBe(existing.id)
    }
  })

  it('does not treat a VERIFIED job as an in-progress backup', async () => {
    const { tenant, policy } = await createPolicy()
    await prisma.backupJob.create({
      data: {
        tenantId: tenant.id,
        policyId: policy.id,
        status: 'VERIFIED',
        isVerified: true
      }
    })

    const result = await startBackupForPolicy(policy)
    expect(result.skipped).toBe(false)
    expect(await prisma.backupJob.count({ where: { policyId: policy.id } })).toBe(2)
    expect(backupRunner.scheduleBackupJob).toHaveBeenCalledTimes(1)
  })

  it('keeps registering the remaining policies when one schedule is not a valid cron', async () => {
    const validA = await createPolicy({ name: 'Valid A', schedule: '0 2 * * *' })
    const invalid = await createPolicy({ name: 'Broken schedule', schedule: 'not a cron' })
    const validB = await createPolicy({ name: 'Valid B', schedule: '15 3 * * *' })
    const logger = createLogger()

    await expect(registerActivePolicyJobs(logger)).resolves.toBeUndefined()

    const names = scheduler.status().map((job) => job.name)
    expect(names).toContain(policyJobName(validA.policy.id))
    expect(names).toContain(policyJobName(validB.policy.id))
    expect(names).not.toContain(policyJobName(invalid.policy.id))
    expect(logger.warn).toHaveBeenCalled()
    expect(JSON.stringify(logger.warn.mock.calls)).toContain('Broken schedule')
  })

  it('deletes an expired backup file and keeps the BackupJob record', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dflow-backup-retention-'))
    const filePath = join(dir, 'expired-backup.sql.enc')
    await writeFile(filePath, 'encrypted-bytes')

    const { tenant, policy } = await createPolicy({ retentionDays: 1, targetPath: dir })
    const completedAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
    const job = await prisma.backupJob.create({
      data: {
        tenantId: tenant.id,
        policyId: policy.id,
        status: 'COMPLETED',
        completedAt,
        filePath,
        sizeBytes: BigInt(15),
        checksum: 'abc123',
        createdAt: completedAt
      }
    })

    const result = await cleanupExpiredBackupFiles()
    expect(result.deletedFiles).toBeGreaterThanOrEqual(1)
    await expect(access(filePath)).rejects.toMatchObject({ code: 'ENOENT' })
    const kept = await prisma.backupJob.findUnique({ where: { id: job.id } })
    expect(kept).not.toBeNull()
    expect(kept?.filePath).toBeNull()
    expect(kept?.sizeBytes).toBe(BigInt(15))
    expect(kept?.checksum).toBe('abc123')
    expect(kept?.completedAt?.toISOString()).toBe(completedAt.toISOString())
    expect(kept?.status).toBe('COMPLETED')
    expect(kept?.note).toMatch(/изтрит по изтекъл срок/)
  })

  it('creates the backup file with mode 600', async () => {
    vi.restoreAllMocks()
    const restorePgDumpPath = await ensureCompatiblePgDump()
    const originalKey = process.env.BACKUP_ENCRYPTION_KEY
    process.env.BACKUP_ENCRYPTION_KEY = 'a'.repeat(64)

    const dir = await mkdtemp(join(tmpdir(), 'dflow-backup-mode-'))
    const { policy } = await createPolicy({ targetPath: dir, isActive: true })
    await prisma.backupPolicy.update({
      where: { id: policy.id },
      data: { isEncrypted: true }
    })
    const fresh = await prisma.backupPolicy.findUniqueOrThrow({ where: { id: policy.id } })

    try {
      const started = await startBackupForPolicy(fresh)
      expect(started.skipped).toBe(false)
      if (started.skipped) {
        throw new Error('expected a backup job')
      }

      const deadline = Date.now() + 20_000
      let finished = await prisma.backupJob.findUniqueOrThrow({ where: { id: started.job.id } })
      while (finished.status === 'PENDING' || finished.status === 'RUNNING') {
        if (Date.now() > deadline) {
          throw new Error(`backup did not finish: ${finished.status} ${finished.errorMsg ?? ''}`)
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
        finished = await prisma.backupJob.findUniqueOrThrow({ where: { id: started.job.id } })
      }

      expect(finished.errorMsg).toBeNull()
      expect(finished.status).toBe('COMPLETED')
      expect(finished.filePath).toBeTruthy()
      const fileStat = await stat(finished.filePath!)
      expect(fileStat.mode & 0o777).toBe(0o600)
    } finally {
      restorePgDumpPath()
      if (originalKey === undefined) {
        delete process.env.BACKUP_ENCRYPTION_KEY
      } else {
        process.env.BACKUP_ENCRYPTION_KEY = originalKey
      }
    }
  })

  it('does not start a backup when the agent is not ready and records the reason', async () => {
    const { policy } = await createPolicy()
    vi.spyOn(backupRunner, 'getBackupAgentStatus').mockResolvedValue({
      connected: false,
      status: 'unavailable',
      message: 'pg_dump не е наличен на сървъра'
    })

    const result = await startBackupForPolicy(policy)
    expect(result.skipped).toBe(false)
    if (result.skipped) {
      throw new Error('expected a recorded job')
    }
    expect(result.job.status).toBe('FAILED')
    expect(result.job.errorMsg).toMatch(/pg_dump не е наличен/)
    expect(backupRunner.scheduleBackupJob).not.toHaveBeenCalled()
  })
})
