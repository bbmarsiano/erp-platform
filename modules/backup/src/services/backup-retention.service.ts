import { unlink } from 'node:fs/promises'
import { prisma } from '@dflow/db'

const DEFAULT_RETENTION_DAYS = 30
const MS_PER_DAY = 24 * 60 * 60 * 1000

export type BackupRetentionResult = {
  deletedFiles: number
  keptJobs: number
}

function isExpired(stamp: Date, retentionDays: number, now: Date): boolean {
  return now.getTime() - stamp.getTime() >= retentionDays * MS_PER_DAY
}

export async function cleanupExpiredBackupFiles(now = new Date()): Promise<BackupRetentionResult> {
  const jobs = await prisma.backupJob.findMany({
    where: { filePath: { not: null } },
    include: { policy: true }
  })

  let deletedFiles = 0
  for (const job of jobs) {
    if (!job.filePath) {
      continue
    }

    const retentionDays = job.policy?.retentionDays ?? DEFAULT_RETENTION_DAYS
    const stamp = job.completedAt ?? job.createdAt
    if (!isExpired(stamp, retentionDays, now)) {
      continue
    }

    try {
      await unlink(job.filePath)
      deletedFiles += 1
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
      if (code !== 'ENOENT') {
        throw error
      }
    }
  }

  return { deletedFiles, keptJobs: jobs.length }
}
