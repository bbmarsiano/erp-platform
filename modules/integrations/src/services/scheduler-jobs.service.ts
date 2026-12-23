import type { Scheduler } from '@dflow/core'
import { prisma } from '@dflow/db'
import type { IntegrationConnection } from '@prisma/client'
import { syncBarsyCatalogueConnection } from './catalogue-sync.service'
import { cleanupStaleIntegrationSyncRuns } from './stale-sync-runs.service'

export const STALE_SYNC_JOB_NAME = 'integrations:stale-sync-runs'
export const STALE_SYNC_CRON = '0 * * * *'

let scheduler: Scheduler | null = null

export function connectionJobName(connectionId: string): string {
  return `integrations:barsy:${connectionId}`
}

export function bindIntegrationsScheduler(next: Scheduler): void {
  scheduler = next
}

export function getIntegrationsScheduler(): Scheduler {
  if (!scheduler) {
    throw new Error('Планировчикът на интеграциите не е инициализиран.')
  }
  return scheduler
}

async function runConnectionJob(connectionId: string): Promise<unknown> {
  const connection = await prisma.integrationConnection.findUnique({
    where: { id: connectionId }
  })
  if (!connection || !connection.isActive || connection.provider !== 'barsy') {
    return { skipped: true, reason: 'inactive-or-missing' }
  }
  return syncBarsyCatalogueConnection(connection)
}

export async function registerConnectionJob(connection: IntegrationConnection): Promise<void> {
  const jobs = getIntegrationsScheduler()
  const name = connectionJobName(connection.id)

  if (!connection.isActive || connection.provider !== 'barsy') {
    await jobs.unregister(name)
    return
  }

  await jobs.replace({
    name,
    cron: connection.syncCron,
    handler: () => runConnectionJob(connection.id)
  })
}

export async function unregisterConnectionJob(connectionId: string): Promise<void> {
  await getIntegrationsScheduler().unregister(connectionJobName(connectionId))
}

export type IntegrationsSchedulerLogger = {
  warn: (...args: unknown[]) => void
}

export async function registerActiveConnectionJobs(
  logger: IntegrationsSchedulerLogger = console
): Promise<void> {
  const connections = await prisma.integrationConnection.findMany({
    where: { provider: 'barsy', isActive: true }
  })
  for (const connection of connections) {
    try {
      await registerConnectionJob(connection)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      logger.warn(
        {
          connectionId: connection.id,
          username: connection.username,
          syncCron: connection.syncCron,
          err: error
        },
        `Невалиден cron за интеграционна връзка „${connection.username}": ${message}`
      )
    }
  }
}

export async function registerStaleSyncCleanupJob(): Promise<void> {
  await getIntegrationsScheduler().replace({
    name: STALE_SYNC_JOB_NAME,
    cron: STALE_SYNC_CRON,
    handler: () => cleanupStaleIntegrationSyncRuns()
  })
}
