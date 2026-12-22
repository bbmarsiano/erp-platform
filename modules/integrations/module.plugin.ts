import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { integrationsManifest } from './manifest'

const integrationsPlugin: FastifyPluginAsync = async (_fastify: FastifyInstance) => {
  // Routes will be registered in a later step.
}

export default integrationsPlugin
export { integrationsManifest }
