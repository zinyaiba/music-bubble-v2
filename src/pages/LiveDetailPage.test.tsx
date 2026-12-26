/// <reference types="node" />

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  createMemoryRouter,
  RouterProvider,
  useLocation,
  type RouterProviderProps,
} from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cacheService } from '../services/cacheService'
import { errorService } from '../services/errorService'
import { firebaseService } from '../services/firebaseService'
import { liveService } from '../services/liveService'
import type { Live, Song } from '../types'
import { LiveDetailPage } from './LiveDetailPage'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

interface MountedPage {
  container: HTMLDivElement
  root: Root
  router: RouterProviderProps['router']
}

const song: Song = {
  id: 'song-1',
  title: 'Precious Memories',
  lyricists: [],
  composers: [],
  arrangers: [],
}

const validLive: Live = {
  id: 'live/id-1',
  liveType: 'solo',
  title: '  Anniversary Live  ',
  venueName: 'Tokyo Hall',
  dateTime: '2026-08-10T18:00:00.000Z',
  setlist: [
    {
      songId: song.id,
      songTitle: song.title,
      order: 1,
      isDailySong: true,
      note: 'Acoustic version',
    },
  ],
}

const mountedPages: MountedPage[] = []
globalThis.IS_REACT_ACT_ENVIRONMENT = true

function RouteCapture() {
  const location = useLocation()
  return (
    <output data-testid="route-capture">
      {JSON.stringify({ pathname: location.pathname, state: location.state })}
    </output>
  )
}

function mountPage(live: Live = validLive): MountedPage {
  vi.mocked(liveService.getLiveById).mockResolvedValue(live)

  const router = createMemoryRouter(
    [
      { path: '/lives/:liveId', element: <LiveDetailPage /> },
      { path: '*', element: <RouteCapture /> },
    ],
    { initialEntries: [`/lives/${encodeURIComponent(live.id)}`] }
  )
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const mounted = { container, root, router }
  mountedPages.push(mounted)

  act(() => root.render(<RouterProvider router={router} />))
  return mounted
}

async function flushAsyncUpdates(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

function click(element: HTMLElement): void {
  act(() => element.click())
}

function getButton(container: ParentNode, text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent?.trim() === text
  )
  if (!button) throw new Error(`Button not found: ${text}`)
  return button
}

function getRouteCapture(container: ParentNode): {
  pathname: string
  state: unknown
} | null {
  const output = container.querySelector<HTMLOutputElement>('[data-testid="route-capture"]')
  return output?.textContent ? JSON.parse(output.textContent) : null
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(errorService, 'getOnlineStatus').mockReturnValue(true)
  vi.spyOn(cacheService, 'getCachedSongs').mockReturnValue([song])
  vi.spyOn(cacheService, 'cacheSongs').mockImplementation(() => undefined)
  vi.spyOn(firebaseService, 'getAllSongs').mockResolvedValue([song])
  vi.spyOn(liveService, 'getLiveById').mockResolvedValue(validLive)
  vi.spyOn(liveService, 'deleteLive').mockResolvedValue(undefined)
})

afterEach(() => {
  while (mountedPages.length > 0) {
    const mounted = mountedPages.pop()
    if (!mounted) continue
    act(() => mounted.root.unmount())
    mounted.container.remove()
    mounted.router.dispose()
  }
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('LiveDetailPage existing behavior regression', () => {
  it('セットリスト閲覧、X投稿、編集遷移を維持する', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    const { container } = mountPage()
    await flushAsyncUpdates()

    expect(container.textContent).toContain(song.title)
    expect(container.textContent).toContain('Acoustic version')
    expect(container.querySelector('[aria-label="日替わり曲"]')).not.toBeNull()

    click(getButton(container, 'ライブの思い出を投稿しよう'))
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://twitter.com/intent/tweet?text='),
      '_blank',
      'noopener,noreferrer'
    )

    click(getButton(container, '編集'))
    expect(getRouteCapture(container)).toEqual({
      pathname: `/lives/${validLive.id}/edit`,
      state: null,
    })
  })

  it('セットリスト、関連リンク、セトリ予想ボタンの順に表示する', async () => {
    const { container } = mountPage({
      ...validLive,
      detailPageUrls: [{ label: '公式サイト', url: 'https://example.com/live' }],
    })
    await flushAsyncUpdates()

    const setlist = container.querySelector('.live-detail-page__setlist')
    const links = container.querySelector('.live-detail-page__links-section')
    const linksTitle = links?.querySelector('.live-detail-page__links-title')
    const linksIcon = links?.querySelector('.live-detail-page__links-icon')
    const actions = container.querySelector('.live-detail-page__actions')
    const bingoButton = getButton(container, 'セトリ予想を作る')

    expect(setlist).not.toBeNull()
    expect(links).not.toBeNull()
    expect(setlist!.compareDocumentPosition(links!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      links!.compareDocumentPosition(bingoButton) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(actions?.firstElementChild).toBe(bingoButton)
    expect(linksTitle?.tagName).toBe('H3')
    expect(linksIcon?.getAttribute('width')).toBe('16')
    expect(linksIcon?.getAttribute('height')).toBe('16')
  })

  it('削除確認と削除後のライブ一覧遷移を維持する', async () => {
    const { container } = mountPage()
    await flushAsyncUpdates()

    click(getButton(container, '削除'))
    expect(container.textContent).toContain('この操作は取り消せません。')
    click(getButton(container, '削除する'))
    await flushAsyncUpdates()

    expect(liveService.deleteLive).toHaveBeenCalledWith(validLive.id)
    expect(getRouteCapture(container)).toEqual({ pathname: '/lives', state: null })
  })

  it('ヘッダー、浮動戻るボタン、曲詳細遷移を維持する', async () => {
    const first = mountPage()
    await flushAsyncUpdates()

    click(first.container.querySelector<HTMLButtonElement>('.setlist-display__song-button')!)
    expect(getRouteCapture(first.container)).toEqual({ pathname: '/songs/song-1', state: null })

    const second = mountPage()
    await flushAsyncUpdates()
    expect(second.container.querySelector('.live-detail-page__floating-back')).not.toBeNull()
    click(second.container.querySelector<HTMLButtonElement>('.header-back-button')!)
    expect(getRouteCapture(second.container)).toEqual({ pathname: '/lives', state: null })
  })

  it.each([
    ['ヘッダー', '.header-back-button'],
    ['浮動', '.live-detail-page__floating-back'],
  ])('参戦記録から開いた場合は%s戻るボタンで参戦記録ページへ戻る', async (_label, selector) => {
    vi.mocked(liveService.getLiveById).mockResolvedValue(validLive)
    const viewPath = '/attendance-records/view?a=encoded'
    const router = createMemoryRouter(
      [
        { path: '/lives/:liveId', element: <LiveDetailPage /> },
        { path: '*', element: <RouteCapture /> },
      ],
      {
        initialEntries: [
          viewPath,
          {
            pathname: `/lives/${encodeURIComponent(validLive.id)}`,
            state: { fromAttendanceRecord: true },
          },
        ],
        initialIndex: 1,
      }
    )
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    mountedPages.push({ container, root, router })
    act(() => root.render(<RouterProvider router={router} />))
    await flushAsyncUpdates()

    await act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click()
      await Promise.resolve()
    })
    expect(router.state.location.pathname).toBe('/attendance-records/view')
    expect(router.state.location.search).toBe('?a=encoded')
  })
})

describe('LiveDetailPage ライブ当時の投稿を確認する', () => {
  it('Xアカウント未登録の場合はマイページでの登録を促し、マイページへ遷移する', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    const { container } = mountPage()
    await flushAsyncUpdates()

    click(getButton(container, 'ライブ当時の投稿を確認する'))
    expect(openSpy).not.toHaveBeenCalled()
    // ダイアログはカルーセル内でも全画面表示できるよう body 直下に描画される
    const dialog = document.body.querySelector<HTMLElement>(':scope > * [role="dialog"]')
    expect(container.contains(dialog)).toBe(false)
    expect(dialog?.textContent).toContain('マイページで自分のXアカウント名を登録してください')

    click(getButton(dialog!, 'マイページで登録する'))
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(getRouteCapture(container)).toEqual({
      pathname: '/mypage',
      state: {
        returnTo: `/lives/${encodeURIComponent(validLive.id)}`,
        returnLabel: 'ライブ詳細に戻る',
      },
    })
  })

  // validLive の開催日時 2026-08-10T18:00:00Z は日本時間で 2026-08-11 03:00
  it('登録済みでオプション未設定の場合は前後1日・みな実さんありでXの検索ページを開く', async () => {
    localStorage.setItem('myPageSettings', JSON.stringify({ xAccount: 'my_account' }))
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    const { container } = mountPage()
    await flushAsyncUpdates()

    expect(container.textContent).not.toContain('検索対象')
    click(getButton(container, 'ライブ当時の投稿を確認する'))

    const url = new URL(openSpy.mock.calls[0][0] as string)
    expect(url.origin + url.pathname).toBe('https://x.com/search')
    expect(url.searchParams.get('q')).toBe(
      '(from:my_account OR from:minamiracle6_6) since:2026-08-10_00:00:00_JST until:2026-08-12_23:59:59_JST'
    )
    expect(openSpy.mock.calls[0].slice(1)).toEqual(['_blank', 'noopener,noreferrer'])
  })

  it('マイページで設定した日数とみな実さん有無で検索する', async () => {
    localStorage.setItem(
      'myPageSettings',
      JSON.stringify({ xAccount: 'my_account', postSearchDays: 4, includeMinamiPosts: false })
    )
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    const { container } = mountPage()
    await flushAsyncUpdates()

    click(getButton(container, 'ライブ当時の投稿を確認する'))

    expect(new URL(openSpy.mock.calls[0][0] as string).searchParams.get('q')).toBe(
      'from:my_account since:2026-08-07_00:00:00_JST until:2026-08-15_23:59:59_JST'
    )
  })

  it('「ライブの思い出を投稿しよう」と同じ列（共有セクション内）に表示する', async () => {
    const { container } = mountPage()
    await flushAsyncUpdates()

    const buttons = [
      ...container.querySelectorAll<HTMLButtonElement>('.live-detail-page__share-section > button'),
    ].map((button) => button.textContent?.trim())
    expect(buttons).toEqual([
      'ライブの思い出を投稿しよう',
      '投稿内容をコピー',
      'ライブ当時の投稿を確認する',
    ])
  })
})
