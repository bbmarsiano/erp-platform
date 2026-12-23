import type { Scheduler } from '@dflow/core'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { integrationsManifest } from './manifest'
import connectionsRoute from './src/routes/connections.route'
import runsRoute from './src/routes/runs.route'
import statusRoute from './src/routes/status.route'
import { cleanupStaleIntegrationSyncRuns } from './src/services/stale-sync-runs.service'
import {
  bindIntegrationsScheduler,
  registerActiveConnectionJobs,
  registerStaleSyncCleanupJob
} from './src/services/scheduler-jobs.service'

type AppWithScheduler = FastifyInstance & { scheduler: Scheduler }

const integrationsPlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const app = fastify as AppWithScheduler
  bindIntegrationsScheduler(app.scheduler)

  await cleanupStaleIntegrationSyncRuns()
  await registerStaleSyncCleanupJob()
  await registerActiveConnectionJobs(fastify.log)

  await fastify.register(connectionsRoute, { prefix: '/api/integrations' })
  await fastify.register(runsRoute, { prefix: '/api/integrations' })
  await fastify.register(statusRoute, { prefix: '/api/integrations' })
}

export default integrationsPlugin
export { integrationsManifest }
