import { describe, expect, it } from 'vitest'
import type { AttendanceRecordState, Live } from '../types'
import {
  AttendanceRepositoryIntegrityError,
  getPerformanceLocation,
  partitionAttendanceEditSelection,
  resolveAttendanceRecord,
  resolveAttendanceRecordResult,
} from './attendanceResolver'

const live = (id: string, extra: Partial<Live> = {}): Live => ({
  id,
  liveType: 'tour',
  title: `Tour ${id}`,
  venueName: `Venue ${id}`,
  dateTime: '2024-01-01T18:00:00+09:00',
  setlist: [],
  ...extra,
})

const state = (...liveIds: string[]): AttendanceRecordState => ({ schemaVersion: 1, liveIds })

describe('getPerformanceLocation', () => {
  it('prefers a non-empty tourLocation', () => {
    expect(getPerformanceLocation({ tourLocation: '大阪', venueName: 'Zepp' })).toBe('大阪')
  })

  it('falls back to venueName for missing or empty tourLocation', () => {
    expect(getPerformanceLocation({ venueName: 'Zepp' })).toBe('Zepp')
    expect(getPerformanceLocation({ tourLocation: '', venueName: 'Zepp' })).toBe('Zepp')
  })
})

describe('resolveAttendanceRecord', () => {
  it('resolves entries in state order and excludes lives outside the state', () => {
    const lives = [live('a', { tourLocation: '東京' }), live('b'), live('c')]
    const record = resolveAttendanceRecord(state('c', 'a'), lives)

    expect(record.entries.map((entry) => entry.liveId)).toEqual(['c', 'a'])
    expect(record.entries[0]).toEqual({ liveId: 'c', live: lives[2], performanceLocation: 'Venue c' })
    expect(record.entries[1].performanceLocation).toBe('東京')
    expect(record.unavailableLiveIds).toEqual([])
  })

  it('returns state IDs missing from the repository as unavailable IDs', () => {
    const record = resolveAttendanceRecord(state('x', 'a', 'y'), [live('a')])

    expect(record.entries.map((entry) => entry.liveId)).toEqual(['a'])
    expect(record.unavailableLiveIds).toEqual(['x', 'y'])
  })

  it('returns a state copy that is independent of the input', () => {
    const input = state('a')
    const record = resolveAttendanceRecord(input, [live('a')])
    input.liveIds.push('b')

    expect(record.state).toEqual({ schemaVersion: 1, liveIds: ['a'] })
  })

  it('treats duplicate repository IDs as an integrity failure', () => {
    const lives = [live('a'), live('a', { title: 'other' })]

    expect(resolveAttendanceRecordResult(state('a'), lives)).toEqual({
      ok: false,
      code: 'duplicate_repository_live_id',
    })
    expect(() => resolveAttendanceRecord(state('b'), lives)).toThrow(
      AttendanceRepositoryIntegrityError
    )
  })

  it('does not include Live IDs in the integrity error message', () => {
    try {
      resolveAttendanceRecord(state('secret'), [live('secret'), live('secret')])
      expect.unreachable()
    } catch (error) {
      expect((error as Error).message).not.toContain('secret')
    }
  })
})

describe('partitionAttendanceEditSelection', () => {
  it('selects all state IDs and splits them into intersection and difference', () => {
    const result = partitionAttendanceEditSelection(state('b', 'gone', 'a'), [
      live('a'),
      live('b'),
      live('outside'),
    ])

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect([...result.value.selectedIds]).toEqual(['b', 'gone', 'a'])
    expect(result.value.availableIds).toEqual(['b', 'a'])
    expect(result.value.unavailableIds).toEqual(['gone'])
    expect(result.value.selectedIds.has('outside')).toBe(false)
  })

  it('keeps every available selection after unavailable IDs are removed', () => {
    const result = partitionAttendanceEditSelection(state('gone', 'a'), [live('a')])
    if (!result.ok) throw new Error('expected ok')

    const remaining = new Set(result.value.selectedIds)
    for (const id of result.value.unavailableIds) remaining.delete(id)

    expect([...remaining]).toEqual(result.value.availableIds)
  })

  it('propagates repository integrity failures', () => {
    expect(partitionAttendanceEditSelection(state('a'), [live('a'), live('a')])).toEqual({
      ok: false,
      code: 'duplicate_repository_live_id',
    })
  })
})
