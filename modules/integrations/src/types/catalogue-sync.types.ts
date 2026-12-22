export const DEFAULT_SYNC_STREAMS = ['СЛАДКАРСКИ ЦЕХ']
export const DEFAULT_FULL_RECIPE_SWEEP_HOURS = 24
export const CATALOGUE_SYNC_KIND = 'catalogue'
export const QUANTITY_TOLERANCE = 1e-9

export type BarsyCatalogueClient = {
  listArticles(extraProperties?: Record<string, unknown>): Promise<unknown[]>
  getArticle(id: number | string): Promise<Record<string, unknown>>
}

export type CreateBarsyCatalogueClient = (options: {
  baseUrl: string
  bid: string
  username: string
  password: string
}) => BarsyCatalogueClient

export type CatalogueSyncSettings = {
  streams: string[]
  fullRecipeSweepHours: number
}

export type CatalogueSyncCursor = {
  lastUpdate?: string
  lastFullSweepAt?: string
}

export type SyncChange =
  | {
      type: 'product_created'
      code: string
      name: string
    }
  | {
      type: 'product_updated'
      code: string
      name: string
      field: 'name' | 'unit' | 'price' | 'category'
      from: string | number | null
      to: string | number | null
    }
  | {
      type: 'recipe_created'
      code: string
      name: string
      version: string
    }
  | {
      type: 'recipe_version_created'
      code: string
      name: string
      version: string
    }
  | {
      type: 'recipe_skipped'
      code: string
      name: string
      reason: string
    }
  | {
      type: 'product_missing_in_barsy'
      code: string
      name: string
      reason: string
    }

export type CatalogueSyncDeps = {
  createBarsyClient?: CreateBarsyCatalogueClient
  now?: () => Date
}
