import { afterEach, describe, expect, it } from 'vitest'
import { decryptSecret, encryptSecret } from '../src/services/secret-encryption.service'

const VALID_KEY = 'a'.repeat(64)

describe('integration secret encryption', () => {
  const originalKey = process.env.INTEGRATION_ENCRYPTION_KEY

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.INTEGRATION_ENCRYPTION_KEY
    } else {
      process.env.INTEGRATION_ENCRYPTION_KEY = originalKey
    }
  })

  it('encrypts and decrypts back to the original secret', () => {
    process.env.INTEGRATION_ENCRYPTION_KEY = VALID_KEY
    const cipher = encryptSecret('barsy-password')
    expect(cipher).not.toContain('barsy-password')
    expect(decryptSecret(cipher)).toBe('barsy-password')
  })

  it('rejects a tampered ciphertext', () => {
    process.env.INTEGRATION_ENCRYPTION_KEY = VALID_KEY
    const cipher = encryptSecret('barsy-password')
    const payload = Buffer.from(cipher, 'base64')
    payload[payload.length - 1] = payload[payload.length - 1]! ^ 0xff
    expect(() => decryptSecret(payload.toString('base64'))).toThrow(/подправен|дешифриране/)
  })

  it('throws a clear Bulgarian error when INTEGRATION_ENCRYPTION_KEY is missing', () => {
    delete process.env.INTEGRATION_ENCRYPTION_KEY
    expect(() => encryptSecret('barsy-password')).toThrow(/INTEGRATION_ENCRYPTION_KEY липсва/)
    expect(() => decryptSecret('anything')).toThrow(/INTEGRATION_ENCRYPTION_KEY липсва/)
  })
})
