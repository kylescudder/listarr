import { afterEach, expect, test } from 'bun:test'
import { isVerifiedAdmin } from '../src/server/auth-policy'
import { allowedEmails } from '../src/server/env'

const saved = process.env.AUTH_ALLOWED_EMAILS
afterEach(() => {
  process.env.AUTH_ALLOWED_EMAILS = saved
})

test('an empty or blank allowlist admits nobody', () => {
  for (const value of ['', ' ', ',', ' , ']) {
    process.env.AUTH_ALLOWED_EMAILS = value
    expect(allowedEmails()).toEqual([])
    expect(
      isVerifiedAdmin(
        { email: 'operator@example.test', emailVerified: true },
        allowedEmails()
      )
    ).toBe(false)
  }
})

test('only verified addresses on the allowlist are admitted, ignoring case and spaces', () => {
  process.env.AUTH_ALLOWED_EMAILS = ' Operator@Example.test ,other@example.test'
  const list = allowedEmails()
  expect(list).toEqual(['operator@example.test', 'other@example.test'])
  expect(
    isVerifiedAdmin(
      { email: ' OPERATOR@example.test ', emailVerified: true },
      list
    )
  ).toBe(true)
  expect(
    isVerifiedAdmin(
      { email: 'operator@example.test', emailVerified: false },
      list
    )
  ).toBe(false)
  expect(
    isVerifiedAdmin(
      { email: 'stranger@example.test', emailVerified: true },
      list
    )
  ).toBe(false)
  expect(isVerifiedAdmin(null, list)).toBe(false)
})
