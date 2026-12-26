/**
 * Resolution of attendance record state against the Live Repository.
 *
 * The resolver indexes repository Lives by ID, walks the state references
 * once in state order, and returns only Lives referenced by the state. A
 * reference is a full Live ID or a short key (see `attendanceLiveRef`);
 * entries always carry the full Live ID. References that the
 * repository cannot resolve are returned as unavailable IDs. A repository with
 * duplicate Live IDs is treated as an integrity failure instead of choosing
 * one of the duplicates. Failures carry fixed codes only and never include
 * Live IDs or other input values.
 */

import type { AttendanceEntry, AttendanceRecord, AttendanceRecordState, Live } from '../types'
import { createAttendanceLiveRefResolver } from './attendanceLiveRef'

export type AttendanceRepositoryIntegrityCode = 'duplicate_repository_live_id'

export type AttendanceResolveResult =
  | { ok: true; record: AttendanceRecord }
  | { ok: false; code: AttendanceRepositoryIntegrityCode }

/** Thrown by {@link resolveAttendanceRecord} when the repository is inconsistent. */
export class AttendanceRepositoryIntegrityError extends Error {
  readonly code: AttendanceRepositoryIntegrityCode

  constructor(code: AttendanceRepositoryIntegrityCode) {
    super('Attendance repository integrity check failed')
    this.name = 'AttendanceRepositoryIntegrityError'
    this.code = code
  }
}

/** Uses a non-empty `tourLocation`, otherwise falls back to `venueName`. */
export function getPerformanceLocation(live: Pick<Live, 'tourLocation' | 'venueName'>): string {
  return live.tourLocation || live.venueName
}

/** Indexes Lives by ID, or returns `null` when any ID appears more than once. */
function indexLivesById(lives: readonly Live[]): Map<string, Live> | null {
  const byId = new Map<string, Live>()
  for (const live of lives) {
    if (byId.has(live.id)) return null
    byId.set(live.id, live)
  }
  return byId
}

/**
 * Resolves state IDs into entries and unavailable IDs, preserving state order.
 * Lives outside the state are never returned.
 */
export function resolveAttendanceRecordResult(
  state: AttendanceRecordState,
  lives: readonly Live[]
): AttendanceResolveResult {
  if (indexLivesById(lives) === null) return { ok: false, code: 'duplicate_repository_live_id' }
  const resolve = createAttendanceLiveRefResolver(lives)

  const entries: AttendanceEntry[] = []
  const unavailableLiveIds: string[] = []
  const resolvedLiveIds = new Set<string>()
  for (const ref of state.liveIds) {
    const live = resolve(ref)
    if (live === undefined) {
      unavailableLiveIds.push(ref)
    } else if (!resolvedLiveIds.has(live.id)) {
      // A full ID and its short key in the same state point to one Live; list it once.
      resolvedLiveIds.add(live.id)
      entries.push({ liveId: live.id, live, performanceLocation: getPerformanceLocation(live) })
    }
  }

  return {
    ok: true,
    record: {
      state: { schemaVersion: state.schemaVersion, liveIds: [...state.liveIds] },
      entries,
      unavailableLiveIds,
    },
  }
}

/**
 * Throwing form of {@link resolveAttendanceRecordResult}. The page treats the
 * thrown {@link AttendanceRepositoryIntegrityError} as a Live load failure.
 */
export function resolveAttendanceRecord(
  state: AttendanceRecordState,
  lives: readonly Live[]
): AttendanceRecord {
  const result = resolveAttendanceRecordResult(state, lives)
  if (!result.ok) throw new AttendanceRepositoryIntegrityError(result.code)
  return result.record
}

/** Initial selection partition for the edit create state. */
export interface AttendanceEditPartition {
  /** Every state ID, including unavailable ones, so nothing is lost on submit. */
  selectedIds: Set<string>
  /** State ∩ repository, in state order. Shown as checked. */
  availableIds: string[]
  /** State − repository, in state order. Counted, kept selected, never linked. */
  unavailableIds: string[]
}

/**
 * Builds the edit initialization partition. Repository Lives outside the
 * state stay unselected. Removing `unavailableIds` from `selectedIds` leaves
 * exactly `availableIds`.
 */
export function partitionAttendanceEditSelection(
  state: AttendanceRecordState,
  lives: readonly Live[]
):
  | { ok: true; value: AttendanceEditPartition }
  | { ok: false; code: AttendanceRepositoryIntegrityCode } {
  const resolved = resolveAttendanceRecordResult(state, lives)
  if (!resolved.ok) return resolved
  const resolve = createAttendanceLiveRefResolver(lives)

  return {
    ok: true,
    value: {
      // State order, with short keys replaced by the full Live IDs they resolve to.
      selectedIds: new Set(state.liveIds.map((ref) => resolve(ref)?.id ?? ref)),
      availableIds: resolved.record.entries.map((entry) => entry.liveId),
      unavailableIds: [...resolved.record.unavailableLiveIds],
    },
  }
}
