/**
 * LiveListPage コンポーネント
 * ライブ一覧ページ
 *
 * Requirements:
 * - 4.1: 登録されたすべてのライブをリスト形式で表示
 * - 4.3: ライブ項目をタップするとライブ詳細ページに遷移
 * - 4.5: ライブが登録されていない場合、空の状態メッセージを表示
 * - 2.1: ツアーをグループ化して1つのカードとして表示
 * - 2.4: 単独公演またはフェスは従来通り個別のカードとして表示
 * - 2.5: ツアーは代表日時、その他は公演日時で降順ソート
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { Live, LiveType } from '../types'
import { liveService } from '../services/liveService'
import type { LiveSortType } from '../utils/liveSorting'
import type { LiveContentFilterValue } from '../components/live/LiveList'
import { AnalyticsEvents, trackEvent, trackSearch } from '../services/analyticsService'
import { Header } from '../components/common/Header'
import { Navigation } from '../components/common/Navigation'
import { LoadingSpinner } from '../components/common/LoadingSpinner'
import { ErrorMessage } from '../components/common/ErrorMessage'
import { LiveList } from '../components/live/LiveList'
import { trackAttendanceAction } from '../services/attendanceRecords/attendanceAnalytics'
import './LiveListPage.css'

const ATTENDANCE_CREATE_LABEL = '参戦記録を作成'
const ATTENDANCE_UNAVAILABLE_MESSAGE = '参戦記録を作成できるライブがありません'

/**
 * LiveListPage コンポーネント
 * ライブ一覧ページ
 */
export function LiveListPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [lives, setLives] = useState<Live[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [scrollPosition, setScrollPosition] = useState<number>(0)
  const [attendanceAnnouncement, setAttendanceAnnouncement] = useState('')

  // URLから検索状態を復元、なければlocalStorageから復元
  const getInitialState = () => {
    // URLパラメータが優先
    if (searchParams.toString()) {
      return {
        query: searchParams.get('q') || '',
        sortBy: (searchParams.get('sort') as LiveSortType) || 'newest',
        contentFilter: (searchParams.get('content') as LiveContentFilterValue) || 'all',
        liveTypeFilter: (searchParams.get('type') as LiveType | 'all') || 'all',
        yearFilter: searchParams.get('year') || 'all',
        monthFilter: searchParams.get('month') || 'all',
        locationFilter: searchParams.get('location') || 'all',
      }
    }

    // localStorageから復元を試みる
    try {
      const saved = localStorage.getItem('liveListState')
      if (saved) {
        const parsed = JSON.parse(saved)
        return {
          query: parsed.query || '',
          sortBy: parsed.sortBy || 'newest',
          contentFilter: parsed.contentFilter || 'all',
          liveTypeFilter: parsed.liveTypeFilter || 'all',
          yearFilter: parsed.yearFilter || 'all',
          monthFilter: parsed.monthFilter || 'all',
          locationFilter: parsed.locationFilter || 'all',
        }
      }
    } catch (err) {
      console.error('Failed to restore live list state:', err)
    }

    // デフォルト値
    return {
      query: '',
      sortBy: 'newest' as LiveSortType,
      contentFilter: 'all' as LiveContentFilterValue,
      liveTypeFilter: 'all' as LiveType | 'all',
      yearFilter: 'all',
      monthFilter: 'all',
      locationFilter: 'all',
    }
  }

  const initialState = getInitialState()
  const initialQuery = initialState.query
  const initialSortBy = initialState.sortBy
  const initialContentFilter = initialState.contentFilter
  const initialLiveTypeFilter = initialState.liveTypeFilter
  const initialYearFilter = initialState.yearFilter
  const initialMonthFilter = initialState.monthFilter
  const initialLocationFilter = initialState.locationFilter
  const previousSortRef = useRef<LiveSortType>(initialSortBy)

  // ライブデータの取得
  useEffect(() => {
    // ページ閲覧をトラッキング
    trackEvent(AnalyticsEvents.ページ閲覧_ライブ一覧)

    const fetchLives = async () => {
      try {
        setIsLoading(true)
        setError(null)
        const data = await liveService.getAllLives()
        setLives(data)
      } catch (err) {
        console.error('ライブデータの取得に失敗しました:', err)
        setError('ライブデータの取得に失敗しました')
      } finally {
        setIsLoading(false)
      }
    }

    fetchLives()
  }, [])

  // リトライ処理
  const handleRetry = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)
      const data = await liveService.getAllLives()
      setLives(data)
    } catch (err) {
      console.error('ライブデータの取得に失敗しました:', err)
      setError('ライブデータの取得に失敗しました')
    } finally {
      setIsLoading(false)
    }
  }, [])

  // スクロール位置を復元（マウント時）
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('liveListScrollPosition')
      if (saved) {
        const position = parseInt(saved, 10)
        if (!isNaN(position)) {
          setScrollPosition(position)
        }
      }
    } catch (err) {
      console.error('Failed to restore scroll position:', err)
    }
  }, [])

  // スクロール位置を保存
  const handleSaveScrollPosition = useCallback((scrollTop: number) => {
    try {
      sessionStorage.setItem('liveListScrollPosition', scrollTop.toString())
    } catch (err) {
      console.error('Failed to save scroll position:', err)
    }
  }, [])

  // ライブ詳細ページへ遷移（検索状態を保持）
  const handleLiveClick = useCallback(
    (liveId: string) => {
      trackEvent(AnalyticsEvents.ライブ_詳細表示, { live_id: liveId, source: 'live_list' })
      navigate(`/lives/${liveId}`)
    },
    [navigate]
  )

  // ツアー詳細ページへ遷移（検索状態を保持）
  const handleTourClick = useCallback(
    (tourName: string) => {
      trackEvent(AnalyticsEvents.ツアー_詳細表示, {
        tour_name: tourName,
        source: 'live_list',
      })
      // ツアー名をURLエンコードして遷移
      const encodedTourName = encodeURIComponent(tourName)
      navigate(`/tours/${encodedTourName}`)
    },
    [navigate]
  )

  // 検索状態の変更をURLとlocalStorageに反映
  const handleSearchStateChange = useCallback(
    (
      query: string,
      sortBy: LiveSortType,
      contentFilter: LiveContentFilterValue,
      liveTypeFilter: LiveType | 'all',
      yearFilter: string,
      monthFilter: string,
      locationFilter: string
    ) => {
      // URLパラメータを更新
      const params = new URLSearchParams()
      if (query) params.set('q', query)
      if (sortBy !== 'newest') params.set('sort', sortBy)
      if (contentFilter !== 'all') params.set('content', contentFilter)
      if (liveTypeFilter !== 'all') params.set('type', liveTypeFilter)
      if (yearFilter !== 'all') params.set('year', yearFilter)
      if (monthFilter !== 'all') params.set('month', monthFilter)
      if (locationFilter !== 'all') params.set('location', locationFilter)
      setSearchParams(params, { replace: true })

      // localStorageに保存
      try {
        const state = {
          query,
          sortBy,
          contentFilter,
          liveTypeFilter,
          yearFilter,
          monthFilter,
          locationFilter,
        }
        localStorage.setItem('liveListState', JSON.stringify(state))
      } catch (err) {
        console.error('Failed to save live list state:', err)
      }

      // 検索実行時にトラッキング
      if (query) {
        trackSearch('ライブ', query)
      }
      // ソート変更時のみトラッキング（他フィルタ変更による重複送信を避ける）
      if (sortBy !== previousSortRef.current) {
        trackEvent(AnalyticsEvents.ライブ_ソート変更, { sort_type: sortBy })
        previousSortRef.current = sortBy
      }
    },
    [setSearchParams]
  )

  // 新規ライブ追加ページへ遷移
  const handleAddLive = useCallback(() => {
    trackEvent(AnalyticsEvents.ライブ_新規作成, { source: 'live_list' })
    navigate('/lives/new')
  }, [navigate])

  // 参戦記録作成ページへ遷移（New Create: route stateなし）
  // Liveが0件の場合は遷移せず、aria-live領域で通知する
  const handleStartAttendanceRecord = useCallback(() => {
    if (lives.length === 0) {
      setAttendanceAnnouncement(ATTENDANCE_UNAVAILABLE_MESSAGE)
      return
    }
    setAttendanceAnnouncement('')
    trackAttendanceAction('start_create', 0)
    navigate('/attendance-records/new')
  }, [lives.length, navigate])

  // ナビゲーション
  const handleNavigate = useCallback(
    (path: string) => {
      navigate(path)
    },
    [navigate]
  )

  // ローディング中
  if (isLoading && lives.length === 0) {
    return (
      <div className="live-list-page">
        <Header title="ライブ一覧" showBackButton onBack={() => navigate('/')} />
        <main className="live-list-page__main">
          <LoadingSpinner size="large" message="ライブデータを読み込んでいます..." fullScreen />
        </main>
        <Navigation currentPath="/lives" onNavigate={handleNavigate} />
      </div>
    )
  }

  return (
    <div className="live-list-page">
      <Header title="ライブ一覧" showBackButton onBack={() => navigate('/')} />

      <main className="live-list-page__main">
        {/* エラーメッセージ */}
        {error && (
          <div className="live-list-page__error">
            <ErrorMessage message={error} type="error" onRetry={handleRetry} />
          </div>
        )}

        {/* 参戦記録作成入口の通知領域（常時DOMに置き、内容変更で通知する） */}
        <p className="live-list-page__attendance-status" role="status" aria-live="polite">
          {attendanceAnnouncement}
        </p>

        {/* ライブリスト */}
        <div className="live-list-page__content">
          {lives.length === 0 && !isLoading ? (
            <div className="live-list-page__empty">
              <div className="live-list-page__empty-icon">
                <svg
                  width="48"
                  height="48"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </div>
              <p className="live-list-page__empty-message">ライブが登録されていません</p>
              <p className="live-list-page__empty-hint">
                右下の「+」ボタンから新しいライブを登録できます
              </p>
            </div>
          ) : (
            <LiveList
              lives={lives}
              onLiveClick={handleLiveClick}
              onTourClick={handleTourClick}
              emptyMessage="ライブが見つかりません"
              initialQuery={initialQuery}
              initialSortBy={initialSortBy}
              initialContentFilter={initialContentFilter}
              initialLiveTypeFilter={initialLiveTypeFilter}
              initialYearFilter={initialYearFilter}
              initialMonthFilter={initialMonthFilter}
              initialLocationFilter={initialLocationFilter}
              onSearchStateChange={handleSearchStateChange}
              initialScrollPosition={scrollPosition}
              onSaveScrollPosition={handleSaveScrollPosition}
            />
          )}
        </div>

        {/* ライブ関連のフローティングアクション */}
        <div className="live-list-page__floating-actions">
          {/* 参戦記録作成入口（アイコンのみ） */}
          <button
            type="button"
            className="live-list-page__attendance-button"
            onClick={handleStartAttendanceRecord}
            aria-label={ATTENDANCE_CREATE_LABEL}
            title={ATTENDANCE_CREATE_LABEL}
          >
            {/* ペンライトを掲げて応援する人のアイコン（ペンライトは中抜きで腕と区別する） */}
            <svg
              className="live-list-page__attendance-icon"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              {/* 頭と体 */}
              <circle cx="7.5" cy="10" r="3.2" fill="currentColor" />
              <path d="M1.5 22.5a6 6.4 0 0 1 12 0Z" fill="currentColor" />
              {/* 腕 */}
              <path
                d="M12 17 15.2 11.6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              {/* ペンライト（外枠＋中抜き） */}
              <path
                d="M15.6 10.9 19 5"
                fill="none"
                stroke="currentColor"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <path
                className="live-list-page__attendance-icon-hole"
                d="M16.1 10 18.5 5.8"
                fill="none"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              {/* 光 */}
              <path
                d="M19.4 1.6 19.6 0.4M22.3 3 23.4 2.3M22.6 6.2 23.8 6.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            <span className="live-list-page__attendance-label" aria-hidden="true">
              参戦記録
            </span>
          </button>

          {/* 新規追加ボタン */}
          <button
            type="button"
            className="live-list-page__add-button"
            onClick={handleAddLive}
            aria-label="新規ライブを追加"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        </div>
      </main>

      <Navigation currentPath="/lives" onNavigate={handleNavigate} />
    </div>
  )
}

export default LiveListPage
