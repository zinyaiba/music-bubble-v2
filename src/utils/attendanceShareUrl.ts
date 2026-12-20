/**
 * Canonical Attendance URL builder and reader.
 *
 * Canonical form: origin + normalized `BASE_URL` + `/attendance-records/view`
 * + exactly one `a` query value, with no other query values and no hash.
 *
 * Build order: strict state validation → payload UTF-8 byte gate (8,192) →
 * Base64url encode → complete URL length gate (6,000).
 *
 * Read order: href length gate (6,000) before URL parsing → exactly one
 * non-empty `a` value → codec decode (which gates decoded bytes before UTF-8,
 * JSON, and schema processing).
 *
 * Results carry fixed codes only; raw href, query values, and Live IDs are
 * never returned or logged.
 */
import {
  MAX_ATTENDANCE_URL_LENGTH,
  MAX_DECODED_ATTENDANCE_BYTES,
  type AttendanceDecodeResult,
  type AttendanceReadResult,
  type AttendanceRecordState,
  type AttendanceUrlResult,
} from '../types'
import {
  decodeAttendanceState,
  encodeAttendanceState,
  toAttendancePayloadBytes,
} from './attendanceCodec'

export const ATTENDANCE_QUERY_KEY = 'a' as const
export const ATTENDANCE_VIEW_PATH = 'attendance-records/view' as const

/** URL build result. `invalid_state` is returned for states failing strict validation. */
export type AttendanceShareUrlResult = AttendanceUrlResult | { ok: false; code: 'invalid_state' }

/** Observation seams for order-focused tests. Defaults are the real implementations. */
export interface AttendanceReadDependencies {
  /** Parses the href and returns every `a` query value, or `undefined` when unparsable. */
  extractStateValues: (href: string) => string[] | undefined
  decodeState: (encoded: string) => AttendanceDecodeResult
}

function extractAttendanceStateValues(href: string): string[] | undefined {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return undefined
  }
  return url.searchParams.getAll(ATTENDANCE_QUERY_KEY)
}

const DEFAULT_READ_DEPENDENCIES: AttendanceReadDependencies = {
  extractStateValues: extractAttendanceStateValues,
  decodeState: decodeAttendanceState,
}

/** Builds the basename-relative view path without duplicating slashes. */
export function buildAttendanceViewPath(baseUrl: string): string {
  const normalizedBase = baseUrl
    .split('/')
    .filter((segment) => segment.length > 0)
    .join('/')

  return normalizedBase.length > 0
    ? `/${normalizedBase}/${ATTENDANCE_VIEW_PATH}`
    : `/${ATTENDANCE_VIEW_PATH}`
}

/** Builds the deterministic Canonical Attendance URL for a valid state. */
export function buildCanonicalAttendanceUrl(
  state: AttendanceRecordState,
  origin: string,
  baseUrl: string
): AttendanceShareUrlResult {
  const payload = toAttendancePayloadBytes(state)
  if (!payload.ok) return { ok: false, code: 'invalid_state' }

  if (payload.bytes.byteLength > MAX_DECODED_ATTENDANCE_BYTES) {
    return { ok: false, code: 'decoded_payload_too_large' }
  }

  const encoded = encodeAttendanceState(state)
  if (!encoded.ok) return { ok: false, code: encoded.code }

  const url = new URL(buildAttendanceViewPath(baseUrl), origin)
  url.search = ''
  url.hash = ''
  url.searchParams.set(ATTENDANCE_QUERY_KEY, encoded.encoded)

  const canonicalUrl = url.toString()
  if (canonicalUrl.length > MAX_ATTENDANCE_URL_LENGTH) {
    return { ok: false, code: 'attendance_url_too_long' }
  }

  return { ok: true, url: canonicalUrl, encodedState: encoded.encoded }
}

/**
 * Restores an attendance state from a full href using only its query.
 * The href length is checked before any URL parsing, query extraction, or decoding.
 */
export function readAttendanceStateFromHref(
  href: string,
  dependencies: Partial<AttendanceReadDependencies> = {}
): AttendanceReadResult {
  if (typeof href !== 'string') return { ok: false, code: 'missing_state' }
  if (href.length > MAX_ATTENDANCE_URL_LENGTH) {
    return { ok: false, code: 'attendance_url_too_long' }
  }

  const { extractStateValues, decodeState } = { ...DEFAULT_READ_DEPENDENCIES, ...dependencies }

  const values = extractStateValues(href)
  if (values === undefined || values.length === 0) return { ok: false, code: 'missing_state' }
  if (values.length > 1) return { ok: false, code: 'multiple_state_values' }

  const [encoded] = values
  if (encoded.length === 0) return { ok: false, code: 'missing_state' }

  return decodeState(encoded)
}
