/**
 * ライブ当時の X 投稿を検索する URL の生成
 */

/** 栗林みな実さんの X アカウント */
export const MINAMI_X_ACCOUNT = 'minamiracle6_6'

/** 前後の検索日数の選択肢 */
export const POST_SEARCH_DAY_OPTIONS = [1, 2, 3, 4, 5] as const

/** 前後の検索日数のデフォルト */
export const DEFAULT_POST_SEARCH_DAYS = 1

export interface LivePostSearchOptions {
  /** 自分の X アカウント名（@ なし） */
  myAccount: string
  /** ライブ日時（ISO 8601） */
  liveDateTime: string
  /** 開催日の前後何日を検索するか */
  days: number
  /** みな実さんの投稿も含めるか */
  includeMinami: boolean
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000

/** UTC の暦日として保持した日付を YYYY-MM-DD に整形する */
function formatSearchDate(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * X の検索クエリを生成する
 * 開催日は日本時間で判定し、検索期間も日本時間の時刻付き形式で指定する。
 * 例: 2025-09-20 開催・前後1日 → since:2025-09-19_00:00:00_JST until:2025-09-21_23:59:59_JST
 * 日付が解釈できない場合は null を返す。
 */
export function buildLivePostSearchQuery(options: LivePostSearchOptions): string | null {
  const liveDate = new Date(options.liveDateTime)
  if (isNaN(liveDate.getTime())) return null

  // 日本時間の暦日を UTC の日付として扱い、日数計算をタイムゾーンに依存させない
  const jst = new Date(liveDate.getTime() + JST_OFFSET_MS)
  const base = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate())
  const dayMs = 24 * 60 * 60 * 1000
  const since = formatSearchDate(new Date(base - options.days * dayMs))
  const until = formatSearchDate(new Date(base + options.days * dayMs))

  const fromClause = options.includeMinami
    ? `(from:${options.myAccount} OR from:${MINAMI_X_ACCOUNT})`
    : `from:${options.myAccount}`

  return `${fromClause} since:${since}_00:00:00_JST until:${until}_23:59:59_JST`
}

/** X の検索ページ URL（最新順）を生成する。日付が解釈できない場合は null */
export function buildLivePostSearchUrl(options: LivePostSearchOptions): string | null {
  const query = buildLivePostSearchQuery(options)
  if (!query) return null

  const params = new URLSearchParams({ q: query, src: 'typed_query', f: 'live' })
  return `https://x.com/search?${params.toString()}`
}
