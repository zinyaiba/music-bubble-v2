/**
 * 参戦記録作成ページのチェック内容（下書き）をlocalStorageに保持する。
 *
 * - 保存するのは選択中のLive IDだけ。URLや名前などは保存しない。
 * - 読み込んだ値は信頼せず検証し、不正な値や読み書きの失敗は「下書きなし」として扱う。
 * - Storageが使えない環境（プライベートブラウズ等）でも例外を外へ出さない。
 */
import { validateAttendanceLiveIds } from '../../utils/attendanceValidation'

export const ATTENDANCE_DRAFT_STORAGE_KEY = 'attendanceDraftSelection' as const
const DRAFT_VERSION = 1 as const

interface AttendanceDraftV1 {
  v: typeof DRAFT_VERSION
  liveIds: string[]
}

function getStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** 保存済みのチェック内容を返す。なければ空配列。 */
export function loadAttendanceDraft(): string[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(ATTENDANCE_DRAFT_STORAGE_KEY)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return []
    const draft = parsed as Partial<AttendanceDraftV1>
    if (draft.v !== DRAFT_VERSION) return []
    const validated = validateAttendanceLiveIds(draft.liveIds)
    return validated.ok ? validated.value : []
  } catch {
    return []
  }
}

/** チェック内容を保存する。空なら下書きを削除する。 */
export function saveAttendanceDraft(liveIds: Iterable<string>): void {
  const storage = getStorage()
  if (!storage) return
  try {
    const ids = [...liveIds]
    if (ids.length === 0) {
      storage.removeItem(ATTENDANCE_DRAFT_STORAGE_KEY)
      return
    }
    const draft: AttendanceDraftV1 = { v: DRAFT_VERSION, liveIds: ids }
    storage.setItem(ATTENDANCE_DRAFT_STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // 容量超過などで保存できなくても、画面上の選択はそのまま使える
  }
}
