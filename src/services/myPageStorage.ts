/**
 * マイページ設定の localStorage 永続化
 *
 * 自分の X アカウント名と、ライブ当時の投稿検索のオプションを保持する。
 */

import { DEFAULT_POST_SEARCH_DAYS, POST_SEARCH_DAY_OPTIONS } from '../utils/livePostSearch'

export const MY_PAGE_SETTINGS_KEY = 'myPageSettings'

export interface MyPageSettings {
  /** 自分の X アカウント名（先頭の @ を除いたもの）。未登録は null */
  xAccount: string | null
  /** ライブ開催日の前後何日を検索するか */
  postSearchDays: number
  /** みな実さんのポストも検索に含めるか */
  includeMinamiPosts: boolean
}

export const DEFAULT_MY_PAGE_SETTINGS: MyPageSettings = {
  xAccount: null,
  postSearchDays: DEFAULT_POST_SEARCH_DAYS,
  includeMinamiPosts: true,
}

/** X のユーザー名として有効な形式（英数字とアンダースコア、1〜15文字） */
const X_ACCOUNT_PATTERN = /^[A-Za-z0-9_]{1,15}$/

/**
 * 入力されたアカウント名を正規化する
 * 前後の空白と先頭の @ を取り除く。
 */
export function normalizeXAccount(input: string): string {
  return input.trim().replace(/^@+/, '')
}

/** 正規化済みのアカウント名が X のユーザー名として有効かを判定する */
export function isValidXAccount(account: string): boolean {
  return X_ACCOUNT_PATTERN.test(account)
}

function isValidPostSearchDays(value: unknown): value is number {
  return (POST_SEARCH_DAY_OPTIONS as readonly unknown[]).includes(value)
}

/** 保存済みの設定を読み込む。未設定・破損した項目はデフォルト値で補う */
export function loadMyPageSettings(): MyPageSettings {
  try {
    const raw = localStorage.getItem(MY_PAGE_SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_MY_PAGE_SETTINGS }

    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_MY_PAGE_SETTINGS }

    const stored = parsed as Record<string, unknown>
    const account = typeof stored.xAccount === 'string' ? normalizeXAccount(stored.xAccount) : ''

    return {
      xAccount: isValidXAccount(account) ? account : null,
      postSearchDays: isValidPostSearchDays(stored.postSearchDays)
        ? stored.postSearchDays
        : DEFAULT_MY_PAGE_SETTINGS.postSearchDays,
      includeMinamiPosts:
        typeof stored.includeMinamiPosts === 'boolean'
          ? stored.includeMinamiPosts
          : DEFAULT_MY_PAGE_SETTINGS.includeMinamiPosts,
    }
  } catch {
    return { ...DEFAULT_MY_PAGE_SETTINGS }
  }
}

/**
 * 設定の一部を更新して保存する
 * 保存後の設定を返す。保存に失敗した場合は null を返す。
 */
export function updateMyPageSettings(patch: Partial<MyPageSettings>): MyPageSettings | null {
  const next = { ...loadMyPageSettings(), ...patch }
  try {
    localStorage.setItem(MY_PAGE_SETTINGS_KEY, JSON.stringify(next))
    return next
  } catch {
    return null
  }
}
