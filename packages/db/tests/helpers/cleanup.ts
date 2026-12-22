import { prisma } from '@dflow/db'

export async function cleanupTenant(tenantId: string): Promise<void> {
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
  await prisma.product.deleteMany({ where: { tenantId } })
  await prisma.auditLog.deleteMany({ where: { tenantId } })
  await prisma.user.deleteMany({ where: { tenantId } })
  await prisma.licenseKey.deleteMany({ where: { tenantId } })
  await prisma.tenant.deleteMany({ where: { id: tenantId } })
}

export async function cleanupMrdinoTenant(): Promise<void> {
  const tenant = await prisma.tenant.findUnique({ where: { slug: 'mrdino' } })
  if (tenant) {
    await cleanupTenant(tenant.id)
  }
}
