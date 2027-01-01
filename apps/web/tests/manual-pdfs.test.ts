import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { APP_VERSION } from '../src/version'
import { checkCommittedManualPdfs } from '../../../scripts/manual-pdfs.mjs'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..')

describe('Committed manual PDFs', () => {
  it('reads the platform version from package.json', () => {
    const packageVersion = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version
    expect(APP_VERSION).toBe(packageVersion)
  })

  it('fails when committed PDFs diverge from the current markdown', async () => {
    const errors = await checkCommittedManualPdfs(repoRoot)
    expect(errors).toEqual([])
  })
})
