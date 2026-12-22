import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16
const KEY_HEX_LENGTH = 64

function requireIntegrationEncryptionKey(): Buffer {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY?.trim()
  if (!raw) {
    throw new Error(
      'INTEGRATION_ENCRYPTION_KEY липсва. Задайте 64 hex символа (openssl rand -hex 32).'
    )
  }
  if (raw.length !== KEY_HEX_LENGTH || !/^[0-9a-fA-F]+$/.test(raw)) {
    throw new Error(
      'INTEGRATION_ENCRYPTION_KEY е с грешна дължина. Очакват се 64 hex символа (openssl rand -hex 32).'
    )
  }
  return Buffer.from(raw, 'hex')
}

export function encryptSecret(plainText: string): string {
  const key = requireIntegrationEncryptionKey()
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return Buffer.concat([iv, authTag, ciphertext]).toString('base64')
}

export function decryptSecret(secretCipher: string): string {
  const key = requireIntegrationEncryptionKey()
  const payload = Buffer.from(secretCipher, 'base64')

  if (payload.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error('Невалиден шифротекст — стойността е твърде малка или повредена.')
  }

  const iv = payload.subarray(0, IV_LENGTH)
  const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH)
  const ciphertext = payload.subarray(IV_LENGTH + AUTH_TAG_LENGTH)

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv)
    decipher.setAuthTag(authTag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  } catch {
    throw new Error('Неуспешно дешифриране на тайната. Шифротекстът е подправен или ключът е грешен.')
  }
}
