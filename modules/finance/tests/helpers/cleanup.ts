import { prisma } from '@dflow/db'

export async function cleanupFinanceTenant(tenantId: string): Promise<void> {
  const entries = await prisma.journalEntry.findMany({
    where: { tenantId },
    select: { id: true }
  })
  const entryIds = entries.map((row) => row.id)
  if (entryIds.length > 0) {
    await prisma.journalEntryLine.deleteMany({ where: { journalEntryId: { in: entryIds } } })
  }
  await prisma.journalEntry.deleteMany({ where: { tenantId } })

  const invoices = await prisma.invoice.findMany({ where: { tenantId }, select: { id: true } })
  const invoiceIds = invoices.map((row) => row.id)
  if (invoiceIds.length > 0) {
    await prisma.invoiceLine.deleteMany({ where: { invoiceId: { in: invoiceIds } } })
  }
  await prisma.receivable.deleteMany({ where: { tenantId } })
  await prisma.payable.deleteMany({ where: { tenantId } })
  await prisma.invoice.deleteMany({ where: { tenantId } })

  const sales = await prisma.sale.findMany({ where: { tenantId }, select: { id: true } })
  const saleIds = sales.map((row) => row.id)
  if (saleIds.length > 0) {
    await prisma.saleLine.deleteMany({ where: { saleId: { in: saleIds } } })
  }
  await prisma.sale.deleteMany({ where: { tenantId } })
  await prisma.cashRegister.deleteMany({ where: { tenantId } })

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
  await prisma.chartOfAccount.deleteMany({ where: { tenantId } })
  await prisma.financialPeriod.deleteMany({ where: { tenantId } })
  await prisma.documentSequence.deleteMany({ where: { tenantId } })
  await prisma.user.deleteMany({ where: { tenantId } })
  await prisma.tenant.deleteMany({ where: { id: tenantId } })
}
