import { test as base, expect } from '@playwright/test'
import { clearAuthLimits, token } from './auth'

// Existing browsing journeys now start with a real allowlisted session.
export const test = base.extend({
  page: async ({ page }, runTest) => {
    await clearAuthLimits()
    await token(page.request)
    await runTest(page)
  }
})
export { expect }
