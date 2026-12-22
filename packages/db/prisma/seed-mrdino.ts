import { readFileSync } from 'node:fs'
import { PrismaClient, type Product } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

const TENANT_NAME = 'МИСТЪР ДИНО И КО ООД'
const TENANT_SLUG = 'mrdino'
const ENABLED_MODULES = ['wms', 'scm', 'mes', 'backup']
const LICENSE_FEATURES = ['module:wms', 'module:scm', 'module:mes', 'module:backup']
const LICENSE_EXPIRES_AT = new Date('2099-12-31')
const QUANTITY_TOLERANCE = 1e-9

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

type ConflictReason = 'active-mismatch' | 'inactive-versions'

type ResolvedBomItem = {
  componentId: string
  quantity: number
  unit: string
}

type PlannedRecipe = {
  product: Product
  items: ResolvedBomItem[]
}

type ConflictingProduct = {
  code: string
  name: string
  reason: ConflictReason
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`${name} is required`)
  }
  return value
}

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value || undefined
}

function normalizeUnit(unit: string): string {
  return unit === 'бр' ? 'бр.' : unit
}

function loadImportFile(filePath: string): ImportFile {
  const raw = readFileSync(filePath, 'utf8')
  const parsed = JSON.parse(raw) as ImportFile
  if (!Array.isArray(parsed.products) || !Array.isArray(parsed.boms)) {
    throw new Error('MRDINO_IMPORT must contain products[] and boms[]')
  }
  return parsed
}

async function assertEmailAvailableForTenant(email: string, tenantId: string): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing && existing.tenantId !== tenantId) {
    throw new Error(
      `Потребител с имейл ${email} вече съществува при друг наемател и няма да бъде преместен.`
    )
  }
}

async function upsertTenantUser(params: {
  email: string
  password: string
  tenantId: string
  tenantName: string
  role: 'ADMIN' | 'SUPER_ADMIN'
  firstName: string
}) {
  await assertEmailAvailableForTenant(params.email, params.tenantId)
  const hashedPassword = await bcrypt.hash(params.password, 10)
  await prisma.user.upsert({
    where: { email: params.email },
    update: {
      hashedPassword,
      role: params.role,
      isActive: true
    },
    create: {
      email: params.email,
      hashedPassword,
      firstName: params.firstName,
      lastName: params.tenantName,
      role: params.role,
      tenantId: params.tenantId,
      isActive: true
    }
  })
}

function compositionsMatch(
  existing: Array<{ componentId: string; quantity: number; unit: string | null }>,
  incoming: ResolvedBomItem[]
): boolean {
  if (existing.length !== incoming.length) {
    return false
  }

  const existingByComponent = new Map(existing.map((item) => [item.componentId, item]))
  for (const item of incoming) {
    const current = existingByComponent.get(item.componentId)
    if (!current) {
      return false
    }
    if (Math.abs(current.quantity - item.quantity) > QUANTITY_TOLERANCE) {
      return false
    }
    if ((current.unit ?? '') !== item.unit) {
      return false
    }
  }
  return true
}

function formatConflictProducts(products: ConflictingProduct[]): string {
  return products.map((product) => `${product.code} (${product.name})`).join(', ')
}

function recipeConflictError(products: ConflictingProduct[]): Error {
  const activeMismatch = products.filter((product) => product.reason === 'active-mismatch')
  const inactiveVersions = products.filter((product) => product.reason === 'inactive-versions')
  const sections: string[] = ['Конфликт при рецептури.']

  if (activeMismatch.length > 0) {
    sections.push(
      `Съществуващи активни рецептури се различават от импорта за: ${formatConflictProducts(activeMismatch)}. ` +
        'Промени по съществуващи рецептури се правят през POST /api/mes/bom/:id/clone и /activate, не през seed.'
    )
  }

  if (inactiveVersions.length > 0) {
    sections.push(
      `Продукти с деактивирани версии и без активна рецептура: ${formatConflictProducts(inactiveVersions)}. ` +
        'Продуктът има деактивирани версии и рецептурата му се управлява през API-то, не през seed.'
    )
  }

  sections.push(
    'Продуктите вече са записани. Повторното пускане след коригиране на рецептурите е безопасно.'
  )

  return new Error(sections.join(' '))
}

export async function seedMrdino() {
  const importPath = requiredEnv('MRDINO_IMPORT')
  const licenseKey = requiredEnv('LICENSE_KEY')
  const adminEmail = requiredEnv('ADMIN_EMAIL')
  const adminPassword = requiredEnv('ADMIN_PASSWORD')
  const supportEmail = optionalEnv('SUPPORT_EMAIL')
  const supportPassword = optionalEnv('SUPPORT_PASSWORD')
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

  await upsertTenantUser({
    email: adminEmail,
    password: adminPassword,
    tenantId: tenant.id,
    tenantName: tenant.name,
    role: 'ADMIN',
    firstName: 'Admin'
  })

  if (supportEmail && supportPassword) {
    await upsertTenantUser({
      email: supportEmail,
      password: supportPassword,
      tenantId: tenant.id,
      tenantName: tenant.name,
      role: 'SUPER_ADMIN',
      firstName: 'Support'
    })
  }

  await prisma.licenseKey.upsert({
    where: { tenantId: tenant.id },
    update: {
      key: licenseKey,
      features: LICENSE_FEATURES,
      expiresAt: LICENSE_EXPIRES_AT,
      isActive: true
    },
    create: {
      tenantId: tenant.id,
      key: licenseKey,
      expiresAt: LICENSE_EXPIRES_AT,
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

  const productsByCode = new Map(
    (await prisma.product.findMany({ where: { tenantId: tenant.id } })).map((product) => [
      product.code,
      product
    ])
  )

  let productsCreated = 0
  let productsUpdated = 0

  for (const row of catalog.products) {
    const code = String(row.barsy_article_id)
    const unit = normalizeUnit(row.unit)
    const existing = productsByCode.get(code)
    const saved = await prisma.product.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code } },
      update: {
        name: row.name,
        unit,
        price: row.price,
        category: row.stream,
        isActive: true
      },
      create: {
        tenantId: tenant.id,
        code,
        name: row.name,
        unit,
        price: row.price,
        category: row.stream,
        isActive: true
      }
    })
    productsByCode.set(code, saved)
    if (existing) {
      productsUpdated += 1
    } else {
      productsCreated += 1
    }
  }

  const skipped: SkipRecord[] = []
  const planned: PlannedRecipe[] = []
  let recipesSkippedNoComponents = 0

  for (const bom of catalog.boms) {
    const productCode = String(bom.product_barsy_id)
    const product = productsByCode.get(productCode)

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

    const items: ResolvedBomItem[] = []
    for (const item of bom.items) {
      const componentCode = String(item.component_barsy_id)
      const component = productsByCode.get(componentCode)
      if (!component) {
        skipped.push({
          productCode,
          componentCode,
          reason: `component ${componentCode} not found`
        })
        continue
      }
      items.push({
        componentId: component.id,
        quantity: item.quantity,
        unit: normalizeUnit(item.unit)
      })
    }

    planned.push({ product, items })
  }

  const existingBoms = await prisma.billOfMaterials.findMany({
    where: { tenantId: tenant.id },
    include: { items: true }
  })
  const bomsByProductId = new Map<string, typeof existingBoms>()
  for (const bom of existingBoms) {
    const list = bomsByProductId.get(bom.productId) ?? []
    list.push(bom)
    bomsByProductId.set(bom.productId, list)
  }

  const toCreate: PlannedRecipe[] = []
  let recipesUnchanged = 0
  let unchangedRows = 0
  const conflicts: ConflictingProduct[] = []

  for (const recipe of planned) {
    const productBoms = bomsByProductId.get(recipe.product.id) ?? []
    const active = productBoms.find((bom) => bom.isActive)

    if (recipe.items.length === 0 && productBoms.length === 0) {
      skipped.push({
        productCode: recipe.product.code,
        componentCode: '',
        reason: 'recipe has no resolvable components'
      })
      recipesSkippedNoComponents += 1
      continue
    }

    if (productBoms.length === 0) {
      toCreate.push(recipe)
      continue
    }

    if (!active) {
      conflicts.push({
        code: recipe.product.code,
        name: recipe.product.name,
        reason: 'inactive-versions'
      })
      continue
    }

    if (compositionsMatch(active.items, recipe.items)) {
      recipesUnchanged += 1
      unchangedRows += recipe.items.length
      continue
    }

    conflicts.push({
      code: recipe.product.code,
      name: recipe.product.name,
      reason: 'active-mismatch'
    })
  }

  if (conflicts.length > 0) {
    throw recipeConflictError(conflicts)
  }

  let recipesCreated = 0
  let createdRows = 0

  for (const recipe of toCreate) {
    await prisma.billOfMaterials.create({
      data: {
        tenantId: tenant.id,
        productId: recipe.product.id,
        version: '1.0',
        isActive: true,
        items: {
          create: recipe.items.map((item) => ({
            componentId: item.componentId,
            quantity: item.quantity,
            unit: item.unit
          }))
        }
      }
    })
    recipesCreated += 1
    createdRows += recipe.items.length
  }

  const recipes = recipesCreated + recipesUnchanged
  const bomRows = createdRows + unchangedRows

  console.log('Seed МИСТЪР ДИНО И КО ООД завърши')
  console.log(`  Продукти създадени: ${productsCreated}`)
  console.log(`  Продукти обновени: ${productsUpdated}`)
  console.log(`  Рецепти: ${recipes}`)
  console.log(`  Рецепти създадени: ${recipesCreated}`)
  console.log(`  Рецепти непроменени: ${recipesUnchanged}`)
  console.log(`  Рецепти пропуснати (без компоненти): ${recipesSkippedNoComponents}`)
  console.log(`  Редове: ${bomRows}`)
  console.log(`  Пропуснати редове: ${skipped.length}`)
  for (const row of skipped) {
    if (row.reason === 'recipe has no resolvable components') {
      console.log(`    - продукт ${row.productCode}: ${row.reason}`)
    } else {
      console.log(`    - продукт ${row.productCode}, компонент ${row.componentCode}: ${row.reason}`)
    }
  }

  return {
    tenantId: tenant.id,
    productsCreated,
    productsUpdated,
    recipes,
    recipesCreated,
    recipesUnchanged,
    recipesSkippedNoComponents,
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
