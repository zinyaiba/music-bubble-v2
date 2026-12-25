/**
 * LiveDetailPage コンポーネント
 * ライブ詳細ページ
 *
 * Requirements:
 * - 5.1: セトリを含むすべてのライブ情報を表示
 * - 5.4: 公演地を表示
 */

import { useState, useEffect, useCallback } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import type { Live, Song, MusicServiceEmbed } from '../types'
import { LIVE_TYPE_LABELS } from '../types'
import { liveService } from '../services/liveService'
import { firebaseService } from '../services/firebaseService'
import { cacheService } from '../services/cacheService'
import { errorService } from '../services/errorService'
import { AnalyticsEvents, trackEvent } from '../services/analyticsService'
import { loadMyPageSettings } from '../services/myPageStorage'
import { buildLivePostSearchUrl } from '../utils/livePostSearch'
import { useOnlineStatus } from '../hooks'
import { Header } from '../components/common/Header'
import { Navigation } from '../components/common/Navigation'
import { LoadingSpinner } from '../components/common/LoadingSpinner'
import { ErrorMessage } from '../components/common/ErrorMessage'
import { SetlistDisplay } from '../components/live/SetlistDisplay'
import './LiveDetailPage.css'

/**
 * 日時を表示用にフォーマット
 */
function formatDateTime(dateTime: string): string {
  try {
    const date = new Date(dateTime)
    if (isNaN(date.getTime())) {
      return dateTime
    }

    const year = date.getFullYear()
    const month = date.getMonth() + 1
    const day = date.getDate()
    const weekdays = ['日', '月', '火', '水', '木', '金', '土']
    const weekday = weekdays[date.getDay()]

    return `${year}年${month}月${day}日(${weekday})`
  } catch {
    return dateTime
  }
}

/**
 * 埋め込みコンテンツからサービス名を判定
 */
function getEmbedServiceName(embedContent: string | undefined, label?: string): string {
  if (label) return label
  if (!embedContent) return '動画'
  if (embedContent.includes('spotify')) return 'Spotify'
  if (embedContent.includes('youtube') || embedContent.includes('youtu.be')) return 'YouTube'
  if (embedContent.includes('apple')) return 'Apple Music'
  if (embedContent.includes('soundcloud')) return 'SoundCloud'
  if (embedContent.includes('nicovideo') || embedContent.includes('nico.ms')) return 'ニコニコ動画'
  return '動画'
}

/**
 * 埋め込みコンテンツ配列を取得
 */
function getEmbeds(live: Live): MusicServiceEmbed[] {
  if (live.embeds && live.embeds.length > 0) {
    return live.embeds.filter((item) => item.embed && item.embed.trim() !== '')
  }
  return []
}

/**
 * 埋め込みコンテンツがiframeタグかどうかチェック
 */
function isIframeTag(content: string | undefined): boolean {
  if (!content) return false
  return content.trim().toLowerCase().startsWith('<iframe')
}

/**
 * ライブの思い出投稿用の日付をフォーマット（yyyy.m.d）
 */
function formatPostDate(dateTime: string): string {
  const date = new Date(dateTime)
  if (isNaN(date.getTime())) return dateTime

  return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`
}

/**
 * ライブの思い出投稿用テキストを生成
 */
function generatePostContent(live: Pick<Live, 'id' | 'title' | 'dateTime' | 'venueName'>): string {
  const origin = window.location.origin
  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')
  const liveUrl = `${origin}${basePath}/lives/${encodeURIComponent(live.id)}`
  const date = formatPostDate(live.dateTime)

  return `【${live.title}】\n${date} ${live.venueName}\n\n${liveUrl}\n#栗林みな実 #マロバブ #栗の歴史に触れてみて`
}

/**
 * LiveDetailPage コンポーネント
 * ライブ詳細ページ - 編集・削除ボタン付き
 */
export function LiveDetailPage() {
  const { liveId } = useParams<{ liveId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const navigationState = location.state as {
    fromTimeline?: boolean
    fromSongDetail?: boolean
    fromAttendanceRecord?: boolean
  } | null
  // 楽曲詳細・タイムライン・参戦記録から来た場合は、一覧ではなく遷移元ページへ戻る
  const returnToPrevious =
    navigationState?.fromTimeline === true ||
    navigationState?.fromSongDetail === true ||
    navigationState?.fromAttendanceRecord === true
  const isOnline = useOnlineStatus()

  // ライブデータの状態
  const [live, setLive] = useState<Live | null>(null)
  const [songs, setSongs] = useState<Song[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isDeleting, setIsDeleting] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [copySuccess, setCopySuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bingoEntryError, setBingoEntryError] = useState<string | null>(null)

  // ライブ当時の投稿検索（検索オプションはマイページで設定する）
  const [showMyPagePrompt, setShowMyPagePrompt] = useState(false)
  const [postSearchError, setPostSearchError] = useState<string | null>(null)

  // ライブデータと楽曲データを取得
  useEffect(() => {
    const loadData = async () => {
      if (!liveId) {
        setError('ライブIDが指定されていません')
        setIsLoading(false)
        return
      }

      // ページ閲覧をトラッキング
      trackEvent(AnalyticsEvents.ページ閲覧_ライブ詳細, { live_id: liveId })

      setIsLoading(true)
      setError(null)

      try {
        // まずキャッシュから楽曲データを取得
        const cachedSongs = cacheService.getCachedSongs()
        if (cachedSongs) {
          setSongs(cachedSongs)
        }

        // オフラインの場合
        if (!errorService.getOnlineStatus()) {
          setError('オフラインです。インターネット接続を確認してください。')
          setIsLoading(false)
          return
        }

        // ライブデータを取得
        const liveData = await errorService.withRetry(() => liveService.getLiveById(liveId), {
          maxRetries: 2,
        })

        if (!liveData) {
          setError('ライブが見つかりませんでした')
          setIsLoading(false)
          return
        }

        setLive(liveData)

        // 楽曲データを取得（キャッシュがない場合）
        if (!cachedSongs) {
          const allSongs = await errorService.withRetry(() => firebaseService.getAllSongs(), {
            maxRetries: 2,
          })
          cacheService.cacheSongs(allSongs)
          setSongs(allSongs)
        }

        setIsLoading(false)
      } catch (err) {
        errorService.logError(err, 'LiveDetailPage.loadData')
        setError(errorService.getUserFriendlyMessage(err))
        setIsLoading(false)
      }
    }

    loadData()
  }, [liveId])

  // 投稿内容をクリップボードにコピー
  const handleCopyToClipboard = useCallback(async () => {
    if (!live) return

    const postContent = generatePostContent(live)
    try {
      await navigator.clipboard.writeText(postContent)
      setCopySuccess(true)
      setTimeout(() => setCopySuccess(false), 2000)
    } catch (err) {
      console.error('クリップボードへのコピーに失敗しました:', err)
      // フォールバック: テキストエリアを使用
      const textArea = document.createElement('textarea')
      textArea.value = postContent
      textArea.style.position = 'fixed'
      textArea.style.left = '-9999px'
      document.body.appendChild(textArea)
      textArea.select()
      try {
        document.execCommand('copy')
        setCopySuccess(true)
        setTimeout(() => setCopySuccess(false), 2000)
      } catch {
        console.error('フォールバックコピーにも失敗しました')
      }
      document.body.removeChild(textArea)
    }
  }, [live])

  // Xでライブの思い出を投稿
  const handleShareToX = useCallback(() => {
    if (!live) return

    const postContent = generatePostContent(live)
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(postContent)}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }, [live])

  // ライブ開催日前後の自分（とみな実さん）の投稿をXで検索
  const handleSearchLivePosts = useCallback(() => {
    if (!live) return

    // 他タブでの変更も反映するため、押下時点の保存内容を読み直す
    const settings = loadMyPageSettings()
    if (!settings.xAccount) {
      setShowMyPagePrompt(true)
      return
    }

    const url = buildLivePostSearchUrl({
      myAccount: settings.xAccount,
      liveDateTime: live.dateTime,
      days: settings.postSearchDays,
      includeMinami: settings.includeMinamiPosts,
    })
    if (!url) {
      setPostSearchError('開催日を取得できないため、投稿を検索できません。')
      return
    }

    setPostSearchError(null)
    trackEvent(AnalyticsEvents.ライブ_当時の投稿検索, {
      live_id: live.id,
      days: settings.postSearchDays,
      include_minami: settings.includeMinamiPosts,
    })
    window.open(url, '_blank', 'noopener,noreferrer')
  }, [live])

  // マイページでの登録へ誘導
  const handleGoToMyPage = useCallback(() => {
    setShowMyPagePrompt(false)
    navigate('/mypage', {
      state: { returnTo: location.pathname, returnLabel: 'ライブ詳細に戻る' },
    })
  }, [navigate, location.pathname])

  // 表示中のライブを起点にセトリ予想ビンゴを作成
  const handleCreateSetlistBingo = useCallback(() => {
    if (!live) return

    if (typeof live.title !== 'string' || live.title.trim().length === 0) {
      setBingoEntryError('公演名を取得できないため、セトリ予想を作成できません。')
      return
    }

    if (typeof live.id !== 'string' || live.id.trim().length === 0) {
      setBingoEntryError('ライブ情報を取得できないため、セトリ予想を作成できません。')
      return
    }

    setBingoEntryError(null)
    navigate('/setlist-bingo/new', {
      state: {
        kind: 'source-live',
        sourceLive: {
          id: live.id,
          performanceName: live.title,
        },
      },
    })
  }, [live, navigate])

  // 戻るナビゲーション（詳細画面からの遷移、または検索状態を保持した一覧へ戻る）
  const handleBack = useCallback(() => {
    if (returnToPrevious) {
      navigate(-1)
      return
    }

    // localStorageに保存された検索状態を復元してURLパラメータとして遷移
    try {
      const saved = localStorage.getItem('liveListState')
      if (saved) {
        const state = JSON.parse(saved)
        const params = new URLSearchParams()
        if (state.query) params.set('q', state.query)
        if (state.sortBy && state.sortBy !== 'newest') params.set('sort', state.sortBy)
        if (state.contentFilter && state.contentFilter !== 'all')
          params.set('content', state.contentFilter)
        if (state.liveTypeFilter && state.liveTypeFilter !== 'all')
          params.set('type', state.liveTypeFilter)
        if (state.yearFilter && state.yearFilter !== 'all') params.set('year', state.yearFilter)
        if (state.monthFilter && state.monthFilter !== 'all') params.set('month', state.monthFilter)
        if (state.locationFilter && state.locationFilter !== 'all')
          params.set('location', state.locationFilter)

        const paramString = params.toString()
        navigate(paramString ? `/lives?${paramString}` : '/lives')
        return
      }
    } catch (err) {
      console.error('Failed to restore live list state:', err)
    }
    navigate('/lives')
  }, [navigate, returnToPrevious])

  // 編集ページへ遷移
  const handleEdit = useCallback(() => {
    if (liveId) {
      trackEvent(AnalyticsEvents.ライブ_編集開始, {
        live_id: liveId,
        source: 'live_detail',
      })
      navigate(`/lives/${liveId}/edit`)
    }
  }, [navigate, liveId])

  // 削除確認ダイアログを表示
  const handleDeleteClick = useCallback(() => {
    setShowDeleteConfirm(true)
  }, [])

  // 削除をキャンセル
  const handleDeleteCancel = useCallback(() => {
    setShowDeleteConfirm(false)
  }, [])

  // 削除を実行
  const handleDeleteConfirm = useCallback(async () => {
    if (!liveId) return

    setIsDeleting(true)
    try {
      await errorService.withRetry(() => liveService.deleteLive(liveId), { maxRetries: 2 })
      trackEvent(AnalyticsEvents.ライブ_削除, { live_id: liveId, source: 'live_detail' })

      // ライブ一覧に戻る
      navigate('/lives')
    } catch (err) {
      errorService.logError(err, 'LiveDetailPage.handleDeleteConfirm')
      setError(errorService.getUserFriendlyMessage(err))
      setIsDeleting(false)
      setShowDeleteConfirm(false)
    }
  }, [liveId, navigate])

  // 楽曲詳細ページへ遷移
  const handleSongClick = useCallback(
    (songId: string) => {
      trackEvent(AnalyticsEvents.曲_詳細表示, {
        song_id: songId,
        live_id: liveId || '',
        source: 'live_detail',
      })
      navigate(`/songs/${songId}`)
    },
    [navigate, liveId]
  )

  // ナビゲーション
  const handleNavigate = useCallback(
    (path: string) => {
      navigate(path)
    },
    [navigate]
  )

  // リトライ
  const handleRetry = useCallback(() => {
    window.location.reload()
  }, [])

  // ローディング中
  if (isLoading) {
    return (
      <div className="live-detail-page">
        <Header title="ライブ詳細" showBackButton onBack={handleBack} />
        <main className="live-detail-page__main">
          <LoadingSpinner size="large" message="ライブデータを読み込んでいます..." fullScreen />
        </main>
        <Navigation currentPath="/lives" onNavigate={handleNavigate} />
      </div>
    )
  }

  // エラー（ライブが見つからない場合）
  if (!live && error) {
    return (
      <div className="live-detail-page">
        <Header title="ライブ詳細" showBackButton onBack={handleBack} />
        <main className="live-detail-page__main">
          <div className="live-detail-page__error-container">
            <ErrorMessage
              message={error}
              type={!isOnline || error.includes('オフライン') ? 'warning' : 'error'}
              onRetry={!isOnline || error.includes('オフライン') ? undefined : handleRetry}
            />
            <button type="button" className="live-detail-page__back-to-list" onClick={handleBack}>
              {returnToPrevious ? '前のページに戻る' : 'ライブ一覧に戻る'}
            </button>
          </div>
        </main>
        <Navigation currentPath="/lives" onNavigate={handleNavigate} />
      </div>
    )
  }

  return (
    <div className="live-detail-page">
      <Header title={live?.title || 'ライブ詳細'} showBackButton onBack={handleBack} />

      <main className="live-detail-page__main">
        {/* オフラインモード警告 */}
        {error && error.includes('オフライン') && (
          <div className="live-detail-page__warning">
            <ErrorMessage message={error} type="warning" />
          </div>
        )}

        {/* 右下戻るボタン */}
        <button
          type="button"
          className="live-detail-page__floating-back"
          onClick={handleBack}
          aria-label="戻る"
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
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>

        {/* ライブ詳細 */}
        {live && (
          <div className="live-detail-page__content">
            <div className="live-detail-page__card">
              {/* ライブヘッダー */}
              <div className="live-detail-page__header">
                <span
                  className={`live-detail-page__type-badge live-detail-page__type-badge--${live.liveType}`}
                >
                  {LIVE_TYPE_LABELS[live.liveType]}
                </span>
                <h1 className="live-detail-page__title">{live.title}</h1>
                <p className="live-detail-page__venue">{live.venueName}</p>
              </div>

              {/* ライブ情報 */}
              <div className="live-detail-page__info">
                <div className="live-detail-page__info-row">
                  <span className="live-detail-page__info-label">日時</span>
                  <span className="live-detail-page__info-value">
                    {formatDateTime(live.dateTime)}
                  </span>
                </div>

                {/* 公演地 */}
                {live.tourLocation && (
                  <div className="live-detail-page__info-row">
                    <span className="live-detail-page__info-label">公演地</span>
                    <span className="live-detail-page__info-value">{live.tourLocation}</span>
                  </div>
                )}

                {/* その他・海外カテゴリの場合はライブ種別名を表示 */}
                {(live.liveType === 'other' || live.liveType === 'overseas') &&
                  live.otherCategory && (
                    <div className="live-detail-page__info-row">
                      <span className="live-detail-page__info-label">カテゴリ</span>
                      <span className="live-detail-page__info-value">{live.otherCategory}</span>
                    </div>
                  )}
              </div>

              {/* ライブの思い出を投稿 */}
              <div className="live-detail-page__share-section">
                <button
                  type="button"
                  className="live-detail-page__share-button live-detail-page__share-button--x"
                  onClick={handleShareToX}
                  aria-label="ライブの思い出をXに投稿"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                  ライブの思い出を投稿しよう
                </button>
                <button
                  type="button"
                  className="live-detail-page__share-button live-detail-page__share-button--copy"
                  onClick={handleCopyToClipboard}
                  aria-label="投稿内容をクリップボードにコピー"
                >
                  {copySuccess ? (
                    <>
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      コピーしました
                    </>
                  ) : (
                    <>
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                      投稿内容をコピー
                    </>
                  )}
                </button>

                {/* ライブ当時の投稿を確認（「ライブの思い出を投稿しよう」の下に揃える） */}
                <button
                  type="button"
                  className="live-detail-page__share-button live-detail-page__share-button--x"
                  onClick={handleSearchLivePosts}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                  ライブ当時の投稿を確認する
                </button>
                {postSearchError && (
                  <p className="live-detail-page__post-search-error" role="alert">
                    {postSearchError}
                  </p>
                )}
              </div>

              {/* 埋め込みコンテンツセクション（上部に配置） */}
              {getEmbeds(live).length > 0 && (
                <div className="live-detail-page__embeds">
                  <h2 className="live-detail-page__embeds-title">
                    <svg
                      className="live-detail-page__embeds-icon"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                    </svg>
                    コンテンツ
                  </h2>
                  <div className="live-detail-page__embeds-list">
                    {getEmbeds(live).map((item, index) => (
                      <div key={index} className="live-detail-page__embed-item">
                        <h3 className="live-detail-page__embed-label">
                          {getEmbedServiceName(item.embed, item.label)}
                        </h3>
                        {isIframeTag(item.embed) ? (
                          <div
                            className="live-detail-page__embed-container"
                            dangerouslySetInnerHTML={{ __html: item.embed }}
                          />
                        ) : (
                          <div className="live-detail-page__embed-container">
                            <iframe
                              src={item.embed}
                              className="live-detail-page__embed"
                              title={`${live.title} - ${getEmbedServiceName(item.embed, item.label)}`}
                              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                              loading="lazy"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* セトリセクション (要件 5.1) */}
              <div className="live-detail-page__setlist">
                <h2 className="live-detail-page__setlist-title">
                  <svg
                    className="live-detail-page__setlist-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                  セットリスト
                </h2>
                <SetlistDisplay items={live.setlist} songs={songs} onSongClick={handleSongClick} />
              </div>

              {/* 関連リンクセクション */}
              {live.detailPageUrls && live.detailPageUrls.length > 0 && (
                <div className="live-detail-page__links-section">
                  <h3 className="live-detail-page__links-title">
                    <svg
                      className="live-detail-page__links-icon"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                    </svg>
                    関連リンク
                  </h3>
                  <ul className="live-detail-page__links">
                    {live.detailPageUrls.map((link, index) => (
                      <li key={index} className="live-detail-page__link-item">
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="live-detail-page__link"
                          onClick={() =>
                            trackEvent(AnalyticsEvents.ライブ_関連リンク遷移, {
                              live_id: liveId || '',
                              link_index: index,
                            })
                          }
                        >
                          <span className="live-detail-page__link-icon">
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                              <polyline points="15 3 21 3 21 9" />
                              <line x1="10" y1="14" x2="21" y2="3" />
                            </svg>
                          </span>
                          <span className="live-detail-page__link-label">
                            {link.label || link.url}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* メモセクション */}
              {live.memo && (
                <section className="live-detail-page__memo">
                  <h2 className="live-detail-page__memo-title">メモ</h2>
                  <p className="live-detail-page__memo-content">{live.memo}</p>
                </section>
              )}

              {bingoEntryError && (
                <p className="live-detail-page__bingo-error" role="alert" aria-live="assertive">
                  {bingoEntryError}
                </p>
              )}

              {/* アクションボタン */}
              <div className="live-detail-page__actions">
                <button
                  type="button"
                  className="live-detail-page__bingo-button"
                  onClick={handleCreateSetlistBingo}
                  aria-label={`${live.title}のセトリ予想を作る`}
                >
                  <span>セトリ予想を作る</span>
                </button>
                <button
                  type="button"
                  className="live-detail-page__action-button live-detail-page__action-button--edit"
                  onClick={handleEdit}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  編集
                </button>
                <button
                  type="button"
                  className="live-detail-page__action-button live-detail-page__action-button--delete"
                  onClick={handleDeleteClick}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    <line x1="10" y1="11" x2="10" y2="17" />
                    <line x1="14" y1="11" x2="14" y2="17" />
                  </svg>
                  削除
                </button>
              </div>
            </div>
          </div>
        )}

        {/* マイページ登録の案内ダイアログ */}
        {showMyPagePrompt && (
          <div className="live-detail-page__delete-overlay">
            <div
              className="live-detail-page__delete-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="live-detail-mypage-prompt-title"
            >
              <h3 id="live-detail-mypage-prompt-title" className="live-detail-page__prompt-title">
                Xアカウントを登録してください
              </h3>
              <p className="live-detail-page__delete-message">
                ライブ当時の投稿を確認するには、マイページで自分のXアカウント名を登録してください。
              </p>
              <div className="live-detail-page__delete-actions">
                <button
                  type="button"
                  className="live-detail-page__delete-cancel"
                  onClick={() => setShowMyPagePrompt(false)}
                >
                  閉じる
                </button>
                <button
                  type="button"
                  className="live-detail-page__prompt-confirm"
                  onClick={handleGoToMyPage}
                >
                  マイページで登録する
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 削除確認ダイアログ */}
        {showDeleteConfirm && (
          <div className="live-detail-page__delete-overlay">
            <div className="live-detail-page__delete-dialog">
              <h3 className="live-detail-page__delete-title">ライブを削除</h3>
              <p className="live-detail-page__delete-message">
                「{live?.title}」を削除しますか？
                <br />
                この操作は取り消せません。
              </p>
              <div className="live-detail-page__delete-actions">
                <button
                  type="button"
                  className="live-detail-page__delete-cancel"
                  onClick={handleDeleteCancel}
                  disabled={isDeleting}
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  className="live-detail-page__delete-confirm"
                  onClick={handleDeleteConfirm}
                  disabled={isDeleting}
                >
                  {isDeleting ? '削除中...' : '削除する'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <Navigation currentPath="/lives" onNavigate={handleNavigate} />
    </div>
  )
}

export default LiveDetailPage
