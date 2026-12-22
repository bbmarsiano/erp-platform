import type { IntegrationConnection } from '@prisma/client'

export type PublicIntegrationConnection = Omit<IntegrationConnection, 'secretCipher'>

export function toPublicConnection(connection: IntegrationConnection): PublicIntegrationConnection {
  const { secretCipher: _secretCipher, ...publicConnection } = connection
  return publicConnection
}
