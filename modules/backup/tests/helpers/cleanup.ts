import { prisma } from '@dflow/db'

function databaseNameFromUrl(databaseUrl: string): string {
  const parsed = new URL(databaseUrl)
  return decodeURIComponent(parsed.pathname.replace(/^\//, ''))
}

function assertTestDatabase(databaseUrl = process.env.DATABASE_URL): void {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for tenant cleanup')
  }
  const databaseName = databaseNameFromUrl(databaseUrl)
  if (!databaseName.endsWith('_test')) {
    throw new Error(`Refusing to cleanup database "${databaseName}": name must end with _test`)
  }
}

export async function cleanupBackupTenant(tenantId: string): Promise<void> {
  assertTestDatabase()
  await prisma.backupJob.deleteMany({ where: { tenantId } })
  await prisma.backupPolicy.deleteMany({ where: { tenantId } })
  await prisma.user.deleteMany({ where: { tenantId } })
  await prisma.tenant.deleteMany({ where: { id: tenantId } })
}
