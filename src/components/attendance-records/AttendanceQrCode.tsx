/**
 * AttendanceQrCode
 *
 * Canonical Attendance URLだけをpayloadとする栗デザインのQRコードを端末内のCanvasへ描画する。
 * - 生成中はstatus、失敗時は固定の理由とalert、再試行buttonを表示する。
 * - 画面にはQRコード画像だけを表示し、URLのテキストは表示しない。
 * - 任意の名前（label）を栗の座（QRコードの下）に描画する。名前の変更は表示中の画像を
 *   その場で描き直し、生成中表示へは戻さない。
 * - bitmap幅は表示containerに応じた整数値とし、CSSで`max-width: 100%`にする。
 * - 外部画像・font・networkは使わない。URLはログや例外へ渡さない。
 */
import { useEffect, useRef, useState } from 'react'
import {
  buildAttendanceQrSpec,
  computeQrBitmapWidth,
  renderAttendanceQr,
  type AttendanceQrCanvasRenderer,
} from '../../services/attendanceRecords/qrCodeService'
import type { QrDisplayState } from '../../types/attendanceRecord'
import './AttendanceQrCode.css'

export interface AttendanceQrCodeProps {
  canonicalUrl: string
  /** 栗の座（QRコードの下）に描画する任意の名前 */
  label?: string
  /** Canvas renderer override (tests inject one because jsdom has no canvas). */
  renderer?: AttendanceQrCanvasRenderer
  /** Notified whenever the display state changes (used by the view page). */
  onStateChange?: (state: QrDisplayState) => void
}

interface RenderResult {
  key: string
  state: QrDisplayState
}

const GENERATING: QrDisplayState = { kind: 'generating' }

function computeWidth(figure: HTMLElement | null): number {
  const containerWidth = figure?.clientWidth ?? 0
  const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio
  return computeQrBitmapWidth(containerWidth, pixelRatio)
}

export function AttendanceQrCode({
  canonicalUrl,
  label = '',
  renderer,
  onStateChange,
}: AttendanceQrCodeProps) {
  const figureRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<RenderResult | null>(null)

  const renderKey = `${attempt}:${canonicalUrl}`
  const state = result?.key === renderKey ? result.state : GENERATING

  // rendererの参照変化だけでは再描画しない（URLか再試行でのみ再生成する）。
  const rendererRef = useRef(renderer)
  const labelRef = useRef(label)
  // 直近に描画を開始した名前
  const drawnLabelRef = useRef(label)
  useEffect(() => {
    rendererRef.current = renderer
  }, [renderer])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    const width = computeWidth(figureRef.current)
    drawnLabelRef.current = labelRef.current

    renderAttendanceQr(
      canvas,
      buildAttendanceQrSpec(canonicalUrl, labelRef.current),
      width,
      rendererRef.current
    ).then(
      () => {
        if (cancelled) return
        setResult({ key: renderKey, state: { kind: 'ready' } })
      },
      () => {
        if (cancelled) return
        setResult({ key: renderKey, state: { kind: 'error', code: 'qr_generation_failed' } })
      }
    )
    return () => {
      cancelled = true
    }
  }, [canonicalUrl, renderKey])

  const isReady = state.kind === 'ready'

  // 名前の変更は表示済みの画像だけを描き直す（失敗時は直前の画像を残す）
  useEffect(() => {
    labelRef.current = label
    const canvas = canvasRef.current
    if (!canvas || !isReady || drawnLabelRef.current === label) return
    drawnLabelRef.current = label
    void renderAttendanceQr(
      canvas,
      buildAttendanceQrSpec(canonicalUrl, label),
      computeWidth(figureRef.current),
      rendererRef.current
    ).catch(() => undefined)
  }, [label, isReady, canonicalUrl])

  const onStateChangeRef = useRef(onStateChange)
  useEffect(() => {
    onStateChangeRef.current = onStateChange
  }, [onStateChange])

  const stateKind = state.kind
  useEffect(() => {
    onStateChangeRef.current?.(
      stateKind === 'error' ? { kind: 'error', code: 'qr_generation_failed' } : { kind: stateKind }
    )
  }, [stateKind, renderKey])

  return (
    <figure ref={figureRef} className="attendance-qr" aria-busy={state.kind === 'generating'}>
      <canvas
        ref={canvasRef}
        className="attendance-qr__canvas"
        role="img"
        aria-label="参戦記録URLのQRコード"
        hidden={!isReady}
      />
      {state.kind === 'generating' && (
        <p className="attendance-qr__status" role="status">
          QRコードを生成中です…
        </p>
      )}
      {state.kind === 'error' && (
        <div className="attendance-qr__error" role="alert">
          <p className="attendance-qr__error-text">
            QRコードを生成できませんでした。URLのコピーは引き続き利用できます。
          </p>
          <button
            type="button"
            className="attendance-qr__retry"
            onClick={() => setAttempt((value) => value + 1)}
          >
            QRコードを再生成
          </button>
        </div>
      )}
    </figure>
  )
}
