import { describe, expect, it, vi } from 'vitest'
import {
  computeQrBitmapWidth,
  type AttendanceQrCanvasRenderer,
} from '../../services/attendanceRecords/qrCodeService'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../../test/reactDom'
import type { QrDisplayState } from '../../types/attendanceRecord'
import { AttendanceQrCode } from './AttendanceQrCode'

const URL = 'https://example.com/attendance-records/view?a=eyJ2IjoxLCJsIjpbImEiXX0'

/** Renderer whose completion is controlled by the test (jsdom has no real canvas). */
function deferredRenderer() {
  const pending: { resolve: () => void; reject: (error: unknown) => void }[] = []
  const renderer = vi.fn<AttendanceQrCanvasRenderer>(
    () =>
      new Promise<void>((resolve, reject) => {
        pending.push({ resolve, reject })
      })
  )
  return { renderer, pending }
}

describe('computeQrBitmapWidth', () => {
  it('clamps the container width and returns an integer bitmap width', () => {
    expect(computeQrBitmapWidth(0, 1)).toBe(256)
    expect(computeQrBitmapWidth(100, 1)).toBe(160)
    expect(computeQrBitmapWidth(1000, 2)).toBe(640)
    expect(computeQrBitmapWidth(250.4, 1.5)).toBe(376)
    expect(computeQrBitmapWidth(300, 10)).toBe(900)
  })
})

describe('AttendanceQrCode', () => {
  it('shows generating status, then only the labelled canvas without the URL text', async () => {
    const { renderer, pending } = deferredRenderer()
    const states: QrDisplayState[] = []
    const { container } = renderForTest(
      <AttendanceQrCode
        canonicalUrl={URL}
        renderer={renderer}
        onStateChange={(state) => states.push(state)}
      />
    )

    const figure = container.querySelector('figure') as HTMLElement
    const canvas = container.querySelector('canvas') as HTMLCanvasElement
    expect(figure.getAttribute('aria-busy')).toBe('true')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('生成中')
    expect(canvas.hidden).toBe(true)
    expect(renderer).toHaveBeenCalledTimes(1)
    expect(renderer.mock.calls[0][1]).toEqual({ value: URL, label: '' })

    pending[0].resolve()
    await flushAsyncUpdates()

    expect(canvas.hidden).toBe(false)
    expect(figure.getAttribute('aria-busy')).toBe('false')
    expect(container.querySelector('[role="status"]')).toBeNull()
    expect(canvas.getAttribute('role')).toBe('img')
    expect(canvas.getAttribute('aria-label')).toBe('参戦記録URLのQRコード')
    expect(container.textContent).not.toContain(URL)
    expect(container.querySelector('a')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(states.map((state) => state.kind)).toEqual(['generating', 'ready'])
  })

  it('shows a fixed reason and retry on failure, and recovers', async () => {
    const { renderer, pending } = deferredRenderer()
    const states: QrDisplayState[] = []
    const { container } = renderForTest(
      <AttendanceQrCode
        canonicalUrl={URL}
        renderer={renderer}
        onStateChange={(state) => states.push(state)}
      />
    )

    pending[0].reject(new Error(`boom ${URL}`))
    await flushAsyncUpdates()

    const alert = container.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('QRコードを生成できませんでした')
    expect(alert?.textContent).not.toContain('boom')
    expect((container.querySelector('canvas') as HTMLCanvasElement).hidden).toBe(true)

    clickForTest(alert?.querySelector('button') as HTMLButtonElement)
    expect(container.querySelector('[role="status"]')?.textContent).toContain('生成中')
    expect(renderer).toHaveBeenCalledTimes(2)

    pending[1].resolve()
    await flushAsyncUpdates()

    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect((container.querySelector('canvas') as HTMLCanvasElement).hidden).toBe(false)
    expect(states).toEqual([
      { kind: 'generating' },
      { kind: 'error', code: 'qr_generation_failed' },
      { kind: 'generating' },
      { kind: 'ready' },
    ])
  })

  it('ignores a stale render result after the URL changes', async () => {
    const { renderer, pending } = deferredRenderer()
    const nextUrl = `${URL}x`
    const { container, rerender } = renderForTest(
      <AttendanceQrCode canonicalUrl={URL} renderer={renderer} />
    )
    rerender(<AttendanceQrCode canonicalUrl={nextUrl} renderer={renderer} />)

    pending[0].resolve()
    await flushAsyncUpdates()
    expect(container.querySelector('[role="status"]')).not.toBeNull()

    pending[1].resolve()
    await flushAsyncUpdates()
    expect(renderer.mock.calls[1][1]).toEqual({ value: nextUrl, label: '' })
    expect(container.querySelector('[role="status"]')).toBeNull()
  })
})
