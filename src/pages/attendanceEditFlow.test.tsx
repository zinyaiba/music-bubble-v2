/**
 * View → Edit → new URL integration flow (task 5.3).
 *
 * Mounts both attendance pages and a stub Live detail route in one memory router
 * so history push/back behaves like the browser.
 *
 * Requirements: 6.10, 6.11, 7.1–7.12
 */
import { act } from 'react'
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { liveService } from '../services/liveService'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../test/reactDom'
import type { Live } from '../types'
import type { AttendanceRecordState } from '../types/attendanceRecord'
import {
  ATTENDANCE_QUERY_KEY,
  buildCanonicalAttendanceUrl,
  readAttendanceStateFromHref,
} from '../utils/attendanceShareUrl'
import { AttendanceRecordCreatePage } from './AttendanceRecordCreatePage'
import { AttendanceRecordViewPage } from './AttendanceRecordViewPage'

function makeLive(id: string, title: string, dateTime: string): Live {
  return { id, liveType: 'solo', title, venueName: `${title} Hall`, dateTime, setlist: [] }
}

const lives: Live[] = [
  makeLive('live-a', 'Alpha Live', '2025-01-01T10:00:00.000Z'),
  makeLive('live-b', 'Beta Live', '2024-01-01T10:00:00.000Z'),
  makeLive('live-c', 'Gamma Live', '2023-01-01T10:00:00.000Z'),
]

const originalState: AttendanceRecordState = {
  schemaVersion: 1,
  liveIds: ['live-a', 'gone-id'],
}

function LiveDetailStub() {
  const { liveId } = useParams()
  return <output data-testid="live-detail">{liveId}</output>
}

function originalSearch(): string {
  const built = buildCanonicalAttendanceUrl(
    originalState,
    window.location.origin,
    import.meta.env.BASE_URL
  )
  if (!built.ok) throw new Error(built.code)
  return `?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`
}

async function mountView(search: string) {
  const router = createMemoryRouter(
    [
      { path: '/attendance-records/view', element: <AttendanceRecordViewPage /> },
      { path: '/attendance-records/new', element: <AttendanceRecordCreatePage /> },
      { path: '/lives/:liveId', element: <LiveDetailStub /> },
      { path: '*', element: <output data-testid="other" /> },
    ],
    { initialEntries: [`/attendance-records/view${search}`] }
  )
  const rendered = renderForTest(<RouterProvider router={router} />)
  await flushAsyncUpdates()
  return { ...rendered, router }
}

function button(container: HTMLElement, text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (element) => element.textContent === text
  )
  if (!found) throw new Error(`button not found: ${text}`)
  return found
}

function checkboxFor(container: HTMLElement, title: string): HTMLInputElement {
  const label = [...container.querySelectorAll('label')].find((element) =>
    element.textContent?.includes(title)
  )
  const input = label?.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (!input) throw new Error(`checkbox not found: ${title}`)
  return input
}

function stateFromSearch(search: string): AttendanceRecordState {
  const result = readAttendanceStateFromHref(`http://localhost/attendance-records/view${search}`)
  if (!result.ok) throw new Error(result.code)
  return result.value
}

async function goBack(router: ReturnType<typeof createMemoryRouter>, delta = -1) {
  await act(async () => {
    await router.navigate(delta)
  })
  await flushAsyncUpdates()
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('attendance View → Edit → new URL flow', () => {
  it('edits into a new URL and leaves the original URL and state unchanged', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const search = originalSearch()
    const { container, router } = await mountView(search)

    clickForTest(button(container, '編集する'))
    await flushAsyncUpdates()

    expect(router.state.location.pathname).toBe('/attendance-records/new')
    expect(router.state.location.search).toBe('')
    expect(router.state.location.state).toEqual({
      kind: 'edit-attendance',
      attendanceState: originalState,
      returnUrl: `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/+$/, '')}/attendance-records/view${search}`,
    })

    // available → checked, outside state → unchecked, unavailable kept and counted
    expect(checkboxFor(container, 'Alpha Live').checked).toBe(true)
    expect(checkboxFor(container, 'Beta Live').checked).toBe(false)
    expect(checkboxFor(container, 'Gamma Live').checked).toBe(false)
    expect(container.textContent).toContain('参照できない選択が1件')

    clickForTest(checkboxFor(container, 'Beta Live'))
    clickForTest(button(container, '参戦記録を作成'))
    await flushAsyncUpdates()

    const newLocation = router.state.location
    expect(newLocation.pathname).toBe('/attendance-records/view')
    expect(newLocation.search).not.toBe(search)
    expect(stateFromSearch(newLocation.search).liveIds).toEqual(['live-a', 'live-b', 'gone-id'])

    // The new View shows only the edited record.
    const text = container.textContent ?? ''
    expect(text).toContain('Alpha Live')
    expect(text).toContain('Beta Live')
    expect(text).not.toContain('Gamma Live')

    // The original route state value was not mutated.
    expect(originalState.liveIds).toEqual(['live-a', 'gone-id'])

    // Back past Create returns to the untouched original URL.
    await goBack(router, -2)
    expect(router.state.location.pathname).toBe('/attendance-records/view')
    expect(router.state.location.search).toBe(search)
    expect(stateFromSearch(router.state.location.search)).toEqual(originalState)
    expect(container.textContent).toContain('Alpha Live')
    expect(container.textContent).not.toContain('Beta Live')
  })

  it('cancels edit back to the original View URL without the edited selection', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const search = originalSearch()
    const { container, router } = await mountView(search)

    clickForTest(button(container, '編集する'))
    await flushAsyncUpdates()
    clickForTest(checkboxFor(container, 'Gamma Live'))
    clickForTest(button(container, '編集をキャンセル'))
    await flushAsyncUpdates()

    expect(router.state.location.pathname).toBe('/attendance-records/view')
    expect(router.state.location.search).toBe(search)
    expect(router.state.location.state).toBeNull()
    expect(container.textContent).toContain('Alpha Live')
    expect(container.textContent).not.toContain('Gamma Live')
  })

  it('creates short-key URLs for Firestore IDs and edits them with full IDs', async () => {
    const firestoreLives: Live[] = [
      makeLive('AbCdEfGh1234567890xy', 'Alpha Live', '2025-01-01T10:00:00.000Z'),
      makeLive('Qwertyui0987654321ab', 'Beta Live', '2024-01-01T10:00:00.000Z'),
    ]
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(firestoreLives)
    const shortState: AttendanceRecordState = { schemaVersion: 1, liveIds: ['AbCdEfGh'] }
    const built = buildCanonicalAttendanceUrl(
      shortState,
      window.location.origin,
      import.meta.env.BASE_URL
    )
    if (!built.ok) throw new Error(built.code)
    expect(built.encodedState).toBe('2.8.AbCdEfGh')
    const { container, router } = await mountView(`?${ATTENDANCE_QUERY_KEY}=${built.encodedState}`)

    expect(container.querySelector('a[href="/lives/AbCdEfGh1234567890xy"]')).not.toBeNull()

    clickForTest(button(container, '編集する'))
    await flushAsyncUpdates()
    expect(checkboxFor(container, 'Alpha Live').checked).toBe(true)
    expect(container.textContent).not.toContain('参照できない選択')

    clickForTest(checkboxFor(container, 'Beta Live'))
    clickForTest(button(container, '参戦記録を作成'))
    await flushAsyncUpdates()

    expect(router.state.location.search).toBe(`?${ATTENDANCE_QUERY_KEY}=2.8.AbCdEfGhQwertyui`)
    expect(container.textContent).toContain('Alpha Live')
    expect(container.textContent).toContain('Beta Live')
  })

  it('opens Live detail with a history push and Back restores the same query URL', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const search = originalSearch()
    const { container, router } = await mountView(search)

    const link = container.querySelector<HTMLAnchorElement>('a[href="/lives/live-a"]')
    expect(link).not.toBeNull()
    clickForTest(link as HTMLAnchorElement)
    await flushAsyncUpdates()

    expect(router.state.historyAction).toBe('PUSH')
    expect(router.state.location.pathname).toBe('/lives/live-a')
    expect(container.querySelector('[data-testid="live-detail"]')?.textContent).toBe('live-a')

    await goBack(router)
    expect(router.state.location.pathname).toBe('/attendance-records/view')
    expect(router.state.location.search).toBe(search)
    expect(container.textContent).toContain('Alpha Live')
  })
})
