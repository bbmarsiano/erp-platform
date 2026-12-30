export const UNKNOWN_STOCK_SAMPLE_LIMIT = 20

export type BarsyStockClient = {
  listAllStoreAmounts(pageSize?: number): Promise<unknown[]>
}

export type CreateBarsyStockClient = (options: {
  baseUrl: string
  bid: string
  username: string
  password: string
}) => BarsyStockClient

export type StockMirrorDeps = {
  createBarsyClient?: CreateBarsyStockClient
}

export type StockMirrorChange =
  | {
      type: 'stock_mirror_summary'
      updated: number
      unchanged: number
      unknown: number
    }
  | {
      type: 'unknown_stock_articles'
      count: number
      sample: string[]
    }

export type StockMirrorOutcome = {
  changes: StockMirrorChange[]
  error: string | null
}
