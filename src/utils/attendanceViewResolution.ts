/**
 * View input resolution for the attendance record view page.
 *
 * The current href is the only restoration source. It is parsed strictly
 * first; Router state, Storage, and the Live Repository are never consulted.
 * A valid state is turned back into its Canonical Attendance URL from the same
 * state so the displayed URL never depends on extra query values or a hash in
 * the current href.
 *
 * Results and messages carry fixed codes and fixed text only. Raw href, query
 * values, and Live IDs are never returned in messages or logged.
 *
 * Requirements: 6.1, 6.16, 6.17, 6.18, 8.6, 8.7, 12.12, 12.13
 */
import type {
  AttendanceReadFailureCode,
  AttendanceViewLoadState,
  AttendanceViewResolution,
  Live,
} from '../types'
import { resolveAttendanceRecordResult } from './attendanceResolver'
import { buildCanonicalAttendanceUrl, readAttendanceStateFromHref } from './attendanceShareUrl'

/** basename-relative New Create route. Opened without route state or query. */
export const ATTENDANCE_NEW_CREATE_ROUTE = '/attendance-records/new' as const

/** Strictly parses `href` and, when valid, regenerates its Canonical URL. */
export function resolveAttendanceView(
  href: string,
  origin: string,
  baseUrl: string
): AttendanceViewResolution {
  const read = readAttendanceStateFromHref(href)
  if (!read.ok) return { kind: 'invalid', code: read.code }

  const built = buildCanonicalAttendanceUrl(read.value, origin, baseUrl)
  return built.ok
    ? { kind: 'valid', state: read.value, canonicalUrl: built.url, urlErrorCode: null }
    : { kind: 'valid', state: read.value, canonicalUrl: null, urlErrorCode: built.code }
}

/** Fixed, content-independent reason text for an invalid attendance record URL. */
export function getAttendanceInvalidReasonMessage(code: AttendanceReadFailureCode): string {
  switch (code) {
    case 'missing_state':
      return 'URLに参戦記録の情報が含まれていません。'
    case 'multiple_state_values':
      return 'URLに参戦記録の情報が複数含まれているため、読み込めません。'
    case 'attendance_url_too_long':
      return 'URLが長すぎるため、参戦記録を読み込めません。'
    case 'decoded_payload_too_large':
      return '参戦記録のデータが大きすぎるため、読み込めません。'
    case 'unsupported_version':
      return 'この参戦記録の形式には対応していません。'
    case 'malformed_base64url':
    case 'malformed_compact_state':
    case 'malformed_utf8':
    case 'malformed_json':
      return '参戦記録のURLが壊れているため、読み込めません。URLが途中で切れていないか確認してください。'
    case 'invalid_live_id_count':
      return '参戦記録に含まれるライブの件数が正しくないため、読み込めません。'
    case 'duplicate_live_id':
      return '参戦記録に同じライブが重複して含まれているため、読み込めません。'
    case 'not_an_object':
    case 'missing_field':
    case 'unknown_field':
    case 'invalid_field_type':
    case 'invalid_live_id_length':
    case 'invalid_state':
      return '参戦記録の内容が正しくないため、読み込めません。'
  }
}

/**
 * Derives the view load state from the Live loading status. A repository
 * integrity failure is reported as the same fixed `live_load_failed` code.
 * Returns `null` for an invalid resolution, which never loads Lives.
 */
export function deriveAttendanceViewLoadState(
  resolution: AttendanceViewResolution,
  status: 'idle' | 'loading' | 'ready' | 'error',
  lives: readonly Live[]
): AttendanceViewLoadState | null {
  if (resolution.kind === 'invalid') return null
  if (status === 'error') return { kind: 'error', code: 'live_load_failed' }
  if (status !== 'ready') return { kind: 'loading' }

  const resolved = resolveAttendanceRecordResult(resolution.state, lives)
  if (!resolved.ok) return { kind: 'error', code: 'live_load_failed' }
  return { kind: 'loaded', record: resolved.record }
}
