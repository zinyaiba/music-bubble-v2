/**
 * AttendanceQrDialog
 * 参戦記録ページの「QRコードを表示/保存」から開くmodal dialog。
 * QR表示とQRコード画像保存の中身は親が children として渡す。
 *
 * - 開いたときは「閉じる」へfocusし、閉じたときはtriggerへfocusを戻す。
 * - Escape・背景クリック・「閉じる」で閉じる。Tabはdialog内で循環させる。
 */
import { useCallback, useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode, RefObject } from 'react'
import './AttendanceQrDialog.css'

export interface AttendanceQrDialogProps {
  onClose: () => void
  /** dialogを開いたbutton。dialog終了時にfocusを戻す */
  triggerRef: RefObject<HTMLElement | null>
  children: ReactNode
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function AttendanceQrDialog({ onClose, triggerRef, children }: AttendanceQrDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()

  useEffect(() => {
    const returnFocusTarget = triggerRef.current
    const previousOverflow = document.body.style.overflow

    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      if (returnFocusTarget?.isConnected) {
        returnFocusTarget.focus()
      }
    }
  }, [triggerRef])

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }

      if (event.key !== 'Tab') return

      const dialog = dialogRef.current
      if (!dialog) return

      const focusableElements = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      event.preventDefault()

      if (focusableElements.length === 0) {
        dialog.focus()
        return
      }

      const currentIndex = focusableElements.indexOf(document.activeElement as HTMLElement)
      const direction = event.shiftKey ? -1 : 1
      const baseIndex = currentIndex >= 0 ? currentIndex : event.shiftKey ? 0 : -1
      const nextIndex =
        (baseIndex + direction + focusableElements.length) % focusableElements.length
      focusableElements[nextIndex]?.focus()
    },
    [onClose]
  )

  const handleBackdropClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget) {
        onClose()
      }
    },
    [onClose]
  )

  return (
    <div className="attendance-qr-dialog__backdrop" onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="attendance-qr-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <h2 id={titleId} className="attendance-qr-dialog__title">
          参戦記録のQRコード
        </h2>
        <div className="attendance-qr-dialog__body">{children}</div>
        <button
          ref={closeButtonRef}
          type="button"
          className="attendance-qr-dialog__close"
          onClick={onClose}
        >
          閉じる
        </button>
      </div>
    </div>
  )
}

export default AttendanceQrDialog
