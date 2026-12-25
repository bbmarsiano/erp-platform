import { describe, expect, it } from 'vitest'
import { shouldFetchDashboardPosRegisters } from '../src/lib/tenantModules'

describe('Dashboard POS registers fetch', () => {
  it('does not fetch POS registers when pos is missing from enabledModules', () => {
    expect(
      shouldFetchDashboardPosRegisters({
        licensedFeatures: ['module:pos', 'module:wms'],
        enabledModules: ['wms', 'scm', 'mes', 'backup']
      })
    ).toBe(false)
  })

  it('fetches POS registers when pos is licensed and enabled for the tenant', () => {
    expect(
      shouldFetchDashboardPosRegisters({
        licensedFeatures: ['module:pos'],
        enabledModules: ['wms', 'pos']
      })
    ).toBe(true)
  })
})
