import { describe, expect, it, vi } from 'vitest'
import {
  buildAttendanceXIntent,
  createAttendanceXPostText,
  openAttendanceXShare,
} from './xShareService'

const CANONICAL_URL = 'https://example.com/attendance-records/view?a=eyJ2IjoxLCJsIjpbMV19'
const EXPECTED_TEXT = `私の栗林みな実ライブ・イベント参加記録はこれだ！\n\n${CANONICAL_URL}\n#栗林みな実 #マロンな参戦記録`

function createHandle() {
  return {
    opener: {} as unknown,
    location: { replace: vi.fn() },
    close: vi.fn(),
  }
}

describe('createAttendanceXPostText', () => {
  it('generates the exact specified post text with the URL inserted once', () => {
    const text = createAttendanceXPostText(CANONICAL_URL)
    expect(text).toBe(EXPECTED_TEXT)
    expect(text.split(CANONICAL_URL)).toHaveLength(2)
  })
})

describe('buildAttendanceXIntent', () => {
  it('uses a single text parameter and no url parameter, preserving newlines and hashtags', () => {
    const intent = new URL(buildAttendanceXIntent(CANONICAL_URL))
    expect(`${intent.origin}${intent.pathname}`).toBe('https://twitter.com/intent/tweet')
    expect([...intent.searchParams.keys()]).toEqual(['text'])
    expect(intent.searchParams.get('text')).toBe(EXPECTED_TEXT)
    expect(intent.searchParams.has('url')).toBe(false)
  })
})

describe('openAttendanceXShare', () => {
  it('opens a blank context, severs opener, then navigates to the intent', () => {
    const handle = createHandle()
    const openFn = vi.fn().mockReturnValue(handle) as unknown as typeof window.open

    expect(openAttendanceXShare(CANONICAL_URL, openFn)).toEqual({ ok: true })
    expect(openFn).toHaveBeenCalledTimes(1)
    expect(openFn).toHaveBeenCalledWith('about:blank', '_blank')
    expect(handle.opener).toBeNull()
    expect(handle.location.replace).toHaveBeenCalledWith(buildAttendanceXIntent(CANONICAL_URL))
  })

  it('returns x_intent_blocked when the popup is blocked', () => {
    const openFn = vi.fn().mockReturnValue(null) as unknown as typeof window.open
    expect(openAttendanceXShare(CANONICAL_URL, openFn)).toEqual({
      ok: false,
      code: 'x_intent_blocked',
    })
  })

  it('returns x_intent_blocked and closes the context when navigation fails', () => {
    const handle = createHandle()
    handle.location.replace.mockImplementation(() => {
      throw new Error(CANONICAL_URL)
    })
    const openFn = vi.fn().mockReturnValue(handle) as unknown as typeof window.open

    const result = openAttendanceXShare(CANONICAL_URL, openFn)
    expect(result).toEqual({ ok: false, code: 'x_intent_blocked' })
    expect(JSON.stringify(result)).not.toContain(CANONICAL_URL)
    expect(handle.close).toHaveBeenCalledTimes(1)
  })

  it('does not open anything when the canonical URL is unavailable', () => {
    const openFn = vi.fn() as unknown as typeof window.open
    expect(openAttendanceXShare('', openFn)).toEqual({ ok: false, code: 'x_intent_blocked' })
    expect(openFn).not.toHaveBeenCalled()
  })
})
