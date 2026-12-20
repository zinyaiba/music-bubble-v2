/**
 * Attendance live filter
 * Music Bubble Explorer V2
 *
 * Pure search, filter, sort, and tour display projection for the attendance
 * record create page. No React, DOM, Storage, or Firebase access.
 *
 * - Query matches only `title`, `venueName`, and `tourLocation` using a
 *   case-insensitive substring match on the trimmed query.
 * - Live Type, year, month, and location filters are combined with AND.
 * - Sorting is total and deterministic: invalid dates go last, equal dates are
 *   ordered by ascending Live ID.
 * - The tour projection groups with the existing `tourGroupingService` but
 *   exposes only repository Live IDs as selectable values. Tour names and
 *   group IDs are display data only.
 */

import type { Live, LiveType } from '../types'
import type { AttendanceFilterState, AttendanceSortOrder } from '../types/attendanceRecord'
import { tourGroupingService } from '../services/tourGroupingService'

// ============================================
// Defaults
// ============================================

/** Initial filter state of a new create page (newest first, no conditions). */
export const DEFAULT_ATTENDANCE_FILTERS: Readonly<AttendanceFilterState> = Object.freeze({
  query: '',
  liveType: 'all',
  year: 'all',
  month: 'all',
  location: 'all',
  sort: 'newest',
})

/**
 * Counts filter conditions that differ from `DEFAULT_ATTENDANCE_FILTERS`.
 * Only `query`, `liveType`, `year`, `month`, and `location` are counted;
 * the sort order is never counted.
 */
export function countActiveAttendanceFilters(filters: AttendanceFilterState): number {
  let count = 0
  if (filters.query !== DEFAULT_ATTENDANCE_FILTERS.query) count++
  if (filters.liveType !== DEFAULT_ATTENDANCE_FILTERS.liveType) count++
  if (filters.year !== DEFAULT_ATTENDANCE_FILTERS.year) count++
  if (filters.month !== DEFAULT_ATTENDANCE_FILTERS.month) count++
  if (filters.location !== DEFAULT_ATTENDANCE_FILTERS.location) count++
  return count
}

// ============================================
// Date helpers
// ============================================

/** Returns the timestamp of a Live date, or `null` when it is not parseable. */
export function getLiveTimestamp(dateTime: string): number | null {
  if (typeof dateTime !== 'string' || dateTime === '') return null
  const time = new Date(dateTime).getTime()
  return Number.isFinite(time) ? time : null
}

function getLiveYear(dateTime: string): number | null {
  const time = getLiveTimestamp(dateTime)
  return time === null ? null : new Date(time).getFullYear()
}

function getLiveMonth(dateTime: string): number | null {
  const time = getLiveTimestamp(dateTime)
  return time === null ? null : new Date(time).getMonth() + 1
}

function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

/**
 * Compares two sort keys. Invalid timestamps (`null`) are always last in both
 * orders; ties fall back to ascending ID.
 */
function compareKeys(
  timeA: number | null,
  idA: string,
  timeB: number | null,
  idB: string,
  sort: AttendanceSortOrder
): number {
  if (timeA === null || timeB === null) {
    if (timeA === null && timeB !== null) return 1
    if (timeA !== null && timeB === null) return -1
  } else if (timeA !== timeB) {
    return sort === 'newest' ? timeB - timeA : timeA - timeB
  }
  return compareIds(idA, idB)
}

// ============================================
// Search and filter
// ============================================

function normalize(value: string): string {
  return value.toLocaleLowerCase()
}

/** True when the trimmed query is empty or matches title, venue, or location. */
export function matchesAttendanceQuery(live: Live, query: string): boolean {
  const needle = normalize(query.trim())
  if (needle === '') return true
  return (
    normalize(live.title ?? '').includes(needle) ||
    normalize(live.venueName ?? '').includes(needle) ||
    normalize(live.tourLocation ?? '').includes(needle)
  )
}

function matchesNumber(actual: number | null, filter: string): boolean {
  if (filter === 'all') return true
  const expected = Number.parseInt(filter, 10)
  return actual !== null && Number.isFinite(expected) && actual === expected
}

/** True when the Live satisfies every active condition of `filters` (sort is ignored). */
export function matchesAttendanceFilters(
  live: Live,
  filters: Omit<AttendanceFilterState, 'sort'>
): boolean {
  if (!matchesAttendanceQuery(live, filters.query)) return false
  if (filters.liveType !== 'all' && live.liveType !== filters.liveType) return false
  if (!matchesNumber(getLiveYear(live.dateTime), filters.year)) return false
  if (!matchesNumber(getLiveMonth(live.dateTime), filters.month)) return false
  if (filters.location !== 'all' && live.tourLocation !== filters.location) return false
  return true
}

/** Sorts Lives by date in the given order; invalid dates last, ties by ascending ID. */
export function sortAttendanceLives(lives: readonly Live[], sort: AttendanceSortOrder): Live[] {
  return lives
    .map((live) => ({ live, time: getLiveTimestamp(live.dateTime) }))
    .sort((a, b) => compareKeys(a.time, a.live.id, b.time, b.live.id, sort))
    .map(({ live }) => live)
}

/** Applies search and filters with AND, then sorts deterministically. Does not mutate input. */
export function filterAttendanceLives(
  lives: readonly Live[],
  filters: AttendanceFilterState
): Live[] {
  return sortAttendanceLives(
    lives.filter((live) => matchesAttendanceFilters(live, filters)),
    filters.sort
  )
}

// ============================================
// Filter options
// ============================================

export interface AttendanceFilterOptions {
  liveTypes: LiveType[]
  /** Years as strings, newest first. */
  years: string[]
  /** Months `'1'`–`'12'` present in the data, ascending. */
  months: string[]
  /** Registered performance locations, sorted. */
  locations: string[]
}

/** Builds the selectable option values from the given Lives. */
export function getAttendanceFilterOptions(lives: readonly Live[]): AttendanceFilterOptions {
  const liveTypes = new Set<LiveType>()
  const years = new Set<number>()
  const months = new Set<number>()
  const locations = new Set<string>()
  for (const live of lives) {
    liveTypes.add(live.liveType)
    const year = getLiveYear(live.dateTime)
    const month = getLiveMonth(live.dateTime)
    if (year !== null) years.add(year)
    if (month !== null) months.add(month)
    if (live.tourLocation) locations.add(live.tourLocation)
  }
  return {
    liveTypes: Array.from(liveTypes),
    years: Array.from(years)
      .sort((a, b) => b - a)
      .map(String),
    months: Array.from(months)
      .sort((a, b) => a - b)
      .map(String),
    locations: Array.from(locations).sort(),
  }
}

// ============================================
// Year groups (bulk selection)
// ============================================

export interface AttendanceYearGroup {
  /** Year as a string, e.g. `'2026'`. */
  year: string
  /** Live IDs held in that year. */
  liveIds: string[]
}

/**
 * Groups Live IDs by the year they were held, newest year first.
 * Lives with an unparseable date are excluded.
 */
export function getAttendanceYearGroups(lives: readonly Live[]): AttendanceYearGroup[] {
  const byYear = new Map<number, string[]>()
  for (const live of lives) {
    const year = getLiveYear(live.dateTime)
    if (year === null) continue
    const ids = byYear.get(year)
    if (ids) ids.push(live.id)
    else byYear.set(year, [live.id])
  }
  return Array.from(byYear.entries())
    .sort(([a], [b]) => b - a)
    .map(([year, liveIds]) => ({ year: String(year), liveIds }))
}

// ============================================
// Display projection
// ============================================

/** One selectable item. `liveId` is always a repository Live ID. */
export interface AttendanceSelectableLive {
  liveId: string
  live: Live
  /** `live.tourLocation` when non-empty, otherwise `live.venueName`. */
  performanceLocation: string
}

export type AttendanceDisplayItem =
  | ({ kind: 'live'; renderKey: string } & AttendanceSelectableLive)
  | {
      kind: 'tour'
      /** React key only. Never a selection value. */
      renderKey: string
      /** Display heading only. Never a selection value. */
      tourName: string
      /** Visible performances, oldest first (invalid dates last, ties by ID). */
      performances: AttendanceSelectableLive[]
    }

function toSelectable(live: Live): AttendanceSelectableLive {
  return {
    liveId: live.id,
    live,
    performanceLocation: live.tourLocation || live.venueName,
  }
}

interface SortableItem {
  item: AttendanceDisplayItem
  time: number | null
  id: string
}

/**
 * Projects already-filtered Lives into display items.
 *
 * Tour Lives with equal titles are grouped through `tourGroupingService`; each
 * group contains only the given (visible) performances. Items are ordered
 * deterministically by representative date (a tour's earliest valid date),
 * with invalid dates last and ties broken by the smallest Live ID.
 */
export function projectAttendanceDisplayItems(
  filteredLives: readonly Live[],
  sort: AttendanceSortOrder
): AttendanceDisplayItem[] {
  const grouped = tourGroupingService.groupLives([...filteredLives], sort)

  const sortable: SortableItem[] = grouped.map((entry): SortableItem => {
    if (entry.type === 'live') {
      const live = entry.data
      return {
        item: { kind: 'live', renderKey: `live:${live.id}`, ...toSelectable(live) },
        time: getLiveTimestamp(live.dateTime),
        id: live.id,
      }
    }

    const performances = sortAttendanceLives(entry.data.performances, 'oldest')
    const first = performances[0]
    const minId = performances.reduce(
      (min, live) => (compareIds(live.id, min) < 0 ? live.id : min),
      first.id
    )
    return {
      item: {
        kind: 'tour',
        renderKey: `tour:${minId}`,
        tourName: entry.data.tourName,
        performances: performances.map(toSelectable),
      },
      time: getLiveTimestamp(first.dateTime),
      id: minId,
    }
  })

  return sortable
    .sort((a, b) => compareKeys(a.time, a.id, b.time, b.id, sort))
    .map(({ item }) => item)
}

/** All selectable Live IDs in display order. */
export function getSelectableLiveIds(items: readonly AttendanceDisplayItem[]): string[] {
  const ids: string[] = []
  for (const item of items) {
    if (item.kind === 'live') ids.push(item.liveId)
    else for (const performance of item.performances) ids.push(performance.liveId)
  }
  return ids
}
