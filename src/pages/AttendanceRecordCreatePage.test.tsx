import { act } from 'react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { liveService } from '../services/liveService'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../test/reactDom'
import type { Live } from '../types'
import type { AttendanceRecordState } from '../types/attendanceRecord'
import { readAttendanceStateFromHref } from '../utils/attendanceShareUrl'
import { AttendanceRecordCreatePage } from './AttendanceRecordCreatePage'

function makeLive(id: string, title: string, dateTime: string): Live {
  return { id, liveType: 'solo', title, venueName: `${title} Hall`, dateTime, setlist: [] }
}

const lives: Live[] = [
  makeLive('live-old', 'Old Live', '2024-01-01T10:00:00.000Z'),
  makeLive('live-new', 'New Live', '2025-01-01T10:00:00.000Z'),
]

function ViewCapture() {
  const location = useLocation()
  return (
    <output data-testid="view">
      {JSON.stringify({ search: location.search, state: location.state })}
    </output>
  )
}

function mount(routeState?: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/attendance-records/new', element: <AttendanceRecordCreatePage /> },
      { path: '/attendance-records/view', element: <ViewCapture /> },
      { path: '*', element: <output data-testid="other" /> },
    ],
    { initialEntries: [{ pathname: '/attendance-records/new', state: routeState }] }
  )
  const rendered = renderForTest(<RouterProvider router={router} />)
  return { ...rendered, router }
}

function checkboxFor(container: HTMLElement, title: string): HTMLInputElement {
  const label = [...container.querySelectorAll('label')].find((element) =>
    element.textContent?.includes(title)
  )
  const input = label?.querySelector<HTMLInputElement>('input[type="checkbox"]')
  if (!input) throw new Error(`checkbox not found: ${title}`)
  return input
}

function submitButton(container: HTMLElement): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find(
    (element) => element.textContent === '参戦記録を作成'
  )
  if (!button) throw new Error('submit not found')
  return button
}

function readCapturedState(container: HTMLElement): AttendanceRecordState {
  const captured = JSON.parse(container.querySelector('[data-testid="view"]')?.textContent ?? '')
  const result = readAttendanceStateFromHref(
    `http://localhost/attendance-records/view${captured.search}`
  )
  if (!result.ok) throw new Error(result.code)
  expect(captured.state).toEqual({ kind: 'created-attendance', attendanceState: result.value })
  return result.value
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('AttendanceRecordCreatePage', () => {
  it('starts empty, blocks an empty submit with an associated error, then creates a record', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const { container } = mount()
    expect(container.textContent).toContain('読み込み中')
    await flushAsyncUpdates()

    expect(checkboxFor(container, 'Old Live').checked).toBe(false)
    expect(checkboxFor(container, 'New Live').checked).toBe(false)

    clickForTest(submitButton(container))
    const error = container.querySelector('[role="alert"]')
    expect(error?.textContent).toContain('1件以上')
    const fieldset = container.querySelector('fieldset')
    expect(fieldset?.getAttribute('aria-describedby')).toContain(error?.id ?? 'missing')
    expect(container.querySelector('[data-testid="view"]')).toBeNull()

    // Attendance_Create_Action_Bar shows the count, the submit, and the selection error.
    const actionBar = container.querySelector('.attendance-create-page__action-bar')
    expect(actionBar?.contains(submitButton(container))).toBe(true)
    expect(actionBar?.contains(error)).toBe(true)
    expect(actionBar?.textContent).toContain('0件選択中')

    clickForTest(checkboxFor(container, 'Old Live'))
    clickForTest(checkboxFor(container, 'New Live'))
    expect(actionBar?.textContent).toContain('2件選択中')
    clickForTest(submitButton(container))
    await flushAsyncUpdates()

    expect(readCapturedState(container).liveIds).toEqual(['live-new', 'live-old'])
  })

  it('selects and deselects every live of a year with the year bulk button', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue([
      ...lives,
      makeLive('live-summer', 'Summer Live', '2025-06-01T10:00:00.000Z'),
    ])
    const { container } = mount()
    await flushAsyncUpdates()

    const chips = [
      ...container.querySelectorAll<HTMLButtonElement>('.attendance-selector__year-chip'),
    ]
    expect(chips.map((chip) => chip.textContent)).toEqual(['2025年', '2024年'])
    const chip2025 = chips[0]
    expect(chip2025.getAttribute('aria-pressed')).toBe('false')

    // 一部だけ選択済みでも、押すとその年の全公演を選択する
    clickForTest(checkboxFor(container, 'Summer Live'))
    clickForTest(chip2025)
    expect(checkboxFor(container, 'Summer Live').checked).toBe(true)
    expect(checkboxFor(container, 'New Live').checked).toBe(true)
    expect(checkboxFor(container, 'Old Live').checked).toBe(false)
    expect(chip2025.getAttribute('aria-pressed')).toBe('true')
    expect(container.textContent).toContain('2件選択中')

    // 全選択済みの年をもう一度押すと解除し、他の年の選択は残す
    clickForTest(checkboxFor(container, 'Old Live'))
    clickForTest(chip2025)
    expect(checkboxFor(container, 'Summer Live').checked).toBe(false)
    expect(checkboxFor(container, 'Old Live').checked).toBe(true)
    expect(container.textContent).toContain('1件選択中')
  })

  it('keeps unavailable edit selections, can exclude them, and cancels to the original URL', async () => {
    vi.spyOn(liveService, 'getAllLives').mockResolvedValue(lives)
    const originalState: AttendanceRecordState = {
      schemaVersion: 1,
      liveIds: ['live-old', 'gone-id'],
    }
    const { container, router } = mount({
      kind: 'edit-attendance',
      attendanceState: originalState,
      returnUrl: 'http://localhost/attendance-records/view?a=x',
    })
    await flushAsyncUpdates()

    expect(checkboxFor(container, 'Old Live').checked).toBe(true)
    expect(checkboxFor(container, 'New Live').checked).toBe(false)
    expect(container.textContent).toContain('参照できない選択が1件')
    const editActionBar = container.querySelector('.attendance-create-page__action-bar')
    expect(editActionBar?.textContent).toContain('2件選択中')
    expect(editActionBar?.textContent).toContain('編集をキャンセル')

    const cancel = [...container.querySelectorAll('button')].find(
      (element) => element.textContent === '編集をキャンセル'
    )
    clickForTest(cancel as HTMLButtonElement)
    await flushAsyncUpdates()

    const captured = JSON.parse(container.querySelector('[data-testid="view"]')?.textContent ?? '')
    const restored = readAttendanceStateFromHref(
      `http://localhost/attendance-records/view${captured.search}`
    )
    expect(restored).toEqual({ ok: true, value: originalState })
    expect(captured.state).toBeNull()

    // Re-open edit and exclude unavailable selections before submitting.
    await act(async () => {
      await router.navigate('/attendance-records/new', {
        state: { kind: 'edit-attendance', attendanceState: originalState, returnUrl: 'x' },
      })
    })
    await flushAsyncUpdates()
    const exclude = [...container.querySelectorAll('button')].find(
      (element) => element.textContent === '参照不能な選択を除外'
    )
    clickForTest(exclude as HTMLButtonElement)
    expect(container.textContent).not.toContain('参照できない選択が1件')
    clickForTest(submitButton(container))
    await flushAsyncUpdates()

    expect(readCapturedState(container).liveIds).toEqual(['live-old'])
  })

  it('shows a load error with retry and keeps the selection', async () => {
    vi.spyOn(liveService, 'getAllLives')
      .mockRejectedValueOnce(new Error('raw'))
      .mockResolvedValueOnce(lives)
    const { container } = mount({
      kind: 'edit-attendance',
      attendanceState: { schemaVersion: 1, liveIds: ['live-new'] },
      returnUrl: 'x',
    })
    await flushAsyncUpdates()

    const retry = container.querySelector<HTMLButtonElement>('[role="alert"] button')
    expect(retry).not.toBeNull()
    clickForTest(retry as HTMLButtonElement)
    await flushAsyncUpdates()

    expect(checkboxFor(container, 'New Live').checked).toBe(true)
  })
})
