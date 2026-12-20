/**
 * AttendanceXShareDialog
 * 参戦記録ページの「Xで共有する」から毎回開くdialog。
 * 画像は手動で添付する必要があることを伝え、その場でまとめ画像を保存してから
 * Xの投稿画面を開けるようにする。
 *
 * - 開いたときは「Xの投稿画面を開く」へfocusし、閉じたときはtriggerへfocusを戻す。
 * - Escape・背景クリック・「キャンセル」で何もせず閉じる。Tabはdialog内で循環させる。
 * - Xの投稿画面は「Xの投稿画面を開く」のclick handler内で同期的に開く（popup block回避）。
 */
import { useCallback, useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, RefObject } from 'react'
import './AttendanceQrDialog.css'
import './AttendanceClearConfirmDialog.css'
import './AttendanceXShareDialog.css'

export interface AttendanceXShareDialogProps {
  /** まとめ画像を保存できるか（楽曲一覧の読み込み前などはfalse） */
  canSaveImage: boolean
  /** まとめ画像を保存中か */
  savingImage: boolean
  onSaveImage: () => void
  onOpenX: () => void
  onCancel: () => void
  /** dialogを開いたbutton。dialog終了時にfocusを戻す */
  triggerRef: RefObject<HTMLElement | null>
}

export function AttendanceXShareDialog({
  canSaveImage,
  savingImage,
  onSaveImage,
  onOpenX,
  onCancel,
  triggerRef,
}: AttendanceXShareDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const returnFocusTarget = triggerRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    openButtonRef.current?.focus()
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <h2 id={titleId} className="attendance-qr-dialog__title">
          Xでポストする前に
        </h2>
        <p id={descriptionId} className="attendance-clear-dialog__text">
          画像は手動で添付してください
        </p>
        <div className="attendance-x-dialog__actions">
          <button
            type="button"
            className="attendance-x-dialog__save"
            onClick={onSaveImage}
            disabled={!canSaveImage || savingImage}
          >
            {savingImage ? '作成中です…' : 'まとめを画像保存'}
          </button>
          <button
            ref={openButtonRef}
            type="button"
            className="attendance-x-dialog__open"
            onClick={onOpenX}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            の投稿画面を開く
          </button>
          <button type="button" className="attendance-qr-dialog__close" onClick={onCancel}>
            キャンセル
          </button>
        </div>
      </div>
    </div>
  )
}

export default AttendanceXShareDialog
