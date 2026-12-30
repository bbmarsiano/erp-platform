import { BarsyClient, type BarsyClientOptions } from './barsy.client'

export type BarsyClientLike = {
  ping(): Promise<true>
  listArticles(
    extraProperties?: Record<string, unknown>,
    offset?: number,
    limit?: number
  ): Promise<unknown[]>
  listAllArticles(extraProperties?: Record<string, unknown>, pageSize?: number): Promise<unknown[]>
  listAllStoreAmounts(pageSize?: number): Promise<unknown[]>
  getArticle(id: number | string): Promise<Record<string, unknown>>
}

export type BarsyClientFactory = (options: BarsyClientOptions) => BarsyClientLike

let factory: BarsyClientFactory = (options) => new BarsyClient(options)

export function createBarsyClient(options: BarsyClientOptions): BarsyClientLike {
  return factory(options)
}

export function setBarsyClientFactory(next: BarsyClientFactory | null): void {
  factory = next ?? ((options) => new BarsyClient(options))
}
