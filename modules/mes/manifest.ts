import type { ModuleManifest } from '@dflow/core'

export const mesManifest: ModuleManifest = {
  id: 'mes',
  name: 'Производство',
  version: '1.0.0',
  description: 'Управление на производствени поръчки и рецептури',
  requiredFeature: 'module:mes',
  dependencies: ['wms'],
  apiPrefix: '/api/mes',
  icon: 'Factory'
}

