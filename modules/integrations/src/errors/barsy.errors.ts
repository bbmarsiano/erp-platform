export class BarsyPermissionError extends Error {
  readonly method: string
  readonly rights: string
  readonly statusCode = 501

  constructor(method: string, rights: string) {
    super(`Barsy отказа метод ${method}: липсват права. ${rights}`)
    this.name = 'BarsyPermissionError'
    this.method = method
    this.rights = rights
  }
}

export class BarsyHttpError extends Error {
  readonly method: string
  readonly statusCode: number

  constructor(method: string, statusCode: number, message: string) {
    super(`Barsy заявка ${method} върна HTTP ${statusCode}: ${message}`)
    this.name = 'BarsyHttpError'
    this.method = method
    this.statusCode = statusCode
  }
}

export class BarsyNetworkError extends Error {
  readonly method: string

  constructor(method: string, message: string) {
    super(`Barsy заявка ${method} не успя: ${message}`)
    this.name = 'BarsyNetworkError'
    this.method = method
  }
}
