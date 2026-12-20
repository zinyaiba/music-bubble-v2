/**
 * X (Twitter) share adapter for the attendance record view page.
 *
 * Builds the exact attendance post text, places the whole text into a single
 * `text` intent parameter (no dedicated `url` parameter), and opens the intent
 * through the existing noopener boundary. Failures are converted into the
 * content-independent `x_intent_blocked` code; the URL and browser exception
 * details are never thrown, returned, or logged. The adapter does not receive
 * or mutate the Attendance Record State.
 *
 * Requirements: 11.1–11.9
 */

import { buildXIntent, openExternalNoOpener } from '../setlistBingo/xShareService'
import type { XIntentErrorCode } from '../../types/attendanceRecord'

export type AttendanceXShareResult = { ok: true } | { ok: false; code: XIntentErrorCode }

/** Builds the exact X post text with the canonical URL inserted once. */
export function createAttendanceXPostText(canonicalUrl: string): string {
  return `私の栗林みな実ライブ・イベント参加記録はこれだ！\n\n${canonicalUrl}\n#栗林みな実 #マロンな参戦記録`
}

/** Builds the X Web Intent URL carrying the full post text as the only `text` parameter. */
export function buildAttendanceXIntent(canonicalUrl: string): string {
  return buildXIntent({ text: createAttendanceXPostText(canonicalUrl) })
}

/**
 * Opens the X Web Intent in a new browsing context without opener access.
 *
 * - Missing canonical URL → `x_intent_blocked` without opening anything (Req 11.9)
 * - Popup blocked / navigation failure → `x_intent_blocked`
 *
 * Never throws.
 */
export function openAttendanceXShare(
  canonicalUrl: string,
  openFn?: typeof window.open
): AttendanceXShareResult {
  if (typeof canonicalUrl !== 'string' || canonicalUrl.length === 0) {
    return { ok: false, code: 'x_intent_blocked' }
  }

  try {
    const intentUrl = buildAttendanceXIntent(canonicalUrl)
    if (openFn) {
      openExternalNoOpener(intentUrl, openFn)
    } else {
      openExternalNoOpener(intentUrl)
    }
    return { ok: true }
  } catch {
    return { ok: false, code: 'x_intent_blocked' }
  }
}
