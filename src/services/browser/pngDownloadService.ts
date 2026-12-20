/**
 * Generic one-shot PNG download adapter.
 *
 * Creates a temporary Object URL and hidden anchor, clicks the anchor exactly
 * once, and always attempts anchor removal and Object URL revocation in
 * `finally`. Neither the Blob nor the Object URL is retained after return.
 *
 * The setlist bingo `downloadPng()` keeps its own implementation; this adapter
 * mirrors the same behavior for new features without changing bingo code.
 *
 * Requirements: 10.7, 10.8, 12.1, 12.2
 */

export const PNG_DOWNLOAD_MIME_TYPE = 'image/png' as const

/** Content-independent error raised when the download cannot be started. */
export class PngDownloadError extends Error {
  readonly code = 'download_failed' as const

  constructor() {
    super('download_failed')
    this.name = 'PngDownloadError'
  }
}

export interface PngBlobDownloadDependencies {
  createObjectURL: (blob: Blob) => string
  revokeObjectURL: (url: string) => void
  createAnchor: () => HTMLAnchorElement
  appendAnchor: (anchor: HTMLAnchorElement) => void
}

const DEFAULT_DEPENDENCIES: PngBlobDownloadDependencies = {
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
  createAnchor: () => document.createElement('a'),
  appendAnchor: (anchor) => document.body.appendChild(anchor),
}

/**
 * Starts exactly one download of a PNG Blob under a `.png` filename.
 * Throws `PngDownloadError` for a non-PNG Blob, a non-`.png` filename, or any
 * browser failure (including cleanup failures); never clicks a second time.
 */
export function downloadPngBlob(
  blob: Blob,
  filename: string,
  dependencies: PngBlobDownloadDependencies = DEFAULT_DEPENDENCIES
): void {
  if (blob.type !== PNG_DOWNLOAD_MIME_TYPE || !/^[^/\\]+\.png$/u.test(filename)) {
    throw new PngDownloadError()
  }

  let objectUrl: string | undefined
  let anchor: HTMLAnchorElement | undefined
  let failed = false

  try {
    objectUrl = dependencies.createObjectURL(blob)
    anchor = dependencies.createAnchor()
    anchor.href = objectUrl
    anchor.download = filename
    anchor.hidden = true
    dependencies.appendAnchor(anchor)
    anchor.click()
  } catch {
    failed = true
  } finally {
    if (anchor) {
      try {
        anchor.remove()
      } catch {
        failed = true
      }
    }
    if (objectUrl !== undefined) {
      try {
        dependencies.revokeObjectURL(objectUrl)
      } catch {
        failed = true
      }
    }
  }

  if (failed) {
    throw new PngDownloadError()
  }
}
