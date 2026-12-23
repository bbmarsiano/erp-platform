import { unlink } from 'node:fs/promises'
import { prisma } from '../src/index'

const DEFAULT_RETENTION_DAYS = 30
const MS_PER_DAY = 24 * 60 * 60 * 1000

function isExpired(stamp: Date, retentionDays: number, now: Date): boolean {
  return now.getTime() - stamp.getTime() >= retentionDays * MS_PER_DAY
}

async function main() {
  const now = new Date()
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

  const remaining = await prisma.backupJob.count()
  console.log(`✅ Deleted ${deletedFiles} expired backup file(s)`)
  console.log(`✅ Kept ${remaining} backup job record(s)`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
