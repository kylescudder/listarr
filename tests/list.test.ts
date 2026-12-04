import { expect, test } from 'bun:test'
import {
  decodeList,
  encodeList,
  idsSchema,
  listSchema,
  listUrl,
  personListSchema
} from '../src/list'

const MAX_ID = 2147483647

test('list IDs are de-duplicated and sorted, so the same films give the same feed', () => {
  expect(idsSchema.parse([3, 1, 3, 2])).toEqual([1, 2, 3])
  expect(encodeList([438631, 157336, 438631])).toBe('157336,438631')
  expect(listUrl('https://listarr.test', [2, 1])).toBe(
    'https://listarr.test/api/feed?ids=1,2'
  )
})

test('a list holds 1 to 100 positive whole-number IDs', () => {
  expect(idsSchema.parse([MAX_ID])).toEqual([MAX_ID])
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1)
  expect(idsSchema.parse(hundred)).toHaveLength(100)
  // The limit applies to the entries sent, before duplicates are removed.
  expect(idsSchema.safeParse([...hundred, 1]).success).toBe(false)
  for (const ids of [[], [0], [-1], [1.5], [MAX_ID + 1], [...hundred, 101]])
    expect(idsSchema.safeParse(ids).success).toBe(false)
})

test('feed URLs accept only comma-separated digits', () => {
  expect(decodeList('3,1,3')).toEqual([1, 3])
  for (const value of ['', ' 1', '1,', ',1', '1,,2', '1,a', '1;2', '0', '-1'])
    expect(() => decodeList(value)).toThrow()
})

test('list names are trimmed and must be 1 to 80 characters', () => {
  expect(listSchema.parse({ name: '  Space season ', ids: [1] }).name).toBe(
    'Space season'
  )
  for (const name of ['', '   ', 'x'.repeat(81)])
    expect(listSchema.safeParse({ name, ids: [1] }).success).toBe(false)
  expect(listSchema.safeParse({ name: 'x'.repeat(80), ids: [1] }).success).toBe(
    true
  )
})

test('person lists need a valid TMDb ID and 1 to 5 known credit types', () => {
  const valid = {
    name: 'Christopher Nolan',
    personId: 525,
    credits: ['personCastDirector']
  }
  expect(personListSchema.safeParse(valid).success).toBe(true)
  expect(
    personListSchema.safeParse({
      ...valid,
      credits: [
        'personCast',
        'personCastDirector',
        'personCastProducer',
        'personCastSound',
        'personCastWriting'
      ]
    }).success
  ).toBe(true)
  for (const input of [
    { ...valid, personId: 0 },
    { ...valid, personId: -1 },
    { ...valid, personId: MAX_ID + 1 },
    { ...valid, credits: [] },
    { ...valid, credits: ['personCastEditing'] },
    { ...valid, name: ' ' }
  ])
    expect(personListSchema.safeParse(input).success).toBe(false)
})
