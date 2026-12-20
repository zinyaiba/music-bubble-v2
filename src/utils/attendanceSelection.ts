/**
 * Attendance selection model for the create page.
 *
 * The selection is a set of Live IDs owned by the page. Every operation here
 * returns a new Set and never mutates its input. Search, filter, and sort
 * conditions are intentionally absent from every signature, so changing view
 * conditions cannot change selection membership or the built state.
 *
 * Pure module: no React, DOM, Storage, Firebase, or logging.
 */

import {
  ATTENDANCE_SCHEMA_VERSION,
  MAX_ATTENDANCE_URL_LENGTH,
  type AttendanceRecordState,
  type AttendanceSortOrder,
  type Live,
} from '../types'
import { validateAttendanceRecordState } from './attendanceValidation'

// ============================================
// Initialization
// ============================================

export type AttendanceSelectionInit =
  | {
      mode: 'new'
      selectedIds: Set<string>
      sort: AttendanceSortOrder
    }
  | {
      mode: 'edit'
      selectedIds: Set<string>
      sort: AttendanceSortOrder
      originalState: AttendanceRecordState
      returnUrl: string
    }

/** Initial sort of the create page list (Requirement 2.8). */
export const INITIAL_ATTENDANCE_SORT: AttendanceSortOrder = 'newest'

function isPlainObject(value: unknown): value is object {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/** Reads an own data property without invoking accessors. */
function readOwnData(target: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  return descriptor !== undefined && 'value' in descriptor ? descriptor.value : undefined
}

function newCreateState(): AttendanceSelectionInit {
  return { mode: 'new', selectedIds: new Set<string>(), sort: INITIAL_ATTENDANCE_SORT }
}

/**
 * Initializes the create page selection from untrusted router state.
 *
 * Only `{ kind: 'edit-attendance', attendanceState, returnUrl }` with a strictly
 * valid state and a non-empty `returnUrl` of at most 6,000 characters starts
 * Edit Create State. Anything else (missing, malformed, other kinds) yields
 * New Create State with an empty selection. The returned state and Set are
 * fresh copies independent of the router state object.
 */
export function initializeAttendanceSelection(routeState: unknown): AttendanceSelectionInit {
  if (!isPlainObject(routeState)) return newCreateState()
  if (readOwnData(routeState, 'kind') !== 'edit-attendance') return newCreateState()

  const validation = validateAttendanceRecordState(readOwnData(routeState, 'attendanceState'))
  if (!validation.ok) return newCreateState()

  const returnUrl = readOwnData(routeState, 'returnUrl')
  if (
    typeof returnUrl !== 'string' ||
    returnUrl.length === 0 ||
    returnUrl.length > MAX_ATTENDANCE_URL_LENGTH
  ) {
    return newCreateState()
  }

  const originalState = validation.value
  return {
    mode: 'edit',
    selectedIds: new Set(originalState.liveIds),
    sort: INITIAL_ATTENDANCE_SORT,
    originalState,
    returnUrl,
  }
}

// ============================================
// Immutable set operations
// ============================================

/**
 * Returns a new Set where `liveId` is present when `checked` and absent
 * otherwise. Repeating the same call is idempotent.
 */
export function setAttendanceSelected(
  current: ReadonlySet<string>,
  liveId: string,
  checked: boolean
): Set<string> {
  const next = new Set(current)
  if (checked) next.add(liveId)
  else next.delete(liveId)
  return next
}

/**
 * Returns a new Set where every ID in `liveIds` is present when `checked` and
 * absent otherwise. Other selections are kept as-is.
 */
export function setAttendanceSelectedMany(
  current: ReadonlySet<string>,
  liveIds: readonly string[],
  checked: boolean
): Set<string> {
  const next = new Set(current)
  for (const liveId of liveIds) {
    if (checked) next.add(liveId)
    else next.delete(liveId)
  }
  return next
}

/** Returns a new Set containing only selected IDs that are available. */
export function removeUnavailableSelections(
  current: ReadonlySet<string>,
  availableIds: ReadonlySet<string>
): Set<string> {
  const next = new Set<string>()
  for (const liveId of current) {
    if (availableIds.has(liveId)) next.add(liveId)
  }
  return next
}

/** Number of selected Live IDs (Requirement 3.4). */
export function getAttendanceSelectionCount(selectedIds: ReadonlySet<string>): number {
  return selectedIds.size
}

/** IDs of the repository Live collection. */
export function getAvailableLiveIds(lives: readonly Live[]): Set<string> {
  return new Set(lives.map((live) => live.id))
}

// ============================================
// Canonical ordering
// ============================================

/** Compares strings by Unicode code point (not UTF-16 code unit). */
export function compareCodePoints(a: string, b: string): number {
  const left = a[Symbol.iterator]()
  const right = b[Symbol.iterator]()
  for (;;) {
    const l = left.next()
    const r = right.next()
    if (l.done) return r.done ? 0 : -1
    if (r.done) return 1
    const lc = l.value.codePointAt(0) ?? 0
    const rc = r.value.codePointAt(0) ?? 0
    if (lc !== rc) return lc < rc ? -1 : 1
  }
}

function buildTimeIndex(lives: readonly Live[]): Map<string, number> {
  const index = new Map<string, number>()
  for (const live of lives) {
    // First occurrence wins; the resolver treats duplicate repository IDs as an error.
    if (!index.has(live.id)) index.set(live.id, Date.parse(live.dateTime))
  }
  return index
}

/**
 * Selected IDs that cannot be resolved from `lives`.
 * IDs present in `previousState` keep their relative order there; any others
 * follow in ascending code-point order.
 */
export function getUnavailableSelectionIds(
  selectedIds: ReadonlySet<string>,
  lives: readonly Live[],
  previousState?: AttendanceRecordState
): string[] {
  const available = getAvailableLiveIds(lives)
  const result: string[] = []
  const placed = new Set<string>()
  for (const liveId of previousState?.liveIds ?? []) {
    if (selectedIds.has(liveId) && !available.has(liveId) && !placed.has(liveId)) {
      result.push(liveId)
      placed.add(liveId)
    }
  }
  const rest = [...selectedIds]
    .filter((liveId) => !available.has(liveId) && !placed.has(liveId))
    .sort(compareCodePoints)
  return result.concat(rest)
}

/**
 * Canonical record order of the selected IDs:
 * 1. resolvable IDs with a parseable date, newest first, ties by Live ID ascending;
 * 2. resolvable IDs with an unparseable date, Live ID ascending;
 * 3. unavailable IDs, in their relative order within `previousState`.
 */
export function orderAttendanceIds(
  selectedIds: ReadonlySet<string>,
  lives: readonly Live[],
  previousState?: AttendanceRecordState
): string[] {
  const times = buildTimeIndex(lives)
  const resolvable = [...selectedIds].filter((liveId) => times.has(liveId))
  resolvable.sort((a, b) => {
    const ta = times.get(a) as number
    const tb = times.get(b) as number
    const aValid = !Number.isNaN(ta)
    const bValid = !Number.isNaN(tb)
    if (aValid !== bValid) return aValid ? -1 : 1
    if (aValid && ta !== tb) return tb - ta
    return compareCodePoints(a, b)
  })
  return resolvable.concat(getUnavailableSelectionIds(selectedIds, lives, previousState))
}

// ============================================
// State construction
// ============================================

export type AttendanceStateBuildFailureCode = 'empty_selection' | 'invalid_state'

export type AttendanceStateBuildResult =
  | { ok: true; state: AttendanceRecordState }
  | { ok: false; code: AttendanceStateBuildFailureCode }

/**
 * Builds a Valid Attendance Record State from the selection.
 * Returns `empty_selection` for an empty set (Requirement 4.2/4.3) and
 * `invalid_state` when the ordered IDs violate state invariants (for example
 * more than 100 IDs or an invalid ID length). The result contains exactly
 * `schemaVersion` and `liveIds`.
 */
export function buildAttendanceRecordState(
  selectedIds: ReadonlySet<string>,
  lives: readonly Live[],
  previousState?: AttendanceRecordState
): AttendanceStateBuildResult {
  if (selectedIds.size === 0) return { ok: false, code: 'empty_selection' }
  const validation = validateAttendanceRecordState({
    schemaVersion: ATTENDANCE_SCHEMA_VERSION,
    liveIds: orderAttendanceIds(selectedIds, lives, previousState),
  })
  if (!validation.ok) return { ok: false, code: 'invalid_state' }
  return { ok: true, state: validation.value }
}
