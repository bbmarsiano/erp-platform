import {
  authenticate,
  createSuccessResponse,
  requireRole,
  requireTenantModule
} from '@dflow/core'
import { prisma } from '@dflow/db'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { countProductsWithPendingInactiveRecipe } from '../services/pending-recipes.service'
import { connectionJobName, getIntegrationsScheduler } from '../services/scheduler-jobs.service'

const readGuards = [
  authenticate,
  requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  requireTenantModule('integrations')
]

const statusRoute: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get('/status', { preHandler: readGuards, schema: { tags: ['INTEGRATIONS'] } }, async (request) => {
    const connections = await prisma.integrationConnection.findMany({
      where: { tenantId: request.user.tenantId },
      orderBy: { createdAt: 'desc' }
    })
    const jobs = getIntegrationsScheduler().status()
    const jobsByName = new Map(jobs.map((job) => [job.name, job]))

    const items = []
    for (const connection of connections) {
      const lastRun = await prisma.integrationSyncRun.findFirst({
        where: { connectionId: connection.id, tenantId: request.user.tenantId },
        orderBy: { startedAt: 'desc' },
        select: { id: true, status: true, startedAt: true, finishedAt: true }
      })
      const job = jobsByName.get(connectionJobName(connection.id))
      items.push({
        connectionId: connection.id,
        provider: connection.provider,
        isActive: connection.isActive,
        lastSuccessAt: connection.lastSuccessAt,
        lastRunStatus: lastRun?.status ?? null,
        lastRunAt: lastRun?.startedAt ?? null,
        running: lastRun?.status === 'RUNNING' || (job?.running ?? false),
        nextRunAt: job?.nextRunAt ?? null
      })
    }

    return createSuccessResponse({
      connections: items,
      pendingInactiveRecipes: await countProductsWithPendingInactiveRecipe(request.user.tenantId)
    })
  })
}

export default statusRoute
