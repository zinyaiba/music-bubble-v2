import { beforeEach, describe, expect, it, vi } from 'vitest'

const trackEvent = vi.fn()
vi.mock('../analyticsService', () => ({
  trackEvent: (...args: unknown[]) => trackEvent(...args),
}))

import {
  ATTENDANCE_ANALYTICS_EVENT,
  createAttendanceAnalytics,
  projectAttendanceTelemetry,
  trackAttendanceAction,
  type AttendanceTelemetryAction,
  type AttendanceTelemetryAttributes,
} from './attendanceAnalytics'

describe('projectAttendanceTelemetry', () => {
  it('returns exactly action_type and selection_count', () => {
    const attributes = projectAttendanceTelemetry('create_record', 3)
    expect(attributes).toEqual({ action_type: 'create_record', selection_count: 3 })
    expect(Object.keys(attributes ?? {})).toEqual(['action_type', 'selection_count'])
  })

  it('rejects unknown actions and invalid counts', () => {
    expect(projectAttendanceTelemetry('live-1' as AttendanceTelemetryAction, 1)).toBeNull()
    expect(projectAttendanceTelemetry('copy_url', -1)).toBeNull()
    expect(projectAttendanceTelemetry('copy_url', 1.5)).toBeNull()
    expect(projectAttendanceTelemetry('copy_url', Number.NaN)).toBeNull()
    expect(projectAttendanceTelemetry('copy_url', '3' as unknown as number)).toBeNull()
  })
})

describe('createAttendanceAnalytics', () => {
  it('passes only the projected attributes to the sink', () => {
    const received: AttendanceTelemetryAttributes[] = []
    const analytics = createAttendanceAnalytics((a) => received.push(a))

    analytics.track('share_x', 12)
    analytics.track('not_an_action' as AttendanceTelemetryAction, 1)

    expect(received).toEqual([{ action_type: 'share_x', selection_count: 12 }])
  })

  it('swallows sink failures', () => {
    const analytics = createAttendanceAnalytics(() => {
      throw new Error('boom')
    })
    expect(() => analytics.track('copy_url', 1)).not.toThrow()
  })
})

describe('trackAttendanceAction', () => {
  beforeEach(() => {
    trackEvent.mockClear()
    window.history.replaceState(null, '', '/attendance-records/view?a=SECRET_STATE')
  })

  it('sends the event without the query string of the current URL', () => {
    trackAttendanceAction('save_qr_png', 2)

    expect(trackEvent).toHaveBeenCalledTimes(1)
    const [eventName, params] = trackEvent.mock.calls[0]
    expect(eventName).toBe(ATTENDANCE_ANALYTICS_EVENT)
    expect(params).toMatchObject({ action_type: 'save_qr_png', selection_count: 2 })
    expect(params.page_path).toBe('/attendance-records/view')
    expect(JSON.stringify(params)).not.toContain('SECRET_STATE')
  })
})
