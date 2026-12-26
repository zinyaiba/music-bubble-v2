/**
 * LivePostSearchButton コンポーネント
 * 「ライブ当時の投稿を確認する」ボタン
 *
 * マイページで設定した X アカウントと検索オプションで、開催日前後の投稿を X で検索する。
 * アカウント未登録の場合はマイページでの登録を促すダイアログを表示する。
 */

import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Live } from '../../types'
import { AnalyticsEvents, trackEvent } from '../../services/analyticsService'
import { loadMyPageSettings } from '../../services/myPageStorage'
import { buildLivePostSearchUrl } from '../../utils/livePostSearch'
import './LivePostSearchButton.css'

export interface LivePostSearchButtonProps {
  /** 検索対象の公演 */
  live: Pick<Live, 'id' | 'dateTime'>
  /** ボタンの見た目を各ページのボタンに合わせるためのクラス */
  className?: string
  /** 読み上げ用ラベル（同じページに複数ある場合に公演を区別する） */
  ariaLabel?: string
  /** マイページから戻るボタンの表記 */
  returnLabel?: string
}

export function LivePostSearchButton({
  live,
  className,
  ariaLabel,
  returnLabel = 'ライブ詳細に戻る',
}: LivePostSearchButtonProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [showMyPagePrompt, setShowMyPagePrompt] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleClick = useCallback(() => {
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
      setError('開催日を取得できないため、投稿を検索できません。')
      return
    }

    setError(null)
    trackEvent(AnalyticsEvents.ライブ_当時の投稿検索, {
      live_id: live.id,
      days: settings.postSearchDays,
      include_minami: settings.includeMinamiPosts,
    })
    window.open(url, '_blank', 'noopener,noreferrer')
  }, [live.id, live.dateTime])

  const handleGoToMyPage = useCallback(() => {
    setShowMyPagePrompt(false)
    navigate('/mypage', {
      state: { returnTo: location.pathname, returnLabel },
    })
  }, [navigate, location.pathname, returnLabel])

  return (
    <>
      <button type="button" className={className} onClick={handleClick} aria-label={ariaLabel}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        ライブ当時の投稿を確認する
      </button>

      {error && (
        <p className="live-post-search__error" role="alert">
          {error}
        </p>
      )}

      {/* カルーセル内でも画面全体に表示されるよう body 直下に描画する */}
      {showMyPagePrompt &&
        createPortal(
          <div className="live-post-search__overlay">
            <div
              className="live-post-search__dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="live-post-search-prompt-title"
            >
              <h3 id="live-post-search-prompt-title" className="live-post-search__dialog-title">
                Xアカウントを登録してください
              </h3>
              <p className="live-post-search__dialog-message">
                ライブ当時の投稿を確認するには、マイページで自分のXアカウント名を登録してください。
              </p>
              <div className="live-post-search__dialog-actions">
                <button
                  type="button"
                  className="live-post-search__dialog-cancel"
                  onClick={() => setShowMyPagePrompt(false)}
                >
                  閉じる
                </button>
                <button
                  type="button"
                  className="live-post-search__dialog-confirm"
                  onClick={handleGoToMyPage}
                >
                  マイページで登録する
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export default LivePostSearchButton
