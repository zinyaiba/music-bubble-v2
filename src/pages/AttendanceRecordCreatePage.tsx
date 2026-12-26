/**
 * AttendanceRecordCreatePage
 * 参戦したライブを公演単位で選択し、参戦記録を新規作成または編集する画面
 *
 * - 選択集合はlocalStorageにも下書きとして保持し、新規作成時はその内容から始める。
 *   検索条件・エラーはReact page stateだけに保持する。
 * - Router stateは `initializeAttendanceSelection` で厳格検証し、正しい
 *   `edit-attendance` 以外はNew Create State（全未選択）として扱う。
 * - submit時だけStateとCanonical URLを生成し、成功時のみquery付きViewへ遷移する。
 * - edit cancelは検証済みの元Stateから再生成した元Canonical URLへ戻る。
 *
 * Requirements: 1.3, 1.5, 2.1–2.11, 3.1–3.12, 4.1–4.10, 7.2–7.12,
 * 12.1–12.3, 12.6, 13.1, 13.3–13.5, 13.7, 13.9, 13.11–13.16, 13.31–13.35
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AttendanceLiveSelector } from '../components/attendance-records/AttendanceLiveSelector'
import { Header } from '../components/common/Header'
import { Navigation } from '../components/common/Navigation'
import { useAttendanceLives } from '../hooks/useAttendanceLives'
import { trackAttendanceAction } from '../services/attendanceRecords/attendanceAnalytics'
import {
  loadAttendanceDraft,
  saveAttendanceDraft,
} from '../services/attendanceRecords/attendanceDraftStorage'
import {
  ATTENDANCE_QR_ENABLED,
  MAX_ATTENDANCE_QR_SELECTIONS,
  MAX_ATTENDANCE_URL_LENGTH,
  type AttendanceBuildFailureCode,
  type AttendanceFilterState,
  type AttendanceRecordState,
  type AttendanceViewRouteState,
} from '../types/attendanceRecord'
import type { Live } from '../types'
import { DEFAULT_ATTENDANCE_FILTERS } from '../utils/attendanceLiveFilter'
import { getAttendanceOperationAnnouncement } from '../utils/attendanceOperationGate'
import {
  buildAttendanceRecordState,
  getAvailableLiveIds,
  getUnavailableSelectionIds,
  initializeAttendanceSelection,
  removeUnavailableSelections,
  setAttendanceSelected,
  setAttendanceSelectedMany,
} from '../utils/attendanceSelection'
import { normalizeAttendanceSelection, shortenAttendanceLiveIds } from '../utils/attendanceLiveRef'
import { ATTENDANCE_QUERY_KEY, buildCanonicalAttendanceUrl } from '../utils/attendanceShareUrl'
import './AttendanceRecordCreatePage.css'

/** basename相対のView route */
export const ATTENDANCE_VIEW_ROUTE = '/attendance-records/view' as const

/** 一覧へ戻る（New Create Stateの戻り先） */
const LIVE_LIST_ROUTE = '/lives' as const

const URL_LIMIT_TEXT = MAX_ATTENDANCE_URL_LENGTH.toLocaleString('en-US')

/** 作成できない理由（固定文言。選択内容やIDを含めない） */
function getBuildErrorMessage(code: AttendanceBuildFailureCode): string {
  switch (code) {
    case 'empty_selection':
      return '参戦記録を作成するには、ライブを1件以上選択してください。'
    case 'invalid_state':
      return '選択内容から参戦記録を作成できませんでした。選択内容を見直してから、もう一度作成してください。'
    case 'decoded_payload_too_large':
    case 'attendance_url_too_long':
      return `選択件数が多いため、参戦記録URLを作成できませんでした。URLの上限（${URL_LIMIT_TEXT}文字）に収まるよう、選択件数を減らしてから、もう一度作成してください。`
  }
}

/** 検証済みStateからbasename相対のView遷移先を生成する。生成できなければnull。 */
function buildViewTarget(
  state: AttendanceRecordState
):
  | { ok: true; pathname: string; search: string }
  | { ok: false; code: Exclude<AttendanceBuildFailureCode, 'empty_selection'> } {
  const result = buildCanonicalAttendanceUrl(
    state,
    window.location.origin,
    import.meta.env.BASE_URL
  )
  if (!result.ok) return { ok: false, code: result.code }
  const search = new URLSearchParams([[ATTENDANCE_QUERY_KEY, result.encodedState]]).toString()
  return { ok: true, pathname: ATTENDANCE_VIEW_ROUTE, search: `?${search}` }
}

export function AttendanceRecordCreatePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const generatedId = useId().replaceAll(':', '')
  const selectorIdPrefix = `attendance-create-${generatedId}`
  const selectionErrorId = `${selectorIdPrefix}-selection-error`

  // Router stateは初回だけ厳格検証する。以後のselectionはpage stateが所有する。
  const [init] = useState(() => initializeAttendanceSelection(location.state))
  const isEdit = init.mode === 'edit'
  const originalState = init.mode === 'edit' ? init.originalState : undefined

  // 新規作成では前回のチェック内容（下書き）から始める。編集ではURLの記録内容を使う。
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() =>
    init.mode === 'new' ? new Set(loadAttendanceDraft()) : new Set(init.selectedIds)
  )

  // 短縮キーを完全なライブIDへ置き換えただけの選択（利用者の操作ではないため下書き保存しない）
  const [normalizedSelection, setNormalizedSelection] = useState<Set<string> | null>(null)

  // チェック内容が変わるたびに下書きを保存する（初回表示時は保存しない）
  const isFirstSelectionRef = useRef(true)
  useEffect(() => {
    if (isFirstSelectionRef.current) {
      isFirstSelectionRef.current = false
      return
    }
    if (selectedIds === normalizedSelection) return
    saveAttendanceDraft(selectedIds)
  }, [selectedIds, normalizedSelection])
  const [filters, setFilters] = useState<AttendanceFilterState>(() => ({
    ...DEFAULT_ATTENDANCE_FILTERS,
    sort: init.sort,
  }))
  const [buildError, setBuildError] = useState<AttendanceBuildFailureCode | null>(null)
  const [statusOverride, setStatusOverride] = useState<string | null>(null)

  const livesResult = useAttendanceLives()
  const { status, lives, operationState, retry } = livesResult
  const isReady = status === 'ready'

  // 短縮キーで渡された選択（編集時のURL由来）を、ライブ読み込み後に完全なライブIDへ置き換える。
  // 描画中に更新して、置き換え前の状態（参照できない選択の表示など）を一瞬でも出さない。
  const [normalizedLives, setNormalizedLives] = useState<readonly Live[] | null>(null)
  if (isReady && normalizedLives !== lives) {
    setNormalizedLives(lives)
    const normalized = normalizeAttendanceSelection(selectedIds, lives)
    if (normalized !== selectedIds) {
      const next = new Set(normalized)
      setNormalizedSelection(next)
      setSelectedIds(next)
    }
  }

  const unavailableIds = useMemo(
    () => (isReady ? getUnavailableSelectionIds(selectedIds, lives, originalState) : []),
    [isReady, selectedIds, lives, originalState]
  )

  const announcement = getAttendanceOperationAnnouncement(operationState)
  const statusMessage =
    statusOverride ?? (announcement?.politeness === 'polite' ? announcement.message : '')

  const handleToggle = (liveId: string, checked: boolean) => {
    setSelectedIds((current) => setAttendanceSelected(current, liveId, checked))
    setBuildError(null)
    setStatusOverride(null)
  }

  const handleToggleMany = (liveIds: readonly string[], checked: boolean) => {
    setSelectedIds((current) => setAttendanceSelectedMany(current, liveIds, checked))
    setBuildError(null)
    setStatusOverride(`${liveIds.length}公演を${checked ? '選択' : '選択解除'}しました。`)
  }

  const handleClearAll = () => {
    const clearedCount = selectedIds.size
    setSelectedIds(new Set())
    setBuildError(null)
    setStatusOverride(`${clearedCount}件の選択をすべて解除しました。`)
  }

  const handleFiltersChange = (next: AttendanceFilterState) => {
    // 条件変更はselectionへ影響しない
    setFilters(next)
  }

  const handleRetry = () => {
    setStatusOverride(null)
    retry()
  }

  const handleRemoveUnavailable = () => {
    if (!isReady) return
    const removedCount = unavailableIds.length
    setSelectedIds((current) => removeUnavailableSelections(current, getAvailableLiveIds(lives)))
    setBuildError(null)
    setStatusOverride(`参照できない選択を${removedCount}件除外しました。`)
  }

  const handleCancelEdit = () => {
    if (!originalState) return
    // 編集中のselectionは渡さず保存もしない。元Stateから元Canonical URLを再生成して戻る。
    const target = buildViewTarget(originalState)
    trackAttendanceAction('cancel_edit', originalState.liveIds.length)
    if (target.ok) {
      navigate({ pathname: target.pathname, search: target.search })
    } else {
      navigate(-1)
    }
  }

  const handleHeaderBack = () => {
    if (isEdit) {
      handleCancelEdit()
      return
    }
    navigate(LIVE_LIST_ROUTE)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isReady) return
    setStatusOverride(null)

    const built = buildAttendanceRecordState(selectedIds, lives, originalState)
    if (!built.ok) {
      setBuildError(built.code)
      return
    }

    // URLを短くするため、曖昧にならない範囲でライブIDを先頭8文字以上の短縮キーにする
    const state: AttendanceRecordState = {
      schemaVersion: built.state.schemaVersion,
      liveIds: shortenAttendanceLiveIds(built.state.liveIds, lives),
    }
    const target = buildViewTarget(state)
    if (!target.ok) {
      // selectionは保持したまま件数削減を案内する
      setBuildError(target.code)
      return
    }

    setBuildError(null)
    trackAttendanceAction(isEdit ? 'update_record' : 'create_record', state.liveIds.length)
    const routeState: AttendanceViewRouteState = {
      kind: 'created-attendance',
      attendanceState: state,
    }
    navigate({ pathname: target.pathname, search: target.search }, { state: routeState })
  }

  const pageTitle = isEdit ? '参戦記録を編集' : '参戦記録を作成'
  const buildErrorMessage = buildError === null ? null : getBuildErrorMessage(buildError)

  return (
    <div className="attendance-create-page">
      <Header title={pageTitle} showBackButton onBack={handleHeaderBack} />

      <main className="attendance-create-page__main">
        <div className="attendance-create-page__content">
          {/* 永続live region（処理状態。読み上げ専用） */}
          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {statusMessage}
          </p>

          {status === 'error' && announcement && (
            <div className="attendance-create-page__load-error" role="alert">
              <p>{announcement.message}</p>
              <button
                type="button"
                className="attendance-create-page__button attendance-create-page__button--secondary"
                onClick={handleRetry}
              >
                {announcement.retryLabel ?? '再試行'}
              </button>
            </div>
          )}

          {isReady && unavailableIds.length > 0 && (
            <section className="attendance-create-page__unavailable" aria-label="参照できない選択">
              <p>
                現在のライブ情報から参照できない選択が{unavailableIds.length}
                件あります。除外しない場合は作成後の参戦記録にもそのまま残ります。
              </p>
              <button
                type="button"
                className="attendance-create-page__button attendance-create-page__button--secondary"
                onClick={handleRemoveUnavailable}
              >
                参照不能な選択を除外
              </button>
            </section>
          )}

          <form className="attendance-create-page__form" noValidate onSubmit={handleSubmit}>
            {status !== 'error' && (
              <section className="attendance-create-page__section" aria-busy={!isReady}>
                {isReady ? (
                  <AttendanceLiveSelector
                    lives={lives}
                    filters={filters}
                    selectedIds={selectedIds}
                    selectionErrorId={buildErrorMessage ? selectionErrorId : undefined}
                    idPrefix={selectorIdPrefix}
                    onFiltersChange={handleFiltersChange}
                    onToggle={handleToggle}
                    onToggleMany={handleToggleMany}
                    onClearAll={handleClearAll}
                  />
                ) : (
                  <p className="attendance-create-page__loading">ライブ情報を読み込み中です…</p>
                )}
              </section>
            )}

            {/* Attendance_Create_Action_Bar: 一覧の下・Navigationの上に常時表示 */}
            <div
              className="attendance-create-page__action-bar"
              role="group"
              aria-label="参戦記録の作成操作"
            >
              <div className="attendance-create-page__action-bar-inner">
                {buildErrorMessage && (
                  <p id={selectionErrorId} className="attendance-create-page__error" role="alert">
                    {buildErrorMessage}
                  </p>
                )}
                {ATTENDANCE_QR_ENABLED && selectedIds.size > MAX_ATTENDANCE_QR_SELECTIONS && (
                  <p className="attendance-create-page__note">
                    {MAX_ATTENDANCE_QR_SELECTIONS}
                    件を超えるとQRコードは作成できません。URLのコピーとXでの共有は利用できます。
                  </p>
                )}
                <div className="attendance-create-page__action-bar-row">
                  <p className="attendance-create-page__selected-count">
                    {selectedIds.size}件選択中
                  </p>
                  <div className="attendance-create-page__actions">
                    {isEdit && (
                      <button
                        type="button"
                        className="attendance-create-page__button attendance-create-page__button--secondary"
                        onClick={handleCancelEdit}
                      >
                        編集をキャンセル
                      </button>
                    )}
                    <button
                      type="submit"
                      className="attendance-create-page__button attendance-create-page__button--primary"
                      disabled={!isReady}
                    >
                      参戦記録を作成
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </form>
        </div>
      </main>

      <Navigation currentPath="/lives" onNavigate={(path) => navigate(path)} />
    </div>
  )
}

export default AttendanceRecordCreatePage
