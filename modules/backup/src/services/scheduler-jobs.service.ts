import type { Scheduler } from '@dflow/core'
import { prisma } from '@dflow/db'
import type { BackupPolicy } from '@prisma/client'
import { cleanupExpiredBackupFiles } from './backup-retention.service'
import { startBackupForPolicy } from './backup-run.service'
import { cleanupStaleBackupJobs } from './stale-jobs.service'

export const STALE_BACKUP_JOB_NAME = 'backup:stale-jobs'
export const STALE_BACKUP_CRON = '0 * * * *'
export const BACKUP_RETENTION_JOB_NAME = 'backup:retention'
export const BACKUP_RETENTION_CRON = '0 3 * * *'

export type BackupSchedulerLogger = {
  warn: (...args: unknown[]) => void
}

let scheduler: Scheduler | null = null

export function policyJobName(policyId: string): string {
  return `backup:policy:${policyId}`
}

export function bindBackupScheduler(next: Scheduler): void {
  scheduler = next
}

export function getBackupScheduler(): Scheduler {
  if (!scheduler) {
    throw new Error('Планировчикът на архивирането не е инициализиран.')
  }
  return scheduler
}

export async function runBackupPolicyJob(policyId: string): Promise<unknown> {
  const policy = await prisma.backupPolicy.findUnique({
    where: { id: policyId }
  })
  if (!policy || !policy.isActive) {
    return { skipped: true, reason: 'inactive-or-missing' }
  }
  return startBackupForPolicy(policy)
}

export async function registerPolicyJob(policy: BackupPolicy): Promise<void> {
  const jobs = getBackupScheduler()
  const name = policyJobName(policy.id)

  if (!policy.isActive) {
    await jobs.unregister(name)
    return
  }

  await jobs.replace({
    name,
    cron: policy.schedule,
    handler: () => runBackupPolicyJob(policy.id)
  })
}

export async function unregisterPolicyJob(policyId: string): Promise<void> {
  await getBackupScheduler().unregister(policyJobName(policyId))
}

export async function registerActivePolicyJobs(
  logger: BackupSchedulerLogger = console
): Promise<void> {
  const policies = await prisma.backupPolicy.findMany({
    where: { isActive: true }
  })

  for (const policy of policies) {
    try {
      await registerPolicyJob(policy)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      logger.warn(
        { policyId: policy.id, policyName: policy.name, schedule: policy.schedule, err: error },
        `Невалиден cron за политика „${policy.name}": ${message}`
      )
    }
  }
}

export async function registerStaleBackupCleanupJob(): Promise<void> {
  await getBackupScheduler().replace({
    name: STALE_BACKUP_JOB_NAME,
    cron: STALE_BACKUP_CRON,
    handler: () => cleanupStaleBackupJobs()
  })
}

export async function registerBackupRetentionJob(): Promise<void> {
  await getBackupScheduler().replace({
    name: BACKUP_RETENTION_JOB_NAME,
    cron: BACKUP_RETENTION_CRON,
    handler: () => cleanupExpiredBackupFiles()
  })
}
