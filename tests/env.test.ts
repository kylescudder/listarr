import { expect, test } from 'bun:test'
import { readDatabaseEnv, readEnv } from '../src/server/env'

test('invalid configuration reports variable names without leaking values', () => {
  expect(() =>
    readDatabaseEnv({ DATABASE_URL: 'sensitive-invalid-value' })
  ).toThrow('DATABASE_URL')
  const environment = {
    DATABASE_URL: 'postgres://user:password@localhost/listarr',
    APP_ORIGIN: 'http://localhost:3211',
    BETTER_AUTH_URL: 'http://localhost:3211',
    BETTER_AUTH_SECRET: 'fixture-secret-with-at-least-32-characters',
    BREVO_API_KEY: 'fixture-only',
    AUTH_EMAIL_FROM: 'listarr@example.test',
    AUTH_ALLOWED_EMAILS: ' User@Example.test '
  }
  expect(readEnv(environment).AUTH_ALLOWED_EMAILS).toEqual([
    'user@example.test'
  ])
  expect(() =>
    readEnv({ ...environment, BETTER_AUTH_URL: 'https://other.example.test' })
  ).toThrow('BETTER_AUTH_URL')
  expect(() => readEnv({ ...environment, NODE_ENV: 'production' })).toThrow(
    'BETTER_AUTH_URL'
  )
})
