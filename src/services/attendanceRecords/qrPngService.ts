/**
 * 1,080×1,296 chestnut QR code PNG generation and download for attendance records.
 *
 * The PNG uses the same `AttendanceQrRenderSpec` as the displayed QR code;
 * only the bitmap width differs. Generation happens entirely on the device
 * (no external image, font, or network). Every failure is converted to a
 * fixed `AttendanceQrPngErrorCode`, so neither the URL nor raw browser
 * exceptions cross this boundary. The Blob is returned to the caller only for
 * the immediate download and is not stored anywhere by this module.
 *
 * Requirements: 10.1–10.12, 12.1, 12.2
 */
import type { AttendanceQrPngErrorCode } from '../../types/attendanceRecord'
import { downloadPngBlob, type PngBlobDownloadDependencies } from '../browser/pngDownloadService'
import { buildAttendanceQrSpec, getAttendanceQrHeight, renderAttendanceQr } from './qrCodeService'

export const ATTENDANCE_QR_PNG_SIZE = 1080 as const
export const ATTENDANCE_QR_PNG_HEIGHT = getAttendanceQrHeight(ATTENDANCE_QR_PNG_SIZE)
export const PNG_MIME_TYPE = 'image/png' as const
export const ATTENDANCE_QR_FILENAME = 'live-attendance-record-qr.png' as const

/** Content-independent error exposed by the QR PNG boundary. */
export class AttendanceQrPngError extends Error {
  readonly code: AttendanceQrPngErrorCode

  constructor(code: AttendanceQrPngErrorCode) {
    super(code)
    this.name = 'AttendanceQrPngError'
    this.code = code
  }
}

export interface AttendanceQrPngDependencies {
  createCanvas: () => HTMLCanvasElement
  renderQr: typeof renderAttendanceQr
  toBlob: (canvas: HTMLCanvasElement, type: typeof PNG_MIME_TYPE) => Promise<Blob>
}

/** Promise wrapper over `canvas.toBlob`; a `null` result is a failure. */
function canvasToBlob(canvas: HTMLCanvasElement, type: typeof PNG_MIME_TYPE): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new AttendanceQrPngError('png_blob_failed'))
      }
    }, type)
  })
}

const DEFAULT_DEPENDENCIES: AttendanceQrPngDependencies = {
  createCanvas: () => document.createElement('canvas'),
  renderQr: renderAttendanceQr,
  toBlob: canvasToBlob,
}

/**
 * Renders the Canonical Attendance URL as a chestnut QR image (with the optional
 * name) on a fresh 1080×1296 canvas and encodes it as an `image/png` Blob.
 */
export async function generateAttendanceQrPng(
  canonicalUrl: string,
  label = '',
  dependencies: AttendanceQrPngDependencies = DEFAULT_DEPENDENCIES
): Promise<Blob> {
  let canvas: HTMLCanvasElement
  try {
    canvas = dependencies.createCanvas()
    canvas.width = ATTENDANCE_QR_PNG_SIZE
    canvas.height = ATTENDANCE_QR_PNG_HEIGHT
    if (!canvas.getContext('2d')) {
      throw new Error()
    }
  } catch {
    throw new AttendanceQrPngError('canvas_unavailable')
  }

  try {
    await dependencies.renderQr(
      canvas,
      buildAttendanceQrSpec(canonicalUrl, label),
      ATTENDANCE_QR_PNG_SIZE
    )
  } catch {
    throw new AttendanceQrPngError('qr_render_failed')
  }

  if (canvas.width !== ATTENDANCE_QR_PNG_SIZE || canvas.height !== ATTENDANCE_QR_PNG_HEIGHT) {
    throw new AttendanceQrPngError('qr_render_failed')
  }

  let blob: Blob | null | undefined
  try {
    blob = await dependencies.toBlob(canvas, PNG_MIME_TYPE)
  } catch {
    throw new AttendanceQrPngError('png_blob_failed')
  }

  if (!blob || blob.type !== PNG_MIME_TYPE) {
    throw new AttendanceQrPngError('png_blob_failed')
  }

  return blob
}

/**
 * Starts exactly one download of the QR PNG under the fixed `.png` filename.
 * Any failure (including cleanup) becomes `download_failed`.
 */
export function downloadAttendanceQrPng(
  blob: Blob,
  dependencies?: PngBlobDownloadDependencies
): void {
  try {
    downloadPngBlob(blob, ATTENDANCE_QR_FILENAME, dependencies)
  } catch {
    throw new AttendanceQrPngError('download_failed')
  }
}

/** Generates the 1080 PNG and starts its single download for one accepted action. */
export async function saveAttendanceQrPng(
  canonicalUrl: string,
  label = '',
  dependencies: {
    generation?: AttendanceQrPngDependencies
    download?: PngBlobDownloadDependencies
  } = {}
): Promise<void> {
  const blob = await generateAttendanceQrPng(canonicalUrl, label, dependencies.generation)
  downloadAttendanceQrPng(blob, dependencies.download)
}
