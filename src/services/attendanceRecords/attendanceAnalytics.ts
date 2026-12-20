/**
 * Content-independent analytics adapter for attendance records.
 *
 * Callers can pass only a fixed action name and a selection count. The adapter
 * has no parameter that could carry Live IDs, encoded state, URLs, QR data,
 * search terms, or exceptions, and it never forwards anything to console or
 * the generic `errorService` logging path.
 */

import { trackEvent } from '../analyticsService'

export const ATTENDANCE_ANALYTICS_EVENT = '参戦記録_操作' as const

export const ATTENDANCE_TELEMETRY_ACTIONS = [
  'start_create',
  'create_record',
  'start_edit',
  'update_record',
  'cancel_edit',
  'copy_url',
  'save_qr_png',
  'share_x',
  'save_summary_png',
  'share_x_image',
] as const

export type AttendanceTelemetryAction = (typeof ATTENDANCE_TELEMETRY_ACTIONS)[number]

/** The only attributes an attendance analytics event may carry. */
export interface AttendanceTelemetryAttributes {
  readonly action_type: AttendanceTelemetryAction
  readonly selection_count: number
}

/** Receives the already-projected two-key attributes. */
export type AttendanceTelemetrySink = (attributes: AttendanceTelemetryAttributes) => void

function isAttendanceTelemetryAction(value: unknown): value is AttendanceTelemetryAction {
  return (
    typeof value === 'string' && (ATTENDANCE_TELEMETRY_ACTIONS as readonly string[]).includes(value)
  )
}

/**
 * Builds a fresh object with exactly `action_type` and `selection_count`.
 * Returns null for an unknown action or a count that is not a non-negative
 * safe integer, so untyped callers cannot smuggle other values through.
 */
export function projectAttendanceTelemetry(
  action: AttendanceTelemetryAction,
  selectionCount: number
): AttendanceTelemetryAttributes | null {
  if (!isAttendanceTelemetryAction(action)) {
    return null
  }
  if (
    typeof selectionCount !== 'number' ||
    !Number.isSafeInteger(selectionCount) ||
    selectionCount < 0
  ) {
    return null
  }
  return { action_type: action, selection_count: selectionCount }
}

/**
 * Default transport. The attendance view URL carries the record in its query,
 * and Firebase Analytics attaches the current document location to every event
 * by default, so the location is overridden with origin + pathname only.
 */
const firebaseSink: AttendanceTelemetrySink = (attributes) => {
  const params: Record<string, string | number> = {
    action_type: attributes.action_type,
    selection_count: attributes.selection_count,
  }
  if (typeof window !== 'undefined') {
    const { origin, pathname } = window.location
    params.page_location = `${origin}${pathname}`
    params.page_path = pathname
  }
  trackEvent(ATTENDANCE_ANALYTICS_EVENT, params)
}

export interface AttendanceAnalytics {
  track(action: AttendanceTelemetryAction, selectionCount: number): void
}

/** Creates an adapter over a sink. Sink failures are swallowed without logging. */
export function createAttendanceAnalytics(
  sink: AttendanceTelemetrySink = firebaseSink
): AttendanceAnalytics {
  return {
    track(action, selectionCount) {
      const attributes = projectAttendanceTelemetry(action, selectionCount)
      if (!attributes) {
        return
      }
      try {
        sink(attributes)
      } catch {
        // Analytics must never break the page or log content.
      }
    },
  }
}

const defaultAttendanceAnalytics = createAttendanceAnalytics()

/** Records an attendance action with only its type and selection count. */
export function trackAttendanceAction(
  action: AttendanceTelemetryAction,
  selectionCount: number
): void {
  defaultAttendanceAnalytics.track(action, selectionCount)
}
