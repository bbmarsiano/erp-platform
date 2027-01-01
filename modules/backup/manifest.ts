import type { ModuleManifest } from '@dflow/core'

export const backupManifest: ModuleManifest = {
  id: 'backup',
  name: 'Архивиране',
  version: '1.0.0',
  description: 'Управление на архивиране, политики и възстановяване',
  requiredFeature: 'module:backup',
  dependencies: [],
  apiPrefix: '/api/backup',
  icon: 'HardDrive'
}

