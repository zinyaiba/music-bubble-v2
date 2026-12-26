/**
 * Live references used inside an attendance record state.
 *
 * A reference is either a complete Live ID or a short key: the first
 * `k` characters (k >= 8) of an ASCII alphanumeric Live ID such as a
 * Firestore auto ID. Short keys keep the share URL small enough for records
 * with many Lives.
 *
 * Resolution: an exact Live ID match wins. Otherwise a short key resolves to
 * the single Live whose ID starts with it. A key that matches no Live or more
 * than one Live stays unavailable.
 *
 * Pure module: no React, DOM, Storage, Firebase, or logging.
 */

import { MIN_SHORT_LIVE_REF_LENGTH, type Live } from '../types'

/** Characters allowed in a short key and in the compact wire format. */
export const SHORT_LIVE_REF_PATTERN = /^[A-Za-z0-9]+$/

/** Returns the Live for `ref`, `null` when a short key is ambiguous, `undefined` when none. */
type LiveRefLookup = (ref: string) => Live | null | undefined

function createLookup(lives: readonly Live[]): LiveRefLookup {
  const byId = new Map<string, Live>()
  for (const live of lives) {
    // First occurrence wins; the resolver reports duplicate repository IDs separately.
    if (!byId.has(live.id)) byId.set(live.id, live)
  }
  const prefixIndexes = new Map<number, Map<string, Live | null>>()

  const prefixIndex = (length: number): Map<string, Live | null> => {
    const cached = prefixIndexes.get(length)
    if (cached) return cached
    const index = new Map<string, Live | null>()
    for (const live of byId.values()) {
      if (live.id.length <= length) continue
      const prefix = live.id.slice(0, length)
      index.set(prefix, index.has(prefix) ? null : live)
    }
    prefixIndexes.set(length, index)
    return index
  }

  return (ref) => {
    const exact = byId.get(ref)
    if (exact !== undefined) return exact
    if (ref.length < MIN_SHORT_LIVE_REF_LENGTH || !SHORT_LIVE_REF_PATTERN.test(ref)) {
      return undefined
    }
    return prefixIndex(ref.length).get(ref)
  }
}

/** Builds a resolver from references to Lives. Unresolvable references return `undefined`. */
export function createAttendanceLiveRefResolver(
  lives: readonly Live[]
): (ref: string) => Live | undefined {
  const lookup = createLookup(lives)
  return (ref) => lookup(ref) ?? undefined
}

/**
 * Replaces each reference with its full Live ID when it resolves.
 * Unresolvable references are kept as-is. Returns `selected` itself when
 * nothing changes, so callers can skip a state update.
 */
export function normalizeAttendanceSelection(
  selected: ReadonlySet<string>,
  lives: readonly Live[]
): ReadonlySet<string> {
  const resolve = createAttendanceLiveRefResolver(lives)
  let changed = false
  const next = new Set<string>()
  for (const ref of selected) {
    const liveId = resolve(ref)?.id ?? ref
    if (liveId !== ref) changed = true
    next.add(liveId)
  }
  return changed || next.size !== selected.size ? next : selected
}

/**
 * Shortens references to a common key length `k` (minimum 8) when every key
 * stays unambiguous against `lives`:
 * - keys are unique among themselves;
 * - a resolvable reference's key resolves to the same Live;
 * - an unresolvable reference's key matches no Live at all.
 * Returns a copy of `liveIds` unchanged when any reference is not ASCII
 * alphanumeric or no such `k` exists. Order is preserved.
 */
export function shortenAttendanceLiveIds(
  liveIds: readonly string[],
  lives: readonly Live[]
): string[] {
  if (liveIds.length === 0 || !liveIds.every((id) => SHORT_LIVE_REF_PATTERN.test(id))) {
    return [...liveIds]
  }
  const lookup = createLookup(lives)
  const targets = liveIds.map((id) => lookup(id) ?? undefined)
  const minLength = liveIds.reduce((min, id) => Math.min(min, id.length), Infinity)

  for (let length = MIN_SHORT_LIVE_REF_LENGTH; length <= minLength; length += 1) {
    const keys = liveIds.map((id) => id.slice(0, length))
    if (new Set(keys).size !== keys.length) continue
    if (keys.every((key, index) => lookup(key) === targets[index])) return keys
  }
  return [...liveIds]
}
