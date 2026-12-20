/**
 * AttendanceRecordViewPage
 * 参戦記録URLだけから参戦記録を復元し、参戦したライブ、URL保存、編集、新規作成を提供する画面
 *
 * - 現在のhref（basename + Router location）だけを権威入力として厳格解析する。
 *   Router stateやSite Storageへはfallbackしない。
 * - Invalid viewでは理由とNew Create操作だけを表示し、Entry、URL、QR、編集、Xを
 *   renderしない。Live取得も開始しない。
 * - Canonical URLを生成できない場合もStateを保持し、失敗理由と編集操作を残す。
 *   URL保存・QR・X共有は開始しない。
 * - Live取得失敗時はState/URLを保持したまま再試行を表示する。
 * - 処理状態は永続する1つの`aria-live="polite"`領域へ通知し、エラーは
 *   `role="alert"`で通知する。通常処理ではfocusを移動しない。
 *
 * - QRはCanonical URLを生成できた場合だけ描画し、表示成功後だけ
 *   「QRコード画像を保存」を表示する。保存は専用gateで同時実行を1件に制限し、
 *   `idle → generating → downloading → success/error`で管理する。
 *   QR表示の生成中/失敗はAttendanceQrCode自身のstatus/alertが通知し、
 *   ページのlive regionはPNG保存とURLコピーだけを通知する（二重読み上げ防止）。
 *
 * - 「Xで共有」はCanonical URLを生成できた場合だけ表示する。毎回「画像は手動で添付」を伝える
 *   dialogを挟み、popup blockを避けるためdialogのclick handler内で同期的にIntentを開く。起動中/失敗/再試行は専用gateと
 *   operation stateで管理する。
 * - 分析には操作種別と選択件数だけを渡す。URL/ID/encoded state/QR/raw errorはconsole、
 *   analytics、errorServiceへ渡さない。Storage/Firebase/backendへは書き込まない。
 *
 * Requirements: 6.4–6.18, 7.1, 8.1–8.7, 9.1–9.9, 10.1–10.12, 11.1–11.9, 12.1–12.13,
 * 13.2, 13.6, 13.8, 13.10–13.15, 13.18
 */

import { useCallback, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AttendanceInvalidRecord } from '../components/attendance-records/AttendanceInvalidRecord'
import { AttendanceQrCode } from '../components/attendance-records/AttendanceQrCode'
import { AttendanceQrDialog } from '../components/attendance-records/AttendanceQrDialog'
import { AttendanceRecordEntries } from '../components/attendance-records/AttendanceRecordEntries'
import { AttendanceStatsSummary } from '../components/attendance-records/AttendanceStatsSummary'
import { AttendanceXShareDialog } from '../components/attendance-records/AttendanceXShareDialog'
import { Header } from '../components/common/Header'
import { Navigation } from '../components/common/Navigation'
import { useAttendanceSongs } from '../hooks/useAttendanceSongs'
import { useAttendanceViewRecord } from '../hooks/useAttendanceViewRecord'
import { trackAttendanceAction } from '../services/attendanceRecords/attendanceAnalytics'
import { copyAttendanceUrl } from '../services/attendanceRecords/clipboardService'
import {
  AttendanceQrPngError,
  downloadAttendanceQrPng,
  generateAttendanceQrPng,
} from '../services/attendanceRecords/qrPngService'
import { ATTENDANCE_QR_LABEL_MAX_LENGTH } from '../services/attendanceRecords/qrCodeService'
import { shareOrDownloadAttendanceImages } from '../services/attendanceRecords/imageShareService'
import {
  createAttendanceLiveListImageFile,
  createAttendanceStatsImageFile,
} from '../services/attendanceRecords/statsImageService'
import { openAttendanceXShare } from '../services/attendanceRecords/xShareService'
import {
  ATTENDANCE_QR_ENABLED,
  MAX_ATTENDANCE_QR_SELECTIONS,
  type AttendanceCreateRouteState,
  type AttendanceOperationErrorCode,
  type AttendanceOperationState,
  type AttendanceRecordState,
  type AttendanceUrlFailureCode,
  type QrDisplayState,
} from '../types/attendanceRecord'
import {
  ATTENDANCE_OPERATION_IDLE,
  AttendanceOperationError,
  createAttendanceOperationGate,
  getAttendanceOperationAnnouncement,
  projectAttendanceOperationError,
  runAttendanceOperation,
} from '../utils/attendanceOperationGate'
import { buildAttendanceStats } from '../utils/attendanceStats'
import { ATTENDANCE_NEW_CREATE_ROUTE } from '../utils/attendanceViewResolution'
import './AttendanceRecordViewPage.css'

const LIVE_LIST_ROUTE = '/lives' as const

/** Router locationとBASE_URLから現在のfull hrefを組み立てる。 */
function buildCurrentAttendanceHref(
  origin: string,
  baseUrl: string,
  location: { pathname: string; search: string; hash: string }
): string {
  const base = baseUrl.replace(/\/+$/, '')
  return `${origin}${base}${location.pathname}${location.search}${location.hash}`
}

/** URL生成不能理由（固定文言。URLやIDを含めない） */
function getUrlErrorMessage(code: AttendanceUrlFailureCode | 'invalid_state'): string {
  switch (code) {
    case 'attendance_url_too_long':
    case 'decoded_payload_too_large':
      return '参戦記録のデータが大きすぎるため、共有用のURLを作成できません。編集してライブの選択件数を減らしてください。'
    case 'invalid_state':
      return '参戦記録から共有用のURLを作成できません。編集して選択内容を見直してください。'
  }
}

function copyState(state: AttendanceRecordState): AttendanceRecordState {
  return { schemaVersion: state.schemaVersion, liveIds: [...state.liveIds] }
}

/** QRコード画像保存の状態（`idle → generating → downloading → success/error`） */
type QrPngSaveState =
  | { status: 'idle' }
  | { status: 'generating' }
  | { status: 'downloading' }
  | { status: 'success' }
  | { status: 'error'; code: AttendanceOperationErrorCode }

const QR_PNG_SAVE_IDLE: QrPngSaveState = { status: 'idle' }
const QR_DISPLAY_GENERATING: QrDisplayState = { kind: 'generating' }

function toSaveOperationState(state: QrPngSaveState): AttendanceOperationState {
  switch (state.status) {
    case 'idle':
      return ATTENDANCE_OPERATION_IDLE
    case 'generating':
    case 'downloading':
      return { status: 'running', operation: 'save-qr-png' }
    case 'success':
      return { status: 'success', operation: 'save-qr-png' }
    case 'error':
      return { status: 'error', operation: 'save-qr-png', code: state.code }
  }
}

/** PNG境界の固定codeだけを保存操作の公開codeへ写す（raw例外は捨てる）。 */
function projectQrPngError(error: unknown): AttendanceOperationErrorCode {
  return projectAttendanceOperationError(
    'save-qr-png',
    error instanceof AttendanceQrPngError ? new AttendanceOperationError(error.code) : error
  )
}

export function AttendanceRecordViewPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const generatedId = useId().replaceAll(':', '')
  const urlFieldId = `attendance-view-${generatedId}-url`
  const qrNameFieldId = `attendance-view-${generatedId}-qr-name`
  const qrLimitNoteId = `attendance-view-${generatedId}-qr-limit`

  const href = buildCurrentAttendanceHref(
    window.location.origin,
    import.meta.env.BASE_URL,
    location
  )
  const { resolution, loadState, operationState, allLives, retry } = useAttendanceViewRecord(href)

  // まとめ（曲ランキング・レア曲・地域）の集計。持ち曲判定のため楽曲一覧を読み込む。
  const { state: songsState, retry: retrySongs } = useAttendanceSongs(resolution.kind === 'valid')
  const loadedRecord = loadState?.kind === 'loaded' ? loadState.record : null
  const allSongs = songsState.status === 'ready' ? songsState.songs : null
  const stats = useMemo(
    () =>
      loadedRecord
        ? buildAttendanceStats(
            loadedRecord.entries.map((entry) => entry.live),
            allSongs ?? [],
            allLives
          )
        : null,
    [loadedRecord, allSongs, allLives]
  )

  // まとめ画像の保存（同時に1件だけ）
  const summarySavingRef = useRef(false)
  const [summarySaveState, setSummarySaveState] = useState<'idle' | 'saving' | 'error'>('idle')
  const canSaveSummary =
    stats !== null && allSongs !== null && (loadedRecord?.entries.length ?? 0) > 0
  const handleSaveSummary = () => {
    if (summarySavingRef.current || !canSaveSummary || !stats || !loadedRecord) return
    summarySavingRef.current = true
    setSummarySaveState('saving')
    // セトリ予想ビンゴの「画像で保存する」と同じ方式:
    // まとめ画像とライブ一覧の画像の2枚を作り、共有メニューで渡す（使えない端末はダウンロード）
    const lives = loadedRecord.entries.map((entry) => entry.live)
    Promise.all([
      createAttendanceStatsImageFile({ stats, liveCount: loadedRecord.entries.length }),
      createAttendanceLiveListImageFile({ lives }),
    ])
      .then((files) => shareOrDownloadAttendanceImages(files))
      .then(
        (result) => {
          summarySavingRef.current = false
          setSummarySaveState('idle')
          if (result.kind !== 'cancelled') {
            trackAttendanceAction('save_summary_png', loadedRecord.state.liveIds.length)
          }
        },
        () => {
          summarySavingRef.current = false
          setSummarySaveState('error')
        }
      )
  }

  const gateRef = useRef(createAttendanceOperationGate())
  const [actionState, setActionState] =
    useState<AttendanceOperationState>(ATTENDANCE_OPERATION_IDLE)

  // PNG保存はURLコピーと独立したgateを使う。保存中・保存失敗中もURLコピーを利用可能に保つ。
  const qrPngGateRef = useRef(createAttendanceOperationGate())
  const [qrDisplayState, setQrDisplayState] = useState<QrDisplayState>(QR_DISPLAY_GENERATING)
  const [qrPngSaveState, setQrPngSaveState] = useState<QrPngSaveState>(QR_PNG_SAVE_IDLE)
  const [latestAction, setLatestAction] = useState<'copy-url' | 'save-qr-png' | 'open-x' | null>(
    null
  )
  const handleQrStateChange = useCallback((next: QrDisplayState) => setQrDisplayState(next), [])
  const [qrDialogOpen, setQrDialogOpen] = useState(false)
  const [xDialogOpen, setXDialogOpen] = useState(false)
  const xShareButtonRef = useRef<HTMLButtonElement>(null)
  const [qrName, setQrName] = useState('')
  const qrButtonRef = useRef<HTMLButtonElement>(null)
  const handleOpenQrDialog = () => {
    // QRはdialogを開くたびに描画し直すため、表示状態を生成中から始める
    setQrDisplayState(QR_DISPLAY_GENERATING)
    setQrDialogOpen(true)
  }
  const handleCloseQrDialog = useCallback(() => setQrDialogOpen(false), [])

  // X共有もURLコピー・PNG保存と独立したgate/stateを使う。
  const xGateRef = useRef(createAttendanceOperationGate())
  const [xShareState, setXShareState] =
    useState<AttendanceOperationState>(ATTENDANCE_OPERATION_IDLE)

  // 永続live regionには最後に開始した操作の処理状態を出す。エラーはrole="alert"側で通知する。
  // QR表示の生成中/失敗はAttendanceQrCodeのstatus/alertが通知するため、ここでは扱わない。
  const loadAnnouncement = getAttendanceOperationAnnouncement(operationState)
  const actionAnnouncement = getAttendanceOperationAnnouncement(actionState)
  const qrPngAnnouncement = getAttendanceOperationAnnouncement(toSaveOperationState(qrPngSaveState))
  const xShareAnnouncement = getAttendanceOperationAnnouncement(xShareState)
  const preferredActionAnnouncement =
    latestAction === 'save-qr-png'
      ? qrPngAnnouncement
      : latestAction === 'open-x'
        ? xShareAnnouncement
        : actionAnnouncement
  const politeAnnouncement =
    preferredActionAnnouncement?.politeness === 'polite'
      ? preferredActionAnnouncement
      : loadAnnouncement?.politeness === 'polite'
        ? loadAnnouncement
        : null
  const statusMessage = resolution.kind === 'valid' ? (politeAnnouncement?.message ?? '') : ''

  // 左上の戻るボタン: 表示中の記録があれば、その内容で編集ページへ戻る。
  // 無効なURLなど編集できる記録がない場合はライブ一覧へ戻る。
  const handleBack = () => {
    if (resolution.kind !== 'valid') {
      navigate(LIVE_LIST_ROUTE)
      return
    }
    const routeState: AttendanceCreateRouteState = {
      kind: 'edit-attendance',
      attendanceState: copyState(resolution.state),
      returnUrl: resolution.canonicalUrl ?? href,
    }
    navigate(ATTENDANCE_NEW_CREATE_ROUTE, { state: routeState })
  }

  const renderShell = (content: ReactNode) => (
    <div className="attendance-view-page">
      <Header title="参戦記録" showBackButton onBack={handleBack} />
      <main className="attendance-view-page__main">
        <div className="attendance-view-page__content">
          {/* 処理状態は読み上げ専用（画面には表示しない） */}
          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {statusMessage}
          </p>
          {content}
        </div>
      </main>
      <Navigation currentPath="/lives" onNavigate={(path) => navigate(path)} />
    </div>
  )

  if (resolution.kind === 'invalid') {
    return renderShell(
      <section className="attendance-view-page__section">
        <AttendanceInvalidRecord code={resolution.code} />
      </section>
    )
  }

  const { state, canonicalUrl, urlErrorCode } = resolution
  const selectionCount = state.liveIds.length

  const handleCopy = () => {
    if (canonicalUrl === null) return
    void runAttendanceOperation(
      gateRef.current,
      'copy-url',
      async () => {
        const result = await copyAttendanceUrl(canonicalUrl)
        if (!result.ok) throw new AttendanceOperationError(result.code)
      },
      (next) => {
        if (next.status === 'running') setLatestAction('copy-url')
        setActionState(next)
      }
    )?.then((result) => {
      if (result.ok) trackAttendanceAction('copy_url', selectionCount)
    })
  }

  const qrReady = qrDisplayState.kind === 'ready'
  // QRコードの容量に収まらないため、上限を超える記録ではQRを作らない
  const qrUnavailable = selectionCount > MAX_ATTENDANCE_QR_SELECTIONS

  const handleSaveQrPng = () => {
    if (canonicalUrl === null || !qrReady || qrUnavailable) return
    const url = canonicalUrl
    // 専用gateで同時生成を1件以下にする。busy中の追加triggerは副作用なしで拒否される。
    void qrPngGateRef.current.run(async () => {
      setLatestAction('save-qr-png')
      setQrPngSaveState({ status: 'generating' })
      try {
        const blob = await generateAttendanceQrPng(url, qrName)
        setQrPngSaveState({ status: 'downloading' })
        downloadAttendanceQrPng(blob)
        setQrPngSaveState({ status: 'success' })
        trackAttendanceAction('save_qr_png', selectionCount)
      } catch (error) {
        setQrPngSaveState({ status: 'error', code: projectQrPngError(error) })
      }
    })
  }

  const handleEdit = () => {
    // 検証済みStateと元URLだけを渡す。URL生成不能時は現在のhref（6,000文字gate通過済み）を戻り先にする。
    const routeState: AttendanceCreateRouteState = {
      kind: 'edit-attendance',
      attendanceState: copyState(state),
      returnUrl: canonicalUrl ?? href,
    }
    trackAttendanceAction('start_edit', selectionCount)
    navigate(ATTENDANCE_NEW_CREATE_ROUTE, { state: routeState })
  }

  /**
   * X Intentを開く。window.openをuser gesture内で呼ぶため、呼び出し元のclick handlerから
   * 同期的に実行する（gate/runAttendanceOperationは最初のawaitまで同期でtaskを呼ぶ）。
   * Canonical URLがない場合は何も開かない（Req 11.9）。
   */
  const openXShare = () => {
    if (canonicalUrl === null) return
    const url = canonicalUrl
    void runAttendanceOperation(
      xGateRef.current,
      'open-x',
      async () => {
        const result = openAttendanceXShare(url)
        if (!result.ok) throw new AttendanceOperationError(result.code)
      },
      (next) => {
        if (next.status === 'running') setLatestAction('open-x')
        setXShareState(next)
      }
    )?.then((result) => {
      if (result.ok) trackAttendanceAction('share_x', selectionCount)
    })
  }

  // 「Xで共有する」は毎回dialogを挟み、画像の手動添付を伝えてからXを開く
  const handleXShare = () => {
    if (canonicalUrl === null || xGateRef.current.isInFlight()) return
    setXDialogOpen(true)
  }

  const handleXDialogOpenX = () => {
    // dialogのclick handler内で同期的に開く
    setXDialogOpen(false)
    openXShare()
  }
  const handleActionRetry = () => {
    if (actionState.status !== 'error') return
    if (actionState.operation === 'copy-url') handleCopy()
  }

  const copyFailed = actionState.status === 'error' && actionState.operation === 'copy-url'
  const copySucceeded = actionState.status === 'success' && actionState.operation === 'copy-url'
  const copyRunning = actionState.status === 'running' && actionState.operation === 'copy-url'
  const qrPngBusy =
    qrPngSaveState.status === 'generating' || qrPngSaveState.status === 'downloading'
  const xShareRunning = xShareState.status === 'running'
  const xShareFailed = xShareState.status === 'error'

  return renderShell(
    <>
      {/* 操作: 編集 → URLコピー/QR → X共有 */}
      <section
        className="attendance-view-page__actions"
        aria-label="参戦記録の操作"
        aria-busy={xShareRunning}
      >
        <button
          type="button"
          className="attendance-view-page__button attendance-view-page__button--primary"
          onClick={handleEdit}
        >
          編集する
        </button>

        {canonicalUrl === null ? (
          <p className="attendance-view-page__error-text" role="alert">
            {getUrlErrorMessage(urlErrorCode ?? 'invalid_state')}
          </p>
        ) : (
          <>
            <div
              className={`attendance-view-page__button-row${ATTENDANCE_QR_ENABLED ? '' : ' attendance-view-page__button-row--single'}`}
              aria-busy={copyRunning}
            >
              <button
                type="button"
                className="attendance-view-page__button attendance-view-page__button--secondary"
                onClick={handleCopy}
                disabled={copyRunning}
              >
                URLをコピー（続きから編集が可能です）
              </button>
              {ATTENDANCE_QR_ENABLED && (
                <button
                  ref={qrButtonRef}
                  type="button"
                  className="attendance-view-page__button attendance-view-page__button--secondary"
                  onClick={handleOpenQrDialog}
                  disabled={qrUnavailable}
                  aria-describedby={qrUnavailable ? qrLimitNoteId : undefined}
                >
                  QRコードを表示/保存
                </button>
              )}
            </div>
            {ATTENDANCE_QR_ENABLED && qrUnavailable && (
              <p id={qrLimitNoteId} className="attendance-view-page__note">
                QRコードは{MAX_ATTENDANCE_QR_SELECTIONS}件までの参戦記録で作成できます（現在
                {selectionCount}件）。URLのコピーとXでの共有は利用できます。
              </p>
            )}
            {copySucceeded && <p className="attendance-view-page__copied">コピーしました</p>}
            {copyFailed && actionAnnouncement && (
              <div className="attendance-view-page__error" role="alert">
                <p>{actionAnnouncement.message}</p>
                {/* 手動コピー用。コピー失敗時だけ表示する */}
                <label htmlFor={urlFieldId} className="sr-only">
                  参戦記録URL
                </label>
                <input
                  id={urlFieldId}
                  className="attendance-view-page__url-field"
                  type="text"
                  readOnly
                  value={canonicalUrl}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <button
                  type="button"
                  className="attendance-view-page__button attendance-view-page__button--secondary"
                  onClick={handleActionRetry}
                >
                  {actionAnnouncement.retryLabel ?? '再試行'}
                </button>
              </div>
            )}
            {/* 3行目: まとめの画像保存 と X共有 */}
            <div
              className="attendance-view-page__button-row"
              aria-busy={summarySaveState === 'saving' || xShareRunning}
            >
              <button
                type="button"
                className="attendance-view-page__button attendance-view-page__button--summary"
                onClick={handleSaveSummary}
                disabled={!canSaveSummary || summarySaveState === 'saving'}
              >
                {summarySaveState === 'saving' ? '作成中です…' : 'まとめを画像保存'}
              </button>
              <button
                type="button"
                className="attendance-view-page__button attendance-view-page__button--x"
                aria-label="Xで共有する"
                ref={xShareButtonRef}
                onClick={handleXShare}
                disabled={xShareRunning}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                で共有する
              </button>
            </div>
            {summarySaveState === 'error' && (
              <p className="attendance-view-page__error-text" role="alert">
                画像を保存できませんでした。もう一度お試しください。
              </p>
            )}{' '}
            {xShareFailed && xShareAnnouncement && (
              <div className="attendance-view-page__error" role="alert">
                <p>{xShareAnnouncement.message}</p>
                <button
                  type="button"
                  className="attendance-view-page__button attendance-view-page__button--secondary"
                  onClick={openXShare}
                >
                  {xShareAnnouncement.retryLabel ?? '再試行'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* 参戦したライブ */}
      <section
        className="attendance-view-page__section"
        aria-label="参戦したライブ"
        aria-busy={loadState?.kind === 'loading'}
      >
        {loadState?.kind === 'loading' && (
          <p className="attendance-view-page__loading">ライブ情報を読み込み中です…</p>
        )}
        {loadState?.kind === 'error' && loadAnnouncement && (
          <div className="attendance-view-page__error" role="alert">
            <p>{loadAnnouncement.message}</p>
            <button
              type="button"
              className="attendance-view-page__button attendance-view-page__button--secondary"
              onClick={retry}
            >
              {loadAnnouncement.retryLabel ?? '再試行'}
            </button>
          </div>
        )}
        {loadState?.kind === 'loaded' && (
          <>
            {stats && (
              <AttendanceStatsSummary
                record={loadState.record}
                stats={stats}
                songsState={songsState}
                onRetrySongs={retrySongs}
              />
            )}
            <AttendanceRecordEntries record={loadState.record} />
          </>
        )}
      </section>

      {canonicalUrl !== null && xDialogOpen && (
        <AttendanceXShareDialog
          canSaveImage={canSaveSummary}
          savingImage={summarySaveState === 'saving'}
          onSaveImage={handleSaveSummary}
          onOpenX={handleXDialogOpenX}
          onCancel={() => setXDialogOpen(false)}
          triggerRef={xShareButtonRef}
        />
      )}

      {/* QRコード表示とQRコード画像保存（Canonical URLを生成できた場合だけ） */}
      {canonicalUrl !== null && qrDialogOpen && !qrUnavailable && (
        <AttendanceQrDialog onClose={handleCloseQrDialog} triggerRef={qrButtonRef}>
          {/* 栗の座（QRコードの下）に描画する名前（任意。端末内でのみ使い、保存・送信しない） */}
          <div className="attendance-view-page__qr-name">
            <label htmlFor={qrNameFieldId} className="attendance-view-page__qr-name-label">
              名前（任意）
            </label>
            <input
              id={qrNameFieldId}
              className="attendance-view-page__qr-name-input"
              type="text"
              value={qrName}
              maxLength={ATTENDANCE_QR_LABEL_MAX_LENGTH}
              placeholder="栗の下の部分に表示されます"
              autoComplete="off"
              onChange={(event) => setQrName(event.currentTarget.value)}
            />
          </div>
          <AttendanceQrCode
            canonicalUrl={canonicalUrl}
            label={qrName}
            onStateChange={handleQrStateChange}
          />
          {qrReady && (
            <div className="attendance-view-page__qr-actions" aria-busy={qrPngBusy}>
              <button
                type="button"
                className="attendance-view-page__button attendance-view-page__button--primary"
                onClick={handleSaveQrPng}
                disabled={qrPngBusy}
              >
                QRコード画像を保存
              </button>
              {qrPngBusy && (
                <span className="attendance-view-page__progress">
                  {qrPngSaveState.status === 'downloading'
                    ? 'QRコード画像の保存を開始しています…'
                    : 'QRコード画像を作成中です…'}
                </span>
              )}
              {qrPngSaveState.status === 'success' && (
                <span className="attendance-view-page__copied">保存を開始しました</span>
              )}
            </div>
          )}
          {qrReady && qrPngSaveState.status === 'error' && qrPngAnnouncement && (
            <div className="attendance-view-page__error" role="alert">
              <p>{qrPngAnnouncement.message}</p>
              <button
                type="button"
                className="attendance-view-page__button attendance-view-page__button--secondary"
                onClick={handleSaveQrPng}
              >
                {qrPngAnnouncement.retryLabel ?? '再試行'}
              </button>
            </div>
          )}
        </AttendanceQrDialog>
      )}
    </>
  )
}

export default AttendanceRecordViewPage
