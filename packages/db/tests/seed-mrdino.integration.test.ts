import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { prisma } from '@dflow/db'
import bcrypt from 'bcryptjs'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanupTenant, cleanupTenantBySlug } from './helpers/cleanup'

const dbRoot = path.resolve(__dirname, '..')
const ADMIN_EMAIL = 'admin-mrdino-seed@test.local'
const ADMIN_PASSWORD = 'MrdinoTest2026'
const SUPPORT_EMAIL = 'support-mrdino-seed@test.local'
const SUPPORT_PASSWORD = 'MrdinoSupport2026'
const LICENSE_KEY = 'MRDINO-TEST-LICENSE-KEY'
const OTHER_TENANT_SLUG = 'mrdino-other-tenant'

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

function writeCatalog(catalog: unknown): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'mrdino-seed-'))
  const importPath = path.join(dir, 'catalog.json')
  writeFileSync(importPath, JSON.stringify(catalog, null, 2))
  return importPath
}

function runSeedProcess(importPath: string, extraEnv: Record<string, string> = {}) {
  return spawnSync('pnpm', ['exec', 'tsx', 'prisma/seed-mrdino.ts'], {
    cwd: dbRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL,
      MRDINO_IMPORT: importPath,
      LICENSE_KEY,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      SUPPORT_EMAIL: '',
      SUPPORT_PASSWORD: '',
      ...extraEnv
    }
  })
}

function runSeed(importPath: string, extraEnv: Record<string, string> = {}) {
  const result = runSeedProcess(importPath, extraEnv)
  if (result.status !== 0) {
    throw new Error(`seed-mrdino failed:\n${result.stdout}\n${result.stderr}`)
  }
  return `${result.stdout}\n${result.stderr}`
}

async function loadFinishedRecipe() {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'mrdino' } })
  const finished = await prisma.product.findUniqueOrThrow({
    where: { tenantId_code: { tenantId: tenant.id, code: '1827' } }
  })
  const boms = await prisma.billOfMaterials.findMany({
    where: { tenantId: tenant.id, productId: finished.id },
    include: { items: true }
  })
  return { tenant, finished, boms }
}

describe('Mr. Dino catalogue seed', () => {
  beforeEach(async () => {
    await cleanupTenantBySlug('mrdino')
    await cleanupTenantBySlug(OTHER_TENANT_SLUG)
  })

  afterAll(async () => {
    await cleanupTenantBySlug('mrdino')
    await cleanupTenantBySlug(OTHER_TENANT_SLUG)
    await prisma.$disconnect()
  })

  it('loads products and recipes, stays idempotent, and keeps one active recipe per product', async () => {
    const importPath = writeCatalog(sampleCatalog)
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
    expect(admin.role).toBe('ADMIN')

    const license = await prisma.licenseKey.findUniqueOrThrow({ where: { tenantId: tenant.id } })
    expect(license.key).toBe(LICENSE_KEY)
    expect(license.expiresAt.toISOString().startsWith('2099-12-31')).toBe(true)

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
    expect(finished?.unit).toBe('бр.')
    expect(finished?.price).toBe(2.58)
    expect(finished?.category).toBe('СЛАДКАРСКИ ЦЕХ')
    expect(finished?.isActive).toBe(true)
    expect(component?.name).toBe('МАСКАРПОНЕ')
    expect(component?.unit).toBe('кг')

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

  it('leaves an unchanged recipe untouched on a second run', async () => {
    const importPath = writeCatalog(sampleCatalog)
    runSeed(importPath)

    const before = await loadFinishedRecipe()
    expect(before.boms).toHaveLength(1)
    const bomId = before.boms[0]!.id
    const itemSnapshot = before.boms[0]!.items.map((item) => ({
      id: item.id,
      componentId: item.componentId,
      quantity: item.quantity,
      unit: item.unit
    }))

    const secondOutput = runSeed(importPath)
    expect(secondOutput).toMatch(/Рецепти непроменени: 1/)

    const after = await loadFinishedRecipe()
    expect(after.boms).toHaveLength(1)
    expect(after.boms[0]?.id).toBe(bomId)
    expect(after.boms[0]?.isActive).toBe(true)
    expect(
      after.boms[0]?.items.map((item) => ({
        id: item.id,
        componentId: item.componentId,
        quantity: item.quantity,
        unit: item.unit
      }))
    ).toEqual(itemSnapshot)
  })

  it('aborts when a recipe quantity changes and leaves the active BOM untouched', async () => {
    const importPath = writeCatalog(sampleCatalog)
    runSeed(importPath)

    const before = await loadFinishedRecipe()
    const bomId = before.boms[0]!.id
    const originalQuantity = before.boms[0]!.items[0]!.quantity
    const originalItemId = before.boms[0]!.items[0]!.id

    const changedCatalog = structuredClone(sampleCatalog)
    changedCatalog.boms[0]!.items[0]!.quantity = 0.05
    const result = runSeedProcess(writeCatalog(changedCatalog))

    expect(result.status).not.toBe(0)
    const output = `${result.stdout}\n${result.stderr}`
    expect(output).toMatch(/1827/)
    expect(output).toMatch(/ТИРАМИСУ ПЛАСТИКА/)
    expect(output).toMatch(/POST \/api\/mes\/bom\/:id\/clone/)
    expect(output).toMatch(/\/activate/)
    expect(output).toMatch(/Продуктите вече са записани/)
    expect(output).toMatch(/Повторното пускане след коригиране на рецептурите е безопасно/)

    const after = await loadFinishedRecipe()
    expect(after.boms).toHaveLength(1)
    expect(after.boms[0]?.id).toBe(bomId)
    expect(after.boms[0]?.isActive).toBe(true)
    expect(after.boms[0]?.items).toHaveLength(1)
    expect(after.boms[0]?.items[0]?.id).toBe(originalItemId)
    expect(after.boms[0]?.items[0]?.quantity).toBe(originalQuantity)
  })

  it('aborts when a recipe component is removed and leaves the active BOM untouched', async () => {
    const importPath = writeCatalog(sampleCatalog)
    runSeed(importPath)

    const before = await loadFinishedRecipe()
    const bomId = before.boms[0]!.id
    const originalItemId = before.boms[0]!.items[0]!.id
    const originalComponentId = before.boms[0]!.items[0]!.componentId

    const reducedCatalog = structuredClone(sampleCatalog)
    reducedCatalog.boms[0]!.items = [{ component_barsy_id: 9999, quantity: 1, unit: 'бр' }]
    const result = runSeedProcess(writeCatalog(reducedCatalog))

    expect(result.status).not.toBe(0)
    const output = `${result.stdout}\n${result.stderr}`
    expect(output).toMatch(/1827/)
    expect(output).toMatch(/ТИРАМИСУ ПЛАСТИКА/)
    expect(output).toMatch(/POST \/api\/mes\/bom\/:id\/clone/)

    const after = await loadFinishedRecipe()
    expect(after.boms).toHaveLength(1)
    expect(after.boms[0]?.id).toBe(bomId)
    expect(after.boms[0]?.items).toHaveLength(1)
    expect(after.boms[0]?.items[0]?.id).toBe(originalItemId)
    expect(after.boms[0]?.items[0]?.componentId).toBe(originalComponentId)
  })

  it('creates the client admin as ADMIN and optional support as SUPER_ADMIN', async () => {
    const importPath = writeCatalog(sampleCatalog)
    runSeed(importPath, {
      SUPPORT_EMAIL,
      SUPPORT_PASSWORD
    })

    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'mrdino' } })
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } })
    const support = await prisma.user.findUniqueOrThrow({ where: { email: SUPPORT_EMAIL } })

    expect(admin.tenantId).toBe(tenant.id)
    expect(admin.role).toBe('ADMIN')
    expect(support.tenantId).toBe(tenant.id)
    expect(support.role).toBe('SUPER_ADMIN')
  })

  it('aborts when ADMIN_EMAIL already belongs to another tenant and does not move the user', async () => {
    const otherTenant = await prisma.tenant.create({
      data: {
        name: 'Other tenant',
        slug: OTHER_TENANT_SLUG
      }
    })
    const otherUser = await prisma.user.create({
      data: {
        tenantId: otherTenant.id,
        email: ADMIN_EMAIL,
        hashedPassword: await bcrypt.hash('other-password', 4),
        firstName: 'Other',
        lastName: 'Admin',
        role: 'ADMIN',
        isActive: true
      }
    })

    const result = runSeedProcess(writeCatalog(sampleCatalog))
    expect(result.status).not.toBe(0)
    expect(`${result.stdout}\n${result.stderr}`).toMatch(ADMIN_EMAIL)

    const unchanged = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } })
    expect(unchanged.id).toBe(otherUser.id)
    expect(unchanged.tenantId).toBe(otherTenant.id)
    expect(unchanged.role).toBe('ADMIN')

    const mrdino = await prisma.tenant.findUnique({ where: { slug: 'mrdino' } })
    if (mrdino) {
      const movedUsers = await prisma.user.count({ where: { tenantId: mrdino.id } })
      expect(movedUsers).toBe(0)
    }

    await cleanupTenant(otherTenant.id)
  })

  it('aborts when a product has only inactive BOM versions and does not create version 1.0', async () => {
    const importPath = writeCatalog(sampleCatalog)
    runSeed(importPath)

    const before = await loadFinishedRecipe()
    expect(before.boms).toHaveLength(1)
    await prisma.billOfMaterials.update({
      where: { id: before.boms[0]!.id },
      data: { isActive: false }
    })

    const result = runSeedProcess(importPath)
    expect(result.status).not.toBe(0)
    const output = `${result.stdout}\n${result.stderr}`
    expect(output).toMatch(/1827/)
    expect(output).toMatch(/ТИРАМИСУ ПЛАСТИКА/)
    expect(output).toMatch(/деактивирани версии/)
    expect(output).toMatch(/управлява през API-то, не през seed/)
    expect(output).not.toMatch(/P2002/)

    const after = await loadFinishedRecipe()
    expect(after.boms).toHaveLength(1)
    expect(after.boms[0]?.id).toBe(before.boms[0]!.id)
    expect(after.boms[0]?.version).toBe('1.0')
    expect(after.boms[0]?.isActive).toBe(false)
  })

  it('skips a recipe whose components cannot be resolved and does not create a BOM', async () => {
    const catalog = {
      products: [
        {
          barsy_article_id: 3001,
          name: 'ПРАЗНА РЕЦЕПТА',
          unit: 'бр',
          price: 1.5,
          stream: 'СЛАДКАРСКИ ЦЕХ',
          composite: true
        }
      ],
      boms: [
        {
          product_barsy_id: 3001,
          items: [
            { component_barsy_id: 9998, quantity: 1, unit: 'кг' },
            { component_barsy_id: 9997, quantity: 2, unit: 'бр' }
          ]
        }
      ]
    }

    const output = runSeed(writeCatalog(catalog))
    expect(output).toMatch(/Рецепти пропуснати \(без компоненти\): 1/)
    expect(output).toMatch(/recipe has no resolvable components/)
    expect(output).toMatch(/component 9998 not found/)
    expect(output).toMatch(/component 9997 not found/)

    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'mrdino' } })
    const product = await prisma.product.findUniqueOrThrow({
      where: { tenantId_code: { tenantId: tenant.id, code: '3001' } }
    })
    const boms = await prisma.billOfMaterials.findMany({
      where: { tenantId: tenant.id, productId: product.id }
    })
    expect(boms).toHaveLength(0)
  })

  it('includes the already-written products sentence when aborting on a recipe conflict', async () => {
    const importPath = writeCatalog(sampleCatalog)
    runSeed(importPath)

    const changedCatalog = structuredClone(sampleCatalog)
    changedCatalog.boms[0]!.items[0]!.quantity = 0.08
    const result = runSeedProcess(writeCatalog(changedCatalog))

    expect(result.status).not.toBe(0)
    const output = `${result.stdout}\n${result.stderr}`
    expect(output).toMatch(/Продуктите вече са записани/)
    expect(output).toMatch(/Повторното пускане след коригиране на рецептурите е безопасно/)
  })

  it('refuses cleanup when DATABASE_URL does not point at a *_test database', async () => {
    const originalUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = 'postgresql://dimitarmitrev@localhost:5432/erp_dev'
    try {
      await expect(cleanupTenant('tenant-id-does-not-matter')).rejects.toThrow(/_test/)
    } finally {
      process.env.DATABASE_URL = originalUrl
    }
  })
})
