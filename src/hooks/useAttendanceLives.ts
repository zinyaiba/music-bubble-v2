/**
 * Live loading for the attendance record pages.
 *
 * Create and View share one `load()` entry point for the initial fetch and the
 * explicit retry. Each load gets a new request generation so an older response
 * never overwrites a newer state, and nothing is reported after dispose
 * (unmount). The hook does not own or touch the attendance selection or the
 * decoded record state, so a retry cannot clear them.
 *
 * Failures are converted to the fixed `live_load_failed` code. Raw exceptions
 * and attendance content are never forwarded to `errorService` or any logger.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { liveService } from '../services/liveService'
import type { Live } from '../types'
import type {
  AttendanceLiveLoadErrorCode,
  AttendanceOperationState,
} from '../types/attendanceRecord'
import {
  ATTENDANCE_OPERATION_IDLE,
  startAttendanceOperation,
  succeedAttendanceOperation,
} from '../utils/attendanceOperationGate'

export type AttendanceLivesStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface AttendanceLivesSnapshot {
  status: AttendanceLivesStatus
  /** Lives of the latest successful load; empty until one succeeds or after a failure. */
  lives: readonly Live[]
  errorCode: AttendanceLiveLoadErrorCode | null
  /** `load-lives` operation state for live announcements. */
  operationState: AttendanceOperationState
}

export type AttendanceLivesLoader = () => Promise<readonly Live[]>

export interface AttendanceLivesController {
  /** Starts a new request generation. Ignored after dispose. */
  load(): void
  /** Stops reporting; pending responses are discarded. */
  dispose(): void
}

const LIVE_LOAD_FAILED: AttendanceLiveLoadErrorCode = 'live_load_failed'

const EMPTY_LIVES: readonly Live[] = Object.freeze([])

export const ATTENDANCE_LIVES_IDLE: AttendanceLivesSnapshot = Object.freeze({
  status: 'idle',
  lives: EMPTY_LIVES,
  errorCode: null,
  operationState: ATTENDANCE_OPERATION_IDLE,
})

function loadingSnapshot(lives: readonly Live[]): AttendanceLivesSnapshot {
  return {
    status: 'loading',
    lives,
    errorCode: null,
    operationState: startAttendanceOperation('load-lives'),
  }
}

function readySnapshot(lives: readonly Live[]): AttendanceLivesSnapshot {
  return {
    status: 'ready',
    lives,
    errorCode: null,
    operationState: succeedAttendanceOperation('load-lives'),
  }
}

const ERROR_SNAPSHOT: AttendanceLivesSnapshot = Object.freeze({
  status: 'error',
  lives: EMPTY_LIVES,
  errorCode: LIVE_LOAD_FAILED,
  operationState: Object.freeze({
    status: 'error',
    operation: 'load-lives',
    code: LIVE_LOAD_FAILED,
  }) as AttendanceOperationState,
})

/**
 * Accepts only an array of Lives with string IDs and no duplicate IDs.
 * Duplicate repository IDs would make detail links ambiguous, so they are
 * treated as a load failure.
 */
function acceptRepositoryLives(value: unknown): readonly Live[] | null {
  if (!Array.isArray(value)) return null

  const seen = new Set<string>()
  for (const live of value as unknown[]) {
    if (typeof live !== 'object' || live === null) return null
    const id = (live as { id?: unknown }).id
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) return null
    seen.add(id)
  }

  return Object.freeze([...(value as Live[])])
}

/**
 * Framework-independent controller. `onChange` receives snapshots only for the
 * latest generation and never after `dispose()`.
 */
export function createAttendanceLivesController(
  loader: AttendanceLivesLoader,
  onChange: (snapshot: AttendanceLivesSnapshot) => void
): AttendanceLivesController {
  let generation = 0
  let disposed = false
  let lastLives: readonly Live[] = EMPTY_LIVES

  const isCurrent = (requestGeneration: number) => !disposed && requestGeneration === generation

  return {
    load(): void {
      if (disposed) return

      generation += 1
      const requestGeneration = generation
      onChange(loadingSnapshot(lastLives))

      let request: Promise<unknown>
      try {
        request = Promise.resolve(loader())
      } catch {
        request = Promise.reject(new Error(LIVE_LOAD_FAILED))
      }

      request.then(
        (value) => {
          if (!isCurrent(requestGeneration)) return
          const lives = acceptRepositoryLives(value)
          if (lives === null) {
            lastLives = EMPTY_LIVES
            onChange(ERROR_SNAPSHOT)
            return
          }
          lastLives = lives
          onChange(readySnapshot(lives))
        },
        () => {
          // The raw rejection reason is intentionally discarded.
          if (!isCurrent(requestGeneration)) return
          lastLives = EMPTY_LIVES
          onChange(ERROR_SNAPSHOT)
        }
      )
    },

    dispose(): void {
      disposed = true
      generation += 1
    },
  }
}

export interface UseAttendanceLivesOptions {
  /**
   * When false, no request is started and the result stays idle. The View page
   * passes false for an invalid record so Lives are never fetched.
   */
  enabled?: boolean
}

export interface UseAttendanceLivesResult extends AttendanceLivesSnapshot {
  /** Re-fetches all Lives through the same load path as the initial fetch. */
  retry: () => void
}

const defaultLoader: AttendanceLivesLoader = () => liveService.getAllLives()

/** Fetches all Lives via `liveService.getAllLives()` for attendance pages. */
export function useAttendanceLives(
  options: UseAttendanceLivesOptions = {}
): UseAttendanceLivesResult {
  const enabled = options.enabled ?? true
  const [snapshot, setSnapshot] = useState<AttendanceLivesSnapshot>(() =>
    enabled ? loadingSnapshot(EMPTY_LIVES) : ATTENDANCE_LIVES_IDLE
  )
  const controllerRef = useRef<AttendanceLivesController | null>(null)

  useEffect(() => {
    if (!enabled) return undefined

    const controller = createAttendanceLivesController(defaultLoader, setSnapshot)
    controllerRef.current = controller
    controller.load()

    return () => {
      controller.dispose()
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }, [enabled])

  const retry = useCallback(() => {
    controllerRef.current?.load()
  }, [])

  if (!enabled) return { ...ATTENDANCE_LIVES_IDLE, retry }
  return { ...snapshot, retry }
}
