import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttendanceQrPngError } from '../services/attendanceRecords/qrPngService'
import { resetSharePrivacyAcknowledgementForTest } from '../services/attendanceRecords/sharePrivacyAcknowledgement'
import { cacheService } from '../services/cacheService'
import { firebaseService } from '../services/firebaseService'
import { liveService } from '../services/liveService'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../test/reactDom'
import type { Live } from '../types'
import type { AttendanceRecordState } from '../types/attendanceRecord'
import { ATTENDANCE_QR_ENABLED } from '../types/attendanceRecord'
import { ATTENDANCE_QUERY_KEY, buildCanonicalAttendanceUrl } from '../utils/attendanceShareUrl'
import { AttendanceRecordViewPage } from './AttendanceRecordViewPage'

// jsdom has no canvas: the QR renderer and the PNG boundary are replaced by controllable fakes.
const qrMocks = vi.hoisted(() => ({
  toCanvas: vi.fn(),
  generate: vi.fn(),
  download: vi.fn(),
}))

vi.mock('../services/attendanceRecords/qrCodeService', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../services/attendanceRecords/qrCodeService')>()
  return {
    ...actual,
    renderAttendanceQr: (
      canvas: HTMLCanvasElement,
      spec: { value: string; label: string },
      width: number
    ) => actual.renderAttendanceQr(canvas, spec, width, (c, s) => qrMocks.toCanvas(c, s.value)),
  }
})

// The analytics boundary is observed directly so its exact arguments can be asserted.
const analyticsMocks = vi.hoisted(() => ({ track: vi.fn() }))
vi.mock('../services/attendanceRecords/attendanceAnalytics', () => ({
  trackAttendanceAction: analyticsMocks.track,
}))

vi.mock('../services/attendanceRecords/qrPngService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/attendanceRecords/qrPngService')>()
  return {
    ...actual,
    generateAttendanceQrPng: qrMocks.generate,
    downloadAttendanceQrPng: qrMocks.download,
  }
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeLive(id: string, title: string, dateTime: string): Live {
  return { id, liveType: 'solo', title, venueName: `${title} Hall`, dateTime, setlist: [] }
}

const lives: Live[] = [
  makeLive('live-a', 'Alpha Live', '2025-01-01T10:00:00.000Z'),
  makeLive('live-b', 'Beta Live', '2024-01-01T10:00:00.000Z'),
  makeLive('live-c', 'Gamma Live', '2023-01-01T10:00:00.000Z'),
]

const state: AttendanceRecordState = { schemaVersion: 1, liveIds: ['live-a', 'gone', 'live-b'] }

function canonicalFor(value: AttendanceRecordState) {
  const built = buildCanonicalAttendanceUrl(value, window.location.origin, import.meta.env.BASE_URL)
  if (!built.ok) throw new Error(built.code)
  return built
}

function CreateCapture() {
  const location = useLocation()
  return <output data-testid="create">{JSON.stringify({ state: location.state })}</output>
}

function mount(search: string) {
  const router = createMemoryRouter(
    [
      { path: '/attendance-records/view', element: <AttendanceRecordViewPage /> },
      { path: '/attendance-records/new', element: <CreateCapture /> },
      { path: '*', element: <output data-testid="other" /> },
    ],
    { initialEntries: [`/attendance-records/view${search}`] }
  )
  return { ...renderForTest(<RouterProvider router={router} />), router }
}

function buttonByText(container: HTMLElement, text: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find((element) => element.textContent === text)
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
}

function fakeXWindow() {
  const replace = vi.fn()
  const handle = { opener: {} as unknown, location: { replace }, close: vi.fn() }
  return { handle, replace, asWindow: handle as unknown as Window }
}

function dialogIn(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[role="dialog"]')
}

async function openQrDialog(container: HTMLElement) {
  clickForTest(buttonByText(container, 'QRコードを表示/保存') as HTMLButtonElement)
  await flushAsyncUpdates()
}

const EXPECTED_X_TEXT = (url: string) =>
  `私の栗林みな実ライブ・イベント参加記録はこれだ！\n\n${url}\n#栗林みな実 #マロンな参戦記録`

beforeEach(() => {
  resetSharePrivacyAcknowledgementForTest()
  // 持ち曲ランキング用の楽曲一覧（テストではFirebaseへ接続しない）
  vi.spyOn(cacheService, 'getCachedSongs').mockReturnValue(null)
  vi.spyOn(firebaseService, 'getAllSongs').mockResolvedValue([])
  analyticsMocks.track.mockReset()
  qrMocks.toCanvas.mockReset().mockResolvedValue(undefined)
  qrMocks.generate.mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
  qrMocks.download.mockReset().mockReturnValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'clipboard')
})

describe('AttendanceRecordViewPage', () => {
  it('shows only state entries, unavailable count, the URL, copies it, and opens edit', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    const built = canonicalFor(state)
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)

    expect(container.textContent).toContain('読み込み中')
    expect(container.querySelector('[role="status"][aria-live="polite"]')).not.toBeNull()
    await flushAsyncUpdates()

    const text = container.textContent ?? ''
    expect(text).toContain('Alpha Live')
    expect(text).toContain('Beta Live')
    expect(text).not.toContain('Gamma Live')
    expect(text).toContain('参戦ライブ 2件')
    expect(text).toContain('参照できない記録が1件')
    expect(text).not.toContain('gone')

    // 表示するのは 編集 → URLコピー → まとめの画像保存/X共有 → ライブ一覧（QRは非表示） だけ
    expect(container.querySelector('input[readonly]')).toBeNull()
    expect(container.querySelector(`a[href="${built.url}"]`)).toBeNull()
    expect(container.querySelector('canvas')).toBeNull()
    expect(buttonByText(container, '新しく参戦記録を作成')).toBeUndefined()
    const status = container.querySelector('[role="status"][aria-live="polite"]')
    expect(status?.className).toBe('sr-only')
    const buttonLabels = [
      ...container.querySelectorAll('main button:not(.attendance-yearly__toggle)'),
    ].map((b) => b.textContent)
    expect(buttonLabels).toEqual([
      '編集する',
      'URLをコピー（続きから編集が可能です）',
      'まとめを画像保存',
      'で共有する',
    ])
    const actions = container.querySelector('[aria-label="参戦記録の操作"]')
    const entries = container.querySelector('section[aria-label="参戦したライブ"]')
    expect(
      actions &&
        entries &&
        actions.compareDocumentPosition(entries) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    clickForTest(
      buttonByText(container, 'URLをコピー（続きから編集が可能です）') as HTMLButtonElement
    )
    await flushAsyncUpdates()
    expect(writeText).toHaveBeenCalledWith(built.url)
    expect(container.textContent).toContain('コピーしました')

    clickForTest(buttonByText(container, '編集する') as HTMLButtonElement)
    await flushAsyncUpdates()
    const captured = JSON.parse(
      container.querySelector('[data-testid="create"]')?.textContent ?? ''
    )
    expect(captured.state).toEqual({
      kind: 'edit-attendance',
      attendanceState: state,
      returnUrl: built.url,
    })
  })

  it('keeps the selectable URL and offers manual copy guidance and retry when copy fails', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
      .mockResolvedValueOnce(undefined)
    stubClipboard(writeText)
    const built = canonicalFor(state)
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)
    await flushAsyncUpdates()

    clickForTest(
      buttonByText(container, 'URLをコピー（続きから編集が可能です）') as HTMLButtonElement
    )
    await flushAsyncUpdates()

    const alert = [...container.querySelectorAll('[role="alert"]')].find((element) =>
      element.textContent?.includes('手動でコピー')
    )
    expect(alert).toBeDefined()
    expect(container.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(built.url)

    clickForTest(alert?.querySelector('button') as HTMLButtonElement)
    await flushAsyncUpdates()
    expect(writeText).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain('コピーしました')
  })

  it('renders only the reason and New Create for an invalid URL without loading lives', async () => {
    const getAllLives = vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=%%%`)
    await flushAsyncUpdates()

    expect(getAllLives).not.toHaveBeenCalled()
    expect(container.textContent).toContain('この参戦記録は表示できません')
    expect(container.querySelector('input')).toBeNull()
    expect(buttonByText(container, 'URLをコピー（続きから編集が可能です）')).toBeUndefined()
    expect(buttonByText(container, 'QRコードを表示/保存')).toBeUndefined()
    expect(buttonByText(container, '編集する')).toBeUndefined()
    expect(container.querySelector('a[href="/attendance-records/new"]')).not.toBeNull()
  })

  it('keeps the state on load failure and reloads on retry', async () => {
    vi.spyOn(liveService, 'getAllLives')
      .mockRejectedValueOnce(new Error('raw'))
      .mockResolvedValueOnce(lives)
    const built = canonicalFor(state)
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)
    await flushAsyncUpdates()

    const retry = container.querySelector<HTMLButtonElement>('[role="alert"] button')
    expect(retry?.textContent).toBe('再試行')
    expect(buttonByText(container, 'URLをコピー（続きから編集が可能です）')).toBeDefined()
    expect(buttonByText(container, '編集する')).toBeDefined()

    clickForTest(retry as HTMLButtonElement)
    await flushAsyncUpdates()
    expect(container.textContent).toContain('Alpha Live')
  })

  it('does not start QR generation for an invalid URL', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=%%%`)
    await flushAsyncUpdates()

    expect(qrMocks.toCanvas).not.toHaveBeenCalled()
    expect(container.querySelector('canvas')).toBeNull()
    expect(buttonByText(container, 'QRコード画像を保存')).toBeUndefined()
  })

  // QRコードの表示/保存は今後のアップデートまで非表示（ATTENDANCE_QR_ENABLED）
  it.skipIf(!ATTENDANCE_QR_ENABLED)(
    'shows the QR, then saves one PNG per accepted click while rejecting busy clicks',
    async () => {
      vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
      const qrRender = deferred<void>()
      qrMocks.toCanvas.mockReturnValueOnce(qrRender.promise)
      const built = canonicalFor(state)
      const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)
      await flushAsyncUpdates()

      // QRはボタンを押すまで生成しない
      expect(qrMocks.toCanvas).not.toHaveBeenCalled()
      expect(container.querySelector('canvas')).toBeNull()
      await openQrDialog(container)
      expect(dialogIn(container)).not.toBeNull()

      // 生成中は保存buttonを出さず、QR component自身がstatusを通知する
      expect(qrMocks.toCanvas).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), built.url)
      expect(buttonByText(container, 'QRコード画像を保存')).toBeUndefined()
      const pageStatus = container.querySelector('[role="status"][aria-live="polite"]')
      expect(pageStatus?.textContent).not.toContain('QRコード')

      qrRender.resolve()
      await flushAsyncUpdates()
      const save = buttonByText(container, 'QRコード画像を保存') as HTMLButtonElement
      expect(save).toBeDefined()
      expect(save.disabled).toBe(false)

      const png = deferred<Blob>()
      qrMocks.generate.mockReturnValueOnce(png.promise)
      clickForTest(save)
      await flushAsyncUpdates()

      expect(save.disabled).toBe(true)
      expect(save.parentElement?.getAttribute('aria-busy')).toBe('true')
      expect(pageStatus?.textContent).toContain('QRコード画像を作成して保存しています')
      // busy中の追加triggerは同時generationを起こさない
      save.disabled = false
      clickForTest(save)
      await flushAsyncUpdates()
      expect(qrMocks.generate).toHaveBeenCalledTimes(1)
      expect(qrMocks.generate).toHaveBeenCalledWith(built.url, '')

      png.resolve(new Blob(['png'], { type: 'image/png' }))
      await flushAsyncUpdates()
      expect(qrMocks.download).toHaveBeenCalledTimes(1)
      expect(save.disabled).toBe(false)
      expect(save.parentElement?.getAttribute('aria-busy')).toBe('false')
      expect(pageStatus?.textContent).toContain('QRコード画像の保存を開始しました')

      // 閉じるとdialogを外し、開いたボタンへfocusを戻す
      clickForTest(buttonByText(container, '閉じる') as HTMLButtonElement)
      await flushAsyncUpdates()
      expect(dialogIn(container)).toBeNull()
      expect(container.querySelector('canvas')).toBeNull()
      expect(document.activeElement).toBe(buttonByText(container, 'QRコードを表示/保存'))
    }
  )

  // QRコードの表示/保存は今後のアップデートまで非表示（ATTENDANCE_QR_ENABLED）
  it.skipIf(!ATTENDANCE_QR_ENABLED)(
    'keeps the state, URL, and copy on PNG failure and retries the save',
    async () => {
      vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
      const writeText = vi.fn().mockResolvedValue(undefined)
      stubClipboard(writeText)
      qrMocks.generate.mockRejectedValueOnce(new AttendanceQrPngError('png_blob_failed'))
      const built = canonicalFor(state)
      const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)
      await flushAsyncUpdates()
      await openQrDialog(container)

      clickForTest(buttonByText(container, 'QRコード画像を保存') as HTMLButtonElement)
      await flushAsyncUpdates()

      const alert = [...container.querySelectorAll('[role="alert"]')].find((element) =>
        element.textContent?.includes('PNG画像の作成に失敗しました')
      )
      expect(alert).toBeDefined()
      expect(alert?.textContent).not.toContain(built.encodedState)
      expect(qrMocks.download).not.toHaveBeenCalled()
      expect(container.textContent).toContain('Alpha Live')
      const copy = buttonByText(
        container,
        'URLをコピー（続きから編集が可能です）'
      ) as HTMLButtonElement
      expect(copy.disabled).toBe(false)
      clickForTest(copy)
      await flushAsyncUpdates()
      expect(writeText).toHaveBeenCalledWith(built.url)

      clickForTest(alert?.querySelector('button') as HTMLButtonElement)
      await flushAsyncUpdates()
      expect(qrMocks.generate).toHaveBeenCalledTimes(2)
      expect(qrMocks.download).toHaveBeenCalledTimes(1)
      expect(container.textContent).not.toContain('PNG画像の作成に失敗しました')
    }
  )

  // QRコードの表示/保存は今後のアップデートまで非表示（ATTENDANCE_QR_ENABLED）
  it.skipIf(!ATTENDANCE_QR_ENABLED)(
    'keeps URL copy available and offers QR retry when QR display fails',
    async () => {
      vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
      const writeText = vi.fn().mockResolvedValue(undefined)
      stubClipboard(writeText)
      qrMocks.toCanvas.mockRejectedValueOnce(new Error('raw'))
      const built = canonicalFor(state)
      const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)
      await flushAsyncUpdates()
      await openQrDialog(container)

      expect(container.textContent).toContain('QRコードを生成できませんでした')
      expect(buttonByText(container, 'QRコード画像を保存')).toBeUndefined()

      clickForTest(
        buttonByText(container, 'URLをコピー（続きから編集が可能です）') as HTMLButtonElement
      )
      await flushAsyncUpdates()
      expect(writeText).toHaveBeenCalledWith(built.url)

      clickForTest(buttonByText(container, 'QRコードを再生成') as HTMLButtonElement)
      await flushAsyncUpdates()
      expect(qrMocks.toCanvas).toHaveBeenCalledTimes(2)
      expect(buttonByText(container, 'QRコード画像を保存')).toBeDefined()
    }
  )
})

describe('AttendanceRecordViewPage X share', () => {
  it('shows the attach-image dialog every time and opens the exact intent from it', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method)
    )
    const x = fakeXWindow()
    const open = vi.spyOn(window, 'open').mockReturnValue(x.asWindow)
    const built = canonicalFor(state)
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)
    await flushAsyncUpdates()

    const share = buttonByText(container, 'で共有する') as HTMLButtonElement
    expect(share).toBeDefined()

    // 押すとまず「画像は手動で添付してください」のdialogを出し、まだXは開かない
    clickForTest(share)
    await flushAsyncUpdates()
    expect(dialogIn(container)?.textContent).toContain('画像は手動で添付してください')
    expect(open).not.toHaveBeenCalled()

    // キャンセルでは何も開かない
    clickForTest(buttonByText(container, 'キャンセル') as HTMLButtonElement)
    await flushAsyncUpdates()
    expect(dialogIn(container)).toBeNull()
    expect(open).not.toHaveBeenCalled()

    // dialogのボタンのclick handler内で同期的に開く
    clickForTest(share)
    await flushAsyncUpdates()
    clickForTest(buttonByText(container, 'の投稿画面を開く') as HTMLButtonElement)
    expect(open).toHaveBeenCalledTimes(1)
    await flushAsyncUpdates()
    expect(dialogIn(container)).toBeNull()
    expect(open).toHaveBeenCalledWith('about:blank', '_blank')
    expect(x.handle.opener).toBeNull()
    const intent = new URL(x.replace.mock.calls[0]?.[0] as string)
    expect(intent.searchParams.get('text')).toBe(EXPECTED_X_TEXT(built.url))
    expect(intent.searchParams.has('url')).toBe(false)
    expect(container.querySelector('[role="status"][aria-live="polite"]')?.textContent).toContain(
      'Xの投稿画面を開きました'
    )
    expect(analyticsMocks.track).toHaveBeenCalledWith('share_x', state.liveIds.length)

    // 2回目もdialogを出す
    clickForTest(share)
    await flushAsyncUpdates()
    expect(dialogIn(container)).not.toBeNull()
    clickForTest(buttonByText(container, 'の投稿画面を開く') as HTMLButtonElement)
    expect(open).toHaveBeenCalledTimes(2)
    await flushAsyncUpdates()
    expect(dialogIn(container)).toBeNull()

    // Telemetry carries only action + count; nothing is persisted or logged
    for (const call of analyticsMocks.track.mock.calls) {
      expect(call).toHaveLength(2)
      expect(typeof call[1]).toBe('number')
      expect(JSON.stringify(call)).not.toContain(built.encodedState)
    }
    expect(setItem).not.toHaveBeenCalled()
    expect(document.cookie).toBe('')
    for (const spy of consoleSpies) {
      for (const args of spy.mock.calls) {
        const text = args.map(String).join(' ')
        expect(text).not.toContain(built.encodedState)
        expect(text).not.toContain('live-a')
      }
    }
  })

  it('keeps the state when the popup is blocked and retries', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const x = fakeXWindow()
    const open = vi.spyOn(window, 'open').mockReturnValueOnce(null).mockReturnValueOnce(x.asWindow)
    const built = canonicalFor(state)
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)
    await flushAsyncUpdates()

    clickForTest(buttonByText(container, 'で共有する') as HTMLButtonElement)
    await flushAsyncUpdates()
    clickForTest(buttonByText(container, 'の投稿画面を開く') as HTMLButtonElement)
    await flushAsyncUpdates()
    expect(dialogIn(container)).toBeNull()

    const alert = [...container.querySelectorAll('[role="alert"]')].find((element) =>
      element.textContent?.includes('Xの投稿画面を開けませんでした')
    )
    expect(alert).toBeDefined()
    expect(alert?.textContent).not.toContain(built.encodedState)
    expect(analyticsMocks.track).not.toHaveBeenCalledWith('share_x', expect.anything())
    expect(container.textContent).toContain('Alpha Live')

    clickForTest(alert?.querySelector('button') as HTMLButtonElement)
    await flushAsyncUpdates()
    expect(open).toHaveBeenCalledTimes(2)
    expect(dialogIn(container)).toBeNull()
    expect(x.replace).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain('Xの投稿画面を開けませんでした')
    expect(analyticsMocks.track).toHaveBeenCalledWith('share_x', state.liveIds.length)
  })

  it('does not offer X share for an invalid URL', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const open = vi.spyOn(window, 'open')
    const { container } = mount(`?${ATTENDANCE_QUERY_KEY}=%%%`)
    await flushAsyncUpdates()

    expect(buttonByText(container, 'で共有する')).toBeUndefined()
    expect(open).not.toHaveBeenCalled()
  })
})

// Static non-persistence / safe-sink audit of every attendance production module.
const attendanceSources = {
  ...import.meta.glob(
    [
      '../**/*ttendance*.{ts,tsx}',
      '../components/attendance-records/*.{ts,tsx}',
      '../services/attendanceRecords/*.{ts,tsx}',
    ],
    { query: '?raw', import: 'default', eager: true }
  ),
} as Record<string, string>

const ALLOWED_SERVICE_IMPORTS = [
  /\/attendanceRecords\//,
  /^\.\/(?:qrCodeService|qrPngService|clipboardService|xShareService)'$/,
  /\/services\/liveService'$/,
  // 持ち曲ランキング用に楽曲一覧を読み取りだけで使う
  /\/services\/cacheService'$/,
  /\/services\/firebaseService'$/,
  /\/services\/tourGroupingService'$/,
  /\/analyticsService'$/,
  /\/browser\/pngDownloadService'$/,
  /\/setlistBingo\/xShareService'$/,
]

const FORBIDDEN_SINKS =
  /localStorage|sessionStorage|indexedDB|document\.cookie|\bcaches\b|serviceWorker|firebase\/|firestore|setDoc|addDoc|updateDoc|deleteDoc|\bfetch\(|XMLHttpRequest|sendBeacon|console\.|errorService|dangerouslySetInnerHTML|innerHTML|\beval\(|new Function/

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

describe('attendance non-persistence audit', () => {
  const productionFiles = Object.entries(attendanceSources).filter(
    ([path]) => !/\.test\.tsx?$/.test(path)
  )

  it('covers the attendance pages, components, services, and utils', () => {
    const paths = productionFiles.map(([path]) => path)
    expect(paths.some((path) => path.endsWith('AttendanceRecordViewPage.tsx'))).toBe(true)
    expect(paths.some((path) => path.endsWith('AttendanceRecordCreatePage.tsx'))).toBe(true)
    expect(paths.some((path) => path.endsWith('SharePrivacyDialog.tsx'))).toBe(true)
    expect(paths.some((path) => path.endsWith('attendanceRecords/xShareService.ts'))).toBe(true)
    expect(paths.some((path) => path.endsWith('attendanceCodec.ts'))).toBe(true)
  })

  it.each(productionFiles)(
    '%s uses no storage, backend write, logging, or HTML sink',
    (path, raw) => {
      const code = stripComments(raw)
      // 作成ページのチェック内容の下書きだけはlocalStorageに保持する
      const sinks = path.endsWith('attendanceDraftStorage.ts')
        ? new RegExp(FORBIDDEN_SINKS.source.replace('localStorage|', ''))
        : FORBIDDEN_SINKS
      expect(code).not.toMatch(sinks)

      const serviceImports = [...code.matchAll(/from '([^']*(?:services\/|Service)[^']*)'/g)].map(
        (match) => `${match[1]}'`
      )
      for (const specifier of serviceImports) {
        expect(ALLOWED_SERVICE_IMPORTS.some((allowed) => allowed.test(specifier))).toBe(true)
      }
      // The existing live repository is used read-only.
      for (const match of code.matchAll(/liveService\.(\w+)/g)) {
        expect(match[1]).toBe('getAllLives')
      }
    }
  )
})
