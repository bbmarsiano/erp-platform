import {
  authenticate,
  createErrorResponse,
  createSuccessResponse,
  requireRole,
  requireTenantModule
} from '@dflow/core'
import { prisma } from '@dflow/db'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'

const readGuards = [
  authenticate,
  requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  requireTenantModule('integrations')
]

function readPage(value: unknown, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

const runsRoute: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get('/runs', { preHandler: readGuards, schema: { tags: ['INTEGRATIONS'] } }, async (request) => {
    const query = request.query as { page?: string; limit?: string }
    const page = readPage(query.page, 1)
    const limit = Math.min(readPage(query.limit, 20), 100)
    const where = { tenantId: request.user.tenantId }

    const [total, runs] = await Promise.all([
      prisma.integrationSyncRun.count({ where }),
      prisma.integrationSyncRun.findMany({
        where,
        orderBy: { startedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          connectionId: true,
          tenantId: true,
          kind: true,
          status: true,
          startedAt: true,
          finishedAt: true,
          productsCreated: true,
          productsUpdated: true,
          recipesCreated: true,
          recipeVersionsCreated: true,
          skippedCount: true,
          error: true
        }
      })
    ])

    return {
      success: true,
      data: runs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    }
  })

  fastify.get('/runs/:id', { preHandler: readGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const run = await prisma.integrationSyncRun.findFirst({
      where: { id: params.id, tenantId: request.user.tenantId }
    })
    if (!run) {
      return reply.status(404).send(createErrorResponse('Пускането не е намерено.', 'RUN_NOT_FOUND', 404))
    }
    return createSuccessResponse(run)
  })
}

export default runsRoute
