/**
 * 参戦記録の集計（聴いた曲の回数ランキングと参戦地域）。
 *
 * - 曲は各ライブのセットリストを1曲1回として数える（同じライブで2回歌われた曲は2回）。
 *   曲の同一判定は`songId`、未登録の場合は曲名で行う。
 * - `songAliases`で同じ曲としてまとめた楽曲名は、代表名の1曲として合算する。
 * - `songs`を渡した場合は、楽曲一覧の「持ち曲」に当たる曲だけを数える。
 *   楽曲一覧に見つからない曲（IDも曲名も一致しない曲）は数えない。
 * - 地域は`tourLocation`を使い、「東京（追加）」「東京②」のような補足を外して同じ地域にまとめる。
 *   都市名（横浜・名古屋・仙台など）は都道府県へ変換する。海外などはそのままの名前で扱う。
 *   公演地が登録されていないライブは地域の集計に含めない。
 * - 同数の並びは決定的にする（ランキング: 曲名順、レア曲: 全ライブでの演奏回数が少ない順→曲名順、
 *   地域: 先に参戦した順）。
 */
import type { Live, SetlistItem, Song } from '../types'
import { toPrefectureName } from './japanPrefectures'
import { getSongAliasCanonicalTitle } from './songAliases'
import { isOwnedSong } from './songOwnership'

export interface AttendanceSongCount {
  key: string
  title: string
  count: number
  /** 同数を同じ順位とした順位（1始まり） */
  rank: number
}

export interface AttendanceRegionCount {
  /** 都道府県名（短い形）、または海外などの地域名 */
  name: string
  count: number
  /** 日本の都道府県ならtrue（タイル地図に塗る対象） */
  isPrefecture: boolean
}

export interface AttendanceStats {
  /** 聴いた回数が多い曲（最大3曲） */
  topSongs: AttendanceSongCount[]
  /** レア曲: 聴いた回数が少ない曲（最大3曲。topSongsに含まれる曲は除く。同数は全履歴で少ない曲が先） */
  leastSongs: AttendanceSongCount[]
  /** 参戦した地域（参戦回数の多い順） */
  regions: AttendanceRegionCount[]
  /** 最も多く参戦した地域（地域がなければnull） */
  topRegion: AttendanceRegionCount | null
}

const RANKING_SIZE = 3

/** 曲ランキングの集計方法の補足 */
export const ATTENDANCE_TOP_SONGS_NOTE = '持ち曲のみ集計'

/** レア曲の集計方法の補足 */
export const ATTENDANCE_RARE_SONGS_NOTE = '持ち曲のみ集計・同数は全ライブで披露が少ない曲を表示'

/** 「東京（追加）」「東京②」「大阪 (昼)」などの補足を外した地域名 */
export function normalizeAttendanceRegion(location: string | undefined): string {
  return (location ?? '')
    .trim()
    .replace(/[（(][^）)]*[）)]\s*$/u, '')
    .replace(/[\u2460-\u2473\u24EA]+$/u, '')
    .trim()
}

function compareTitle(a: string, b: string): number {
  return a.localeCompare(b, 'ja')
}

function withRanks(sorted: Omit<AttendanceSongCount, 'rank'>[]): AttendanceSongCount[] {
  let rank = 0
  let previous: number | null = null
  return sorted.map((song, index) => {
    if (song.count !== previous) {
      rank = index + 1
      previous = song.count
    }
    return { ...song, rank }
  })
}

/** 持ち曲かどうかを判定する関数を楽曲一覧から作る */
function createOwnedMatcher(songs: readonly Song[]): (item: SetlistItem) => boolean {
  const byId = new Map<string, Song>()
  const byTitle = new Map<string, Song>()
  for (const song of songs) {
    byId.set(song.id, song)
    const title = song.title.trim()
    if (title && !byTitle.has(title)) byTitle.set(title, song)
  }
  return (item) => {
    const song =
      (item.songId ? byId.get(item.songId) : undefined) ?? byTitle.get(item.songTitle?.trim() ?? '')
    return song !== undefined && isOwnedSong(song)
  }
}

function countSongs(
  lives: readonly Live[],
  include: (item: SetlistItem) => boolean
): Omit<AttendanceSongCount, 'rank'>[] {
  const counts = new Map<string, { title: string; count: number }>()
  for (const live of lives) {
    for (const item of live.setlist ?? []) {
      if (!include(item)) continue
      const rawTitle = item.songTitle?.trim() ?? ''
      // 同じ曲としてまとめる楽曲名（Rumbling hearts と far afield ver. など）は代表名で数える
      const alias = getSongAliasCanonicalTitle(rawTitle)
      const title = alias ?? rawTitle
      const key = alias
        ? `alias:${alias}`
        : item.songId
          ? `id:${item.songId}`
          : title
            ? `title:${title}`
            : ''
      if (key === '') continue
      const current = counts.get(key)
      if (current) current.count += 1
      else counts.set(key, { title: title || '（曲名未登録）', count: 1 })
    }
  }
  return [...counts.entries()].map(([key, value]) => ({ key, ...value }))
}

function countRegions(lives: readonly Live[]): AttendanceRegionCount[] {
  const regions = new Map<string, { count: number; firstTime: number }>()
  for (const live of lives) {
    const raw = normalizeAttendanceRegion(live.tourLocation)
    if (raw === '') continue
    const name = toPrefectureName(raw) ?? raw
    const time = new Date(live.dateTime).getTime()
    const safeTime = Number.isFinite(time) ? time : Number.POSITIVE_INFINITY
    const current = regions.get(name)
    if (current) {
      current.count += 1
      current.firstTime = Math.min(current.firstTime, safeTime)
    } else {
      regions.set(name, { count: 1, firstTime: safeTime })
    }
  }
  return [...regions.entries()]
    .sort(
      ([nameA, a], [nameB, b]) =>
        b.count - a.count || a.firstTime - b.firstTime || compareTitle(nameA, nameB)
    )
    .map(([name, { count }]) => ({ name, count, isPrefecture: toPrefectureName(name) !== null }))
}

/**
 * 参戦したライブから集計結果を作る。入力は変更しない。
 * - `allSongs`を渡すと、曲のランキングは持ち曲だけに限定する。
 * - `allLives`（登録されている全ライブ）を渡すと、レア曲で回数が同じ曲は
 *   全ライブでの演奏回数が少ない曲を優先する。
 */
export function buildAttendanceStats(
  lives: readonly Live[],
  allSongs?: readonly Song[],
  allLives: readonly Live[] = []
): AttendanceStats {
  const include = allSongs ? createOwnedMatcher(allSongs) : () => true
  const songs = countSongs(lives, include)

  // 全履歴での演奏回数（同じ曲の判定キーで数える）
  const historyCounts = new Map(
    countSongs(allLives, include).map((song) => [song.key, song.count] as const)
  )
  const historyOf = (key: string) => historyCounts.get(key) ?? 0

  const byMost = withRanks(
    [...songs].sort((a, b) => b.count - a.count || compareTitle(a.title, b.title))
  )
  const topSongs = byMost.slice(0, RANKING_SIZE)
  const topKeys = new Set(topSongs.map((song) => song.key))

  const byLeast = withRanks(
    [...songs].sort(
      (a, b) =>
        a.count - b.count || historyOf(a.key) - historyOf(b.key) || compareTitle(a.title, b.title)
    )
  )
  const leastSongs = byLeast.filter((song) => !topKeys.has(song.key)).slice(0, RANKING_SIZE)

  const regions = countRegions(lives)
  return { topSongs, leastSongs, regions, topRegion: regions[0] ?? null }
}
