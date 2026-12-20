import { describe, expect, it, vi } from 'vitest'
import {
  AttendanceQrRenderError,
  buildAttendanceQrSpec,
  renderAttendanceQr,
  type AttendanceQrCanvasRenderer,
} from './qrCodeService'

const URL = 'https://example.com/music-bubble/attendance-records/view?a=eyJ2IjoxLCJsIjpbImEiXX0'

describe('buildAttendanceQrSpec', () => {
  it('uses only the Canonical URL as payload and a trimmed, length-limited label', () => {
    expect(buildAttendanceQrSpec(URL)).toEqual({ value: URL, label: '' })
    expect(buildAttendanceQrSpec(URL, '  マロン  ').label).toBe('マロン')
    expect(Array.from(buildAttendanceQrSpec(URL, 'あ'.repeat(30)).label)).toHaveLength(20)
  })
})

describe('renderAttendanceQr', () => {
  it('passes the spec unchanged and the width to the Canvas renderer', async () => {
    const renderer = vi.fn<AttendanceQrCanvasRenderer>().mockResolvedValue(undefined)
    const canvas = document.createElement('canvas')

    await renderAttendanceQr(canvas, buildAttendanceQrSpec(URL, 'name'), 512, renderer)

    expect(renderer).toHaveBeenCalledTimes(1)
    expect(renderer).toHaveBeenCalledWith(canvas, { value: URL, label: 'name' }, 512)
  })

  it('converts renderer failures to a content-independent error', async () => {
    const renderer = vi.fn<AttendanceQrCanvasRenderer>().mockRejectedValue(new Error(`bad ${URL}`))
    const promise = renderAttendanceQr(
      document.createElement('canvas'),
      buildAttendanceQrSpec(URL),
      256,
      renderer
    )

    await expect(promise).rejects.toBeInstanceOf(AttendanceQrRenderError)
    await promise.catch((error: AttendanceQrRenderError) => {
      expect(error.code).toBe('qr_generation_failed')
      expect(error.message).not.toContain(URL)
    })
  })

  it('rejects non-integer widths and empty payloads without calling the renderer', async () => {
    const renderer = vi.fn<AttendanceQrCanvasRenderer>().mockResolvedValue(undefined)
    const canvas = document.createElement('canvas')

    await expect(
      renderAttendanceQr(canvas, buildAttendanceQrSpec(URL), 10.5, renderer)
    ).rejects.toBeInstanceOf(AttendanceQrRenderError)
    await expect(
      renderAttendanceQr(canvas, buildAttendanceQrSpec(''), 256, renderer)
    ).rejects.toBeInstanceOf(AttendanceQrRenderError)
    expect(renderer).not.toHaveBeenCalled()
  })
})
