import { act, useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  acknowledgeSharePrivacy,
  isSharePrivacyAcknowledged,
  resetSharePrivacyAcknowledgementForTest,
} from '../../services/attendanceRecords/sharePrivacyAcknowledgement'
import { clickForTest, renderForTest } from '../../test/reactDom'
import { SharePrivacyDialog } from './SharePrivacyDialog'

/** View pageのX共有flowを最小限に再現するharness。share()は投稿文生成+Intent起動に相当する。 */
function ShareHarness({ share }: { share: () => void }) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  const handleShareClick = () => {
    if (isSharePrivacyAcknowledged()) {
      share()
      return
    }
    setOpen(true)
  }

  return (
    <div>
      <button type="button" ref={triggerRef} onClick={handleShareClick}>
        Xで共有
      </button>
      {open && (
        <SharePrivacyDialog
          triggerRef={triggerRef}
          onCancel={() => setOpen(false)}
          onContinue={() => {
            setOpen(false)
            share()
          }}
        />
      )}
    </div>
  )
}

function pressKey(key: string, options: { shiftKey?: boolean } = {}): void {
  const target = (document.activeElement as HTMLElement | null) ?? document.body
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, shiftKey: options.shiftKey ?? false, bubbles: true })
    )
  })
}

function getTrigger(container: HTMLElement): HTMLButtonElement {
  return container.querySelector('button') as HTMLButtonElement
}

function getDialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]')
}

function getButton(name: string): HTMLButtonElement {
  const button = Array.from(document.querySelectorAll('button')).find(
    (element) => element.textContent === name
  )
  if (!button) throw new Error(`button not found: ${name}`)
  return button
}

function openDialog(share = vi.fn()) {
  const view = renderForTest(<ShareHarness share={share} />)
  const trigger = getTrigger(view.container)
  act(() => trigger.focus())
  clickForTest(trigger)
  return { ...view, trigger, share }
}

afterEach(() => {
  resetSharePrivacyAcknowledgementForTest()
  document.body.style.overflow = ''
})

describe('sharePrivacyAcknowledgement', () => {
  it('starts unacknowledged, records acknowledgement, and resets for tests', () => {
    expect(isSharePrivacyAcknowledged()).toBe(false)
    acknowledgeSharePrivacy()
    expect(isSharePrivacyAcknowledged()).toBe(true)
    resetSharePrivacyAcknowledgementForTest()
    expect(isSharePrivacyAcknowledged()).toBe(false)
  })
})

describe('SharePrivacyDialog', () => {
  it('renders an accessible modal dialog with the required privacy notices', () => {
    openDialog()
    const dialog = getDialog()
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute('aria-modal')).toBe('true')

    const titleId = dialog?.getAttribute('aria-labelledby') ?? ''
    const descriptionId = dialog?.getAttribute('aria-describedby') ?? ''
    expect(document.getElementById(titleId)?.textContent).toBe('Xで共有する前にご確認ください')

    const description = document.getElementById(descriptionId)?.textContent ?? ''
    expect(description).toContain('URLエンコードは暗号化ではありません')
    expect(description).toContain('URLを知っている人は誰でも参戦記録を閲覧でき')
    expect(description).toContain('編集して別のURLを作成できます')
    expect(description).toContain('ブラウザ履歴、アクセスログ、投稿先サービス')
  })

  it('moves initial focus into the dialog and traps Tab / Shift+Tab', () => {
    openDialog()
    const cancel = getButton('キャンセル')
    const proceed = getButton('共有を続ける')
    expect(document.activeElement).toBe(cancel)

    pressKey('Tab')
    expect(document.activeElement).toBe(proceed)
    pressKey('Tab')
    expect(document.activeElement).toBe(cancel)
    pressKey('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(proceed)
    pressKey('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(cancel)
  })

  it('cancels on Escape without sharing or acknowledging and restores trigger focus', () => {
    const { trigger, share } = openDialog()
    pressKey('Escape')

    expect(getDialog()).toBeNull()
    expect(share).not.toHaveBeenCalled()
    expect(isSharePrivacyAcknowledged()).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(document.body.style.overflow).toBe('')
  })

  it('cancels via the cancel button and shows the dialog again on the next share', () => {
    const { trigger, share } = openDialog()
    clickForTest(getButton('キャンセル'))

    expect(getDialog()).toBeNull()
    expect(share).not.toHaveBeenCalled()
    expect(isSharePrivacyAcknowledged()).toBe(false)
    expect(document.activeElement).toBe(trigger)

    clickForTest(trigger)
    expect(getDialog()).not.toBeNull()
    expect(share).not.toHaveBeenCalled()
  })

  it('cancels on backdrop click without sharing', () => {
    const { share } = openDialog()
    const backdrop = getDialog()?.parentElement as HTMLElement
    clickForTest(backdrop)

    expect(getDialog()).toBeNull()
    expect(share).not.toHaveBeenCalled()
  })

  it('starts sharing only on continue and skips the dialog afterwards in the same context', () => {
    const { trigger, share } = openDialog()
    expect(share).not.toHaveBeenCalled()

    clickForTest(getButton('共有を続ける'))
    expect(share).toHaveBeenCalledTimes(1)
    expect(isSharePrivacyAcknowledged()).toBe(true)
    expect(getDialog()).toBeNull()
    expect(document.activeElement).toBe(trigger)

    clickForTest(trigger)
    expect(getDialog()).toBeNull()
    expect(share).toHaveBeenCalledTimes(2)
  })

  it('does not write the acknowledgement to web storage', () => {
    const localSet = vi.spyOn(Storage.prototype, 'setItem')
    openDialog()
    clickForTest(getButton('共有を続ける'))

    expect(localSet).not.toHaveBeenCalled()
    expect(document.cookie).toBe('')
    localSet.mockRestore()
  })
})
