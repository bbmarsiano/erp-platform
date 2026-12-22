import 'fastify'
import type { Scheduler } from '@dflow/core'

declare module 'fastify' {
  interface FastifyInstance {
    loadedModules: string[]
    skippedModules: string[]
    licensedFeatures: string[]
    scheduler: Scheduler
  }
}

export {}
