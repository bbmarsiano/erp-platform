import type { FastifyInstance } from 'fastify'
import { buildServer } from '../../src/server'

export async function createTestApp(): Promise<FastifyInstance> {
  const app = await buildServer()
  await app.ready()
  return app
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` }
}
