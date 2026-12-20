import { describe, expect, it, vi } from 'vitest'
import type { PngBlobDownloadDependencies } from '../browser/pngDownloadService'
import { AttendanceQrRenderError, type renderAttendanceQr } from './qrCodeService'
import {
  ATTENDANCE_QR_FILENAME,
  AttendanceQrPngError,
  downloadAttendanceQrPng,
  generateAttendanceQrPng,
  saveAttendanceQrPng,
  type AttendanceQrPngDependencies,
} from './qrPngService'

const URL_VALUE =
  'https://example.com/music-bubble/attendance-records/view?a=eyJ2IjoxLCJsIjpbImEiXX0'

function canvasWithContext(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  vi.spyOn(canvas, 'getContext').mockReturnValue({} as unknown as CanvasRenderingContext2D)
  return canvas
}

function generationDeps(
  overrides: Partial<AttendanceQrPngDependencies> = {}
): AttendanceQrPngDependencies & { canvas: HTMLCanvasElement } {
  const canvas = canvasWithContext()
  return {
    canvas,
    createCanvas: () => canvas,
    renderQr: vi.fn<typeof renderAttendanceQr>().mockResolvedValue(undefined),
    toBlob: vi.fn().mockResolvedValue(new Blob(['png'], { type: 'image/png' })),
    ...overrides,
  }
}

function downloadDeps() {
  const anchor = document.createElement('a')
  const click = vi.spyOn(anchor, 'click').mockImplementation(() => {})
  const remove = vi.spyOn(anchor, 'remove')
  const deps: PngBlobDownloadDependencies = {
    createObjectURL: vi.fn().mockReturnValue('blob:attendance'),
    revokeObjectURL: vi.fn(),
    createAnchor: () => anchor,
    appendAnchor: (a) => document.body.appendChild(a),
  }
  return { anchor, click, remove, deps }
}

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(AttendanceQrPngError)
  expect((error as AttendanceQrPngError).code).toBe(code)
  expect((error as Error).message).not.toContain(URL_VALUE)
}

describe('generateAttendanceQrPng', () => {
  it('renders the shared spec on a 1080×1296 canvas and returns an image/png Blob', async () => {
    const deps = generationDeps()

    const blob = await generateAttendanceQrPng(URL_VALUE, '', deps)

    expect(blob.type).toBe('image/png')
    expect(deps.canvas.width).toBe(1080)
    expect(deps.canvas.height).toBe(1296)
    expect(deps.renderQr).toHaveBeenCalledWith(deps.canvas, { value: URL_VALUE, label: '' }, 1080)
    expect(deps.toBlob).toHaveBeenCalledWith(deps.canvas, 'image/png')
  })

  it('maps a missing 2D context to canvas_unavailable', async () => {
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getContext').mockReturnValue(null)
    const deps = generationDeps({ createCanvas: () => canvas })

    await expectCode(generateAttendanceQrPng(URL_VALUE, '', deps), 'canvas_unavailable')
    expect(deps.renderQr).not.toHaveBeenCalled()
  })

  it('maps QR render failures and wrong canvas dimensions to qr_render_failed', async () => {
    const failing = generationDeps({
      renderQr: vi.fn<typeof renderAttendanceQr>().mockRejectedValue(new AttendanceQrRenderError()),
    })
    await expectCode(generateAttendanceQrPng(URL_VALUE, '', failing), 'qr_render_failed')

    const resized = generationDeps()
    resized.renderQr = vi.fn<typeof renderAttendanceQr>().mockImplementation(async (canvas) => {
      canvas.width = 500
    })
    await expectCode(generateAttendanceQrPng(URL_VALUE, '', resized), 'qr_render_failed')
    expect(resized.toBlob).not.toHaveBeenCalled()
  })

  it('maps null, wrong-MIME, and rejected toBlob results to png_blob_failed', async () => {
    await expectCode(
      generateAttendanceQrPng(
        URL_VALUE,
        '',
        generationDeps({ toBlob: vi.fn().mockResolvedValue(null) })
      ),
      'png_blob_failed'
    )
    await expectCode(
      generateAttendanceQrPng(
        URL_VALUE,
        '',
        generationDeps({
          toBlob: vi.fn().mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' })),
        })
      ),
      'png_blob_failed'
    )
    await expectCode(
      generateAttendanceQrPng(
        URL_VALUE,
        '',
        generationDeps({ toBlob: vi.fn().mockRejectedValue(new Error(URL_VALUE)) })
      ),
      'png_blob_failed'
    )
  })
})

describe('downloadAttendanceQrPng', () => {
  it('clicks the anchor exactly once with the fixed .png filename and cleans up', () => {
    const { anchor, click, remove, deps } = downloadDeps()

    downloadAttendanceQrPng(new Blob(['png'], { type: 'image/png' }), deps)

    expect(click).toHaveBeenCalledTimes(1)
    expect(anchor.download).toBe(ATTENDANCE_QR_FILENAME)
    expect(ATTENDANCE_QR_FILENAME.endsWith('.png')).toBe(true)
    expect(anchor.href).toBe('blob:attendance')
    expect(remove).toHaveBeenCalledTimes(1)
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:attendance')
    expect(document.body.contains(anchor)).toBe(false)
  })

  it('rejects a non-PNG Blob without creating an Object URL', () => {
    const { click, deps } = downloadDeps()

    expect(() => downloadAttendanceQrPng(new Blob(['x'], { type: 'text/plain' }), deps)).toThrow(
      AttendanceQrPngError
    )
    expect(deps.createObjectURL).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
  })

  it('maps click and cleanup failures to download_failed while still removing and revoking', () => {
    const { remove, click, deps } = downloadDeps()
    click.mockImplementation(() => {
      throw new Error('blocked')
    })

    let error: unknown
    try {
      downloadAttendanceQrPng(new Blob(['png'], { type: 'image/png' }), deps)
    } catch (e) {
      error = e
    }

    expect((error as AttendanceQrPngError).code).toBe('download_failed')
    expect(click).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledTimes(1)
    expect(deps.revokeObjectURL).toHaveBeenCalledTimes(1)

    const revokeFail = downloadDeps()
    vi.mocked(revokeFail.deps.revokeObjectURL).mockImplementation(() => {
      throw new Error('revoke')
    })
    expect(() =>
      downloadAttendanceQrPng(new Blob(['png'], { type: 'image/png' }), revokeFail.deps)
    ).toThrow(AttendanceQrPngError)
    expect(revokeFail.click).toHaveBeenCalledTimes(1)
  })
})

describe('saveAttendanceQrPng', () => {
  it('generates once and starts exactly one download per call', async () => {
    const generation = generationDeps()
    const download = downloadDeps()

    await saveAttendanceQrPng(URL_VALUE, '', { generation, download: download.deps })

    expect(generation.toBlob).toHaveBeenCalledTimes(1)
    expect(download.click).toHaveBeenCalledTimes(1)
  })

  it('does not start a download when generation fails', async () => {
    const download = downloadDeps()

    await expectCode(
      saveAttendanceQrPng(URL_VALUE, '', {
        generation: generationDeps({ toBlob: vi.fn().mockResolvedValue(null) }),
        download: download.deps,
      }),
      'png_blob_failed'
    )
    expect(download.deps.createObjectURL).not.toHaveBeenCalled()
  })
})
