import { defineConfig } from 'vitest/config'
import { applyTestEnv } from './vitest.env'

applyTestEnv()

export function createWorkspaceProject(name: string) {
  return defineConfig({
    test: {
      name,
      environment: 'node',
      include: ['tests/**/*.test.ts'],
      passWithNoTests: true,
      fileParallelism: false,
      hookTimeout: 60_000,
      testTimeout: 60_000
    }
  })
}
