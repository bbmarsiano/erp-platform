import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readAppVersion } from '../src/version'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..')

describe('Application version', () => {
  it('reads the API version from the root package.json', () => {
    const packageVersion = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version
    expect(readAppVersion()).toBe(packageVersion)
  })

  it('embeds the same version in the Go installer sources', () => {
    const packageVersion = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version
    const goVersion = readFileSync(join(repoRoot, 'installer/internal/appversion/version.go'), 'utf8')
    expect(goVersion).toContain(`const Version = "${packageVersion}"`)
  })
})
