/**
 * 歌われた回数を集計するときに、同じ曲として数える楽曲名のまとめ
 *
 * 各グループの先頭を代表の楽曲名とする。楽曲名は完全一致で判定する。
 */
const SONG_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['Rumbling hearts', 'Rumbling hearts 〜far afield ver.〜'],
  ['マブラヴ', 'マブラヴ 〜オルタネイティヴ ver.'],
]

const CANONICAL_TITLE = new Map<string, string>(
  SONG_ALIAS_GROUPS.flatMap((group) => group.map((title) => [title, group[0]] as const))
)

/** 同じ曲として数える楽曲名の代表名を返す。まとめの対象でなければ``null``。 */
export function getSongAliasCanonicalTitle(title: string | undefined): string | null {
  return CANONICAL_TITLE.get((title ?? '').trim()) ?? null
}

/** 2つの楽曲名を、回数の集計で同じ曲として扱うか */
export function isSameSongForCount(a: string | undefined, b: string | undefined): boolean {
  const titleA = (a ?? '').trim()
  const titleB = (b ?? '').trim()
  if (titleA === titleB) return true
  const canonicalA = getSongAliasCanonicalTitle(titleA)
  return canonicalA !== null && canonicalA === getSongAliasCanonicalTitle(titleB)
}
