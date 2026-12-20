import { describe, expect, it } from 'vitest'
import {
  ATTENDANCE_SCHEMA_VERSION,
  MAX_ATTENDANCE_URL_LENGTH,
  MAX_DECODED_ATTENDANCE_BYTES,
  MAX_LIVE_ID_CODE_POINTS,
} from '../types'
import {
  countCodePointsUpTo,
  isValidAttendanceRecordState,
  validateAttendanceRecordState,
} from './attendanceValidation'

const validState = () => ({ schemaVersion: 1, liveIds: ['live-b', 'live-a'] })

describe('attendance constants', () => {
  it('centralizes the design limits', () => {
    expect(ATTENDANCE_SCHEMA_VERSION).toBe(1)
    expect(MAX_LIVE_ID_CODE_POINTS).toBe(256)
    expect(MAX_ATTENDANCE_URL_LENGTH).toBe(6000)
    expect(MAX_DECODED_ATTENDANCE_BYTES).toBe(8192)
  })
})

describe('validateAttendanceRecordState', () => {
  it('accepts a valid state and returns an exact, independent copy', () => {
    const input = validState()
    const result = validateAttendanceRecordState(input)

    expect(result).toEqual({ ok: true, value: { schemaVersion: 1, liveIds: ['live-b', 'live-a'] } })
    if (!result.ok) return
    expect(Object.keys(result.value)).toEqual(['schemaVersion', 'liveIds'])
    input.liveIds.push('mutated')
    expect(result.value.liveIds).toEqual(['live-b', 'live-a'])
    expect(isValidAttendanceRecordState(validState())).toBe(true)
  })

  it.each([
    ['null', null],
    ['array', []],
    ['string', 'state'],
    ['class instance', new (class Foo {})()],
  ])('rejects non-plain-object input (%s)', (_label, input) => {
    expect(validateAttendanceRecordState(input)).toEqual({ ok: false, code: 'not_an_object' })
  })

  it('rejects missing and unknown fields, including UI conditions', () => {
    expect(validateAttendanceRecordState({ schemaVersion: 1 })).toEqual({
      ok: false,
      code: 'missing_field',
    })
    expect(validateAttendanceRecordState({ ...validState(), query: 'tour' })).toEqual({
      ok: false,
      code: 'unknown_field',
    })
    expect(validateAttendanceRecordState({ ...validState(), sort: 'newest' })).toEqual({
      ok: false,
      code: 'unknown_field',
    })
    expect(validateAttendanceRecordState({ ...validState(), [Symbol('x')]: 1 })).toEqual({
      ok: false,
      code: 'unknown_field',
    })
  })

  it('does not invoke accessor properties', () => {
    let called = false
    const input = {
      schemaVersion: 1,
      get liveIds() {
        called = true
        return ['live-a']
      },
    }
    expect(validateAttendanceRecordState(input).ok).toBe(false)
    expect(called).toBe(false)
  })

  it('validates schema version type and value', () => {
    expect(validateAttendanceRecordState({ schemaVersion: '1', liveIds: ['a'] })).toEqual({
      ok: false,
      code: 'invalid_field_type',
    })
    expect(validateAttendanceRecordState({ schemaVersion: 2, liveIds: ['a'] })).toEqual({
      ok: false,
      code: 'unsupported_version',
    })
  })

  it('rejects non-array, sparse, non-string, and extended arrays', () => {
    const sparse: string[] = ['a']
    sparse[2] = 'c'
    const extended = Object.assign(['a'], { extra: true })

    for (const liveIds of ['a', ['a', 1], sparse, extended]) {
      expect(validateAttendanceRecordState({ schemaVersion: 1, liveIds })).toEqual({
        ok: false,
        code: 'invalid_field_type',
      })
    }
  })

  it('requires at least one Live ID and has no upper count limit', () => {
    const ids = (count: number) => Array.from({ length: count }, (_, i) => `live-${i}`)

    expect(validateAttendanceRecordState({ schemaVersion: 1, liveIds: [] })).toEqual({
      ok: false,
      code: 'invalid_live_id_count',
    })
    expect(validateAttendanceRecordState({ schemaVersion: 1, liveIds: ids(500) }).ok).toBe(true)
  })

  it('enforces 1–256 code points per Live ID', () => {
    const emoji = '🎤'
    expect(
      validateAttendanceRecordState({ schemaVersion: 1, liveIds: [emoji.repeat(256)] }).ok
    ).toBe(true)
    expect(
      validateAttendanceRecordState({ schemaVersion: 1, liveIds: [emoji.repeat(257)] })
    ).toEqual({ ok: false, code: 'invalid_live_id_length' })
    expect(validateAttendanceRecordState({ schemaVersion: 1, liveIds: [''] })).toEqual({
      ok: false,
      code: 'invalid_live_id_length',
    })
  })

  it('rejects duplicate Live IDs', () => {
    expect(validateAttendanceRecordState({ schemaVersion: 1, liveIds: ['a', 'b', 'a'] })).toEqual({
      ok: false,
      code: 'duplicate_live_id',
    })
  })

  it('returns executable-looking IDs unchanged as plain strings', () => {
    const liveIds = ['<script>alert(1)</script>', 'javascript:alert(1)', ' spaced ']
    const result = validateAttendanceRecordState({ schemaVersion: 1, liveIds })
    expect(result).toEqual({ ok: true, value: { schemaVersion: 1, liveIds } })
  })

  it('never includes input values in failure results', () => {
    const secret = 'secret-live-id'
    const result = validateAttendanceRecordState({ schemaVersion: 1, liveIds: [secret, secret] })
    expect(Object.keys(result)).toEqual(['ok', 'code'])
    expect(JSON.stringify(result)).not.toContain(secret)
  })
})

describe('countCodePointsUpTo', () => {
  it('counts code points and stops after the limit', () => {
    expect(countCodePointsUpTo('a🎤b', 10)).toBe(3)
    expect(countCodePointsUpTo('abcdef', 2)).toBe(3)
  })
})
