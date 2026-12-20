/**
 * Operation gate, operation state transitions, safe error projection, and
 * live announcement mapping for the attendance record pages.
 *
 * Every value exposed from this module is derived from a fixed operation name
 * and a fixed error code. Raw exceptions, Live IDs, encoded state, URLs, and QR
 * data are never stored in states, announcements, or error objects, and this
 * module never forwards anything to console, analytics, or `errorService`.
 */

import type {
  AttendanceOperation,
  AttendanceOperationErrorCode,
  AttendanceOperationState,
} from '../types/attendanceRecord'

// ============================================
// Gate
// ============================================

export interface AttendanceOperationGate {
  /**
   * Starts the operation only when no earlier operation is still unsettled.
   * Returns undefined when the trigger is rejected; the rejected trigger has no
   * side effect and produces no additional error.
   */
  run<T>(operation: () => Promise<T>): Promise<T> | undefined
  isInFlight(): boolean
}

/**
 * Allows at most one in-flight operation. The gate stays locked until the
 * started operation settles (success, failure, or synchronous throw).
 */
export function createAttendanceOperationGate(): AttendanceOperationGate {
  let inFlight = false

  return {
    run<T>(operation: () => Promise<T>): Promise<T> | undefined {
      if (inFlight) {
        return undefined
      }

      inFlight = true

      return (async () => {
        try {
          return await operation()
        } finally {
          inFlight = false
        }
      })()
    },

    isInFlight(): boolean {
      return inFlight
    },
  }
}

// ============================================
// Safe error boundary
// ============================================

export const ATTENDANCE_OPERATIONS: readonly AttendanceOperation[] = [
  'load-lives',
  'copy-url',
  'generate-qr',
  'save-qr-png',
  'open-x',
]

/** Error codes each operation may report. The first entry is the fallback. */
const OPERATION_ERROR_CODES: Readonly<
  Record<AttendanceOperation, readonly AttendanceOperationErrorCode[]>
> = {
  'load-lives': ['live_load_failed'],
  'copy-url': ['clipboard_unavailable', 'clipboard_denied'],
  'generate-qr': ['qr_generation_failed'],
  'save-qr-png': ['qr_render_failed', 'canvas_unavailable', 'png_blob_failed', 'download_failed'],
  'open-x': ['x_intent_blocked'],
}

export function getAttendanceOperationErrorCodes(
  operation: AttendanceOperation
): readonly AttendanceOperationErrorCode[] {
  return OPERATION_ERROR_CODES[operation]
}

/**
 * Attendance-specific error. `message` is exactly the fixed code and no
 * `cause` is attached, so URLs, IDs, or raw exception text cannot travel with it.
 */
export class AttendanceOperationError extends Error {
  readonly code: AttendanceOperationErrorCode

  constructor(code: AttendanceOperationErrorCode) {
    super(code)
    this.name = 'AttendanceOperationError'
    this.code = code
  }
}

/**
 * Converts any thrown value into a fixed code allowed for the operation.
 * Only `AttendanceOperationError` codes are honored; everything else (including
 * its message, stack, and cause) is discarded in favor of the fallback code.
 */
export function projectAttendanceOperationError(
  operation: AttendanceOperation,
  error: unknown
): AttendanceOperationErrorCode {
  const allowed = OPERATION_ERROR_CODES[operation]

  if (error instanceof AttendanceOperationError && allowed.includes(error.code)) {
    return error.code
  }

  return allowed[0]
}

// ============================================
// State transitions
// ============================================

export const ATTENDANCE_OPERATION_IDLE: AttendanceOperationState = { status: 'idle' }

export function startAttendanceOperation(
  operation: AttendanceOperation
): AttendanceOperationState {
  return { status: 'running', operation }
}

export function succeedAttendanceOperation(
  operation: AttendanceOperation
): AttendanceOperationState {
  return { status: 'success', operation }
}

export function failAttendanceOperation(
  operation: AttendanceOperation,
  error: unknown
): AttendanceOperationState {
  return { status: 'error', operation, code: projectAttendanceOperationError(operation, error) }
}

export type AttendanceOperationResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: AttendanceOperationErrorCode }

/**
 * Runs a task through the gate and reports running → success/error states.
 * Returns undefined when the gate rejects the trigger; in that case no state is
 * reported. The task's rejection is converted to a fixed code and not rethrown.
 */
export function runAttendanceOperation<T>(
  gate: AttendanceOperationGate,
  operation: AttendanceOperation,
  task: () => Promise<T>,
  onStateChange: (state: AttendanceOperationState) => void
): Promise<AttendanceOperationResult<T>> | undefined {
  return gate.run(async () => {
    onStateChange(startAttendanceOperation(operation))
    try {
      const value = await task()
      onStateChange(succeedAttendanceOperation(operation))
      return { ok: true as const, value }
    } catch (error) {
      const code = projectAttendanceOperationError(operation, error)
      onStateChange({ status: 'error', operation, code })
      return { ok: false as const, code }
    }
  })
}

// ============================================
// Live announcements
// ============================================

export interface AttendanceOperationAnnouncement {
  /** `polite` for status regions, `assertive` for `role="alert"` errors. */
  politeness: 'polite' | 'assertive'
  message: string
  /** Operation to re-run explicitly from the retry button (errors only). */
  retryOperation?: AttendanceOperation
  retryLabel?: string
}

const RUNNING_MESSAGES: Readonly<Record<AttendanceOperation, string>> = {
  'load-lives': 'ライブ情報を読み込み中です。',
  'copy-url': 'URLをコピーしています。',
  'generate-qr': 'QRコードを生成中です。',
  'save-qr-png': 'QRコード画像を作成して保存しています。',
  'open-x': 'Xの投稿画面を開いています。',
}

const SUCCESS_MESSAGES: Readonly<Record<AttendanceOperation, string>> = {
  'load-lives': 'ライブ情報を読み込みました。',
  'copy-url': 'URLをコピーしました。',
  'generate-qr': 'QRコードを生成しました。',
  'save-qr-png': 'QRコード画像の保存を開始しました。',
  'open-x': 'Xの投稿画面を開きました。',
}

const ERROR_MESSAGES: Readonly<Record<AttendanceOperationErrorCode, string>> = {
  live_load_failed: 'ライブ情報の取得に失敗しました。',
  clipboard_unavailable:
    'この環境ではURLを自動でコピーできません。URLを選択して手動でコピーしてください。',
  clipboard_denied: 'URLのコピーが許可されませんでした。URLを選択して手動でコピーしてください。',
  qr_generation_failed: 'QRコードの生成に失敗しました。',
  canvas_unavailable: 'この環境ではQRコード画像を作成できませんでした。',
  qr_render_failed: 'QRコード画像の描画に失敗しました。',
  png_blob_failed: 'PNG画像の作成に失敗しました。',
  download_failed: 'QRコード画像の保存を開始できませんでした。',
  x_intent_blocked: 'Xの投稿画面を開けませんでした。',
}

const GENERIC_ERROR_MESSAGE = '処理に失敗しました。'
const RETRY_LABEL = '再試行'

/**
 * Maps an operation state to a fixed announcement. Idle yields null.
 * Messages depend only on the operation name and the fixed error code.
 */
export function getAttendanceOperationAnnouncement(
  state: AttendanceOperationState
): AttendanceOperationAnnouncement | null {
  switch (state.status) {
    case 'idle':
      return null
    case 'running':
      return { politeness: 'polite', message: RUNNING_MESSAGES[state.operation] }
    case 'success':
      return { politeness: 'polite', message: SUCCESS_MESSAGES[state.operation] }
    case 'error': {
      const message = Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, state.code)
        ? ERROR_MESSAGES[state.code]
        : GENERIC_ERROR_MESSAGE
      return {
        politeness: 'assertive',
        message: `${message}再試行してください。`,
        retryOperation: state.operation,
        retryLabel: RETRY_LABEL,
      }
    }
  }
}
