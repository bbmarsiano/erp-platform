import type { ModuleManifest } from '@dflow/core'

export const scmManifest: ModuleManifest = {
  id: 'scm',
  name: 'Верига на доставките',
  version: '1.0.0',
  description: 'Управление на доставчици, поръчки за покупка и доставки',
  requiredFeature: 'module:scm',
  dependencies: ['wms'],
  apiPrefix: '/api/scm',
  icon: 'Truck'
}

