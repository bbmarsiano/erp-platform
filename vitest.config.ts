import { defineConfig } from 'vitest/config'
import { applyTestEnv } from './vitest.env'

applyTestEnv()

export default defineConfig({
  test: {
    fileParallelism: false,
    projects: [
      'apps/api/vitest.config.ts',
      'apps/web/vitest.config.ts',
      'packages/core/vitest.config.ts',
      'packages/db/vitest.config.ts',
      'modules/wms/vitest.config.ts',
      'modules/scm/vitest.config.ts',
      'modules/mes/vitest.config.ts',
      'modules/pos/vitest.config.ts',
      'modules/backup/vitest.config.ts',
      'modules/finance/vitest.config.ts',
      'modules/integrations/vitest.config.ts'
    ]
  }
})
