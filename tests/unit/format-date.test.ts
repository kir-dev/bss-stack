import { describe, expect, it } from 'vitest'
import {
  budapestDatetimeLocalToIso,
  toBudapestDatetimeLocal,
} from '#/lib/format-date.ts'

describe('budapesti helyi idő', () => {
  it.each([
    ['2026-01-15T00:30', '2026-01-14T23:30:00.000Z'],
    ['2026-07-15T00:30', '2026-07-14T22:30:00.000Z'],
  ])('télen és nyáron is oda-vissza átváltható: %s', (local, iso) => {
    expect(budapestDatetimeLocalToIso(local)).toBe(iso)
    expect(toBudapestDatetimeLocal(new Date(iso))).toBe(local)
  })
})
