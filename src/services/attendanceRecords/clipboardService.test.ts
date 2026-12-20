import { describe, expect, it, vi } from 'vitest'
import { copyAttendanceUrl } from './clipboardService'

const URL_VALUE = 'http://localhost/attendance-records/view?a=SECRET'

describe('copyAttendanceUrl', () => {
  it('writes the exact URL and returns ok', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    await expect(copyAttendanceUrl(URL_VALUE, { writeText })).resolves.toEqual({ ok: true })
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(URL_VALUE)
  })

  it('reports clipboard_unavailable when the Clipboard API is missing', async () => {
    await expect(copyAttendanceUrl(URL_VALUE, null)).resolves.toEqual({
      ok: false,
      code: 'clipboard_unavailable',
    })
  })

  it('maps permission rejections to clipboard_denied and other errors to clipboard_unavailable', async () => {
    const denied = {
      writeText: vi.fn().mockRejectedValue(new DOMException(URL_VALUE, 'NotAllowedError')),
    }
    const other = { writeText: vi.fn().mockRejectedValue(new Error(URL_VALUE)) }

    const deniedResult = await copyAttendanceUrl(URL_VALUE, denied)
    const otherResult = await copyAttendanceUrl(URL_VALUE, other)

    expect(deniedResult).toEqual({ ok: false, code: 'clipboard_denied' })
    expect(otherResult).toEqual({ ok: false, code: 'clipboard_unavailable' })
    expect(JSON.stringify([deniedResult, otherResult])).not.toContain('SECRET')
  })
})
