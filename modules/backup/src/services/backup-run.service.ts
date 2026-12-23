import { prisma } from '@dflow/db'
import type { BackupJob, BackupPolicy } from '@prisma/client'
import * as backupRunner from './backup-runner.service'

export const BACKUP_IN_PROGRESS_STATUSES = ['PENDING', 'RUNNING'] as const

export type StartBackupResult =
  | { skipped: true; reason: 'overlap'; job: BackupJob }
  | { skipped: false; job: BackupJob }

export async function findInProgressBackupJob(policyId: string): Promise<BackupJob | null> {
  return prisma.backupJob.findFirst({
    where: {
      policyId,
      status: { in: [...BACKUP_IN_PROGRESS_STATUSES] }
    },
    orderBy: { createdAt: 'desc' }
  })
}

export async function startBackupForPolicy(policy: BackupPolicy): Promise<StartBackupResult> {
  const inProgress = await findInProgressBackupJob(policy.id)
  if (inProgress) {
    return { skipped: true, reason: 'overlap', job: inProgress }
  }

  const agent = await backupRunner.getBackupAgentStatus()
  if (!agent.connected || agent.status !== 'ready') {
    const failed = await prisma.backupJob.create({
      data: {
        tenantId: policy.tenantId,
        policyId: policy.id,
        status: 'FAILED',
        startedAt: new Date(),
        completedAt: new Date(),
        errorMsg: agent.message || 'Backup агентът не е готов и архивирането не беше стартирано.'
      }
    })
    return { skipped: false, job: failed }
  }

  const startedAt = new Date()
  const job = await prisma.backupJob.create({
    data: {
      tenantId: policy.tenantId,
      policyId: policy.id,
      status: 'PENDING',
      startedAt
    }
  })
  backupRunner.scheduleBackupJob(job.id, policy.targetPath)
  return { skipped: false, job }
}
