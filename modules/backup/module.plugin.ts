import type { Scheduler } from '@dflow/core'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { backupManifest } from './manifest'
import jobsRoute from './src/routes/jobs.route'
import policiesRoute from './src/routes/policies.route'
import restoreRoute from './src/routes/restore.route'
import statusRoute from './src/routes/status.route'
import { cleanupStaleBackupJobs } from './src/services/stale-jobs.service'
import {
  bindBackupScheduler,
  registerActivePolicyJobs,
  registerBackupRetentionJob,
  registerStaleBackupCleanupJob
} from './src/services/scheduler-jobs.service'

type AppWithScheduler = FastifyInstance & { scheduler: Scheduler }

const backupPlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const app = fastify as AppWithScheduler
  bindBackupScheduler(app.scheduler)

  await cleanupStaleBackupJobs()
  await registerStaleBackupCleanupJob()
  await registerBackupRetentionJob()
  await registerActivePolicyJobs(fastify.log)

  await fastify.register(policiesRoute, { prefix: '/api/backup' })
  await fastify.register(jobsRoute, { prefix: '/api/backup' })
  await fastify.register(restoreRoute, { prefix: '/api/backup' })
  await fastify.register(statusRoute, { prefix: '/api/backup' })
}

export default backupPlugin
export { backupManifest }
