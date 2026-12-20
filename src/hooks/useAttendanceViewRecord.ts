/**
 * View page input resolution plus Live loading.
 *
 * The href is resolved strictly before anything else. Only a valid resolution
 * enables `useAttendanceLives`, so an invalid record never starts a Live fetch.
 * Retrying keeps the resolved state and Canonical URL because they are derived
 * from the href alone.
 *
 * Requirements: 6.1, 6.3, 6.4, 6.12, 6.13, 6.14, 6.16, 13.11, 13.12
 */
import { useMemo } from 'react'
import type { Live } from '../types'
import type {
  AttendanceOperationState,
  AttendanceViewLoadState,
  AttendanceViewResolution,
} from '../types/attendanceRecord'
import {
  deriveAttendanceViewLoadState,
  resolveAttendanceView,
} from '../utils/attendanceViewResolution'
import { useAttendanceLives } from './useAttendanceLives'

export interface UseAttendanceViewRecordResult {
  resolution: AttendanceViewResolution
  /** `null` for an invalid resolution. */
  loadState: AttendanceViewLoadState | null
  /** `load-lives` operation state for the page live region. */
  operationState: AttendanceOperationState
  /** 登録されている全ライブ（読み込み前は空）。集計の全履歴比較に使う。 */
  allLives: readonly Live[]
  retry: () => void
}

export function useAttendanceViewRecord(
  href: string,
  origin: string = window.location.origin,
  baseUrl: string = import.meta.env.BASE_URL
): UseAttendanceViewRecordResult {
  const resolution = useMemo(
    () => resolveAttendanceView(href, origin, baseUrl),
    [href, origin, baseUrl]
  )
  const { status, lives, operationState, retry } = useAttendanceLives({
    enabled: resolution.kind === 'valid',
  })
  const loadState = useMemo(
    () => deriveAttendanceViewLoadState(resolution, status, lives),
    [resolution, status, lives]
  )

  return { resolution, loadState, operationState, allLives: lives, retry }
}
