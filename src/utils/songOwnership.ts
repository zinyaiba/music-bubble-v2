/**
 * 「持ち曲」の判定（楽曲一覧の「持ち曲」フィルタと同じ定義）
 *
 * 対象アーティストの単独名義で、原曲アーティストが登録されていない曲。
 */
import type { Song } from '../types'

/** 持ち曲として部分一致で判定するアーティスト名 */
const OWNED_ARTIST_NAME_PARTS = [
  '栗林みな実',
  'exige',
  'SoutherN',
  'Star☆Pierce',
  'ワイルド三人娘',
] as const

/** カバー曲（原曲アーティストが登録されている）かチェック */
export function isCoverSong(song: Song): boolean {
  return !!song.originalArtists && song.originalArtists.length > 0
}

/** 持ち曲（対象アーティストの単独名義、かつ原曲アーティスト未登録）かチェック */
export function isOwnedSong(song: Song): boolean {
  if (!song.artists || song.artists.length !== 1 || isCoverSong(song)) {
    return false
  }
  const artist = song.artists[0]
  return artist === 'Minami' || OWNED_ARTIST_NAME_PARTS.some((name) => artist.includes(name))
}
