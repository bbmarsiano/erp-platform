import { prisma } from '@dflow/db'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { cleanupTenant } from './helpers/cleanup'

const createdTenantIds: string[] = []

async function createTenant(suffix: string) {
  const tenant = await prisma.tenant.create({
    data: {
      name: `Integrations ${suffix}`,
      slug: `integrations-${suffix}`
    }
  })
  createdTenantIds.push(tenant.id)
  return tenant
}

describe('Integrations schema', () => {
  afterEach(async () => {
    while (createdTenantIds.length > 0) {
      const tenantId = createdTenantIds.pop()
      if (tenantId) {
        await cleanupTenant(tenantId)
      }
    }
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('stores a connection and sync run with schema defaults and rejects a duplicate provider', async () => {
    const suffix = `${Date.now()}`
    const tenant = await createTenant(suffix)

    const connection = await prisma.integrationConnection.create({
      data: {
        tenantId: tenant.id,
        provider: 'barsy',
        baseUrl: 'https://example.barsy.bg',
        username: 'sync-user',
        secretCipher: 'cipher-text'
      }
    })

    expect(connection.isActive).toBe(true)
    expect(connection.syncCron).toBe('*/15 * * * *')
    expect(connection.settings).toEqual({})
    expect(connection.cursor).toEqual({})
    expect(connection.externalId).toBeNull()
    expect(connection.lastSuccessAt).toBeNull()

    const run = await prisma.integrationSyncRun.create({
      data: {
        connectionId: connection.id,
        tenantId: tenant.id,
        kind: 'catalogue',
        status: 'RUNNING'
      }
    })

    expect(run.status).toBe('RUNNING')
    expect(run.kind).toBe('catalogue')
    expect(run.productsCreated).toBe(0)
    expect(run.productsUpdated).toBe(0)
    expect(run.recipesCreated).toBe(0)
    expect(run.recipeVersionsCreated).toBe(0)
    expect(run.skippedCount).toBe(0)
    expect(run.changes).toEqual([])
    expect(run.error).toBeNull()
    expect(run.finishedAt).toBeNull()

    const storedConnection = await prisma.integrationConnection.findUniqueOrThrow({
      where: { id: connection.id },
      include: { syncRuns: true }
    })
    expect(storedConnection.syncRuns).toHaveLength(1)
    expect(storedConnection.syncRuns[0]?.id).toBe(run.id)

    const storedRun = await prisma.integrationSyncRun.findUniqueOrThrow({
      where: { id: run.id }
    })
    expect(storedRun.status).toBe('RUNNING')
    expect(storedRun.tenantId).toBe(tenant.id)

    await expect(
      prisma.integrationConnection.create({
        data: {
          tenantId: tenant.id,
          provider: 'barsy',
          baseUrl: 'https://other.barsy.bg',
          username: 'other-user',
          secretCipher: 'other-cipher'
        }
      })
    ).rejects.toMatchObject({ code: 'P2002' })
  })

  it('refuses to delete a tenant while integration rows still exist', async () => {
    const suffix = `${Date.now()}-restrict`
    const tenant = await createTenant(suffix)

    const connection = await prisma.integrationConnection.create({
      data: {
        tenantId: tenant.id,
        provider: 'barsy',
        baseUrl: 'https://example.barsy.bg',
        username: 'sync-user',
        secretCipher: 'cipher-text'
      }
    })
    await prisma.integrationSyncRun.create({
      data: {
        connectionId: connection.id,
        tenantId: tenant.id,
        kind: 'catalogue',
        status: 'SUCCESS'
      }
    })

    await expect(prisma.tenant.delete({ where: { id: tenant.id } })).rejects.toMatchObject({
      code: 'P2003'
    })

    expect(await prisma.integrationConnection.count({ where: { tenantId: tenant.id } })).toBe(1)
    expect(await prisma.integrationSyncRun.count({ where: { tenantId: tenant.id } })).toBe(1)
    expect(await prisma.tenant.findUnique({ where: { id: tenant.id } })).not.toBeNull()
  })
})
