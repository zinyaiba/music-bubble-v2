/**
 * MyPage コンポーネント
 * マイページ - 自分の X アカウント名と、ライブ当時の投稿検索のオプションを localStorage に保存する
 */

import { useState, useEffect, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnalyticsEvents, trackEvent } from '../services/analyticsService'
import {
  isValidXAccount,
  loadMyPageSettings,
  normalizeXAccount,
  updateMyPageSettings,
} from '../services/myPageStorage'
import { POST_SEARCH_DAY_OPTIONS } from '../utils/livePostSearch'
import { Header } from '../components/common/Header'
import { Navigation } from '../components/common/Navigation'
import './MyPage.css'

/** 他画面から登録を促されて遷移してきた場合の戻り先 */
export interface MyPageNavigationState {
  returnTo?: string
  returnLabel?: string
}

const STORAGE_ERROR_MESSAGE =
  '保存に失敗しました。ブラウザの設定でストレージが有効か確認してください。'

function isInternalPath(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
}

export function MyPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const navigationState = location.state as MyPageNavigationState | null
  const returnTo = isInternalPath(navigationState?.returnTo) ? navigationState.returnTo : null
  const returnLabel = navigationState?.returnLabel || '前のページに戻る'

  const [settings, setSettings] = useState(loadMyPageSettings)
  const [input, setInput] = useState(() => settings.xAccount ?? '')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [optionError, setOptionError] = useState<string | null>(null)

  useEffect(() => {
    trackEvent(AnalyticsEvents.ページ閲覧_マイページ)
  }, [])

  // 登録を促されて来た場合は履歴を戻り、遷移元の状態（戻り先など）を保つ
  const handleBack = useCallback(() => {
    if (returnTo) {
      navigate(-1)
      return
    }
    navigate('/')
  }, [navigate, returnTo])

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const account = normalizeXAccount(input)

      if (!isValidXAccount(account)) {
        setError('アカウント名は半角英数字とアンダースコア（_）の15文字以内で入力してください。')
        setMessage(null)
        return
      }

      const saved = updateMyPageSettings({ xAccount: account })
      if (!saved) {
        setError(STORAGE_ERROR_MESSAGE)
        setMessage(null)
        return
      }

      trackEvent(AnalyticsEvents.マイページ_保存)
      setSettings(saved)
      setInput(account)
      setError(null)
      setMessage('保存しました')
    },
    [input]
  )

  const handleClear = useCallback(() => {
    const saved = updateMyPageSettings({ xAccount: null })
    if (!saved) {
      setError(STORAGE_ERROR_MESSAGE)
      setMessage(null)
      return
    }
    setSettings(saved)
    setInput('')
    setError(null)
    setMessage('登録を削除しました')
  }, [])

  // 検索オプションは変更時にすぐ保存する
  const handleOptionChange = useCallback(
    (patch: { postSearchDays?: number; includeMinamiPosts?: boolean }) => {
      const saved = updateMyPageSettings(patch)
      if (!saved) {
        setOptionError(STORAGE_ERROR_MESSAGE)
        return
      }
      setSettings(saved)
      setOptionError(null)
    },
    []
  )

  const handleNavigate = useCallback(
    (path: string) => {
      navigate(path)
    },
    [navigate]
  )

  return (
    <div className="my-page">
      <Header title="マイページ" showBackButton onBack={handleBack} />

      <main className="my-page__main">
        <section className="my-page__card" aria-labelledby="my-page-post-search-title">
          <h2 id="my-page-post-search-title" className="my-page__card-title">
            ライブ当時の投稿を確認
          </h2>
          <p className="my-page__description">
            ライブ詳細の「ライブ当時の投稿を確認する」で、自分の投稿を検索するために使います。
            登録内容はこの端末のブラウザにのみ保存されます。
          </p>

          {/* Xのアカウント名 */}
          <div className="my-page__subsection">
            <h3 className="my-page__subsection-title">
              <label htmlFor="my-page-x-account">Xのアカウント名</label>
            </h3>

            <form className="my-page__form" onSubmit={handleSubmit} noValidate>
              <div className="my-page__input-wrapper">
                <span className="my-page__input-prefix" aria-hidden="true">
                  @
                </span>
                <input
                  id="my-page-x-account"
                  type="text"
                  className="my-page__input"
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value)
                    setMessage(null)
                  }}
                  placeholder="アカウント名を入力"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={16}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'my-page-x-account-error' : undefined}
                />
              </div>

              {error && (
                <p id="my-page-x-account-error" className="my-page__error" role="alert">
                  {error}
                </p>
              )}
              {message && (
                <p className="my-page__message" role="status">
                  {message}
                </p>
              )}

              <div className="my-page__actions">
                <button type="submit" className="my-page__save-button">
                  保存
                </button>
                {settings.xAccount && (
                  <button type="button" className="my-page__clear-button" onClick={handleClear}>
                    登録を削除
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* 検索オプション */}
          <div className="my-page__subsection">
            <h3 className="my-page__subsection-title">検索オプション</h3>

            {/* 選択肢を常に見せるため、プルダウンではなくボタン型のラジオで選ぶ */}
            <fieldset className="my-page__fieldset">
              <legend className="my-page__label">開催日の前後何日を検索するか</legend>
              <div className="my-page__segmented">
                {POST_SEARCH_DAY_OPTIONS.map((days) => (
                  <label key={days} className="my-page__segment">
                    <input
                      type="radio"
                      name="my-page-post-search-days"
                      className="my-page__segment-input"
                      value={days}
                      checked={settings.postSearchDays === days}
                      onChange={() => handleOptionChange({ postSearchDays: days })}
                    />
                    <span className="my-page__segment-label">{days}日</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="my-page__option-row">
              <span id="my-page-include-minami-label" className="my-page__label">
                みな実さんのポストも表示
              </span>
              <button
                type="button"
                role="switch"
                className="my-page__toggle"
                aria-checked={settings.includeMinamiPosts}
                aria-labelledby="my-page-include-minami-label"
                onClick={() =>
                  handleOptionChange({ includeMinamiPosts: !settings.includeMinamiPosts })
                }
              >
                <span className="my-page__toggle-thumb" aria-hidden="true" />
              </button>
            </div>

            {optionError && (
              <p className="my-page__error" role="alert">
                {optionError}
              </p>
            )}
          </div>

          {settings.xAccount && returnTo && (
            <button type="button" className="my-page__return-button" onClick={handleBack}>
              {returnLabel}
            </button>
          )}
        </section>
      </main>

      <Navigation currentPath="/" onNavigate={handleNavigate} />
    </div>
  )
}

export default MyPage
