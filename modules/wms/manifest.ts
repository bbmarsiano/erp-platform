import type { ModuleManifest } from '@dflow/core'

export const wmsManifest: ModuleManifest = {
  id: 'wms',
  name: 'Складово стопанство',
  version: '1.0.0',
  description: 'Управление на складови наличности, приемане и изпращане на стоки',
  requiredFeature: 'module:wms',
  dependencies: [],
  apiPrefix: '/api/wms',
  icon: 'Warehouse'
}
