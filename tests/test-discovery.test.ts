import { expect, test } from 'bun:test'

// `bun run test` runs tests/, e2e/run.ts runs integration/, and Playwright
// runs e2e/*.spec.ts. A test file anywhere else would silently never run.
const runners: [RegExp, string][] = [
  [/^tests\/.+\.test\.ts$/, 'bun run test'],
  [/^integration\/.+\.test\.ts$/, 'bun test integration (bun run test:e2e)'],
  [/^e2e\/.+\.spec\.ts$/, 'Playwright (bun run test:e2e)']
]

test('every test file is in a folder that a runner picks up', () => {
  const listed = Bun.spawnSync([
    'git',
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '*.test.*',
    '*.spec.*'
  ])
  expect(listed.exitCode).toBe(0)
  const files = listed.stdout.toString().trim().split('\n').filter(Boolean)
  const stray = files.filter(
    (file) => !runners.some(([pattern]) => pattern.test(file))
  )
  expect(stray).toEqual([])
  // Each runner still has files to run.
  for (const [pattern, runner] of runners)
    expect({ runner, found: files.some((file) => pattern.test(file)) }).toEqual(
      { runner, found: true }
    )
})
