import { describe, expect, it, vi } from 'vitest'
import { MAX_ATTENDANCE_URL_LENGTH, type AttendanceRecordState } from '../types'
import { encodeAttendanceState } from './attendanceCodec'
import {
  buildAttendanceViewPath,
  buildCanonicalAttendanceUrl,
  readAttendanceStateFromHref,
} from './attendanceShareUrl'

const ORIGIN = 'https://example.com'
const state = (liveIds: string[]): AttendanceRecordState => ({ schemaVersion: 1, liveIds })

function mustBuild(value: AttendanceRecordState, baseUrl = '/music-bubble-v2/'): string {
  const result = buildCanonicalAttendanceUrl(value, ORIGIN, baseUrl)
  if (!result.ok) throw new Error(`expected build success: ${result.code}`)
  return result.url
}

describe('buildAttendanceViewPath', () => {
  it.each([
    ['/music-bubble-v2/', '/music-bubble-v2/attendance-records/view'],
    ['/music-bubble-v2', '/music-bubble-v2/attendance-records/view'],
    ['/', '/attendance-records/view'],
    ['', '/attendance-records/view'],
    ['//a//b/', '/a/b/attendance-records/view'],
  ])('normalizes base %j', (base, expected) => {
    expect(buildAttendanceViewPath(base)).toBe(expected)
  })
})

describe('buildCanonicalAttendanceUrl', () => {
  it('builds origin + BASE_URL + view path with a single `a` query and no hash', () => {
    const value = state(['live-1', 'ライブ-2'])
    const result = buildCanonicalAttendanceUrl(value, ORIGIN, '/music-bubble-v2/')
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const url = new URL(result.url)
    expect(url.origin).toBe(ORIGIN)
    expect(url.pathname).toBe('/music-bubble-v2/attendance-records/view')
    expect([...url.searchParams.keys()]).toEqual(['a'])
    expect(url.searchParams.get('a')).toBe(result.encodedState)
    expect(url.hash).toBe('')
    expect(result.url).not.toContain('#')

    const encoded = encodeAttendanceState(value)
    expect(encoded.ok && encoded.encoded).toBe(result.encodedState)
  })

  it('produces identical URLs for equivalent states', () => {
    expect(mustBuild(state(['x', 'y']))).toBe(mustBuild(state(['x', 'y'])))
    expect(mustBuild(state(['x', 'y']), '/')).toBe(
      `${ORIGIN}/attendance-records/view?a=${
        (encodeAttendanceState(state(['x', 'y'])) as { encoded: string }).encoded
      }`
    )
  })

  it('rejects invalid state', () => {
    expect(buildCanonicalAttendanceUrl(state([]), ORIGIN, '/')).toEqual({
      ok: false,
      code: 'invalid_state',
    })
    expect(buildCanonicalAttendanceUrl(state(['a', 'a']), ORIGIN, '/')).toEqual({
      ok: false,
      code: 'invalid_state',
    })
  })

  it('rejects oversized payload before URL length', () => {
    const ids = Array.from({ length: 100 }, (_, i) => `${i}-${'x'.repeat(100)}`)
    expect(buildCanonicalAttendanceUrl(state(ids), ORIGIN, '/')).toEqual({
      ok: false,
      code: 'decoded_payload_too_large',
    })
  })

  it('rejects complete URLs longer than 6,000 characters', () => {
    const ids = Array.from({ length: 50 }, (_, i) => `${i}-${'x'.repeat(100)}`)
    expect(buildCanonicalAttendanceUrl(state(ids), ORIGIN, '/')).toEqual({
      ok: false,
      code: 'attendance_url_too_long',
    })
  })
})

describe('readAttendanceStateFromHref', () => {
  it('restores the original state from the query only', () => {
    const value = state(['live-1', '東京公演', '🎤'])
    const href = `${mustBuild(value)}#ignored`
    expect(readAttendanceStateFromHref(href)).toEqual({ ok: true, value })
  })

  it('rejects hrefs over 6,000 characters before parsing or decoding', () => {
    const extractStateValues = vi.fn(() => ['x'])
    const decodeState = vi.fn()
    const href = `${ORIGIN}/attendance-records/view?a=${'A'.repeat(MAX_ATTENDANCE_URL_LENGTH)}`
    expect(readAttendanceStateFromHref(href, { extractStateValues, decodeState })).toEqual({
      ok: false,
      code: 'attendance_url_too_long',
    })
    expect(extractStateValues).not.toHaveBeenCalled()
    expect(decodeState).not.toHaveBeenCalled()
  })

  it.each([
    [`${ORIGIN}/attendance-records/view`, 'missing_state'],
    [`${ORIGIN}/attendance-records/view?a=`, 'missing_state'],
    [`${ORIGIN}/attendance-records/view?b=abc`, 'missing_state'],
    ['not a url', 'missing_state'],
    [`${ORIGIN}/attendance-records/view?a=abcd&a=abcd`, 'multiple_state_values'],
  ])('rejects %j with %s without decoding', (href, code) => {
    const decodeState = vi.fn()
    expect(readAttendanceStateFromHref(href, { decodeState })).toEqual({ ok: false, code })
    expect(decodeState).not.toHaveBeenCalled()
  })

  it('propagates codec failures', () => {
    expect(readAttendanceStateFromHref(`${ORIGIN}/attendance-records/view?a=%2B%2B`)).toEqual({
      ok: false,
      code: 'malformed_base64url',
    })
  })
})
