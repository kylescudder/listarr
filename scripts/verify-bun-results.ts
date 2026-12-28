// Fails a `bun test` run that passed only because tests went missing or were
// skipped. Reads Bun's JUnit report. Raise a floor when adding tests.
//
//   bun scripts/verify-bun-results.ts unit <junit.xml>
//   bun scripts/verify-bun-results.ts integration <junit.xml>
import { readFile } from 'node:fs/promises'

const MINIMUM_TESTS = { unit: 15, integration: 18 } as const

const [suite, file] = process.argv.slice(2) as [
  keyof typeof MINIMUM_TESTS,
  string
]
const minimum = MINIMUM_TESTS[suite]
if (!minimum || !file) {
  console.error(
    'Usage: bun scripts/verify-bun-results.ts <unit|integration> <junit.xml>'
  )
  process.exit(2)
}
const root = (await readFile(file, 'utf8')).match(/<testsuites\b[^>]*>/)?.[0]
const count = (name: string) => {
  const value = root?.match(new RegExp(`\\b${name}="(\\d+)"`))?.[1]
  if (value === undefined) {
    console.error(`${file} has no ${name} total; is it a Bun JUnit report?`)
    process.exit(1)
  }
  return Number(value)
}
const tests = count('tests')
const failures = count('failures')
const skipped = count('skipped')
const passed = tests - failures - skipped
const problems = [
  failures && `${failures} failed`,
  skipped && `${skipped} skipped`,
  passed < minimum && `only ${passed} passed, expected at least ${minimum}`
].filter(Boolean)
console.log(
  `${suite} results: ${passed} passed, ${failures} failed, ${skipped} skipped`
)
if (problems.length) {
  console.error(`${suite} suite is incomplete: ` + problems.join(', '))
  process.exit(1)
}
