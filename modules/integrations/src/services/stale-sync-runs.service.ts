import { prisma } from '@dflow/db'

const DEFAULT_STALE_RUNNING_MS = 30 * 60 * 1000
const STALE_ERROR_MSG =
  'Прекъснато пускане — синхронизацията остана в статус RUNNING по-дълго от допустимия праг и беше маркирана като неуспешна.'

export async function cleanupStaleIntegrationSyncRuns(
  olderThanMs = DEFAULT_STALE_RUNNING_MS,
  tenantId?: string
): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMs)
  const result = await prisma.integrationSyncRun.updateMany({
    where: {
      status: 'RUNNING',
      startedAt: { lt: cutoff },
      ...(tenantId ? { tenantId } : {})
    },
    data: {
      status: 'FAILED',
      error: STALE_ERROR_MSG,
      finishedAt: new Date()
    }
  })
  return result.count
}
