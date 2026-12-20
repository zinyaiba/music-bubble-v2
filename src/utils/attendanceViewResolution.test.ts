import { describe, expect, it } from 'vitest'
import type { AttendanceReadFailureCode, AttendanceRecordState, Live } from '../types'
import { buildCanonicalAttendanceUrl } from './attendanceShareUrl'
import {
  deriveAttendanceViewLoadState,
  getAttendanceInvalidReasonMessage,
  resolveAttendanceView,
} from './attendanceViewResolution'

const ORIGIN = 'https://example.test'
const BASE = '/app/'

function makeLive(id: string): Live {
  return { id, liveType: 'solo', title: id, venueName: 'Hall', dateTime: '2025-01-01', setlist: [] }
}

function urlFor(state: AttendanceRecordState): string {
  const built = buildCanonicalAttendanceUrl(state, ORIGIN, BASE)
  if (!built.ok) throw new Error(built.code)
  return built.url
}

describe('resolveAttendanceView', () => {
  it('restores a valid state from the href only and regenerates the canonical URL', () => {
    const state: AttendanceRecordState = { schemaVersion: 1, liveIds: ['b', 'a'] }
    const canonical = urlFor(state)

    expect(resolveAttendanceView(`${canonical}#frag`, ORIGIN, BASE)).toEqual({
      kind: 'valid',
      state,
      canonicalUrl: canonical,
      urlErrorCode: null,
    })
  })

  it.each([
    ['missing_state', `${ORIGIN}/app/attendance-records/view`],
    ['missing_state', `${ORIGIN}/app/attendance-records/view?a=`],
    ['multiple_state_values', `${ORIGIN}/app/attendance-records/view?a=x&a=y`],
    ['attendance_url_too_long', `${ORIGIN}/app/attendance-records/view?a=${'x'.repeat(6000)}`],
  ] as const)('returns %s for an invalid href', (code, href) => {
    expect(resolveAttendanceView(href, ORIGIN, BASE)).toEqual({ kind: 'invalid', code })
  })

  it('gives a fixed reason message that never echoes the href', () => {
    const marker = '<script>alert(1)</script>'
    const resolution = resolveAttendanceView(
      `${ORIGIN}/app/attendance-records/view?a=${encodeURIComponent(marker)}`,
      ORIGIN,
      BASE
    )
    expect(resolution.kind).toBe('invalid')
    if (resolution.kind !== 'invalid') return
    const message = getAttendanceInvalidReasonMessage(resolution.code)
    expect(message.length).toBeGreaterThan(0)
    expect(message).not.toContain('script')
  })

  it('returns a non-empty reason for every read failure code', () => {
    const codes: AttendanceReadFailureCode[] = [
      'missing_state',
      'multiple_state_values',
      'attendance_url_too_long',
      'decoded_payload_too_large',
      'unsupported_version',
      'malformed_base64url',
      'malformed_utf8',
      'malformed_json',
      'invalid_live_id_count',
      'duplicate_live_id',
      'not_an_object',
      'missing_field',
      'unknown_field',
      'invalid_field_type',
      'invalid_live_id_length',
      'invalid_state',
    ]
    for (const code of codes) expect(getAttendanceInvalidReasonMessage(code)).toMatch(/\S/)
  })
})

describe('deriveAttendanceViewLoadState', () => {
  const state: AttendanceRecordState = { schemaVersion: 1, liveIds: ['b', 'gone', 'a'] }
  const valid = { kind: 'valid', state, canonicalUrl: 'u', urlErrorCode: null } as const

  it('returns null for an invalid resolution', () => {
    expect(
      deriveAttendanceViewLoadState({ kind: 'invalid', code: 'missing_state' }, 'idle', [])
    ).toBeNull()
  })

  it('maps loading, error, and duplicate repository IDs', () => {
    expect(deriveAttendanceViewLoadState(valid, 'loading', [])).toEqual({ kind: 'loading' })
    expect(deriveAttendanceViewLoadState(valid, 'error', [])).toEqual({
      kind: 'error',
      code: 'live_load_failed',
    })
    expect(deriveAttendanceViewLoadState(valid, 'ready', [makeLive('a'), makeLive('a')])).toEqual({
      kind: 'error',
      code: 'live_load_failed',
    })
  })

  it('resolves entries in state order and counts unavailable IDs', () => {
    const loaded = deriveAttendanceViewLoadState(valid, 'ready', [
      makeLive('a'),
      makeLive('b'),
      makeLive('extra'),
    ])
    expect(loaded?.kind).toBe('loaded')
    if (loaded?.kind !== 'loaded') return
    expect(loaded.record.entries.map((entry) => entry.liveId)).toEqual(['b', 'a'])
    expect(loaded.record.unavailableLiveIds).toEqual(['gone'])
  })
})
