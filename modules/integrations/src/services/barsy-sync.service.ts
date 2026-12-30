import { prisma } from '@dflow/db'
import type { IntegrationConnection, IntegrationSyncRun, Prisma } from '@prisma/client'
import type { CatalogueSyncDeps, CatalogueSyncSkipped } from '../types/catalogue-sync.types'
import type { StockMirrorDeps } from '../types/stock-mirror.types'
import {
  beginBarsyCatalogueSyncRun,
  executeBarsyCatalogueSyncRun,
  isCatalogueSyncSkipped,
  type CatalogueSyncLogger
} from './catalogue-sync.service'
import { mirrorBarsyStock } from './stock-mirror.service'

function catalogueChanges(run: IntegrationSyncRun): unknown[] {
  return Array.isArray(run.changes) ? [...run.changes] : []
}

async function failRunningBarsySyncRun(runId: string, error: unknown): Promise<void> {
  const current = await prisma.integrationSyncRun.findUnique({
    where: { id: runId },
    select: { status: true }
  })
  if (current?.status !== 'RUNNING') {
    return
  }
  const raw = error instanceof Error ? error.message : String(error)
  await prisma.integrationSyncRun.update({
    where: { id: runId },
    data: {
      status: 'FAILED',
      finishedAt: new Date(),
      error: raw
    }
  })
}

export type BarsySyncDeps = CatalogueSyncDeps & StockMirrorDeps

export async function executeBarsySyncRun(
  connection: IntegrationConnection,
  run: IntegrationSyncRun,
  deps: BarsySyncDeps = {}
): Promise<IntegrationSyncRun> {
  const catalogueRun = await executeBarsyCatalogueSyncRun(connection, run, deps, { finalize: false })
  const stock = await mirrorBarsyStock(connection, deps)
  const catalogueFailed = catalogueRun.status === 'FAILED'
  const stockFailed = stock.error !== null
  const status = catalogueFailed || stockFailed ? 'FAILED' : 'SUCCESS'
  const error = catalogueFailed ? catalogueRun.error : stock.error

  return prisma.integrationSyncRun.update({
    where: { id: run.id },
    data: {
      status,
      finishedAt: new Date(),
      productsCreated: catalogueRun.productsCreated,
      productsUpdated: catalogueRun.productsUpdated,
      recipesCreated: catalogueRun.recipesCreated,
      recipeVersionsCreated: catalogueRun.recipeVersionsCreated,
      skippedCount: catalogueRun.skippedCount,
      error,
      changes: [...catalogueChanges(catalogueRun), ...stock.changes] as Prisma.InputJsonValue
    }
  })
}

export function executeBarsySyncRunInBackground(
  connection: IntegrationConnection,
  run: IntegrationSyncRun,
  logger: CatalogueSyncLogger = console,
  deps: BarsySyncDeps = {}
): void {
  void executeBarsySyncRun(connection, run, deps).catch(async (error) => {
    logger.error(
      { err: error, connectionId: connection.id, runId: run.id },
      'Фоновата синхронизация с Barsy завърши с необработена грешка'
    )
    try {
      await failRunningBarsySyncRun(run.id, error)
    } catch (persistError) {
      logger.error(
        { err: persistError, connectionId: connection.id, runId: run.id },
        'Неуспешен запис на FAILED след грешка във фоновата синхронизация'
      )
    }
  })
}

export async function syncBarsyConnection(
  connection: IntegrationConnection,
  deps: BarsySyncDeps = {}
): Promise<IntegrationSyncRun | CatalogueSyncSkipped> {
  const started = await beginBarsyCatalogueSyncRun(connection)
  if (started.alreadyRunning) {
    return { skipped: true, runningRunId: started.runId }
  }
  return executeBarsySyncRun(connection, started.run, deps)
}

export { isCatalogueSyncSkipped }
