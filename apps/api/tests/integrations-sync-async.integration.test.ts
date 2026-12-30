import bcrypt from 'bcryptjs'
import { prisma } from '@dflow/db'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { authHeader, createTestApp } from './helpers/app'
import { cleanupTenant } from './helpers/cleanup'
import { uniqueSuffix } from './helpers/ids'

const ENCRYPTION_KEY = 'd'.repeat(64)
const PASSWORD = 'barsy-async-password'

type TenantFixture = {
  tenantId: string
  adminToken: string
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('Integrations async manual sync', () => {
  let app: FastifyInstance
  const createdTenantIds: string[] = []
  const originalKey = process.env.INTEGRATION_ENCRYPTION_KEY
  const originalFetch = globalThis.fetch

  beforeAll(async () => {
    process.env.INTEGRATION_ENCRYPTION_KEY = ENCRYPTION_KEY
    app = await createTestApp()
  })

  beforeEach(() => {
    globalThis.fetch = (async () => jsonResponse([])) as typeof fetch
  })

  afterEach(async () => {
    globalThis.fetch = originalFetch
    while (createdTenantIds.length > 0) {
      const tenantId = createdTenantIds.pop()
      if (!tenantId) {
        continue
      }
      await waitForTenantRunsToSettle(tenantId)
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
        name: `Integrations async ${suffix}`,
        slug: `integrations-async-${suffix}`,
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

    return {
      tenantId: tenant.id,
      adminToken: app.jwt.sign({
        id: admin.id,
        email: admin.email,
        role: admin.role,
        tenantId: tenant.id
      })
    }
  }

  async function createConnection(token: string) {
    return app.inject({
      method: 'POST',
      url: '/api/integrations/connections',
      headers: authHeader(token),
      payload: {
        baseUrl: 'https://demo.barsy.bg',
        externalId: 'bid-1',
        username: 'sync-user',
        password: PASSWORD
      }
    })
  }

  it('returns 202 with a run id before the delayed Barsy client finishes', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string

    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let listStarted = false
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('Articles_getlist')) {
        listStarted = true
        await gate
        return jsonResponse([])
      }
      if (url.includes('Storeamounts_getlist')) {
        return jsonResponse([])
      }
      return jsonResponse(1)
    }) as typeof fetch

    const startedAt = Date.now()
    const response = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/sync`,
      headers: authHeader(fixture.adminToken)
    })
    const elapsedMs = Date.now() - startedAt

    expect(response.statusCode).toBe(202)
    expect(response.json().data.id).toEqual(expect.any(String))
    expect(response.json().data.alreadyRunning).toBe(false)
    expect(elapsedMs).toBeLessThan(1000)
    const listWaitStarted = Date.now()
    while (!listStarted && Date.now() - listWaitStarted < 1000) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    expect(listStarted).toBe(true)

    const run = await prisma.integrationSyncRun.findUniqueOrThrow({
      where: { id: response.json().data.id }
    })
    expect(run.status).toBe('RUNNING')
    expect(run.connectionId).toBe(connectionId)

    release()
    await waitForRunToFinish(run.id)
  })

  it('keeps the RUNNING record in place at the moment the 202 response is sent', async () => {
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

    const response = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/sync`,
      headers: authHeader(fixture.adminToken)
    })

    expect(response.statusCode).toBe(202)
    const running = await prisma.integrationSyncRun.findFirst({
      where: { connectionId, status: 'RUNNING' }
    })
    expect(running).not.toBeNull()
    expect(running?.id).toBe(response.json().data.id)

    release()
    await waitForRunToFinish(response.json().data.id)
  })

  it('does not create a second run when one is already RUNNING and returns the same id', async () => {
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
    const runId = first.json().data.id as string

    const second = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/sync`,
      headers: authHeader(fixture.adminToken)
    })

    expect(second.statusCode).toBe(202)
    expect(second.json().data).toEqual({ id: runId, alreadyRunning: true })
    expect(await prisma.integrationSyncRun.count({ where: { connectionId } })).toBe(1)

    release()
    await waitForRunToFinish(runId)
  })

  it('records FAILED with the error text when background execution fails and does not leave RUNNING', async () => {
    const fixture = await createFixture()
    const created = await createConnection(fixture.adminToken)
    const connectionId = created.json().data.id as string

    globalThis.fetch = (async () => {
      throw new Error('Barsy is unreachable during background sync')
    }) as typeof fetch

    const response = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/sync`,
      headers: authHeader(fixture.adminToken)
    })

    expect(response.statusCode).toBe(202)
    const finished = await waitForRunToFinish(response.json().data.id)
    expect(finished.status).toBe('FAILED')
    expect(finished.error).toMatch(/Barsy is unreachable|unreachable|мреж|Barsy/i)
    expect(await prisma.integrationSyncRun.count({ where: { connectionId, status: 'RUNNING' } })).toBe(0)
  })

  it('returns 404 when syncing a connection that belongs to another tenant', async () => {
    const owner = await createFixture()
    const stranger = await createFixture()
    const created = await createConnection(owner.adminToken)
    const connectionId = created.json().data.id as string

    const response = await app.inject({
      method: 'POST',
      url: `/api/integrations/connections/${connectionId}/sync`,
      headers: authHeader(stranger.adminToken)
    })

    expect(response.statusCode).toBe(404)
    expect(await prisma.integrationSyncRun.count({ where: { connectionId } })).toBe(0)
  })
})

async function waitForRunToFinish(runId: string) {
  const started = Date.now()
  while (Date.now() - started < 5000) {
    const run = await prisma.integrationSyncRun.findUnique({ where: { id: runId } })
    if (run && run.status !== 'RUNNING') {
      return run
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('Timed out waiting for sync run to finish')
}

async function waitForTenantRunsToSettle(tenantId: string): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < 5000) {
    const running = await prisma.integrationSyncRun.count({
      where: { tenantId, status: 'RUNNING' }
    })
    if (running === 0) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}
