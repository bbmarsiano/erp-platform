import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { prisma } from '@dflow/db'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cleanupMrdinoTenant } from './helpers/cleanup'

const dbRoot = path.resolve(__dirname, '..')
const ADMIN_EMAIL = 'admin-mrdino-seed@test.local'
const ADMIN_PASSWORD = 'MrdinoTest2026'
const LICENSE_KEY = 'MRDINO-TEST-LICENSE-KEY'

const sampleCatalog = {
  products: [
    {
      barsy_article_id: 1827,
      name: 'ТИРАМИСУ ПЛАСТИКА',
      unit: 'бр',
      price: 2.58,
      stream: 'СЛАДКАРСКИ ЦЕХ',
      composite: true
    },
    {
      barsy_article_id: 2185,
      name: 'МАСКАРПОНЕ',
      unit: 'кг',
      price: 12.4,
      stream: 'СЛАДКАРСКИ ЦЕХ',
      composite: false
    }
  ],
  boms: [
    {
      product_barsy_id: 1827,
      items: [
        { component_barsy_id: 2185, quantity: 0.02, unit: 'кг' },
        { component_barsy_id: 9999, quantity: 1, unit: 'бр' }
      ]
    }
  ]
}

function runSeed(importPath: string) {
  const result = spawnSync('pnpm', ['exec', 'tsx', 'prisma/seed-mrdino.ts'], {
    cwd: dbRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL,
      MRDINO_IMPORT: importPath,
      LICENSE_KEY,
      ADMIN_EMAIL,
      ADMIN_PASSWORD
    }
  })

  if (result.status !== 0) {
    throw new Error(`seed-mrdino failed:\n${result.stdout}\n${result.stderr}`)
  }

  return `${result.stdout}\n${result.stderr}`
}

describe('Mr. Dino catalogue seed', () => {
  let importPath: string

  beforeAll(async () => {
    await cleanupMrdinoTenant()
    const dir = mkdtempSync(path.join(tmpdir(), 'mrdino-seed-'))
    importPath = path.join(dir, 'catalog.json')
    writeFileSync(importPath, JSON.stringify(sampleCatalog, null, 2))
  })

  afterAll(async () => {
    await cleanupMrdinoTenant()
    await prisma.$disconnect()
  })

  it('loads products and recipes, stays idempotent, and keeps one active recipe per product', async () => {
    const firstOutput = runSeed(importPath)
    expect(firstOutput).toMatch(/Продукти създадени: 2/)
    expect(firstOutput).toMatch(/Рецепти: 1/)
    expect(firstOutput).toMatch(/Редове: 1/)
    expect(firstOutput).toMatch(/Пропуснати редове: 1/)
    expect(firstOutput).toMatch(/component 9999 not found/)

    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'mrdino' } })
    expect(tenant.name).toBe('МИСТЪР ДИНО И КО ООД')
    expect(tenant.enabledModules).toEqual(['wms', 'scm', 'mes', 'backup'])

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } })
    expect(admin.tenantId).toBe(tenant.id)
    expect(admin.role).toBe('SUPER_ADMIN')

    const license = await prisma.licenseKey.findUniqueOrThrow({ where: { tenantId: tenant.id } })
    expect(license.key).toBe(LICENSE_KEY)

    const warehouse = await prisma.warehouse.findUniqueOrThrow({
      where: { tenantId_code: { tenantId: tenant.id, code: 'SKLAD-01' } }
    })
    expect(warehouse.name).toBe('Сладкарски цех')
    const location = await prisma.location.findUniqueOrThrow({
      where: { warehouseId_code: { warehouseId: warehouse.id, code: 'LOC-01' } }
    })
    expect(location.locationType).toBe('STORAGE')

    const products = await prisma.product.findMany({
      where: { tenantId: tenant.id },
      orderBy: { code: 'asc' }
    })
    expect(products).toHaveLength(2)
    expect(products.map((row) => row.code)).toEqual(['1827', '2185'])

    const finished = products.find((row) => row.code === '1827')
    const component = products.find((row) => row.code === '2185')
    expect(finished?.name).toBe('ТИРАМИСУ ПЛАСТИКА')
    expect(finished?.unit).toBe('бр')
    expect(finished?.price).toBe(2.58)
    expect(finished?.category).toBe('СЛАДКАРСКИ ЦЕХ')
    expect(finished?.isActive).toBe(true)
    expect(component?.name).toBe('МАСКАРПОНЕ')

    const bomsAfterFirst = await prisma.billOfMaterials.findMany({
      where: { tenantId: tenant.id, productId: finished!.id },
      include: { items: true }
    })
    expect(bomsAfterFirst).toHaveLength(1)
    expect(bomsAfterFirst[0]?.version).toBe('1.0')
    expect(bomsAfterFirst[0]?.isActive).toBe(true)
    expect(bomsAfterFirst[0]?.items).toHaveLength(1)
    expect(bomsAfterFirst[0]?.items[0]?.componentId).toBe(component!.id)
    expect(bomsAfterFirst[0]?.items[0]?.quantity).toBe(0.02)
    expect(bomsAfterFirst[0]?.items[0]?.unit).toBe('кг')

    const cashRegisters = await prisma.cashRegister.count({ where: { tenantId: tenant.id } })
    expect(cashRegisters).toBe(0)

    const secondOutput = runSeed(importPath)
    expect(secondOutput).toMatch(/Продукти създадени: 0/)
    expect(secondOutput).toMatch(/Продукти обновени: 2/)

    const productsAfterSecond = await prisma.product.findMany({ where: { tenantId: tenant.id } })
    expect(productsAfterSecond).toHaveLength(2)

    const bomsAfterSecond = await prisma.billOfMaterials.findMany({
      where: { tenantId: tenant.id, productId: finished!.id },
      include: { items: true }
    })
    expect(bomsAfterSecond).toHaveLength(1)
    expect(bomsAfterSecond.filter((row) => row.isActive)).toHaveLength(1)
    expect(bomsAfterSecond[0]?.id).toBe(bomsAfterFirst[0]?.id)
    expect(bomsAfterSecond[0]?.items).toHaveLength(1)

    const warehouses = await prisma.warehouse.count({ where: { tenantId: tenant.id } })
    const locations = await prisma.location.count({ where: { warehouseId: warehouse.id } })
    expect(warehouses).toBe(1)
    expect(locations).toBe(1)
  })
})
