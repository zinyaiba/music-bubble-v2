import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_DECODED_ATTENDANCE_BYTES, type AttendanceRecordState } from '../types'
import {
  decodeAttendanceState,
  encodeAttendanceState,
  toAttendancePayloadBytes,
} from './attendanceCodec'

const toB64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/u, '')
const encodeText = (text: string) => toB64url(new TextEncoder().encode(text))
const encodeJson = (value: unknown) => encodeText(JSON.stringify(value))

const state = (liveIds: string[]): AttendanceRecordState => ({ schemaVersion: 1, liveIds })

function mustEncode(value: AttendanceRecordState): string {
  const result = encodeAttendanceState(value)
  if (!result.ok) throw new Error('expected encode success')
  return result.encoded
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('encodeAttendanceState', () => {
  it('produces fixed-order {v,l} JSON as unpadded Base64url', () => {
    const encoded = mustEncode(state(['live-b', 'live-a']))
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    const json = new TextDecoder().decode(
      Uint8Array.from(
        atob(
          encoded.replace(/-/g, '+').replace(/_/g, '/') +
            '=='.slice(0, (4 - (encoded.length % 4)) % 4)
        ),
        (c) => c.charCodeAt(0)
      )
    )
    expect(json).toBe('{"v":1,"l":["live-b","live-a"]}')
  })

  it('is deterministic and round-trips Unicode IDs including astral and whitespace', () => {
    const value = state(['ライブ🎤', ' 前後空白 ', 'a/b+c?d=e&f#g', '\u{1F3B5}'.repeat(256)])
    const first = mustEncode(value)
    expect(mustEncode(state([...value.liveIds]))).toBe(first)
    expect(decodeAttendanceState(first)).toEqual({ ok: true, value })
  })

  it('validates state invariants before encoding', () => {
    expect(encodeAttendanceState(state([]))).toEqual({ ok: false, code: 'invalid_state' })
    expect(encodeAttendanceState(state(['x', 'x']))).toEqual({ ok: false, code: 'invalid_state' })
    expect(
      encodeAttendanceState({ ...state(['x']), extra: 1 } as unknown as AttendanceRecordState)
    ).toEqual({ ok: false, code: 'invalid_state' })
    expect(toAttendancePayloadBytes(state(['']))).toEqual({ ok: false, code: 'invalid_state' })
  })

  it('rejects valid states whose payload exceeds 8,192 bytes', () => {
    const ids = Array.from({ length: 100 }, (_, i) => `${i}`.padEnd(256, 'あ'))
    expect(encodeAttendanceState(state(ids))).toEqual({
      ok: false,
      code: 'decoded_payload_too_large',
    })
  })
})

describe('compact form', () => {
  it('encodes same-length alphanumeric references as 2.<k>.<keys>', () => {
    expect(mustEncode(state(['AbCdEfGh', 'Qwertyui']))).toBe('2.8.AbCdEfGhQwertyui')
    expect(mustEncode(state(['x', 'y']))).toBe('2.1.xy')
  })

  it('falls back to JSON for mixed lengths or other characters', () => {
    expect(mustEncode(state(['AbCdEfGh', 'Qwertyu']))).toMatch(/^eyJ2/)
    expect(mustEncode(state(['live-a', 'live-b']))).toMatch(/^eyJ2/)
  })

  it('round-trips and skips the JSON byte gate', () => {
    // 1,000 keys: about 11,000 bytes as JSON, well over the 8,192-byte gate.
    const ids = Array.from({ length: 1000 }, (_, i) => `K${String(i).padStart(7, '0')}`)
    const encoded = mustEncode(state(ids))
    expect(encoded.length).toBe(2 + 2 + 8000)
    expect(decodeAttendanceState(encoded)).toEqual({ ok: true, value: state(ids) })
  })

  it('rejects malformed compact values', () => {
    for (const input of [
      '2.',
      '2.8.',
      '2.08.AbCdEfGh',
      '2.0.a',
      '2.8.AbCdEfG',
      '2.8.AbCd-fGh',
      '2.257.' + 'a'.repeat(257),
      '2.x.ab',
    ]) {
      expect(decodeAttendanceState(input)).toEqual({ ok: false, code: 'malformed_compact_state' })
    }
    expect(decodeAttendanceState('2.2.abab')).toEqual({ ok: false, code: 'duplicate_live_id' })
  })
})

describe('decodeAttendanceState', () => {
  it('rejects bad alphabet, padding, length, and non-canonical trailing bits', () => {
    for (const input of ['', 'ab+c', 'ab/c', 'abc=', 'a', 'abcde', 'ab c']) {
      expect(decodeAttendanceState(input)).toEqual({ ok: false, code: 'malformed_base64url' })
    }
    // "e30" is canonical for "{}"; "e31" decodes to the same byte but is non-canonical.
    expect(decodeAttendanceState('e30')).toEqual({ ok: false, code: 'missing_field' })
    expect(decodeAttendanceState('e31')).toEqual({ ok: false, code: 'malformed_base64url' })
  })

  it('gates decoded size before UTF-8, JSON, and schema processing', () => {
    const decodeSpy = vi.spyOn(TextDecoder.prototype, 'decode')
    const parseSpy = vi.spyOn(JSON, 'parse')
    const oversized = toB64url(new Uint8Array(MAX_DECODED_ATTENDANCE_BYTES + 1).fill(0x20))
    expect(decodeAttendanceState(oversized)).toEqual({
      ok: false,
      code: 'decoded_payload_too_large',
    })
    expect(decodeSpy).not.toHaveBeenCalled()
    expect(parseSpy).not.toHaveBeenCalled()
  })

  it('accepts exactly 8,192 decoded bytes past the size gate', () => {
    const exact = toB64url(new Uint8Array(MAX_DECODED_ATTENDANCE_BYTES).fill(0x20))
    expect(decodeAttendanceState(exact)).toEqual({ ok: false, code: 'malformed_json' })
  })

  it('classifies UTF-8, JSON, and object failures', () => {
    expect(decodeAttendanceState(toB64url(new Uint8Array([0xff, 0xfe])))).toEqual({
      ok: false,
      code: 'malformed_utf8',
    })
    expect(decodeAttendanceState(encodeText('{"v":1,'))).toEqual({
      ok: false,
      code: 'malformed_json',
    })
    expect(decodeAttendanceState(encodeText('\uFEFF{"v":1,"l":["a"]}'))).toEqual({
      ok: false,
      code: 'malformed_json',
    })
    for (const value of [null, 1, 'x', [1]]) {
      expect(decodeAttendanceState(encodeJson(value))).toEqual({ ok: false, code: 'not_an_object' })
    }
  })

  it('requires exactly the own keys v and l', () => {
    expect(decodeAttendanceState(encodeJson({ v: 1 }))).toEqual({
      ok: false,
      code: 'missing_field',
    })
    expect(decodeAttendanceState(encodeJson({ l: ['a'] }))).toEqual({
      ok: false,
      code: 'missing_field',
    })
    expect(decodeAttendanceState(encodeJson({ v: 1, l: ['a'], x: 0 }))).toEqual({
      ok: false,
      code: 'unknown_field',
    })
    expect(decodeAttendanceState(encodeText('{"v":1,"l":["a"],"__proto__":{}}'))).toEqual({
      ok: false,
      code: 'unknown_field',
    })
    expect(decodeAttendanceState(encodeJson({ schemaVersion: 1, liveIds: ['a'] }))).toEqual({
      ok: false,
      code: 'missing_field',
    })
  })

  it('classifies version, type, count, length, and duplicate failures', () => {
    const cases: Array<[unknown, string]> = [
      [{ v: '1', l: ['a'] }, 'invalid_field_type'],
      [{ v: 2, l: ['a'] }, 'unsupported_version'],
      [{ v: 1, l: 'a' }, 'invalid_field_type'],
      [{ v: 1, l: ['a', 1] }, 'invalid_field_type'],
      [{ v: 1, l: [] }, 'invalid_live_id_count'],
      [{ v: 1, l: [''] }, 'invalid_live_id_length'],
      [{ v: 1, l: ['x'.repeat(257)] }, 'invalid_live_id_length'],
      [{ v: 1, l: ['a', 'a'] }, 'duplicate_live_id'],
    ]
    for (const [payload, code] of cases) {
      expect(decodeAttendanceState(encodeJson(payload))).toEqual({ ok: false, code })
    }
  })

  it('returns only fixed codes without raw input, IDs, or JSON', () => {
    const secret = 'secret-live-id'
    const logSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => {})
    )
    const inputs = [
      encodeJson({ v: 1, l: [secret, secret] }),
      encodeJson({ v: 1, l: [secret], extra: secret }),
      encodeText(`{"v":1,"l":["${secret}"`),
      `${secret}!`,
    ]
    for (const input of inputs) {
      const result = decodeAttendanceState(input)
      expect(result.ok).toBe(false)
      expect(Object.keys(result).sort()).toEqual(['code', 'ok'])
      expect(JSON.stringify(result)).not.toContain(secret)
    }
    for (const spy of logSpies) expect(spy).not.toHaveBeenCalled()
  })
})
