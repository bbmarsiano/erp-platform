import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function readAppVersion(): string {
  const packageJsonPath = join(__dirname, '../../../package.json')
  const pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version?: string }
  if (!pkg.version) {
    throw new Error('Application version is missing from package.json')
  }
  return pkg.version
}
