import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAttendanceViewRecord } from '../../hooks/useAttendanceViewRecord'
import { liveService } from '../../services/liveService'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../../test/reactDom'
import type { Live } from '../../types'
import type { AttendanceRecordState } from '../../types/attendanceRecord'
import { buildCanonicalAttendanceUrl } from '../../utils/attendanceShareUrl'
import { AttendanceEntryCard } from './AttendanceEntryCard'
import { AttendanceInvalidRecord } from './AttendanceInvalidRecord'
import { AttendanceRecordEntries } from './AttendanceRecordEntries'

const ORIGIN = 'http://localhost'
const BASE = '/'

const tourNoLocation: Live = {
  id: 'tour/1 <b>',
  liveType: 'tour',
  title: 'Tour <img src=x>',
  venueName: 'Zepp Osaka',
  dateTime: '2025-03-02T09:00:00.000Z',
  setlist: [],
}
const soloWithLocation: Live = {
  id: 'solo-1',
  liveType: 'solo',
  title: 'Solo Live',
  venueName: 'Budokan',
  tourLocation: '東京',
  dateTime: '2024-05-05T09:00:00.000Z',
  setlist: [],
}
const outsideState: Live = { ...soloWithLocation, id: 'other', title: 'Not Attended' }

function inRouter(element: ReactNode) {
  const router = createMemoryRouter(
    [
      { path: '/', element },
      { path: '/lives/:liveId', element: <output data-testid="detail" /> },
      { path: '/attendance-records/new', element: <output data-testid="new" /> },
    ],
    { initialEntries: ['/'] }
  )
  return { ...renderForTest(<RouterProvider router={router} />), router }
}

function ViewProbe({ href }: { href: string }) {
  const { resolution, loadState } = useAttendanceViewRecord(href, ORIGIN, BASE)
  if (resolution.kind === 'invalid') return <AttendanceInvalidRecord code={resolution.code} />
  if (loadState?.kind === 'loaded') return <AttendanceRecordEntries record={loadState.record} />
  return <p>{loadState?.kind}</p>
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AttendanceEntryCard', () => {
  it('links to the detail page from the resolved Live ID and shows text nodes', () => {
    const { container, router } = inRouter(
      <AttendanceEntryCard
        entry={{ liveId: tourNoLocation.id, live: tourNoLocation, performanceLocation: 'x' }}
      />
    )
    const link = container.querySelector('a')
    expect(link?.getAttribute('href')).toBe(`/lives/${encodeURIComponent(tourNoLocation.id)}`)
    expect(link?.textContent).toContain('Tour <img src=x>')
    expect(link?.textContent).toContain('ツアー')
    expect(link?.textContent).toContain('2025/3/2')
    expect(link?.textContent).toContain('Zepp Osaka')
    // Tour without tourLocation falls back to the venue as Performance Location
    expect(container.querySelector('.attendance-entry-card__location')?.textContent).toContain(
      'Zepp Osaka'
    )
    expect(container.querySelector('img')).toBeNull()

    clickForTest(link as HTMLAnchorElement)
    expect(router.state.location.pathname).toBe(`/lives/${encodeURIComponent(tourNoLocation.id)}`)
  })

  it('shows a registered location for a non-tour Live', () => {
    const { container } = inRouter(
      <AttendanceEntryCard
        entry={{ liveId: soloWithLocation.id, live: soloWithLocation, performanceLocation: '東京' }}
      />
    )
    expect(container.textContent).toContain('東京')
    expect(container.textContent).toContain('単独公演')
  })
})

describe('View input resolution with entries', () => {
  it('does not fetch Lives for an invalid URL and offers only New Create', () => {
    const spy = vi.spyOn(liveService, 'getAllLives').mockResolvedValue([])
    const { container } = inRouter(
      <ViewProbe href={`${ORIGIN}/attendance-records/view?a=%3Cscript%3E`} />
    )

    expect(spy).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain('<script>')
    const links = [...container.querySelectorAll('a')]
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('href')).toBe('/attendance-records/new')
    expect(container.querySelector('.attendance-entry-card')).toBeNull()
  })

  it('fetches Lives once for a valid URL, keeps state order, and counts unavailable IDs only', async () => {
    const spy = vi
      .spyOn(liveService, 'getAllLives')
      .mockResolvedValue([soloWithLocation, outsideState, tourNoLocation])
    const state: AttendanceRecordState = {
      schemaVersion: 1,
      liveIds: [soloWithLocation.id, 'gone-<id>', tourNoLocation.id],
    }
    const built = buildCanonicalAttendanceUrl(state, ORIGIN, BASE)
    if (!built.ok) throw new Error(built.code)

    const { container } = inRouter(<ViewProbe href={built.url} />)
    expect(container.textContent).toContain('loading')
    await flushAsyncUpdates()

    expect(spy).toHaveBeenCalledTimes(1)
    const titles = [...container.querySelectorAll('.attendance-entry-card__title')].map(
      (element) => element.textContent
    )
    expect(titles).toEqual(['Solo Live', 'Tour <img src=x>'])
    expect(container.textContent).not.toContain('Not Attended')
    expect(container.textContent).toContain('参戦ライブ 2件')
    expect(container.textContent).toContain('参照できない記録が1件')
    expect(container.textContent).not.toContain('gone-')
    expect(container.querySelectorAll('a')).toHaveLength(2)
  })
})
