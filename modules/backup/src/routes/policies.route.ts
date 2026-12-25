import { createErrorResponse, createSuccessResponse, authenticate, validateCronExpression } from '@dflow/core'
import { prisma } from '@dflow/db'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { validateBackupTargetPathForPolicy } from '../services/backup-path.service'
import { startBackupForPolicy } from '../services/backup-run.service'
import { registerPolicyJob, unregisterPolicyJob } from '../services/scheduler-jobs.service'
import { serializeBackupJob } from '../utils/serialize-job'

async function validateLocalTargetPath(targetType: 'LOCAL' | 'NETWORK' | 'S3', targetPath?: string | null) {
  if (targetType !== 'LOCAL') return
  await validateBackupTargetPathForPolicy(targetPath)
}

function invalidCronMessage(schedule: string): string | null {
  const validation = validateCronExpression(schedule)
  if (validation.valid) {
    return null
  }
  return `Невалиден cron израз за график: ${validation.message}`
}

const policiesRoute: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get('/policies', { preHandler: [authenticate], schema: { tags: ['BACKUP'] } }, async (request) => {
    const data = await prisma.backupPolicy.findMany({
      where: { tenantId: request.user.tenantId },
      orderBy: { createdAt: 'desc' }
    })
    return createSuccessResponse(data)
  })

  fastify.post('/policies', { preHandler: [authenticate] }, async (request, reply) => {
    const body = request.body as {
      name: string
      schedule: string
      retentionDays?: number
      targetType?: 'LOCAL' | 'NETWORK' | 'S3'
      targetPath?: string
      isActive?: boolean
      isEncrypted?: boolean
    }
    const targetType = body.targetType ?? 'LOCAL'
    const schedule = typeof body.schedule === 'string' ? body.schedule.trim() : ''
    const cronError = invalidCronMessage(schedule)
    if (cronError) {
      return reply.status(400).send(createErrorResponse(cronError, 'BACKUP_SCHEDULE_INVALID', 400))
    }

    try {
      await validateLocalTargetPath(targetType, body.targetPath?.trim() || null)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Невалиден път за архивиране'
      return reply.status(400).send(createErrorResponse(message, 'BACKUP_TARGET_PATH_INVALID', 400))
    }

    const created = await prisma.backupPolicy.create({
      data: {
        tenantId: request.user.tenantId,
        name: body.name,
        schedule,
        retentionDays: body.retentionDays ?? 30,
        targetType,
        targetPath: body.targetPath?.trim() || null,
        isActive: body.isActive ?? true,
        isEncrypted: body.isEncrypted ?? true
      }
    })
    await registerPolicyJob(created)
    return createSuccessResponse(created)
  })

  fastify.put('/policies/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = request.body as Partial<{
      name: string
      schedule: string
      retentionDays: number
      targetType: 'LOCAL' | 'NETWORK' | 'S3'
      targetPath: string | null
      isActive: boolean
      isEncrypted: boolean
      tenantId: string
    }>

    const existing = await prisma.backupPolicy.findFirst({
      where: { id: params.id, tenantId: request.user.tenantId }
    })
    if (!existing) {
      return reply.status(404).send(createErrorResponse('Политиката не е намерена.', 'POLICY_NOT_FOUND', 404))
    }

    const nextSchedule =
      body.schedule !== undefined ? (typeof body.schedule === 'string' ? body.schedule.trim() : '') : existing.schedule
    if (body.schedule !== undefined) {
      const cronError = invalidCronMessage(nextSchedule)
      if (cronError) {
        return reply.status(400).send(createErrorResponse(cronError, 'BACKUP_SCHEDULE_INVALID', 400))
      }
    }

    const targetType = body.targetType ?? existing.targetType
    const targetPath =
      body.targetPath !== undefined
        ? typeof body.targetPath === 'string'
          ? body.targetPath.trim() || null
          : null
        : existing.targetPath

    if (body.targetPath !== undefined || body.targetType !== undefined) {
      try {
        await validateLocalTargetPath(targetType, targetPath)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Невалиден път за архивиране'
        return reply.status(400).send(createErrorResponse(message, 'BACKUP_TARGET_PATH_INVALID', 400))
      }
    }

    const policy = await prisma.backupPolicy.update({
      where: { id: existing.id },
      data: {
        ...(typeof body.name === 'string' ? { name: body.name } : {}),
        ...(body.schedule !== undefined ? { schedule: nextSchedule } : {}),
        ...(typeof body.retentionDays === 'number' ? { retentionDays: body.retentionDays } : {}),
        ...(body.targetType !== undefined ? { targetType } : {}),
        ...(body.targetPath !== undefined ? { targetPath } : {}),
        ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
        ...(typeof body.isEncrypted === 'boolean' ? { isEncrypted: body.isEncrypted } : {})
      }
    })

    await registerPolicyJob(policy)
    return createSuccessResponse(policy)
  })

  fastify.delete('/policies/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const updated = await prisma.backupPolicy.updateMany({
      where: { id: params.id, tenantId: request.user.tenantId },
      data: { isActive: false }
    })
    if (!updated.count) return reply.status(404).send(createErrorResponse('Policy not found', 'POLICY_NOT_FOUND', 404))
    await unregisterPolicyJob(params.id)
    return createSuccessResponse({ deactivated: true })
  })

  fastify.post('/policies/:id/run', { preHandler: [authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const policy = await prisma.backupPolicy.findFirst({ where: { id: params.id, tenantId: request.user.tenantId } })
    if (!policy) return reply.status(404).send(createErrorResponse('Policy not found', 'POLICY_NOT_FOUND', 404))
    const result = await startBackupForPolicy(policy)
    if (result.skipped) {
      return reply.status(409).send(
        createErrorResponse(
          'Вече има архивна задача в изчакване или изпълнение за тази политика.',
          'BACKUP_ALREADY_RUNNING',
          409
        )
      )
    }
    return createSuccessResponse(serializeBackupJob(result.job))
  })
}

export default policiesRoute

