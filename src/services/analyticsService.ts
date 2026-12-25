/**
 * Firebase Analytics サービス
 * サイトの使用状況をトラッキング
 *
 * イベント名は日本語で分かりやすく設定
 */

import { logEvent } from 'firebase/analytics'
import type { Analytics } from 'firebase/analytics'
import { getAnalyticsInstance, getAnalyticsReady } from '../config/firebase'

/**
 * イベント名の定義（日本語）
 */
export const AnalyticsEvents = {
  // ページ閲覧
  ページ閲覧_トップ: 'ページ閲覧_トップ',
  ページ閲覧_曲一覧: 'ページ閲覧_曲一覧',
  ページ閲覧_曲詳細: 'ページ閲覧_曲詳細',
  ページ閲覧_曲編集: 'ページ閲覧_曲編集',
  ページ閲覧_カラオケ一覧: 'ページ閲覧_カラオケ一覧',
  ページ閲覧_カラオケ詳細: 'ページ閲覧_カラオケ詳細',
  ページ閲覧_カラオケ編集: 'ページ閲覧_カラオケ編集',
  ページ閲覧_タグ一覧: 'ページ閲覧_タグ一覧',
  ページ閲覧_タグ登録: 'ページ閲覧_タグ登録',
  ページ閲覧_お知らせ: 'ページ閲覧_お知らせ',
  ページ閲覧_ライブ一覧: 'ページ閲覧_ライブ一覧',
  ページ閲覧_ライブ詳細: 'ページ閲覧_ライブ詳細',
  ページ閲覧_ライブ編集: 'ページ閲覧_ライブ編集',
  ページ閲覧_ツアー詳細: 'ページ閲覧_ツアー詳細',
  ページ閲覧_年表: 'ページ閲覧_年表',
  ページ閲覧_セトリビンゴ作成: 'ページ閲覧_セトリビンゴ作成',
  ページ閲覧_セトリビンゴプレビュー: 'ページ閲覧_セトリビンゴプレビュー',
  ページ閲覧_マイページ: 'ページ閲覧_マイページ',

  // 曲関連アクション
  曲_検索実行: '曲_検索実行',
  曲_フィルター適用: '曲_フィルター適用',
  曲_ソート変更: '曲_ソート変更',
  曲_詳細表示: '曲_詳細表示',
  曲_編集開始: '曲_編集開始',
  曲_保存完了: '曲_保存完了',
  曲_新規作成: '曲_新規作成',
  曲_Spotify再生: '曲_Spotify再生',

  // カラオケ関連アクション
  カラオケ_検索実行: 'カラオケ_検索実行',
  カラオケ_ソート変更: 'カラオケ_ソート変更',
  カラオケ_フィルター適用: 'カラオケ_フィルター適用',
  カラオケ_詳細表示: 'カラオケ_詳細表示',
  カラオケ_編集開始: 'カラオケ_編集開始',
  カラオケ_保存完了: 'カラオケ_保存完了',
  カラオケ_新規作成: 'カラオケ_新規作成',
  カラオケ_削除: 'カラオケ_削除',

  // タグ関連アクション
  タグ_検索実行: 'タグ_検索実行',
  タグ_詳細表示: 'タグ_詳細表示',
  タグ_登録開始: 'タグ_登録開始',
  タグ_登録完了: 'タグ_登録完了',
  タグ_編集開始: 'タグ_編集開始',
  タグ_編集完了: 'タグ_編集完了',
  タグ_削除: 'タグ_削除',

  // ライブ関連アクション
  ライブ_検索実行: 'ライブ_検索実行',
  ライブ_ソート変更: 'ライブ_ソート変更',
  ライブ_詳細表示: 'ライブ_詳細表示',
  ライブ_編集開始: 'ライブ_編集開始',
  ライブ_保存完了: 'ライブ_保存完了',
  ライブ_新規作成: 'ライブ_新規作成',
  ライブ_削除: 'ライブ_削除',
  ライブ_関連リンク遷移: 'ライブ_関連リンク遷移',
  ライブ_当時の投稿検索: 'ライブ_当時の投稿検索',
  マイページ_保存: 'マイページ_保存',
  ツアー_詳細表示: 'ツアー_詳細表示',
  ツアー_公演切替: 'ツアー_公演切替',

  // 年表関連アクション
  年表_ソート変更: '年表_ソート変更',
  年表_年移動: '年表_年移動',

  // セトリビンゴ関連アクション
  セトリビンゴ_曲数変更: 'セトリビンゴ_曲数変更',
  セトリビンゴ_デザイン変更: 'セトリビンゴ_デザイン変更',
  セトリビンゴ_作成完了: 'セトリビンゴ_作成完了',
  セトリビンゴ_編集開始: 'セトリビンゴ_編集開始',
  セトリビンゴ_共有完了: 'セトリビンゴ_共有完了',
  セトリビンゴ_エラー: 'セトリビンゴ_エラー',
  セトリビンゴ_再試行: 'セトリビンゴ_再試行',
  セトリビンゴ_復旧開始: 'セトリビンゴ_復旧開始',

  // バブル関連
  バブル_タップ: 'バブル_タップ',
  バブル_ドラッグ: 'バブル_ドラッグ',

  // ナビゲーション
  ナビ_メニュー開閉: 'ナビ_メニュー開閉',
  ナビ_ページ遷移: 'ナビ_ページ遷移',

  // エラー・その他
  エラー発生: 'エラー発生',
  オフライン検出: 'オフライン検出',
  オンライン復帰: 'オンライン復帰',
} as const

export type AnalyticsEventName = (typeof AnalyticsEvents)[keyof typeof AnalyticsEvents]

function sendEvent(
  analytics: Analytics,
  eventName: AnalyticsEventName | string,
  params?: Record<string, string | number | boolean>
): void {
  try {
    logEvent(analytics, eventName, params)

    if (import.meta.env.DEV) {
      console.log(`📊 [Analytics] ${eventName}`, params || '')
    }
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn('📊 Analytics イベント送信エラー:', error)
    }
  }
}

/**
 * カスタムイベントをログに記録。
 * Analytics初期化中のイベントは、初期化完了後に送信する。
 */
export function trackEvent(
  eventName: AnalyticsEventName | string,
  params?: Record<string, string | number | boolean>
): void {
  const analytics = getAnalyticsInstance()

  if (analytics) {
    sendEvent(analytics, eventName, params)
    return
  }

  void getAnalyticsReady().then((readyAnalytics) => {
    if (readyAnalytics) {
      sendEvent(readyAnalytics, eventName, params)
    } else if (import.meta.env.DEV) {
      console.log(`📊 [Analytics Mock] ${eventName}`, params || '')
    }
  })
}

/**
 * ページ閲覧をトラッキング
 */
export function trackPageView(
  pageName: string,
  additionalParams?: Record<string, string | number>
): void {
  trackEvent(`ページ閲覧_${pageName}` as AnalyticsEventName, {
    page_title: pageName,
    ...additionalParams,
  })
}

/**
 * 検索アクションをトラッキング
 */
export function trackSearch(
  searchType: '曲' | 'タグ' | 'ライブ' | 'カラオケ',
  searchTerm: string
): void {
  let eventName: AnalyticsEventName
  switch (searchType) {
    case '曲':
      eventName = AnalyticsEvents.曲_検索実行
      break
    case 'タグ':
      eventName = AnalyticsEvents.タグ_検索実行
      break
    case 'ライブ':
      eventName = AnalyticsEvents.ライブ_検索実行
      break
    case 'カラオケ':
      eventName = AnalyticsEvents.カラオケ_検索実行
      break
  }
  trackEvent(eventName, {
    search_term: searchTerm,
  })
}

/**
 * エラーをトラッキング
 */
export function trackError(errorType: string, errorMessage: string, context?: string): void {
  trackEvent(AnalyticsEvents.エラー発生, {
    error_type: errorType,
    error_message: errorMessage.slice(0, 100), // 長すぎるメッセージは切り詰め
    ...(context && { context }),
  })
}

/**
 * オフライン/オンライン状態をトラッキング
 */
export function trackConnectivityChange(isOnline: boolean): void {
  trackEvent(isOnline ? AnalyticsEvents.オンライン復帰 : AnalyticsEvents.オフライン検出)
}
