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

export async function cleanupIntegrationsTenant(tenantId: string): Promise<void> {
  assertTestDatabase()

  const boms = await prisma.billOfMaterials.findMany({
    where: { tenantId },
    select: { id: true }
  })
  const bomIds = boms.map((row) => row.id)
  if (bomIds.length > 0) {
    await prisma.bomItem.deleteMany({ where: { bomId: { in: bomIds } } })
  }
  await prisma.billOfMaterials.deleteMany({ where: { tenantId } })
  await prisma.stockMovement.deleteMany({ where: { tenantId } })
  await prisma.stockItem.deleteMany({ where: { tenantId } })
  const warehouses = await prisma.warehouse.findMany({
    where: { tenantId },
    select: { id: true }
  })
  const warehouseIds = warehouses.map((row) => row.id)
  if (warehouseIds.length > 0) {
    await prisma.location.deleteMany({ where: { warehouseId: { in: warehouseIds } } })
  }
  await prisma.warehouse.deleteMany({ where: { tenantId } })
  await prisma.integrationSyncRun.deleteMany({ where: { tenantId } })
  await prisma.integrationConnection.deleteMany({ where: { tenantId } })
  await prisma.product.deleteMany({ where: { tenantId } })
  await prisma.tenant.deleteMany({ where: { id: tenantId } })
}
