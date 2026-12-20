import { prisma } from '@dflow/db'
import { afterEach, describe, expect, it } from 'vitest'
import { onPosSaleCompleted } from '../src/services/automation.service'
import { cleanupFinanceTenant } from './helpers/cleanup'

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

describe('Finance automation recognizes manufactured products by BOM', () => {
  let tenantId: string | null = null

  afterEach(async () => {
    if (tenantId) {
      await cleanupFinanceTenant(tenantId)
      tenantId = null
    }
  })

  it('treats a product with a BOM as finished goods and posts revenue to account 703', async () => {
    const suffix = uniqueSuffix()
    const tenant = await prisma.tenant.create({
      data: {
        name: `Finance Test ${suffix}`,
        slug: `finance-test-${suffix}`,
        vatRegistered: false,
        enabledModules: ['wms', 'pos', 'finance']
      }
    })
    tenantId = tenant.id

    const user = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: `finance-${suffix}@test.local`,
        hashedPassword: 'unused',
        firstName: 'Finance',
        lastName: 'Tester',
        role: 'MANAGER'
      }
    })

    const cashAccount = await prisma.chartOfAccount.create({
      data: { tenantId: tenant.id, code: '501', name: 'Каса', accountType: 'ASSET' }
    })
    await prisma.chartOfAccount.create({
      data: { tenantId: tenant.id, code: '702', name: 'Приходи стоки', accountType: 'REVENUE' }
    })
    const finishedRevenue = await prisma.chartOfAccount.create({
      data: { tenantId: tenant.id, code: '703', name: 'Приходи продукция', accountType: 'REVENUE' }
    })

    const warehouse = await prisma.warehouse.create({
      data: { tenantId: tenant.id, code: `WH-${suffix}`, name: 'WH' }
    })
    const location = await prisma.location.create({
      data: { warehouseId: warehouse.id, code: `LOC-${suffix}`, name: 'LOC' }
    })
    const register = await prisma.cashRegister.create({
      data: {
        tenantId: tenant.id,
        code: `CASH-${suffix}`,
        name: 'Cash',
        warehouseId: warehouse.id,
        locationId: location.id
      }
    })

    const finished = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: `FG-${suffix}`,
        name: 'Manufactured product',
        category: 'Суровини'
      }
    })
    const component = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        code: `RM-${suffix}`,
        name: 'Component'
      }
    })

    await prisma.billOfMaterials.create({
      data: {
        tenantId: tenant.id,
        productId: finished.id,
        version: '1.0',
        items: {
          create: [{ componentId: component.id, quantity: 1, unit: 'бр.' }]
        }
      }
    })

    const sale = await prisma.sale.create({
      data: {
        tenantId: tenant.id,
        saleNo: `S-${suffix}`,
        cashRegisterId: register.id,
        paymentMethod: 'CASH',
        totalAmount: 120,
        status: 'COMPLETED',
        createdBy: user.id,
        lines: {
          create: [
            {
              productId: finished.id,
              locationId: location.id,
              quantity: 2,
              unitPrice: 60,
              totalPrice: 120
            }
          ]
        }
      }
    })

    await prisma.$transaction(async (tx) => {
      await onPosSaleCompleted(tx, {
        saleId: sale.id,
        userId: user.id,
        tenantId: tenant.id
      })
    })

    const entry = await prisma.journalEntry.findFirst({
      where: { tenantId: tenant.id, sourceType: 'POS_SALE', sourceId: sale.id },
      include: { lines: true }
    })

    expect(entry).toBeTruthy()
    const revenueLine = entry?.lines.find((line) => Number(line.credit) > 0)
    expect(revenueLine?.accountId).toBe(finishedRevenue.id)
    expect(revenueLine?.accountId).not.toBe(cashAccount.id)

    const goodsRevenue = await prisma.chartOfAccount.findFirst({
      where: { tenantId: tenant.id, code: '702' }
    })
    expect(entry?.lines.some((line) => line.accountId === goodsRevenue?.id)).toBe(false)
  })
})
