import { prisma } from '@dflow/db'

function versionPrefix(version: string): number {
  const match = /^(\d+)/.exec(version.trim())
  return match ? Number(match[1]) : 0
}

export async function countProductsWithPendingInactiveRecipe(tenantId: string): Promise<number> {
  const boms = await prisma.billOfMaterials.findMany({
    where: { tenantId },
    select: {
      productId: true,
      version: true,
      isActive: true,
      createdAt: true
    }
  })

  const newestByProduct = new Map<string, { version: string; isActive: boolean; createdAt: Date }>()
  for (const bom of boms) {
    const current = newestByProduct.get(bom.productId)
    if (!current) {
      newestByProduct.set(bom.productId, bom)
      continue
    }
    const prefixDiff = versionPrefix(bom.version) - versionPrefix(current.version)
    if (prefixDiff > 0 || (prefixDiff === 0 && bom.createdAt.getTime() > current.createdAt.getTime())) {
      newestByProduct.set(bom.productId, bom)
    }
  }

  let pending = 0
  for (const bom of newestByProduct.values()) {
    if (!bom.isActive) {
      pending += 1
    }
  }
  return pending
}
