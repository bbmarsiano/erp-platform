import { execFile } from 'node:child_process'
import { chmod, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const TEST_PG_CONTAINER = process.env.DFLOW_TEST_PG_CONTAINER ?? 'dflow-erp-postgres-test'

async function hostPgDumpCanDump(databaseUrl: string): Promise<boolean> {
  try {
    await execFileAsync('pg_dump', ['--dbname', databaseUrl, '--schema-only', '--no-password', '-f', '/dev/null'])
    return true
  } catch {
    return false
  }
}

async function dockerPgDumpAvailable(): Promise<boolean> {
  try {
    await execFileAsync('docker', ['exec', TEST_PG_CONTAINER, 'pg_dump', '--version'])
    return true
  } catch {
    return false
  }
}

export async function ensureCompatiblePgDump(): Promise<() => void> {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for backup dump tests')
  }
  if (await hostPgDumpCanDump(databaseUrl)) {
    return () => undefined
  }
  if (!(await dockerPgDumpAvailable())) {
    throw new Error(
      'Нужен е pg_dump със същата major версия като тестовата база. Локалният клиент не може да дъмпне сървъра и контейнерът с Postgres не е достъпен.'
    )
  }

  const dir = await mkdtemp(join(tmpdir(), 'dflow-pg-dump-shim-'))
  const shimPath = join(dir, 'pg_dump')
  await writeFile(
    shimPath,
    `#!/bin/bash
set -euo pipefail
CONTAINER="${TEST_PG_CONTAINER}"
if [[ "\${1:-}" == "--version" ]]; then
  exec docker exec "$CONTAINER" pg_dump --version
fi
outfile=""
user=""
database=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -f) outfile="$2"; shift 2 ;;
    -U) user="$2"; shift 2 ;;
    -d) database="$2"; shift 2 ;;
    -h|-p) shift 2 ;;
    --dbname) shift 2 ;;
    --no-password|--schema-only) shift ;;
    *) shift ;;
  esac
done
if [[ -z "$outfile" || -z "$user" || -z "$database" ]]; then
  echo "pg_dump shim: missing -f, -U or -d" >&2
  exit 1
fi
docker exec -e PGPASSWORD="\${PGPASSWORD:-}" "$CONTAINER" \\
  pg_dump -U "$user" -d "$database" --no-password > "$outfile"
`,
    { mode: 0o755 }
  )
  await chmod(shimPath, 0o755)

  const originalPath = process.env.PATH ?? ''
  process.env.PATH = `${dir}:${originalPath}`
  return () => {
    process.env.PATH = originalPath
  }
}
