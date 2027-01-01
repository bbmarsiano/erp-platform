import type { ModuleManifest } from '@dflow/core'

export const posManifest: ModuleManifest = {
  id: 'pos',
  name: 'Точка на продажба',
  version: '1.0.0',
  description: 'POS система за управление на продажби на дребно',
  requiredFeature: 'module:pos',
  dependencies: ['wms'],
  apiPrefix: '/api/pos',
  icon: 'ShoppingCart'
}

