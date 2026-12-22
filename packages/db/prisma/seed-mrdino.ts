import { readFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

const TENANT_NAME = 'МИСТЪР ДИНО И КО ООД'
const TENANT_SLUG = 'mrdino'
const ENABLED_MODULES = ['wms', 'scm', 'mes', 'backup']
const LICENSE_FEATURES = ['module:wms', 'module:scm', 'module:mes', 'module:backup']

type ImportProduct = {
  barsy_article_id: number | string
  name: string
  unit: string
  price: number
  stream: string
  composite?: boolean
}

type ImportBomItem = {
  component_barsy_id: number | string
  quantity: number
  unit: string
}

type ImportBom = {
  product_barsy_id: number | string
  items: ImportBomItem[]
}

type ImportFile = {
  products: ImportProduct[]
  boms: ImportBom[]
}

type SkipRecord = {
  productCode: string
  componentCode: string
  reason: string
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`${name} is required`)
  }
  return value
}

function loadImportFile(filePath: string): ImportFile {
  const raw = readFileSync(filePath, 'utf8')
  const parsed = JSON.parse(raw) as ImportFile
  if (!Array.isArray(parsed.products) || !Array.isArray(parsed.boms)) {
    throw new Error('MRDINO_IMPORT must contain products[] and boms[]')
  }
  return parsed
}

async function upsertActiveBom(tenantId: string, productId: string) {
  const active = await prisma.billOfMaterials.findFirst({
    where: { tenantId, productId, isActive: true }
  })
  if (active) {
    return prisma.billOfMaterials.update({
      where: { id: active.id },
      data: { isActive: true }
    })
  }

  const versionOne = await prisma.billOfMaterials.findUnique({
    where: {
      tenantId_productId_version: { tenantId, productId, version: '1.0' }
    }
  })
  if (versionOne) {
    return prisma.billOfMaterials.update({
      where: { id: versionOne.id },
      data: { isActive: true }
    })
  }

  return prisma.billOfMaterials.create({
    data: {
      tenantId,
      productId,
      version: '1.0',
      isActive: true
    }
  })
}

async function upsertBomItem(
  bomId: string,
  componentId: string,
  quantity: number,
  unit: string
) {
  const existing = await prisma.bomItem.findFirst({
    where: { bomId, componentId }
  })
  if (existing) {
    await prisma.bomItem.update({
      where: { id: existing.id },
      data: { quantity, unit }
    })
    return
  }
  await prisma.bomItem.create({
    data: { bomId, componentId, quantity, unit }
  })
}

export async function seedMrdino() {
  const importPath = requiredEnv('MRDINO_IMPORT')
  const licenseKey = requiredEnv('LICENSE_KEY')
  const adminEmail = requiredEnv('ADMIN_EMAIL')
  const adminPassword = requiredEnv('ADMIN_PASSWORD')
  const catalog = loadImportFile(importPath)

  const tenant = await prisma.tenant.upsert({
    where: { slug: TENANT_SLUG },
    update: {
      name: TENANT_NAME,
      enabledModules: ENABLED_MODULES,
      isActive: true
    },
    create: {
      name: TENANT_NAME,
      slug: TENANT_SLUG,
      enabledModules: ENABLED_MODULES,
      isActive: true
    }
  })

  const hashedPassword = await bcrypt.hash(adminPassword, 10)
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      hashedPassword,
      tenantId: tenant.id,
      role: 'SUPER_ADMIN',
      isActive: true
    },
    create: {
      email: adminEmail,
      hashedPassword,
      firstName: 'Admin',
      lastName: tenant.name,
      role: 'SUPER_ADMIN',
      tenantId: tenant.id,
      isActive: true
    }
  })

  await prisma.licenseKey.upsert({
    where: { tenantId: tenant.id },
    update: {
      key: licenseKey,
      features: LICENSE_FEATURES,
      isActive: true
    },
    create: {
      tenantId: tenant.id,
      key: licenseKey,
      expiresAt: new Date('2027-12-31'),
      features: LICENSE_FEATURES,
      isActive: true
    }
  })

  const warehouse = await prisma.warehouse.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'SKLAD-01' } },
    update: { name: 'Сладкарски цех', isActive: true },
    create: {
      tenantId: tenant.id,
      code: 'SKLAD-01',
      name: 'Сладкарски цех',
      isActive: true
    }
  })

  await prisma.location.upsert({
    where: { warehouseId_code: { warehouseId: warehouse.id, code: 'LOC-01' } },
    update: { locationType: 'STORAGE', isActive: true },
    create: {
      warehouseId: warehouse.id,
      code: 'LOC-01',
      name: 'Основна локация',
      locationType: 'STORAGE',
      isActive: true
    }
  })

  let productsCreated = 0
  let productsUpdated = 0

  for (const row of catalog.products) {
    const code = String(row.barsy_article_id)
    const existing = await prisma.product.findUnique({
      where: { tenantId_code: { tenantId: tenant.id, code } }
    })
    await prisma.product.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code } },
      update: {
        name: row.name,
        unit: row.unit,
        price: row.price,
        category: row.stream,
        isActive: true
      },
      create: {
        tenantId: tenant.id,
        code,
        name: row.name,
        unit: row.unit,
        price: row.price,
        category: row.stream,
        isActive: true
      }
    })
    if (existing) {
      productsUpdated += 1
    } else {
      productsCreated += 1
    }
  }

  let recipes = 0
  let bomRows = 0
  const skipped: SkipRecord[] = []

  for (const bom of catalog.boms) {
    const productCode = String(bom.product_barsy_id)
    const product = await prisma.product.findUnique({
      where: { tenantId_code: { tenantId: tenant.id, code: productCode } }
    })

    if (!product) {
      for (const item of bom.items) {
        skipped.push({
          productCode,
          componentCode: String(item.component_barsy_id),
          reason: `product ${productCode} not found`
        })
      }
      continue
    }

    const recipe = await upsertActiveBom(tenant.id, product.id)
    recipes += 1

    for (const item of bom.items) {
      const componentCode = String(item.component_barsy_id)
      const component = await prisma.product.findUnique({
        where: { tenantId_code: { tenantId: tenant.id, code: componentCode } }
      })
      if (!component) {
        skipped.push({
          productCode,
          componentCode,
          reason: `component ${componentCode} not found`
        })
        continue
      }

      await upsertBomItem(recipe.id, component.id, item.quantity, item.unit)
      bomRows += 1
    }
  }

  console.log('Seed МИСТЪР ДИНО И КО ООД завърши')
  console.log(`  Продукти създадени: ${productsCreated}`)
  console.log(`  Продукти обновени: ${productsUpdated}`)
  console.log(`  Рецепти: ${recipes}`)
  console.log(`  Редове: ${bomRows}`)
  console.log(`  Пропуснати редове: ${skipped.length}`)
  for (const row of skipped) {
    console.log(`    - продукт ${row.productCode}, компонент ${row.componentCode}: ${row.reason}`)
  }

  return {
    tenantId: tenant.id,
    productsCreated,
    productsUpdated,
    recipes,
    bomRows,
    skipped
  }
}

async function main() {
  await seedMrdino()
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
}
