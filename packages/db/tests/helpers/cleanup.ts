import { prisma } from '@dflow/db'

function databaseNameFromUrl(databaseUrl: string): string {
  const parsed = new URL(databaseUrl)
  return decodeURIComponent(parsed.pathname.replace(/^\//, ''))
}

export function assertTestDatabase(databaseUrl = process.env.DATABASE_URL): void {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for tenant cleanup')
  }

  const databaseName = databaseNameFromUrl(databaseUrl)
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to cleanup database "${databaseName}": name must end with _test`
    )
  }
}

export async function cleanupTenant(tenantId: string): Promise<void> {
  assertTestDatabase()

  const workOrders = await prisma.workOrder.findMany({
    where: { tenantId },
    select: { id: true }
  })
  const workOrderIds = workOrders.map((row) => row.id)

  if (workOrderIds.length > 0) {
    await prisma.materialConsumption.deleteMany({ where: { workOrderId: { in: workOrderIds } } })
  }

  await prisma.workOrder.deleteMany({ where: { tenantId } })

  const boms = await prisma.billOfMaterials.findMany({
    where: { tenantId },
    select: { id: true }
  })
  const bomIds = boms.map((row) => row.id)
  if (bomIds.length > 0) {
    await prisma.bomItem.deleteMany({ where: { bomId: { in: bomIds } } })
  }
  await prisma.billOfMaterials.deleteMany({ where: { tenantId } })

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
  await prisma.auditLog.deleteMany({ where: { tenantId } })
  await prisma.user.deleteMany({ where: { tenantId } })
  await prisma.licenseKey.deleteMany({ where: { tenantId } })
  await prisma.tenant.deleteMany({ where: { id: tenantId } })
}

export async function cleanupTenantBySlug(slug: string): Promise<void> {
  assertTestDatabase()
  const tenant = await prisma.tenant.findUnique({ where: { slug } })
  if (tenant) {
    await cleanupTenant(tenant.id)
  }
}
