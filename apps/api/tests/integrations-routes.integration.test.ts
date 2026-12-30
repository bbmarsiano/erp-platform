import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { cleanupTenant } from './helpers/cleanup'
import { uniqueSuffix } from './helpers/ids'

const ENCRYPTION_KEY = 'c'.repeat(64)
const PASSWORD = 'barsy-route-password'

type TenantFixture = {
  tenantId: string
  adminToken: string
  managerToken: string
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('Integrations routes', () => {
  let app: FastifyInstance
  const createdTenantIds: string[] = []
  const originalKey = process.env.INTEGRATION_ENCRYPTION_KEY
  const originalFetch = globalThis.fetch

  beforeAll(async () => {
    process.env.INTEGRATION_ENCRYPTION_KEY = ENCRYPTION_KEY
    app = await createTestApp()
  })

  beforeEach(() => {
    globalThis.fetch = (async () => jsonResponse(1)) as typeof fetch
  })

  afterEach(async () => {
    globalThis.fetch = originalFetch
    while (createdTenantIds.length > 0) {
      const tenantId = createdTenantIds.pop()
      if (!tenantId) {
        continue
      }
      const connections = await prisma.integrationConnection.findMany({
        where: { tenantId },
        select: { id: true }
      })
      for (const connection of connections) {
        await app.scheduler.unregister(`integrations:barsy:${connection.id}`)
      }
      await cleanupTenant(tenantId)
    }
  })

  afterAll(async () => {
    if (originalKey === undefined) {
      delete process.env.INTEGRATION_ENCRYPTION_KEY
    } else {
      process.env.INTEGRATION_ENCRYPTION_KEY = originalKey
    }
    globalThis.fetch = originalFetch
    await app.close()
    await prisma.$disconnect()
  })

  async function createFixture(): Promise<TenantFixture> {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Integrations ${suffix}`,
        slug: `integrations-routes-${suffix}`,
        enabledModules: ['wms', 'scm', 'mes', 'integrations']
      }
    })
    createdTenantIds.push(tenant.id)

    const admin = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: `admin-${suffix}@test.local`,
        hashedPassword: await bcrypt.hash('test-password', 4),
        firstName: 'Admin',
        lastName: 'User',
        role: 'ADMIN',
        isActive: true
      }
    })
    const manager = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: `manager-${suffix}@test.local`,
        hashedPassword: await bcrypt.hash('test-password', 4),
        firstName: 'Manager',
        lastName: 'User',
        role: 'MANAGER',
        isActive: true
      }
    })

    return {
      tenantId: tenant.id,
      adminToken: app.jwt.sign({
        id: admin.id,
        email: admin.email,
        role: admin.role,
        tenantId: tenant.id
      }),
      managerToken: app.jwt.sign({
        id: manager.id,
        email: manager.email,
        role: manager.role,
        tenantId: tenant.id
      })
    }
  }

  async function createConnection(token: string, extra: Record<string, unknown> = {}) {
    return app.inject({
      method: 'POST',
      url: '/api/integrations/connections',
      headers: authHeader(token),
      payload: {
        baseUrl: 'https://demo.barsy.bg',
        externalId: 'bid-1',
        username: 'sync-user',
        password: PASSWORD,
        ...extra
      }
    })
  }

  it('creates a connection without returning the password or secretCipher and stores a cipher', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)

    expect(created.statusCode).toBe(200)
    const body = created.json()
    const serialized = JSON.stringify(body)
    expect(serialized).not.toContain(PASSWORD)
    expect(serialized).not.toContain('secretCipher')
    expect(body.data.username).toBe('sync-user')
    expect(body.data.secretCipher).toBeUndefined()
    expect(body.data.password).toBeUndefined()

    const stored = await prisma.integrationConnection.findUniqueOrThrow({
      where: { id: body.data.id }
    })
    expect(stored.secretCipher).not.toBe(PASSWORD)
    expect(stored.secretCipher.length).toBeGreaterThan(0)
  })

  it('keeps the previous secretCipher when PUT omits the password', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string
    const before = await prisma.integrationConnection.findUniqueOrThrow({ where: { id: connectionId } })

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/integrations/connections/${connectionId}`,
      headers: authHeader(fixture.adminToken),
      payload: { username: 'renamed-user' }
    })

    expect(updated.statusCode).toBe(200)
    expect(JSON.stringify(updated.json())).not.toContain('secretCipher')
    const after = await prisma.integrationConnection.findUniqueOrThrow({ where: { id: connectionId } })
    expect(after.username).toBe('renamed-user')
    expect(after.secretCipher).toBe(before.secretCipher)
  })

  it('returns 404 for a connection that belongs to another tenant', async () => {
    const owner = await createFixture()
    const stranger = await createFixture()
    const created = await createConnection(owner.adminToken)
    const connectionId = created.json().data.id as string

    const response = await app.inject({
      method: 'PUT',
      url: `/api/integrations/connections/${connectionId}`,
      headers: authHeader(stranger.adminToken),
      payload: { username: 'hijack' }
    })

    expect(response.statusCode).toBe(404)
  })

  it('returns 403 when a non-ADMIN role tries to write a connection', async () => {
    const fixture = await createFixture()
    const response = await createConnection(fixture.managerToken)
    expect(response.statusCode).toBe(403)
  })

  it('returns the missing Barsy rights list when /test hits a permission error', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string
    const rights = 'Нужни права: Misc_ping, Articles_getlist'

    globalThis.fetch = (async () => jsonResponse({ message: rights }, 501)) as typeof fetch

    const response = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/test`,
      headers: authHeader(fixture.adminToken)
    })

    expect(response.statusCode).toBe(501)
    expect(response.json().rights).toContain('Misc_ping')
    expect(response.json().rights).toContain('Articles_getlist')
  })

  it('returns the current run when /sync is started while a run is already in progress', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string

    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('Articles_getlist')) {
        await gate
        return jsonResponse([])
      }
      if (url.includes('Storeamounts_getlist')) {
        return jsonResponse([])
      }
      return jsonResponse(1)
    }) as typeof fetch

    const first = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/sync`,
      headers: authHeader(fixture.adminToken)
    })
    expect(first.statusCode).toBe(202)
    const runId = first.json().data.id as string

    const second = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/sync`,
      headers: authHeader(fixture.adminToken)
    })

    expect(second.statusCode).toBe(202)
    expect(second.json().data.id).toBe(runId)
    expect(second.json().data.alreadyRunning).toBe(true)
    expect(await prisma.integrationSyncRun.count({ where: { connectionId } })).toBe(1)

    release()
    await waitForRunToFinish(runId)
  })

  it('reports the number of products whose newest recipe version is inactive', async () => {
    const fixture = await createFixture()
    await createConnection(fixture.adminToken)

    const finished = await prisma.product.create({
      data: { tenantId: fixture.tenantId, code: 'FG-1', name: 'Торта', unit: 'бр.' }
    })
    const component = await prisma.product.create({
      data: { tenantId: fixture.tenantId, code: 'RM-1', name: 'Брашно', unit: 'кг' }
    })
    await prisma.billOfMaterials.create({
      data: {
        tenantId: fixture.tenantId,
        productId: finished.id,
        version: '1.0',
        isActive: true,
        items: { create: [{ componentId: component.id, quantity: 1, unit: 'кг' }] }
      }
    })
    await prisma.billOfMaterials.create({
      data: {
        tenantId: fixture.tenantId,
        productId: finished.id,
        version: '2.0',
        isActive: false,
        items: { create: [{ componentId: component.id, quantity: 2, unit: 'кг' }] }
      }
    })

    const stable = await prisma.product.create({
      data: { tenantId: fixture.tenantId, code: 'FG-2', name: 'Еклер', unit: 'бр.' }
    })
    await prisma.billOfMaterials.create({
      data: {
        tenantId: fixture.tenantId,
        productId: stable.id,
        version: '1.0',
        isActive: true,
        items: { create: [{ componentId: component.id, quantity: 1, unit: 'кг' }] }
      }
    })

    const response = await app.inject({
      method: 'GET',
      url: '/api/integrations/status',
      headers: authHeader(fixture.managerToken)
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().data.pendingInactiveRecipes).toBe(1)
  })

  it('registers a scheduler job when a connection is created and removes it on delete', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string
    const jobName = `integrations:barsy:${connectionId}`

    expect(app.scheduler.status().some((job) => job.name === jobName)).toBe(true)

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/integrations/connections/${connectionId}`,
      headers: authHeader(fixture.adminToken)
    })
    expect(deleted.statusCode).toBe(200)
    expect(app.scheduler.status().some((job) => job.name === jobName)).toBe(false)
  })

  it('refuses to delete a connection that already has sync runs', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string
    const run = await prisma.integrationSyncRun.create({
      data: {
        connectionId,
        tenantId: fixture.tenantId,
        kind: 'catalogue',
        status: 'SUCCESS'
      }
    })

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/integrations/connections/${connectionId}`,
      headers: authHeader(fixture.adminToken)
    })

    expect(deleted.statusCode).toBe(409)
    expect(deleted.json().error).toMatch(/следа|деактивирайте/i)
    expect(await prisma.integrationConnection.findUnique({ where: { id: connectionId } })).not.toBeNull()
    expect(await prisma.integrationSyncRun.findUnique({ where: { id: run.id } })).not.toBeNull()
  })

  it('deletes a connection that has no sync runs', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/integrations/connections/${connectionId}`,
      headers: authHeader(fixture.adminToken)
    })

    expect(deleted.statusCode).toBe(200)
    expect(await prisma.integrationConnection.findUnique({ where: { id: connectionId } })).toBeNull()
    expect(await prisma.integrationSyncRun.count({ where: { connectionId } })).toBe(0)
  })
})

async function waitForRunToFinish(runId: string): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < 5000) {
    const run = await prisma.integrationSyncRun.findUnique({ where: { id: runId } })
    if (run && run.status !== 'RUNNING') {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('Timed out waiting for sync run to finish')
}
