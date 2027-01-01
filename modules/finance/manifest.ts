import type { ModuleManifest } from '@dflow/core'

export const financeManifest: ModuleManifest = {
  id: 'finance',
  name: 'Финанси',
  version: '1.0.0',
  description: 'Управление на клиенти и сметкоплан',
  requiredFeature: 'module:finance',
  dependencies: [],
  apiPrefix: '/api/finance',
  icon: 'Landmark'
}
