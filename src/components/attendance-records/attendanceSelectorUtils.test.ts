import { describe, expect, it } from 'vitest'
import {
  ATTENDANCE_SELECTOR_ID,
  formatAttendanceDate,
  getAttendanceSelectorIds,
} from './attendanceSelectorUtils'

describe('getAttendanceSelectorIds', () => {
  it('uses the default prefix for the fieldset and derives stable related IDs', () => {
    const ids = getAttendanceSelectorIds()
    expect(ids.fieldsetId).toBe(ATTENDANCE_SELECTOR_ID)
    expect(ids.listId).toBe(`${ATTENDANCE_SELECTOR_ID}-list`)
    expect(ids.countId).toBe(`${ATTENDANCE_SELECTOR_ID}-count`)
  })

  it('returns identical IDs for the same prefix and unique IDs within one prefix', () => {
    expect(getAttendanceSelectorIds('x')).toEqual(getAttendanceSelectorIds('x'))
    const values = Object.values(getAttendanceSelectorIds('x'))
    expect(new Set(values).size).toBe(values.length)
  })
})

describe('formatAttendanceDate', () => {
  it('formats a parseable date as YYYY/M/D', () => {
    expect(formatAttendanceDate('2024-03-05T18:00:00')).toBe('2024/3/5')
  })

  it('returns unparseable values unchanged', () => {
    expect(formatAttendanceDate('未定')).toBe('未定')
    expect(formatAttendanceDate('')).toBe('')
  })
})
