/**
 * AttendanceClearConfirmDialog
 * 参戦記録作成・編集ページの「選択を全解除」前に表示する確認dialog。
 *
 * - 誤タップで解除しないよう、開いたときは「キャンセル」へfocusする。
 * - Escape・背景クリック・「キャンセル」で何もせず閉じ、triggerへfocusを戻す。
 * - Tabはdialog内で循環させる。
 */
import { useCallback, useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, RefObject } from 'react'
import './AttendanceQrDialog.css'
import './AttendanceClearConfirmDialog.css'

export interface AttendanceClearConfirmDialogProps {
  /** 現在の選択件数（確認文に表示する） */
  selectedCount: number
  onConfirm: () => void
  onCancel: () => void
  /** dialogを開いたbutton。dialog終了時にfocusを戻す */
  triggerRef: RefObject<HTMLElement | null>
}

export function AttendanceClearConfirmDialog({
  selectedCount,
  onConfirm,
  onCancel,
  triggerRef,
}: AttendanceClearConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const returnFocusTarget = triggerRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    cancelButtonRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      if (returnFocusTarget?.isConnected) returnFocusTarget.focus()
    }
  }, [triggerRef])

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCancel()
        return
      }
      if (event.key !== 'Tab') return
      const dialog = dialogRef.current
      if (!dialog) return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled])'))
      if (focusable.length === 0) return
      event.preventDefault()
      const current = focusable.indexOf(document.activeElement as HTMLElement)
      const direction = event.shiftKey ? -1 : 1
      const next = (Math.max(current, 0) + direction + focusable.length) % focusable.length
      focusable[next]?.focus()
    },
    [onCancel]
  )

  const handleBackdropClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget) onCancel()
    },
    [onCancel]
  )

  return (
    <div className="attendance-qr-dialog__backdrop" onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="attendance-qr-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <h2 id={titleId} className="attendance-qr-dialog__title">
          選択をすべて解除しますか？
        </h2>
        <p id={descriptionId} className="attendance-clear-dialog__text">
          選択中の{selectedCount}件のチェックがすべて外れます。この操作は元に戻せません。
        </p>
        <div className="attendance-clear-dialog__actions">
          <button
            ref={cancelButtonRef}
            type="button"
            className="attendance-qr-dialog__close"
            onClick={onCancel}
          >
            キャンセル
          </button>
          <button type="button" className="attendance-clear-dialog__confirm" onClick={onConfirm}>
            全解除する
          </button>
        </div>
      </div>
    </div>
  )
}

export default AttendanceClearConfirmDialog
