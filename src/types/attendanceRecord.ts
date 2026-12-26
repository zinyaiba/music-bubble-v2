/**
 * Live attendance record domain types and shared limits.
 *
 * An attendance record is restored only from its versioned share URL. The
 * restorable state contains the schema version and ordered Live IDs only; UI
 * conditions, display data, timestamps, and search terms are kept elsewhere.
 * Failure results carry fixed codes only and never include raw input values or
 * exception messages.
 */

import type { Live, LiveType } from './index'

// ============================================
// Limits
// ============================================

/** Current schema version of a valid attendance record state. */
export const ATTENDANCE_SCHEMA_VERSION = 1 as const

/** Maximum Live ID length measured in Unicode code points. */
export const MAX_LIVE_ID_CODE_POINTS = 256 as const

/**
 * Maximum length of the complete Canonical Attendance URL in characters.
 * GitHub Pagesのリクエスト長の制限（約8KB）に余裕を持たせた値。
 * 短縮キー（8文字）の短縮形式で約740件、JSON形式（ライブID20文字）で約190件分。
 */
export const MAX_ATTENDANCE_URL_LENGTH = 6_000 as const

/**
 * 短縮キーの最小文字数。Firestore自動IDの先頭8文字は62^8通りあり、
 * 登録ライブ数の範囲では実質的に重複しない。重複する場合は文字数を伸ばす。
 */
export const MIN_SHORT_LIVE_REF_LENGTH = 8 as const

/**
 * QRコードを表示・保存できる最大件数。これを超えるとURLがQRコードの容量に収まらない。
 */
export const MAX_ATTENDANCE_QR_SELECTIONS = 60 as const

/**
 * QRコードの表示/保存を画面に出すか。今後のアップデートで使うまで非表示にしておく。
 * （QRの生成・保存の処理はそのまま残している）
 */
export const ATTENDANCE_QR_ENABLED: boolean = false

/** Maximum size of the decoded attendance payload in UTF-8 bytes. */
export const MAX_DECODED_ATTENDANCE_BYTES = 8_192 as const

// ============================================
// Restorable state
// ============================================

/**
 * Restorable attendance record state.
 * Own fields are exactly `schemaVersion` and `liveIds`; `liveIds` is a dense,
 * duplicate-free array of 1–100 IDs with 1–256 code points each.
 */
export interface AttendanceRecordState {
  schemaVersion: typeof ATTENDANCE_SCHEMA_VERSION
  liveIds: string[]
}

/** Compact wire payload. Key order is fixed as `v`, then `l`. */
export interface AttendancePayloadV1 {
  v: typeof ATTENDANCE_SCHEMA_VERSION
  l: string[]
}

// ============================================
// Draft selection and filters (never part of AttendanceRecordState)
// ============================================

export type AttendanceSortOrder = 'newest' | 'oldest'

/** Search, filter, and sort conditions of the create page. */
export interface AttendanceFilterState {
  query: string
  liveType: LiveType | 'all'
  year: string | 'all'
  month: string | 'all'
  location: string | 'all'
  sort: AttendanceSortOrder
}

export type AttendanceCreateMode = 'new' | 'edit'

/** Page-local create model. Only `selectedIds` becomes record content. */
export interface AttendanceCreateModel {
  mode: AttendanceCreateMode
  selectedIds: ReadonlySet<string>
  filters: AttendanceFilterState
  unavailableIds: readonly string[]
  originalState?: AttendanceRecordState
  originalCanonicalUrl?: string
}

// ============================================
// Resolved record
// ============================================

/** One displayable attendance item resolved from the Live Repository. */
export interface AttendanceEntry {
  liveId: string
  live: Live
  /** `live.tourLocation` when non-empty, otherwise `live.venueName`. */
  performanceLocation: string
}

/** Valid state plus the entries that could be resolved. */
export interface AttendanceRecord {
  state: AttendanceRecordState
  entries: AttendanceEntry[]
  unavailableLiveIds: string[]
}

// ============================================
// Route state
// ============================================

/** View → Create (edit). Re-validated by the create page. */
export interface AttendanceCreateRouteState {
  kind: 'edit-attendance'
  attendanceState: AttendanceRecordState
  returnUrl: string
}

/** Create → View. The URL query stays authoritative. */
export interface AttendanceViewRouteState {
  kind: 'created-attendance'
  attendanceState: AttendanceRecordState
}

// ============================================
// Validation, codec, and URL results
// ============================================

/** Codes produced by strict state validation. */
export type AttendanceStateValidationCode =
  | 'not_an_object'
  | 'unsupported_version'
  | 'missing_field'
  | 'unknown_field'
  | 'invalid_field_type'
  | 'invalid_live_id_count'
  | 'invalid_live_id_length'
  | 'duplicate_live_id'

export type AttendanceStateValidationResult =
  | { ok: true; value: AttendanceRecordState }
  | { ok: false; code: AttendanceStateValidationCode }

export type AttendanceDecodeFailureCode =
  | 'malformed_base64url'
  | 'malformed_compact_state'
  | 'decoded_payload_too_large'
  | 'malformed_utf8'
  | 'malformed_json'
  | AttendanceStateValidationCode
  | 'invalid_state'

export type AttendanceDecodeResult =
  | { ok: true; value: AttendanceRecordState }
  | { ok: false; code: AttendanceDecodeFailureCode }

export type AttendanceUrlFailureCode = 'decoded_payload_too_large' | 'attendance_url_too_long'

export type AttendanceUrlResult =
  | { ok: true; url: string; encodedState: string }
  | { ok: false; code: AttendanceUrlFailureCode }

export type AttendanceReadFailureCode =
  | AttendanceDecodeFailureCode
  | 'attendance_url_too_long'
  | 'missing_state'
  | 'multiple_state_values'

export type AttendanceReadResult =
  | { ok: true; value: AttendanceRecordState }
  | { ok: false; code: AttendanceReadFailureCode }

/** Reasons a create submit cannot produce a shareable record. */
export type AttendanceBuildFailureCode =
  | 'empty_selection'
  | 'invalid_state'
  | AttendanceUrlFailureCode

export type AttendanceBuildResult =
  | { ok: true; state: AttendanceRecordState; url: string; encodedState: string }
  | { ok: false; code: AttendanceBuildFailureCode }

// ============================================
// Page and operation states
// ============================================

export type AttendanceLiveLoadErrorCode = 'live_load_failed'

export type AttendanceCreateStatus =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'load-error'; code: AttendanceLiveLoadErrorCode }
  | { kind: 'create-error'; code: AttendanceBuildFailureCode }

/**
 * View input resolution. `canonicalUrl` is `null` only when a valid state
 * cannot be turned back into a Canonical URL; the state is still kept so the
 * page can show the reason and the edit action (Requirements 8.6, 8.7).
 */
export type AttendanceViewResolution =
  | { kind: 'invalid'; code: AttendanceReadFailureCode }
  | {
      kind: 'valid'
      state: AttendanceRecordState
      canonicalUrl: string | null
      urlErrorCode: AttendanceUrlFailureCode | 'invalid_state' | null
    }

export type AttendanceViewLoadState =
  | { kind: 'loading' }
  | { kind: 'loaded'; record: AttendanceRecord }
  | { kind: 'error'; code: AttendanceLiveLoadErrorCode }

export type ClipboardErrorCode = 'clipboard_unavailable' | 'clipboard_denied'

export type ClipboardResult = { ok: true } | { ok: false; code: ClipboardErrorCode }

export type QrDisplayErrorCode = 'qr_generation_failed'

export type QrDisplayState =
  | { kind: 'generating' }
  | { kind: 'ready' }
  | { kind: 'error'; code: QrDisplayErrorCode }

export type AttendanceQrPngErrorCode =
  | 'canvas_unavailable'
  | 'qr_render_failed'
  | 'png_blob_failed'
  | 'download_failed'

export type XIntentErrorCode = 'x_intent_blocked'

export type AttendanceOperation =
  | 'load-lives'
  | 'copy-url'
  | 'generate-qr'
  | 'save-qr-png'
  | 'open-x'

export type AttendanceOperationErrorCode =
  | AttendanceLiveLoadErrorCode
  | ClipboardErrorCode
  | QrDisplayErrorCode
  | AttendanceQrPngErrorCode
  | XIntentErrorCode

export type AttendanceOperationState =
  | { status: 'idle' }
  | { status: 'running'; operation: AttendanceOperation }
  | { status: 'success'; operation: AttendanceOperation }
  | { status: 'error'; operation: AttendanceOperation; code: AttendanceOperationErrorCode }
