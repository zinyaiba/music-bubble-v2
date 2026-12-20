import { useCallback, useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, RefObject } from 'react'
import { acknowledgeSharePrivacy } from '../../services/attendanceRecords/sharePrivacyAcknowledgement'
import './SharePrivacyDialog.css'

export interface SharePrivacyDialogProps {
  /**
   * 共有を続行する。dialogは確認済みフラグを記録してから呼び出す。
   * 投稿文生成とX Intent起動、dialogのcloseは親が制御する。
   */
  onContinue: () => void
  /** 共有を取り消す。投稿文生成もIntent起動も行わずdialogを閉じる処理は親が制御する。 */
  onCancel: () => void
  /** dialogを開いたX共有button。dialog終了時にfocusを戻す */
  triggerRef: RefObject<HTMLElement | null>
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * 閲覧コンテキスト内の初回X共有前に表示するprivacy notice。
 * continue時だけ確認済みフラグ(module memory)を立て、cancel時は何も記録しない。
 *
 * Requirements: 12.7, 12.8, 12.9, 12.10, 12.11, 13.6, 13.14, 13.15
 */
export function SharePrivacyDialog({ onContinue, onCancel, triggerRef }: SharePrivacyDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const returnFocusTarget = triggerRef.current
    const previousOverflow = document.body.style.overflow

    document.body.style.overflow = 'hidden'
    cancelButtonRef.current?.focus()
    if (document.activeElement !== cancelButtonRef.current) {
      dialogRef.current?.focus()
    }

    return () => {
      document.body.style.overflow = previousOverflow
      if (returnFocusTarget?.isConnected) {
        returnFocusTarget.focus()
      }
    }
  }, [triggerRef])

  const handleContinue = useCallback(() => {
    acknowledgeSharePrivacy()
    onContinue()
  }, [onContinue])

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
    [onCancel]
  )

  const handleBackdropClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget) {
        onCancel()
      }
    },
    [onCancel]
  )

  return (
    <div className="share-privacy-dialog__backdrop" onClick={handleBackdropClick}>
      <div
        ref={dialogRef}
        className="share-privacy-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <h2 id={titleId} className="share-privacy-dialog__title">
          Xで共有する前にご確認ください
        </h2>
        <div id={descriptionId} className="share-privacy-dialog__description">
          <p className="share-privacy-dialog__lead">
            参戦記録はURLにエンコードされています。共有する前に次の点をご確認ください。
          </p>
          <ul className="share-privacy-dialog__list">
            <li>URLエンコードは暗号化ではありません。URLから参戦記録の内容を読み取れます。</li>
            <li>
              URLを知っている人は誰でも参戦記録を閲覧でき、同じ内容を編集して別のURLを作成できます。
            </li>
            <li>
              URLは受信者のほか、ブラウザ履歴、アクセスログ、投稿先サービスから参照される場合があります。
            </li>
          </ul>
        </div>
        <p className="share-privacy-dialog__note">
          キャンセルすると、投稿画面を開かずに現在の参戦記録をそのまま表示します。
        </p>

        <div className="share-privacy-dialog__actions">
          <button
            ref={cancelButtonRef}
            type="button"
            className="share-privacy-dialog__cancel"
            onClick={onCancel}
          >
            キャンセル
          </button>
          <button type="button" className="share-privacy-dialog__continue" onClick={handleContinue}>
            共有を続ける
          </button>
        </div>
      </div>
    </div>
  )
}

export default SharePrivacyDialog
