import { describe, expect, it } from 'vitest'
import type { Live } from '../types'
import {
  createAttendanceLiveRefResolver,
  normalizeAttendanceSelection,
  shortenAttendanceLiveIds,
} from './attendanceLiveRef'
import { buildCanonicalAttendanceUrl, readAttendanceStateFromHref } from './attendanceShareUrl'
import { resolveAttendanceRecord } from './attendanceResolver'

const live = (id: string): Live => ({
  id,
  liveType: 'solo',
  title: `Live ${id}`,
  venueName: 'Hall',
  dateTime: '2024-01-01T18:00:00+09:00',
  setlist: [],
})

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/** Deterministic Firestore-like 20-character IDs. */
function firestoreIds(count: number, seed = 1): string[] {
  // xorshift32
  let x = seed
  const next = () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return x >>> 0
  }
  return Array.from({ length: count }, () =>
    Array.from({ length: 20 }, () => ALPHABET[next() % ALPHABET.length]).join('')
  )
}

describe('createAttendanceLiveRefResolver', () => {
  const lives = [
    live('AbCdEfGh1234567890xy'),
    live('AbCdEfGhZZZZZZZZZZZZ'),
    live('Qwertyui0987654321ab'),
  ]
  const resolve = createAttendanceLiveRefResolver(lives)

  it('prefers exact IDs and resolves unique short keys', () => {
    expect(resolve('Qwertyui0987654321ab')).toBe(lives[2])
    expect(resolve('Qwertyui')).toBe(lives[2])
    expect(resolve('AbCdEfGh1')).toBe(lives[0])
  })

  it('keeps ambiguous, too short, non-alphanumeric, and unknown keys unresolved', () => {
    expect(resolve('AbCdEfGh')).toBeUndefined()
    expect(resolve('Qwertyu')).toBeUndefined()
    expect(resolve('Qwerty-i')).toBeUndefined()
    expect(resolve('Zzzzzzzz')).toBeUndefined()
  })
})

describe('shortenAttendanceLiveIds', () => {
  it('uses 8-character keys when they are unambiguous', () => {
    const lives = [live('AbCdEfGh1234567890xy'), live('Qwertyui0987654321ab')]
    expect(
      shortenAttendanceLiveIds(['Qwertyui0987654321ab', 'AbCdEfGh1234567890xy'], lives)
    ).toEqual(['Qwertyui', 'AbCdEfGh'])
  })

  it('lengthens keys when an unselected Live shares the prefix', () => {
    const lives = [live('AbCdEfGh1234567890xy'), live('AbCdEfGhZZZZZZZZZZZZ')]
    expect(shortenAttendanceLiveIds(['AbCdEfGh1234567890xy'], lives)).toEqual(['AbCdEfGh1'])
  })

  it('keeps unavailable keys only when the key matches no Live', () => {
    const lives = [live('AbCdEfGh1234567890xy')]
    expect(shortenAttendanceLiveIds(['AbCdEfGh1234567890xy', 'Gone0000'], lives)).toEqual([
      'AbCdEfGh',
      'Gone0000',
    ])
    // An unavailable full ID whose 8-character prefix matches an existing Live needs more length.
    expect(shortenAttendanceLiveIds(['AbCdEfGh9999999999zz'], lives)).toEqual(['AbCdEfGh9'])
  })

  it('returns IDs unchanged when any ID is not alphanumeric or too short', () => {
    const lives = [live('live-a'), live('AbCdEfGh1234567890xy')]
    expect(shortenAttendanceLiveIds(['live-a', 'AbCdEfGh1234567890xy'], lives)).toEqual([
      'live-a',
      'AbCdEfGh1234567890xy',
    ])
    expect(shortenAttendanceLiveIds(['abc', 'AbCdEfGh1234567890xy'], lives)).toEqual([
      'abc',
      'AbCdEfGh1234567890xy',
    ])
  })
})

describe('normalizeAttendanceSelection', () => {
  it('replaces resolvable keys with full IDs and keeps the same Set when nothing changes', () => {
    const lives = [live('AbCdEfGh1234567890xy')]
    expect([...normalizeAttendanceSelection(new Set(['AbCdEfGh', 'Gone0000']), lives)]).toEqual([
      'AbCdEfGh1234567890xy',
      'Gone0000',
    ])
    const unchanged = new Set(['AbCdEfGh1234567890xy'])
    expect(normalizeAttendanceSelection(unchanged, lives)).toBe(unchanged)
  })
})

describe('short key share URLs', () => {
  it('fits 700 Firestore-like Lives into one URL and restores every Live', () => {
    const ids = firestoreIds(700)
    const lives = ids.map(live)
    const keys = shortenAttendanceLiveIds(ids, lives)
    expect(keys.every((key) => key.length === 8)).toBe(true)

    const built = buildCanonicalAttendanceUrl(
      { schemaVersion: 1, liveIds: keys },
      'https://example.github.io',
      '/music-bubble-v2/'
    )
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.url.length).toBeLessThanOrEqual(6000)

    const read = readAttendanceStateFromHref(built.url)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    const record = resolveAttendanceRecord(read.value, lives)
    expect(record.entries.map((entry) => entry.liveId)).toEqual(ids)
    expect(record.unavailableLiveIds).toEqual([])
  })
})
