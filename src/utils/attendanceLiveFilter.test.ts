import { describe, expect, it } from 'vitest'
import type { Live } from '../types'
import type { AttendanceFilterState } from '../types/attendanceRecord'
import {
  DEFAULT_ATTENDANCE_FILTERS,
  countActiveAttendanceFilters,
  filterAttendanceLives,
  getAttendanceFilterOptions,
  getSelectableLiveIds,
  projectAttendanceDisplayItems,
  sortAttendanceLives,
} from './attendanceLiveFilter'

function live(overrides: Partial<Live> & Pick<Live, 'id'>): Live {
  return {
    liveType: 'solo',
    title: 'Solo Live',
    venueName: 'Hall',
    dateTime: '2024-05-10T18:00:00',
    setlist: [],
    ...overrides,
  }
}

function filters(overrides: Partial<AttendanceFilterState> = {}): AttendanceFilterState {
  return { ...DEFAULT_ATTENDANCE_FILTERS, ...overrides }
}

const ids = (lives: readonly Live[]) => lives.map((l) => l.id)

describe('filterAttendanceLives search', () => {
  const lives = [
    live({ id: 'a', title: 'Minami SPRING Tour', venueName: 'Zepp', tourLocation: '東京' }),
    live({ id: 'b', title: 'Other', venueName: 'Budokan Hall', tourLocation: '大阪' }),
    live({ id: 'c', title: 'Other', venueName: 'Arena', tourLocation: '名古屋' }),
    live({ id: 'd', title: 'Other', venueName: 'Arena', memo: 'spring', otherCategory: 'spring' }),
  ]

  it('matches title, venue, and location case-insensitively with trimmed query', () => {
    expect(ids(filterAttendanceLives(lives, filters({ query: '  spring ' })))).toEqual(['a'])
    expect(ids(filterAttendanceLives(lives, filters({ query: 'BUDOKAN' })))).toEqual(['b'])
    expect(ids(filterAttendanceLives(lives, filters({ query: '名古' })))).toEqual(['c'])
  })

  it('does not match memo or other fields', () => {
    expect(ids(filterAttendanceLives(lives, filters({ query: 'spring' })))).not.toContain('d')
  })

  it('returns an empty list when nothing matches', () => {
    expect(filterAttendanceLives(lives, filters({ query: 'no-such-live' }))).toEqual([])
  })
})

describe('filterAttendanceLives AND filters', () => {
  const lives = [
    live({ id: '1', liveType: 'tour', dateTime: '2024-05-10T18:00:00', tourLocation: '東京' }),
    live({ id: '2', liveType: 'tour', dateTime: '2024-06-10T18:00:00', tourLocation: '東京' }),
    live({ id: '3', liveType: 'solo', dateTime: '2024-05-20T18:00:00', tourLocation: '東京' }),
    live({ id: '4', liveType: 'tour', dateTime: '2023-05-10T18:00:00', tourLocation: '東京' }),
    live({ id: '5', liveType: 'tour', dateTime: '2024-05-11T18:00:00', tourLocation: '大阪' }),
    live({ id: '6', liveType: 'tour', dateTime: 'invalid', tourLocation: '東京' }),
  ]

  it('applies Live Type, year, month, and location together', () => {
    const result = filterAttendanceLives(
      lives,
      filters({ liveType: 'tour', year: '2024', month: '5', location: '東京' })
    )
    expect(ids(result)).toEqual(['1'])
  })

  it('accepts zero-padded month values', () => {
    expect(ids(filterAttendanceLives(lives, filters({ year: '2024', month: '05' })))).toEqual([
      '3',
      '5',
      '1',
    ])
  })

  it('excludes invalid dates only when a year or month filter is active', () => {
    expect(ids(filterAttendanceLives(lives, filters()))).toContain('6')
    expect(ids(filterAttendanceLives(lives, filters({ year: '2024' })))).not.toContain('6')
  })

  it('does not mutate the input', () => {
    const copy = [...lives]
    filterAttendanceLives(lives, filters({ sort: 'oldest' }))
    expect(lives).toEqual(copy)
  })
})

describe('sortAttendanceLives', () => {
  const lives = [
    live({ id: 'b', dateTime: '2024-01-01T18:00:00' }),
    live({ id: 'x', dateTime: 'not-a-date' }),
    live({ id: 'a', dateTime: '2024-01-01T18:00:00' }),
    live({ id: 'c', dateTime: '2025-01-01T18:00:00' }),
    live({ id: 'w', dateTime: '' }),
  ]

  it('orders newest first, ties by ascending ID, invalid dates last', () => {
    expect(ids(sortAttendanceLives(lives, 'newest'))).toEqual(['c', 'a', 'b', 'w', 'x'])
  })

  it('orders oldest first, ties by ascending ID, invalid dates last', () => {
    expect(ids(sortAttendanceLives(lives, 'oldest'))).toEqual(['a', 'b', 'c', 'w', 'x'])
  })

  it('is independent of input order', () => {
    expect(ids(sortAttendanceLives([...lives].reverse(), 'newest'))).toEqual(
      ids(sortAttendanceLives(lives, 'newest'))
    )
  })
})

describe('projectAttendanceDisplayItems', () => {
  const tour = (id: string, dateTime: string, tourLocation?: string, venueName = 'Venue') =>
    live({ id, liveType: 'tour', title: 'Same Tour', dateTime, tourLocation, venueName })

  const lives = [
    tour('t-osaka', '2024-03-02T18:00:00', '大阪'),
    tour('t-tokyo', '2024-03-01T18:00:00', '東京'),
    tour('t-novenue', '2024-03-03T18:00:00', undefined, 'Fallback Hall'),
    live({ id: 's-new', dateTime: '2024-04-01T18:00:00' }),
    live({ id: 's-old', dateTime: '2024-01-01T18:00:00' }),
  ]

  it('groups tours by title while keeping one item per performance Live ID', () => {
    const items = projectAttendanceDisplayItems(lives, 'newest')
    expect(items.map((i) => i.kind)).toEqual(['live', 'tour', 'live'])
    const group = items[1]
    if (group.kind !== 'tour') throw new Error('expected tour')
    expect(group.tourName).toBe('Same Tour')
    expect(group.performances.map((p) => p.liveId)).toEqual(['t-tokyo', 't-osaka', 't-novenue'])
    expect(group.performances.map((p) => p.performanceLocation)).toEqual([
      '東京',
      '大阪',
      'Fallback Hall',
    ])
  })

  it('exposes only repository Live IDs as selectable values', () => {
    const items = projectAttendanceDisplayItems(lives, 'oldest')
    const selectable = getSelectableLiveIds(items)
    expect([...selectable].sort()).toEqual(ids(lives).sort())
    expect(selectable).not.toContain('Same Tour')
  })

  it('contains only the matched performances when a search hits part of a group', () => {
    const filtered = filterAttendanceLives(lives, filters({ query: '大阪' }))
    const items = projectAttendanceDisplayItems(filtered, 'newest')
    expect(items).toHaveLength(1)
    expect(getSelectableLiveIds(items)).toEqual(['t-osaka'])
  })

  it('places items with invalid dates last and breaks ties by ID', () => {
    const items = projectAttendanceDisplayItems(
      [
        live({ id: 'z', dateTime: 'bad' }),
        live({ id: 'b', dateTime: '2024-01-01T00:00:00' }),
        live({ id: 'a', dateTime: '2024-01-01T00:00:00' }),
      ],
      'oldest'
    )
    expect(getSelectableLiveIds(items)).toEqual(['a', 'b', 'z'])
  })
})

describe('getAttendanceFilterOptions', () => {
  it('collects years newest first, months ascending, and registered locations', () => {
    const options = getAttendanceFilterOptions([
      live({ id: '1', dateTime: '2023-12-01T00:00:00', tourLocation: '大阪' }),
      live({ id: '2', dateTime: '2024-03-01T00:00:00', tourLocation: '東京' }),
      live({ id: '3', dateTime: 'bad' }),
    ])
    expect(options.years).toEqual(['2024', '2023'])
    expect(options.months).toEqual(['3', '12'])
    expect(options.locations).toEqual(['大阪', '東京'].sort())
  })
})

describe('countActiveAttendanceFilters', () => {
  it('returns 0 for the default filters', () => {
    expect(countActiveAttendanceFilters(filters())).toBe(0)
  })

  it('counts each changed filter condition', () => {
    expect(
      countActiveAttendanceFilters(
        filters({ query: 'a', liveType: 'tour', year: '2024', month: '5', location: '東京' })
      )
    ).toBe(5)
    expect(countActiveAttendanceFilters(filters({ year: '2024' }))).toBe(1)
  })

  it('does not count a changed sort order', () => {
    expect(countActiveAttendanceFilters(filters({ sort: 'oldest' }))).toBe(0)
    expect(countActiveAttendanceFilters(filters({ sort: 'oldest', month: '3' }))).toBe(1)
  })
})
