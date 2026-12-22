import type { ModuleManifest } from '@dflow/core'

export const integrationsManifest: ModuleManifest = {
  id: 'integrations',
  name: 'Интеграции',
  version: '1.0.0',
  description: 'Синхронизация на каталог и данни от външни системи',
  requiredFeature: 'module:integrations',
  dependencies: [],
  apiPrefix: '/api/integrations',
  icon: 'Plug',
  navItems: [
    { label: 'Настройки', path: '/integrations', icon: 'Settings', requiredRole: ['ADMIN'] },
    { label: 'Журнал', path: '/integrations/runs', icon: 'History', requiredRole: ['ADMIN', 'MANAGER'] }
  ]
}
