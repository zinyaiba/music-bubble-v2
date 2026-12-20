import { describe, expect, it } from 'vitest'
import type { AttendanceRecordState, Live } from '../types'
import {
  buildAttendanceRecordState,
  compareCodePoints,
  getAttendanceSelectionCount,
  getAvailableLiveIds,
  getUnavailableSelectionIds,
  initializeAttendanceSelection,
  orderAttendanceIds,
  removeUnavailableSelections,
  setAttendanceSelected,
} from './attendanceSelection'

const live = (id: string, dateTime: string, extra: Partial<Live> = {}): Live => ({
  id,
  liveType: 'tour',
  title: 'Tour',
  venueName: 'Hall',
  dateTime,
  setlist: [],
  ...extra,
})

const lives: Live[] = [
  live('b', '2024-05-01T18:00:00+09:00', { tourLocation: '東京' }),
  live('a', '2024-05-01T18:00:00+09:00', { tourLocation: '大阪' }),
  live('c', '2023-01-01T18:00:00+09:00'),
  live('d', '2025-02-01T18:00:00+09:00'),
]

const state = (liveIds: string[]): AttendanceRecordState => ({ schemaVersion: 1, liveIds })

describe('initializeAttendanceSelection', () => {
  it.each([
    undefined,
    null,
    'x',
    [],
    {},
    { kind: 'created-attendance', attendanceState: state(['a']) },
  ])('starts New Create with an empty selection for %j', (routeState) => {
    const init = initializeAttendanceSelection(routeState)
    expect(init.mode).toBe('new')
    expect(init.selectedIds.size).toBe(0)
    expect(init.sort).toBe('newest')
  })

  it('falls back to New Create when the edit state or return URL is invalid', () => {
    const invalidStates = [
      { kind: 'edit-attendance', attendanceState: state([]), returnUrl: '/x' },
      { kind: 'edit-attendance', attendanceState: state(['a', 'a']), returnUrl: '/x' },
      { kind: 'edit-attendance', attendanceState: { ...state(['a']), extra: 1 }, returnUrl: '/x' },
      { kind: 'edit-attendance', attendanceState: state(['a']), returnUrl: '' },
      { kind: 'edit-attendance', attendanceState: state(['a']), returnUrl: 'x'.repeat(6001) },
      { kind: 'edit-attendance', attendanceState: state(['a']) },
    ]
    for (const routeState of invalidStates) {
      expect(initializeAttendanceSelection(routeState).mode).toBe('new')
    }
  })

  it('starts Edit Create with every state ID selected, independent of the input', () => {
    const original = state(['d', 'missing', 'a'])
    const routeState = {
      kind: 'edit-attendance',
      attendanceState: original,
      returnUrl: '/view?a=x',
    }
    const init = initializeAttendanceSelection(routeState)
    if (init.mode !== 'edit') throw new Error('expected edit mode')
    expect([...init.selectedIds]).toEqual(['d', 'missing', 'a'])
    expect(init.originalState).toEqual(original)
    expect(init.originalState).not.toBe(original)
    expect(init.returnUrl).toBe('/view?a=x')
    expect(init.sort).toBe('newest')
    original.liveIds.push('z')
    expect(init.originalState.liveIds).toEqual(['d', 'missing', 'a'])
  })

  it('does not invoke accessors on route state', () => {
    let called = false
    const routeState = {
      kind: 'edit-attendance',
      returnUrl: '/x',
      get attendanceState() {
        called = true
        return state(['a'])
      },
    }
    expect(initializeAttendanceSelection(routeState).mode).toBe('new')
    expect(called).toBe(false)
  })
})

describe('selection set operations', () => {
  it('adds and removes immutably and idempotently', () => {
    const empty: ReadonlySet<string> = new Set()
    const once = setAttendanceSelected(empty, 'a', true)
    const twice = setAttendanceSelected(once, 'a', true)
    expect(empty.size).toBe(0)
    expect([...once]).toEqual(['a'])
    expect([...twice]).toEqual(['a'])
    expect(twice).not.toBe(once)
    expect(getAttendanceSelectionCount(twice)).toBe(1)

    const removed = setAttendanceSelected(twice, 'a', false)
    expect(removed.size).toBe(0)
    expect(twice.has('a')).toBe(true)
    expect(setAttendanceSelected(removed, 'a', false).size).toBe(0)
  })

  it('keeps separate tour performances as separate selections', () => {
    let selected: ReadonlySet<string> = new Set()
    selected = setAttendanceSelected(selected, 'a', true)
    selected = setAttendanceSelected(selected, 'b', true)
    expect(getAttendanceSelectionCount(selected)).toBe(2)
    expect(selected.has('c')).toBe(false)
  })

  it('removes only unavailable selections', () => {
    const current = new Set(['a', 'gone', 'd', 'gone2'])
    const next = removeUnavailableSelections(current, getAvailableLiveIds(lives))
    expect([...next]).toEqual(['a', 'd'])
    expect(current.size).toBe(4)
  })
})

describe('canonical ordering', () => {
  it('orders by date descending, then Live ID ascending', () => {
    expect(orderAttendanceIds(new Set(['c', 'a', 'd', 'b']), lives)).toEqual(['d', 'a', 'b', 'c'])
  })

  it('appends unavailable IDs in their previous-state relative order', () => {
    const previous = state(['z-gone', 'c', 'a-gone', 'a'])
    const selected = new Set(['a', 'a-gone', 'd', 'z-gone'])
    expect(getUnavailableSelectionIds(selected, lives, previous)).toEqual(['z-gone', 'a-gone'])
    expect(orderAttendanceIds(selected, lives, previous)).toEqual(['d', 'a', 'z-gone', 'a-gone'])
  })

  it('places unparseable dates after valid dates in ID order', () => {
    const withInvalid = [...lives, live('y', 'not-a-date'), live('x', '')]
    expect(orderAttendanceIds(new Set(['y', 'x', 'c']), withInvalid)).toEqual(['c', 'x', 'y'])
  })

  it('compares by code point rather than UTF-16 code unit', () => {
    const astral = '\u{1F600}' // surrogate pair, code point > U+FFFF
    const bmpHigh = '\uFF5E'
    expect(compareCodePoints(bmpHigh, astral)).toBeLessThan(0)
    expect(compareCodePoints('a', 'ab')).toBeLessThan(0)
    expect(compareCodePoints('ab', 'ab')).toBe(0)
  })
})

describe('buildAttendanceRecordState', () => {
  it('rejects an empty selection', () => {
    expect(buildAttendanceRecordState(new Set(), lives)).toEqual({
      ok: false,
      code: 'empty_selection',
    })
  })

  it('builds a state with exactly schemaVersion and ordered unique liveIds', () => {
    const result = buildAttendanceRecordState(new Set(['c', 'b', 'a']), lives)
    expect(result).toEqual({ ok: true, state: { schemaVersion: 1, liveIds: ['a', 'b', 'c'] } })
    if (result.ok) expect(Object.keys(result.state)).toEqual(['schemaVersion', 'liveIds'])
  })

  it('keeps unavailable edit selections at the end', () => {
    const result = buildAttendanceRecordState(new Set(['gone', 'c']), lives, state(['gone', 'c']))
    expect(result).toEqual({ ok: true, state: { schemaVersion: 1, liveIds: ['c', 'gone'] } })
  })

  it('returns invalid_state when invariants are violated', () => {
    expect(buildAttendanceRecordState(new Set(['']), [])).toEqual({
      ok: false,
      code: 'invalid_state',
    })
  })
})
