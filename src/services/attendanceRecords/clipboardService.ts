/**
 * Clipboard adapter for the attendance record view page.
 *
 * Converts `navigator.clipboard.writeText` into a content-independent result.
 * The URL is never included in the result, thrown, or logged, and raw browser
 * exceptions are discarded. On failure the page keeps the URL as readonly,
 * selectable text and shows manual copy guidance.
 *
 * Requirements: 8.3, 8.4, 8.5, 12.4, 13.12
 */

import type { ClipboardResult } from '../../types/attendanceRecord'

/** The only part of the Clipboard API this adapter uses. */
export interface ClipboardWriter {
  writeText: (text: string) => Promise<void>
}

function getDefaultClipboard(): ClipboardWriter | null {
  if (typeof navigator === 'undefined') return null
  const clipboard = (navigator as Navigator & { clipboard?: unknown }).clipboard
  if (
    typeof clipboard !== 'object' ||
    clipboard === null ||
    typeof (clipboard as { writeText?: unknown }).writeText !== 'function'
  ) {
    return null
  }
  return clipboard as ClipboardWriter
}

function isPermissionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    ((error as { name?: unknown }).name === 'NotAllowedError' ||
      (error as { name?: unknown }).name === 'SecurityError')
  )
}

/**
 * Writes the Canonical Attendance URL to the clipboard.
 *
 * - Missing Clipboard API (insecure context, old browser) → `clipboard_unavailable`
 * - Permission / security rejection → `clipboard_denied`
 * - Any other failure → `clipboard_unavailable`
 *
 * Never throws.
 */
export async function copyAttendanceUrl(
  url: string,
  clipboard: ClipboardWriter | null = getDefaultClipboard()
): Promise<ClipboardResult> {
  if (!clipboard || typeof clipboard.writeText !== 'function') {
    return { ok: false, code: 'clipboard_unavailable' }
  }

  try {
    await clipboard.writeText(url)
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      code: isPermissionError(error) ? 'clipboard_denied' : 'clipboard_unavailable',
    }
  }
}
