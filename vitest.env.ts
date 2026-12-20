const DEFAULT_TEST_DATABASE_URL =
  'postgresql://dflow_test:dflow_test@127.0.0.1:55432/dflow_erp_test'

export function applyTestEnv(): string {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DATABASE_URL

  process.env.TEST_DATABASE_URL = testDatabaseUrl
  process.env.DATABASE_URL = testDatabaseUrl
  process.env.NODE_ENV = 'test'
  process.env.JWT_SECRET = 'dflow-test-jwt-secret-bom-baseline'
  process.env.JWT_REFRESH_SECRET = 'dflow-test-jwt-refresh-bom-baseline'
  process.env.LICENSE_KEY = ''
  process.env.LICENSE_SERVER_URL = ''
  process.env.LICENSE_SERVER_KEY = ''

  return testDatabaseUrl
}

applyTestEnv()
