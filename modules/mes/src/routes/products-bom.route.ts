import {
  createErrorResponse,
  createSuccessResponse,
  authenticate,
  requireRole,
  requireTenantModule
} from '@dflow/core'
import { prisma } from '@dflow/db'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import type { BomItemInput } from '../types/mes.types'

const mesReadGuards = [
  authenticate,
  requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'),
  requireTenantModule('mes')
]
const mesWriteGuards = [
  authenticate,
  requireRole('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  requireTenantModule('mes')
]

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === 'P2002'
}

function readVersion(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const version = value.trim()
  return version.length > 0 ? version : null
}

const productsBomRoute: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.get('/bom', { preHandler: mesReadGuards, schema: { tags: ['MES'] } }, async (request) => {
    const data = await prisma.billOfMaterials.findMany({
      where: { tenantId: request.user.tenantId },
      include: { product: true, items: true },
      orderBy: { createdAt: 'desc' }
    })
    return createSuccessResponse(data)
  })

  fastify.post('/bom', { preHandler: mesWriteGuards }, async (request, reply) => {
    const body = request.body as { productId: string; version?: string; isActive?: boolean }
    const version = readVersion(body.version)
    if (!version) {
      return reply.status(400).send(
        createErrorResponse('Полето version е задължително.', 'BOM_VERSION_REQUIRED', 400)
      )
    }

    const isActive = body.isActive ?? true
    const existingVersion = await prisma.billOfMaterials.findFirst({
      where: { tenantId: request.user.tenantId, productId: body.productId, version }
    })
    if (existingVersion) {
      return reply.status(409).send(
        createErrorResponse(
          'Вече съществува рецепта с тази версия за този продукт.',
          'BOM_VERSION_EXISTS',
          409
        )
      )
    }

    if (isActive) {
      const existingActive = await prisma.billOfMaterials.findFirst({
        where: { tenantId: request.user.tenantId, productId: body.productId, isActive: true }
      })
      if (existingActive) {
        return reply.status(409).send(
          createErrorResponse(
            'За този продукт вече съществува активна рецепта.',
            'BOM_ACTIVE_EXISTS',
            409
          )
        )
      }
    }

    try {
      const created = await prisma.billOfMaterials.create({
        data: {
          tenantId: request.user.tenantId,
          productId: body.productId,
          version,
          isActive
        }
      })
      return createSuccessResponse(created)
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return reply.status(409).send(
          createErrorResponse(
            'Вече съществува рецепта с тази версия за този продукт.',
            'BOM_VERSION_EXISTS',
            409
          )
        )
      }
      throw error
    }
  })

  fastify.get('/bom/:productId/versions', { preHandler: mesReadGuards }, async (request) => {
    const params = request.params as { productId: string }
    const rows = await prisma.billOfMaterials.findMany({
      where: { tenantId: request.user.tenantId, productId: params.productId },
      include: { _count: { select: { items: true } } },
      orderBy: { createdAt: 'desc' }
    })
    const data = rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      version: row.version,
      isActive: row.isActive,
      componentCount: row._count.items,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    }))
    return createSuccessResponse(data)
  })

  fastify.get('/bom/:productId', { preHandler: mesReadGuards }, async (request, reply) => {
    const params = request.params as { productId: string }
    const bom = await prisma.billOfMaterials.findFirst({
      where: { tenantId: request.user.tenantId, productId: params.productId, isActive: true },
      include: { product: true, items: { include: { component: true } } }
    })
    if (!bom) {
      return reply.status(404).send(createErrorResponse('BOM not found', 'BOM_NOT_FOUND', 404))
    }
    return createSuccessResponse(bom)
  })

  fastify.put('/bom/:id', { preHandler: mesWriteGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = request.body as { version?: string; isActive?: boolean }
    const updated = await prisma.billOfMaterials.updateMany({
      where: { id: params.id, tenantId: request.user.tenantId },
      data: { version: body.version, isActive: body.isActive }
    })
    if (!updated.count) {
      return reply.status(404).send(createErrorResponse('BOM not found', 'BOM_NOT_FOUND', 404))
    }
    return createSuccessResponse({ updated: true })
  })

  fastify.post('/bom/:id/clone', { preHandler: mesWriteGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = request.body as { version?: string }
    const version = readVersion(body.version)
    if (!version) {
      return reply.status(400).send(
        createErrorResponse('Полето version е задължително.', 'BOM_VERSION_REQUIRED', 400)
      )
    }

    const source = await prisma.billOfMaterials.findFirst({
      where: { id: params.id, tenantId: request.user.tenantId },
      include: { items: true }
    })
    if (!source) {
      return reply.status(404).send(createErrorResponse('BOM not found', 'BOM_NOT_FOUND', 404))
    }

    const existingVersion = await prisma.billOfMaterials.findFirst({
      where: { tenantId: request.user.tenantId, productId: source.productId, version }
    })
    if (existingVersion) {
      return reply.status(409).send(
        createErrorResponse(
          'Вече съществува рецепта с тази версия за този продукт.',
          'BOM_VERSION_EXISTS',
          409
        )
      )
    }

    try {
      const cloned = await prisma.billOfMaterials.create({
        data: {
          tenantId: request.user.tenantId,
          productId: source.productId,
          version,
          isActive: false,
          items: {
            create: source.items.map((item) => ({
              componentId: item.componentId,
              quantity: item.quantity,
              unit: item.unit,
              note: item.note
            }))
          }
        },
        include: { items: true }
      })
      return createSuccessResponse(cloned)
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return reply.status(409).send(
          createErrorResponse(
            'Вече съществува рецепта с тази версия за този продукт.',
            'BOM_VERSION_EXISTS',
            409
          )
        )
      }
      throw error
    }
  })

  fastify.post('/bom/:id/activate', { preHandler: mesWriteGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const source = await prisma.billOfMaterials.findFirst({
      where: { id: params.id, tenantId: request.user.tenantId }
    })
    if (!source) {
      return reply.status(404).send(createErrorResponse('BOM not found', 'BOM_NOT_FOUND', 404))
    }

    const activated = await prisma.$transaction(async (tx) => {
      await tx.billOfMaterials.updateMany({
        where: {
          tenantId: request.user.tenantId,
          productId: source.productId,
          isActive: true,
          id: { not: source.id }
        },
        data: { isActive: false }
      })
      return tx.billOfMaterials.update({
        where: { id: source.id },
        data: { isActive: true }
      })
    })

    return createSuccessResponse(activated)
  })

  fastify.post('/bom/:id/items', { preHandler: mesWriteGuards }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = request.body as BomItemInput
    const bom = await prisma.billOfMaterials.findFirst({ where: { id: params.id, tenantId: request.user.tenantId } })
    if (!bom) {
      return reply.status(404).send(createErrorResponse('BOM not found', 'BOM_NOT_FOUND', 404))
    }
    const item = await prisma.bomItem.create({
      data: { bomId: bom.id, componentId: body.componentId, quantity: body.quantity, unit: body.unit, note: body.note }
    })
    return createSuccessResponse(item)
  })

  fastify.delete('/bom/:id/items/:itemId', { preHandler: mesWriteGuards }, async (request, reply) => {
    const params = request.params as { id: string; itemId: string }
    const bom = await prisma.billOfMaterials.findFirst({ where: { id: params.id, tenantId: request.user.tenantId } })
    if (!bom) {
      return reply.status(404).send(createErrorResponse('BOM not found', 'BOM_NOT_FOUND', 404))
    }
    await prisma.bomItem.deleteMany({ where: { id: params.itemId, bomId: bom.id } })
    return createSuccessResponse({ deleted: true })
  })
}

export default productsBomRoute
