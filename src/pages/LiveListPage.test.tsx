import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Live } from '../types'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../test/reactDom'

const { navigate, getAllLives, trackAttendanceAction } = vi.hoisted(() => ({
  navigate: vi.fn(),
  getAllLives: vi.fn(),
  trackAttendanceAction: vi.fn(),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigate,
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}))
vi.mock('../services/liveService', () => ({
  liveService: { getAllLives },
}))
vi.mock('../services/analyticsService', () => ({
  AnalyticsEvents: {},
  trackEvent: vi.fn(),
  trackSearch: vi.fn(),
}))
vi.mock('../services/attendanceRecords/attendanceAnalytics', () => ({
  trackAttendanceAction,
}))
vi.mock('../components/live/LiveList', () => ({
  LiveList: ({ lives }: { lives: Live[] }) => <div data-testid="live-list">{lives.length}</div>,
}))
vi.mock('../components/common/Header', () => ({ Header: () => null }))
vi.mock('../components/common/Navigation', () => ({ Navigation: () => null }))

import { LiveListPage } from './LiveListPage'

const sampleLive = { id: 'live-1', title: 'Sample Live' } as unknown as Live

function findAttendanceButton(container: HTMLElement): HTMLButtonElement | undefined {
  return (
    container.querySelector<HTMLButtonElement>('button[aria-label="参戦記録を作成"]') ?? undefined
  )
}

function statusText(container: HTMLElement): string {
  return container.querySelector('[aria-live="polite"]')?.textContent ?? ''
}

beforeEach(() => {
  navigate.mockClear()
  getAllLives.mockReset()
  trackAttendanceAction.mockClear()
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('LiveListPage attendance record entry', () => {
  it('shows an icon button with a small label in the floating actions and opens New Create without state', async () => {
    getAllLives.mockResolvedValue([sampleLive])
    const { container } = renderForTest(<LiveListPage />)
    await flushAsyncUpdates()

    const button = findAttendanceButton(container)
    expect(button).toBeDefined()
    expect(button?.type).toBe('button')
    expect(button?.title).toBe('参戦記録を作成')
    // アイコンの下に小さく「参戦記録」と表示する（読み上げはaria-labelの「参戦記録を作成」）
    expect(button?.textContent).toBe('参戦記録')
    expect(button?.getAttribute('aria-label')).toBe('参戦記録を作成')
    expect(button?.disabled).toBe(false)

    // 新規ライブ追加ボタンと同じFloating Action Menu内で、その上に配置する
    const menu = container.querySelector('.live-list-page__floating-actions')
    expect(menu).not.toBeNull()
    const menuButtons = Array.from(menu?.querySelectorAll('button') ?? [])
    expect(menuButtons.map((b) => b.getAttribute('aria-label'))).toEqual([
      '参戦記録を作成',
      '新規ライブを追加',
    ])
    expect(container.querySelector('.live-list-page__attendance')).toBeNull()
    expect(statusText(container)).toBe('')
    expect(container.querySelector('[data-testid="live-list"]')).not.toBeNull()

    clickForTest(button as HTMLButtonElement)
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith('/attendance-records/new')
    expect(trackAttendanceAction).toHaveBeenCalledWith('start_create', 0)
    expect(statusText(container)).toBe('')
  })

  it('announces the unavailable message on activation and does not navigate when no lives exist', async () => {
    getAllLives.mockResolvedValue([])
    const { container } = renderForTest(<LiveListPage />)
    await flushAsyncUpdates()

    const button = findAttendanceButton(container)
    expect(button).toBeDefined()
    expect(button?.disabled).toBe(false)
    expect(statusText(container)).toBe('')
    // 既存の空状態と追加導線は維持する
    expect(container.textContent).toContain('ライブが登録されていません')
    expect(container.querySelector('button[aria-label="新規ライブを追加"]')).not.toBeNull()

    clickForTest(button as HTMLButtonElement)
    expect(navigate).not.toHaveBeenCalled()
    expect(trackAttendanceAction).not.toHaveBeenCalled()
    expect(statusText(container)).toBe('参戦記録を作成できるライブがありません')
  })

  it('keeps the add-live entry navigating to the new live page', async () => {
    getAllLives.mockResolvedValue([sampleLive])
    const { container } = renderForTest(<LiveListPage />)
    await flushAsyncUpdates()

    clickForTest(
      container.querySelector('button[aria-label="新規ライブを追加"]') as HTMLButtonElement
    )
    expect(navigate).toHaveBeenCalledWith('/lives/new')
    expect(trackAttendanceAction).not.toHaveBeenCalled()
  })

  it('does not write live list state or scroll position when opening the entry', async () => {
    getAllLives.mockResolvedValue([sampleLive])
    const { container } = renderForTest(<LiveListPage />)
    await flushAsyncUpdates()

    clickForTest(findAttendanceButton(container) as HTMLButtonElement)
    expect(localStorage.getItem('liveListState')).toBeNull()
    expect(sessionStorage.getItem('liveListScrollPosition')).toBeNull()
  })
})
