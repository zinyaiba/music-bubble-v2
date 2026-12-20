/**
 * Versioned V1 codec for attendance record state.
 *
 * Wire format: compact JSON `{"v":1,"l":[...]}` (key order fixed as `v`, `l`)
 * → UTF-8 via `TextEncoder` → canonical unpadded Base64url.
 *
 * Decode check order: Base64url alphabet → length mod 4 → re-encode match →
 * decoded byte gate (8,192) → fatal UTF-8 → JSON → plain object → exact own
 * keys → field types → version → Live ID list (count, length, duplicates).
 *
 * Results carry fixed codes only. Raw input, Live IDs, JSON text, and
 * exception messages are never returned or logged.
 */

import {
  ATTENDANCE_SCHEMA_VERSION,
  MAX_DECODED_ATTENDANCE_BYTES,
  type AttendanceDecodeResult,
  type AttendancePayloadV1,
  type AttendanceRecordState,
} from '../types'
import { validateAttendanceLiveIds, validateAttendanceRecordState } from './attendanceValidation'

export const ATTENDANCE_PAYLOAD_KEYS = ['v', 'l'] as const

export type AttendanceEncodeFailureCode = 'invalid_state' | 'decoded_payload_too_large'

export type AttendanceEncodeResult =
  | { ok: true; encoded: string; byteLength: number }
  | { ok: false; code: AttendanceEncodeFailureCode }

export type AttendancePayloadBytesResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; code: 'invalid_state' }

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/
const BINARY_STRING_CHUNK_SIZE = 0x8000

function bytesToBase64url(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += BINARY_STRING_CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BINARY_STRING_CHUNK_SIZE))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '')
}

/** Returns bytes only for canonical unpadded Base64url; otherwise `undefined`. */
function decodeCanonicalBase64url(encoded: string): Uint8Array | undefined {
  if (!BASE64URL_PATTERN.test(encoded) || encoded.length % 4 === 1) return undefined

  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')

  let bytes: Uint8Array
  try {
    bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0))
  } catch {
    return undefined
  }

  // Reject non-canonical encodings (non-zero unused trailing bits).
  return bytesToBase64url(bytes) === encoded ? bytes : undefined
}

function hasOwnData(target: object, key: PropertyKey): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  return descriptor !== undefined && 'value' in descriptor
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/**
 * Validates the state and returns the UTF-8 bytes of its V1 JSON payload.
 * Lets URL builders check the byte size before Base64url encoding.
 */
export function toAttendancePayloadBytes(state: AttendanceRecordState): AttendancePayloadBytesResult {
  const validated = validateAttendanceRecordState(state)
  if (!validated.ok) return { ok: false, code: 'invalid_state' }

  const payload: AttendancePayloadV1 = {
    v: ATTENDANCE_SCHEMA_VERSION,
    l: validated.value.liveIds,
  }
  return { ok: true, bytes: new TextEncoder().encode(JSON.stringify(payload)) }
}

/** Encodes a valid state as deterministic, canonical unpadded V1 Base64url. */
export function encodeAttendanceState(state: AttendanceRecordState): AttendanceEncodeResult {
  const payload = toAttendancePayloadBytes(state)
  if (!payload.ok) return payload

  const byteLength = payload.bytes.byteLength
  if (byteLength > MAX_DECODED_ATTENDANCE_BYTES) {
    return { ok: false, code: 'decoded_payload_too_large' }
  }
  return { ok: true, encoded: bytesToBase64url(payload.bytes), byteLength }
}

/** Decodes and strictly validates an Encoded Attendance State. */
export function decodeAttendanceState(encoded: string): AttendanceDecodeResult {
  if (typeof encoded !== 'string') return { ok: false, code: 'malformed_base64url' }

  const bytes = decodeCanonicalBase64url(encoded)
  if (bytes === undefined) return { ok: false, code: 'malformed_base64url' }

  // Size gate before any text, JSON, or schema processing.
  if (bytes.byteLength > MAX_DECODED_ATTENDANCE_BYTES) {
    return { ok: false, code: 'decoded_payload_too_large' }
  }

  let json: string
  try {
    json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return { ok: false, code: 'malformed_utf8' }
  }

  let payload: unknown
  try {
    payload = JSON.parse(json)
  } catch {
    return { ok: false, code: 'malformed_json' }
  }

  if (!isPlainObject(payload)) return { ok: false, code: 'not_an_object' }

  for (const key of ATTENDANCE_PAYLOAD_KEYS) {
    if (!hasOwnData(payload, key)) return { ok: false, code: 'missing_field' }
  }
  if (Reflect.ownKeys(payload).length !== ATTENDANCE_PAYLOAD_KEYS.length) {
    return { ok: false, code: 'unknown_field' }
  }

  const version = payload.v
  if (typeof version !== 'number') return { ok: false, code: 'invalid_field_type' }
  if (version !== ATTENDANCE_SCHEMA_VERSION) return { ok: false, code: 'unsupported_version' }

  const liveIds = validateAttendanceLiveIds(payload.l)
  if (!liveIds.ok) return { ok: false, code: liveIds.code }

  return {
    ok: true,
    value: { schemaVersion: ATTENDANCE_SCHEMA_VERSION, liveIds: liveIds.value },
  }
}
