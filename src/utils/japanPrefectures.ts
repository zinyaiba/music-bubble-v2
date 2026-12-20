/**
 * 都道府県のタイル型日本地図の配置と、公演地名から都道府県への変換
 *
 * - 都道府県名は「都・府・県」を付けない短い形（北海道はそのまま）で扱う。
 * - 公演地に都市名が登録されている場合は、対応する都道府県へ変換する。
 */

export interface PrefectureTile {
  /** 短い都道府県名（例: 東京、神奈川、北海道） */
  name: string
  /** タイル内に表示する略称（最大2文字） */
  label: string
  col: number
  row: number
}

/** タイル地図の列数・行数 */
export const PREFECTURE_GRID_COLS = 13
export const PREFECTURE_GRID_ROWS = 12

/** 都道府県のタイル配置（col: 西→東、row: 北→南） */
export const PREFECTURE_TILES: readonly PrefectureTile[] = [
  { name: '北海道', label: '北海', col: 12, row: 0 },
  { name: '青森', label: '青森', col: 12, row: 1 },
  { name: '秋田', label: '秋田', col: 11, row: 2 },
  { name: '岩手', label: '岩手', col: 12, row: 2 },
  { name: '石川', label: '石川', col: 8, row: 3 },
  { name: '富山', label: '富山', col: 9, row: 3 },
  { name: '新潟', label: '新潟', col: 10, row: 3 },
  { name: '山形', label: '山形', col: 11, row: 3 },
  { name: '宮城', label: '宮城', col: 12, row: 3 },
  { name: '福井', label: '福井', col: 7, row: 4 },
  { name: '岐阜', label: '岐阜', col: 8, row: 4 },
  { name: '長野', label: '長野', col: 9, row: 4 },
  { name: '群馬', label: '群馬', col: 10, row: 4 },
  { name: '栃木', label: '栃木', col: 11, row: 4 },
  { name: '福島', label: '福島', col: 12, row: 4 },
  { name: '島根', label: '島根', col: 2, row: 5 },
  { name: '鳥取', label: '鳥取', col: 3, row: 5 },
  { name: '兵庫', label: '兵庫', col: 4, row: 5 },
  { name: '京都', label: '京都', col: 5, row: 5 },
  { name: '滋賀', label: '滋賀', col: 6, row: 5 },
  { name: '三重', label: '三重', col: 7, row: 5 },
  { name: '愛知', label: '愛知', col: 8, row: 5 },
  { name: '山梨', label: '山梨', col: 9, row: 5 },
  { name: '埼玉', label: '埼玉', col: 10, row: 5 },
  { name: '茨城', label: '茨城', col: 11, row: 5 },
  { name: '山口', label: '山口', col: 1, row: 6 },
  { name: '広島', label: '広島', col: 2, row: 6 },
  { name: '岡山', label: '岡山', col: 3, row: 6 },
  { name: '大阪', label: '大阪', col: 4, row: 6 },
  { name: '奈良', label: '奈良', col: 5, row: 6 },
  { name: '和歌山', label: '和歌', col: 6, row: 6 },
  { name: '静岡', label: '静岡', col: 8, row: 6 },
  { name: '神奈川', label: '神奈', col: 9, row: 6 },
  { name: '東京', label: '東京', col: 10, row: 6 },
  { name: '千葉', label: '千葉', col: 11, row: 6 },
  { name: '佐賀', label: '佐賀', col: 0, row: 7 },
  { name: '福岡', label: '福岡', col: 1, row: 7 },
  { name: '愛媛', label: '愛媛', col: 2, row: 7 },
  { name: '香川', label: '香川', col: 3, row: 7 },
  { name: '長崎', label: '長崎', col: 0, row: 8 },
  { name: '大分', label: '大分', col: 1, row: 8 },
  { name: '高知', label: '高知', col: 2, row: 8 },
  { name: '徳島', label: '徳島', col: 3, row: 8 },
  { name: '熊本', label: '熊本', col: 0, row: 9 },
  { name: '宮崎', label: '宮崎', col: 1, row: 9 },
  { name: '鹿児島', label: '鹿児', col: 0, row: 10 },
  { name: '沖縄', label: '沖縄', col: 0, row: 11 },
]

const PREFECTURE_NAMES = new Set(PREFECTURE_TILES.map((tile) => tile.name))

/** 公演地に登録されている都市名 → 都道府県 */
const CITY_TO_PREFECTURE: Readonly<Record<string, string>> = {
  札幌: '北海道',
  仙台: '宮城',
  さいたま: '埼玉',
  大宮: '埼玉',
  幕張: '千葉',
  横浜: '神奈川',
  川崎: '神奈川',
  相模原: '神奈川',
  金沢: '石川',
  浜松: '静岡',
  名古屋: '愛知',
  神戸: '兵庫',
  博多: '福岡',
  北九州: '福岡',
}

/**
 * 公演地名を都道府県名へ変換する。都道府県に当たらない（海外など）場合はnull。
 * 「東京都」「大阪府」「神奈川県」のような正式名も受け付ける。
 */
export function toPrefectureName(location: string): string | null {
  const name = location.trim()
  if (PREFECTURE_NAMES.has(name)) return name
  const withoutSuffix = name.replace(/[都府県]$/u, '')
  if (withoutSuffix !== name && PREFECTURE_NAMES.has(withoutSuffix)) return withoutSuffix
  return CITY_TO_PREFECTURE[name] ?? null
}

/** 地図の濃さの段階数（参戦なしの0を除く） */
export const PREFECTURE_SHADE_LEVELS = 4

/**
 * 参戦回数を1〜4の濃さの段階へ変換する（0回は0）。
 * 1地域だけ突出して多い場合でも差が見えるよう、最多回数を基準に対数で段階を分ける。
 */
export function getPrefectureShadeLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0
  const ratio = Math.log(count + 1) / Math.log(max + 1)
  return Math.min(PREFECTURE_SHADE_LEVELS, Math.max(1, Math.ceil(ratio * PREFECTURE_SHADE_LEVELS)))
}
