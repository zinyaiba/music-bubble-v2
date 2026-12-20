/**
 * Strict validation of attendance record state.
 *
 * Input is treated as untrusted data. Properties are read through own data
 * descriptors so accessors are never invoked, and failures return fixed codes
 * only (no input values or exception messages). Valid Live IDs are returned as
 * unchanged plain strings; they are never trimmed, sanitized, or interpreted.
 */

import {
  ATTENDANCE_SCHEMA_VERSION,
  MAX_LIVE_ID_CODE_POINTS,
  type AttendanceRecordState,
  type AttendanceStateValidationCode,
  type AttendanceStateValidationResult,
} from '../types'

export const ATTENDANCE_STATE_KEYS = ['schemaVersion', 'liveIds'] as const

function fail(code: AttendanceStateValidationCode): AttendanceStateValidationResult {
  return { ok: false, code }
}

function isPlainObject(value: unknown): value is object {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/** Returns the own data property value, or `undefined` when absent or an accessor. */
function readOwnData(target: object, key: PropertyKey): { found: boolean; value?: unknown } {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  if (descriptor === undefined || !('value' in descriptor)) return { found: false }
  return { found: true, value: descriptor.value }
}

/**
 * Counts Unicode code points, stopping once `limit` is exceeded.
 * A lone surrogate counts as one code point.
 */
export function countCodePointsUpTo(value: string, limit: number): number {
  let count = 0
  for (const codePoint of value) {
    void codePoint
    count += 1
    if (count > limit) break
  }
  return count
}

/** True when the Live ID has 1–256 Unicode code points. */
export function isValidLiveIdLength(liveId: string): boolean {
  const count = countCodePointsUpTo(liveId, MAX_LIVE_ID_CODE_POINTS)
  return count >= 1 && count <= MAX_LIVE_ID_CODE_POINTS
}

/**
 * Validates a Live ID list: dense string array, 1–100 items, 1–256 code
 * points each, no duplicates under strict equality. Returns a fresh copy.
 */
export function validateAttendanceLiveIds(
  input: unknown
): { ok: true; value: string[] } | { ok: false; code: AttendanceStateValidationCode } {
  if (!Array.isArray(input)) return { ok: false, code: 'invalid_field_type' }

  // 件数の上限は設けない（URL長とpayloadサイズの上限で資源を保護する）
  const length = input.length
  if (length < 1) {
    return { ok: false, code: 'invalid_live_id_count' }
  }

  // Dense array without extra own properties: indices 0..length-1 plus `length`.
  if (Reflect.ownKeys(input).length !== length + 1) {
    return { ok: false, code: 'invalid_field_type' }
  }

  const liveIds: string[] = []
  for (let index = 0; index < length; index += 1) {
    const element = readOwnData(input, String(index))
    if (!element.found || typeof element.value !== 'string') {
      return { ok: false, code: 'invalid_field_type' }
    }
    liveIds.push(element.value)
  }

  for (const liveId of liveIds) {
    if (!isValidLiveIdLength(liveId)) return { ok: false, code: 'invalid_live_id_length' }
  }

  if (new Set(liveIds).size !== liveIds.length) {
    return { ok: false, code: 'duplicate_live_id' }
  }

  return { ok: true, value: liveIds }
}

/**
 * Strictly validates an unknown value as an AttendanceRecordState.
 *
 * Check order: plain object → exact own keys (missing, then unknown) →
 * schemaVersion type/value → liveIds (type, count, density, length, duplicates).
 * On success returns a new object so later mutation of the input has no effect.
 */
export function validateAttendanceRecordState(input: unknown): AttendanceStateValidationResult {
  if (!isPlainObject(input)) return fail('not_an_object')

  const ownKeys = Reflect.ownKeys(input)
  for (const key of ATTENDANCE_STATE_KEYS) {
    if (!readOwnData(input, key).found) return fail('missing_field')
  }
  if (ownKeys.length !== ATTENDANCE_STATE_KEYS.length) return fail('unknown_field')

  const schemaVersion = readOwnData(input, 'schemaVersion').value
  if (typeof schemaVersion !== 'number') return fail('invalid_field_type')
  if (schemaVersion !== ATTENDANCE_SCHEMA_VERSION) return fail('unsupported_version')

  const liveIds = validateAttendanceLiveIds(readOwnData(input, 'liveIds').value)
  if (!liveIds.ok) return fail(liveIds.code)

  return {
    ok: true,
    value: { schemaVersion: ATTENDANCE_SCHEMA_VERSION, liveIds: liveIds.value },
  }
}

/** Type guard form of {@link validateAttendanceRecordState}. */
export function isValidAttendanceRecordState(input: unknown): input is AttendanceRecordState {
  return validateAttendanceRecordState(input).ok
}
