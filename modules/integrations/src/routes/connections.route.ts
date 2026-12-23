import {
  authenticate,
  createErrorResponse,
  createSuccessResponse,
  requireRole,
  requireTenantModule,
  validateCronExpression
} from '@dflow/core'
import { prisma } from '@dflow/db'
import type { IntegrationSyncRun } from '@prisma/client'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { createBarsyClient } from '../clients/barsy-client.factory'
import { BarsyPermissionError } from '../errors/barsy.errors'
import { isCatalogueSyncSkipped } from '../services/catalogue-sync.service'
import type { CatalogueSyncSkipped } from '../types/catalogue-sync.types'
import { decryptSecret, encryptSecret } from '../services/secret-encryption.service'
import {
  connectionJobName,
  getIntegrationsScheduler,
  registerConnectionJob,
  unregisterConnectionJob
} from '../services/scheduler-jobs.service'
import { toPublicConnection } from '../utils/connection-public'

const readGuards = [
  authenticate,
  requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  requireTenantModule('integrations')
]
const writeGuards = [
  authenticate,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireTenantModule('integrations')
]

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === 'P2002'
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function invalidCronMessage(cron: string): string | null {
  const validation = validateCronExpression(cron)
  if (validation.valid) {
    return null
  }
  return `Невалиден cron израз за график: ${validation.message}`
}

async function findTenantConnection(id: string, tenantId: string) {
  return prisma.integrationConnection.findFirst({
    where: { id, tenantId }
  })
}

const connectionsRoute: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get('/connections', { preHandler: readGuards, schema: { tags: ['INTEGRATIONS'] } }, async (request) => {
    const connections = await prisma.integrationConnection.findMany({
      where: { tenantId: request.user.tenantId },
      orderBy: { createdAt: 'desc' }
    })
    return createSuccessResponse(connections.map(toPublicConnection))
  })

  fastify.post('/connections', { preHandler: writeGuards }, async (request, reply) => {
    const body = request.body as {
      provider?: string
      baseUrl?: string
      externalId?: string
      username?: string
      password?: string
      syncCron?: string
      settings?: unknown
      isActive?: boolean
    }

    const baseUrl = readString(body.baseUrl)
    const username = readString(body.username)
    const password = typeof body.password === 'string' ? body.password : ''
    if (!baseUrl || !username || !password) {
      return reply
        .status(400)
        .send(createErrorResponse('baseUrl, username и password са задължителни.', 'CONNECTION_INVALID', 400))
    }

    const syncCron = readString(body.syncCron) ?? '*/15 * * * *'
    const cronError = invalidCronMessage(syncCron)
    if (cronError) {
      return reply.status(400).send(createErrorResponse(cronError, 'CONNECTION_CRON_INVALID', 400))
    }

    try {
      const connection = await prisma.integrationConnection.create({
        data: {
          tenantId: request.user.tenantId,
          provider: readString(body.provider) ?? 'barsy',
          baseUrl,
          externalId: readString(body.externalId),
          username,
          secretCipher: encryptSecret(password),
          syncCron,
          settings: body.settings && typeof body.settings === 'object' ? body.settings : {},
          isActive: body.isActive ?? true
        }
      })
      await registerConnectionJob(connection)
      return createSuccessResponse(toPublicConnection(connection))
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return reply
          .status(409)
          .send(createErrorResponse('Вече съществува връзка за този доставчик.', 'CONNECTION_EXISTS', 409))
      }
      throw error
    }
  })

  fastify.put('/connections/:id', { preHandler: writeGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const existing = await findTenantConnection(params.id, request.user.tenantId)
    if (!existing) {
      return reply.status(404).send(createErrorResponse('Връзката не е намерена.', 'CONNECTION_NOT_FOUND', 404))
    }

    const body = request.body as {
      baseUrl?: string
      externalId?: string | null
      username?: string
      password?: string
      syncCron?: string
      settings?: unknown
      isActive?: boolean
    }

    const password = typeof body.password === 'string' ? body.password.trim() : ''
    const nextCron = readString(body.syncCron)
    if (body.syncCron !== undefined) {
      const cronError = invalidCronMessage(nextCron ?? '')
      if (cronError) {
        return reply.status(400).send(createErrorResponse(cronError, 'CONNECTION_CRON_INVALID', 400))
      }
    }
    const updated = await prisma.integrationConnection.update({
      where: { id: existing.id },
      data: {
        ...(readString(body.baseUrl) ? { baseUrl: readString(body.baseUrl)! } : {}),
        ...(body.externalId !== undefined ? { externalId: readString(body.externalId) } : {}),
        ...(readString(body.username) ? { username: readString(body.username)! } : {}),
        ...(password ? { secretCipher: encryptSecret(password) } : {}),
        ...(nextCron ? { syncCron: nextCron } : {}),
        ...(body.settings && typeof body.settings === 'object' ? { settings: body.settings } : {}),
        ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {})
      }
    })
    await registerConnectionJob(updated)
    return createSuccessResponse(toPublicConnection(updated))
  })

  fastify.delete('/connections/:id', { preHandler: writeGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const existing = await findTenantConnection(params.id, request.user.tenantId)
    if (!existing) {
      return reply.status(404).send(createErrorResponse('Връзката не е намерена.', 'CONNECTION_NOT_FOUND', 404))
    }

    const runCount = await prisma.integrationSyncRun.count({
      where: { connectionId: existing.id, tenantId: request.user.tenantId }
    })
    if (runCount > 0) {
      return reply.status(409).send(
        createErrorResponse(
          'Връзката има записани пускания. Журналът на синхронизациите е следа и не се заличава. Деактивирайте връзката вместо да я изтривате.',
          'CONNECTION_HAS_RUNS',
          409
        )
      )
    }

    await unregisterConnectionJob(existing.id)
    await prisma.integrationConnection.delete({ where: { id: existing.id } })
    return createSuccessResponse({ id: existing.id })
  })

  fastify.post('/connections/:id/test', { preHandler: writeGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const connection = await findTenantConnection(params.id, request.user.tenantId)
    if (!connection) {
      return reply.status(404).send(createErrorResponse('Връзката не е намерена.', 'CONNECTION_NOT_FOUND', 404))
    }

    try {
      const password = decryptSecret(connection.secretCipher)
      const client = createBarsyClient({
        baseUrl: connection.baseUrl,
        bid: connection.externalId ?? '',
        username: connection.username,
        password
      })
      await client.ping()
      return createSuccessResponse({ ok: true })
    } catch (error) {
      if (error instanceof BarsyPermissionError) {
        return reply.status(501).send({
          success: false,
          error: error.message,
          code: 'BARSY_PERMISSION',
          statusCode: 501,
          method: error.method,
          rights: error.rights
        })
      }
      const message = error instanceof Error ? error.message : String(error)
      return reply.status(502).send(createErrorResponse(message, 'BARSY_TEST_FAILED', 502))
    }
  })

  fastify.post('/connections/:id/sync', { preHandler: writeGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const connection = await findTenantConnection(params.id, request.user.tenantId)
    if (!connection) {
      return reply.status(404).send(createErrorResponse('Връзката не е намерена.', 'CONNECTION_NOT_FOUND', 404))
    }
    if (!connection.isActive) {
      return reply
        .status(400)
        .send(createErrorResponse('Връзката е неактивна и синхронизацията не може да бъде пусната.', 'CONNECTION_INACTIVE', 400))
    }

    const result = await getIntegrationsScheduler().runNow(connectionJobName(connection.id))
    if (result.skipped) {
      return reply
        .status(409)
        .send(
          createErrorResponse(
            'Синхронизацията вече тече и новото пускане е пропуснато.',
            'SYNC_SKIPPED',
            409
          )
        )
    }
    if (!result.ok) {
      const message = result.error instanceof Error ? result.error.message : String(result.error)
      return reply.status(502).send(createErrorResponse(message, 'SYNC_FAILED', 502))
    }
    if (
      result.value &&
      typeof result.value === 'object' &&
      isCatalogueSyncSkipped(result.value as IntegrationSyncRun | CatalogueSyncSkipped)
    ) {
      return reply
        .status(409)
        .send(
          createErrorResponse(
            'Синхронизацията вече тече и новото пускане е пропуснато.',
            'SYNC_SKIPPED',
            409
          )
        )
    }
    return createSuccessResponse(result.value)
  })
}

export default connectionsRoute
