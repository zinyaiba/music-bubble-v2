import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../test/reactDom'
import { cacheService } from '../services/cacheService'
import { errorService } from '../services/errorService'
import { liveService } from '../services/liveService'
import type { Live } from '../types'
import { TourDetailPage } from './TourDetailPage'

const tourName = 'Anniversary Tour'

function createPerformance(id: string, location: string, dateTime: string): Live {
  return {
    id,
    liveType: 'tour',
    title: tourName,
    venueName: `${location} Hall`,
    tourLocation: location,
    dateTime,
    setlist: [],
  }
}

const performances: Live[] = [
  createPerformance('tour-osaka', '大阪', '2025-09-13T09:00:00.000Z'),
  createPerformance('tour-tokyo', '東京', '2025-09-20T09:00:00.000Z'),
]

function renderTourPage() {
  const router = createMemoryRouter(
    [
      { path: '/tours/:tourName', element: <TourDetailPage /> },
      { path: '*', element: <output data-testid="other-route" /> },
    ],
    { initialEntries: [`/tours/${encodeURIComponent(tourName)}`] }
  )
  const rendered = renderForTest(<RouterProvider router={router} />)
  return { ...rendered, router }
}

function getPostSearchButtons(container: ParentNode): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('button')].filter(
    (button) => button.textContent?.trim() === 'ライブ当時の投稿を確認する'
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(errorService, 'getOnlineStatus').mockReturnValue(true)
  vi.spyOn(cacheService, 'getCachedSongs').mockReturnValue([])
  vi.spyOn(liveService, 'getAllLives').mockResolvedValue(performances)
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('TourDetailPage ライブ当時の投稿を確認する', () => {
  it('各公演の共有ボタンの下に表示し、その公演の開催日で検索する', async () => {
    localStorage.setItem('myPageSettings', JSON.stringify({ xAccount: 'my_account' }))
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    const { container } = renderTourPage()
    await flushAsyncUpdates()

    const buttons = getPostSearchButtons(container)
    expect(buttons).toHaveLength(performances.length)
    expect(buttons[1].closest('.tour-detail-page__share-section')).not.toBeNull()
    expect(buttons[1].getAttribute('aria-label')).toBe('東京公演のライブ当時の投稿を確認する')

    clickForTest(buttons[1])
    expect(new URL(openSpy.mock.calls[0][0] as string).searchParams.get('q')).toBe(
      '(from:my_account OR from:minamiracle6_6) since:2025-09-19_00:00:00_JST until:2025-09-21_23:59:59_JST'
    )
  })

  it('Xアカウント未登録の場合はマイページでの登録を促し、ツアー詳細へ戻れるよう遷移する', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    const { container, router } = renderTourPage()
    await flushAsyncUpdates()

    clickForTest(getPostSearchButtons(container)[0])
    expect(openSpy).not.toHaveBeenCalled()

    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')
    expect(dialog?.textContent).toContain('マイページで自分のXアカウント名を登録してください')

    const confirm = [...dialog!.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === 'マイページで登録する'
    )!
    clickForTest(confirm)

    expect(router.state.location.pathname).toBe('/mypage')
    expect(router.state.location.state).toEqual({
      returnTo: `/tours/${encodeURIComponent(tourName)}`,
      returnLabel: 'ツアー詳細に戻る',
    })
  })
})
