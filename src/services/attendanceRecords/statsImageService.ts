/**
 * 参戦記録のまとめ（曲ランキング・レア曲・参戦地域の地図）と、参戦したライブ名の一覧を
 * X投稿向けのPNG画像にする。
 *
 * - Xのタイムラインで切り取られずに全体が表示される16:9（1600×900px）の横長で描く。
 *   左に曲ランキングとレア曲、右に参戦地域の地図を並べる。
 * - 画面のHTMLを写すのではなく、集計結果からCanvasに直接描く。外部画像・フォント・
 *   通信は使わず、端末内だけで生成する。
 * - 失敗は内容を含まない固定のエラーに変換する。
 */
import {
  ATTENDANCE_RARE_SONGS_NOTE,
  ATTENDANCE_TOP_SONGS_NOTE,
  type AttendanceSongCount,
  type AttendanceStats,
} from '../../utils/attendanceStats'
import {
  getPrefectureShadeLevel,
  PREFECTURE_GRID_COLS,
  PREFECTURE_GRID_ROWS,
  PREFECTURE_SHADE_LEVELS,
  PREFECTURE_TILES,
} from '../../utils/japanPrefectures'
import { downloadPngBlob } from '../browser/pngDownloadService'

/** X投稿向けの画像サイズ（16:9） */
export const ATTENDANCE_STATS_IMAGE_WIDTH = 1600 as const
export const ATTENDANCE_STATS_IMAGE_HEIGHT = 900 as const
export const ATTENDANCE_STATS_FILENAME = 'live-attendance-summary.png' as const
export const ATTENDANCE_LIVE_LIST_FILENAME = 'live-attendance-list.png' as const

export type AttendanceStatsImageErrorCode =
  | 'canvas_unavailable'
  | 'png_blob_failed'
  | 'download_failed'

export class AttendanceStatsImageError extends Error {
  readonly code: AttendanceStatsImageErrorCode

  constructor(code: AttendanceStatsImageErrorCode) {
    super(code)
    this.name = 'AttendanceStatsImageError'
    this.code = code
  }
}

export interface AttendanceStatsImageInput {
  stats: AttendanceStats
  /** 参戦ライブの件数 */
  liveCount: number
}

// ============================================
// Colors（styles/variables.css と同じ値）
// ============================================

const C = {
  background: '#fdf2f8',
  surface: '#ffffff',
  text: '#831843',
  textSecondary: '#9d174d',
  textMuted: '#be185d',
  textDisabled: '#f9a8d4',
  primary: '#f472b6',
  primaryLight: '#f9a8d4',
  primaryDark: '#ec4899',
  primaryAlpha: 'rgba(244, 114, 182, 0.2)',
  secondary: '#a78bfa',
  secondaryLight: '#c4b5fd',
  secondaryDark: '#8b5cf6',
  secondaryAlpha: 'rgba(167, 139, 250, 0.2)',
  borderLight: '#fbcfe8',
  backgroundLighter: '#fbcfe8',
} as const

/** 地図タイルの段階ごとの背景色・文字色（AttendancePrefectureMap.cssと同じ） */
const TILE_COLORS: readonly { fill: string; text: string }[] = [
  { fill: C.surface, text: C.textDisabled },
  { fill: C.backgroundLighter, text: C.text },
  { fill: C.primaryLight, text: C.text },
  { fill: C.primaryDark, text: '#ffffff' },
  { fill: C.textMuted, text: '#ffffff' },
]

const FONT_FAMILY =
  '"Hiragino Maru Gothic ProN", "Hiragino Sans", "Yu Gothic", "Meiryo", "Noto Sans JP", sans-serif'

function font(size: number, weight: 'normal' | 'bold' = 'bold'): string {
  return `${weight} ${size}px ${FONT_FAMILY}`
}

// ============================================
// Layout（1600×900）
// ============================================

const W = ATTENDANCE_STATS_IMAGE_WIDTH
const H = ATTENDANCE_STATS_IMAGE_HEIGHT
const PAD = 48
const GAP = 28
const HEADER_H = 96
const FOOTER_H = 44
const CONTENT_TOP = HEADER_H
const CONTENT_H = H - HEADER_H - FOOTER_H
const LEFT_W = 760
const RIGHT_X = PAD + LEFT_W + GAP
const RIGHT_W = W - PAD - RIGHT_X
const CARD_PAD = 28
const HEADING_H = 48
const NOTE_H = 26
const ROW_H = 60
const MAP_GAP = 5
const LEGEND_H = 40
const OVERSEAS_LINE_H = 34
const MAX_OVERSEAS_LINES = 2

interface Box {
  x: number
  y: number
  w: number
  h: number
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/** 幅に収まらない文字列を「…」で切る */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const chars = Array.from(text)
  while (chars.length > 0 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) {
    chars.pop()
  }
  return `${chars.join('')}…`
}

/** 幅に合わせて1文字単位で折り返し、最大行数を超える分は最後の行を「…」で切る */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines: string[] = []
  let line = ''
  for (const char of Array.from(text)) {
    if (line !== '' && ctx.measureText(line + char).width > maxWidth) {
      lines.push(line)
      line = char
    } else {
      line += char
    }
  }
  if (line !== '') lines.push(line)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = fitText(ctx, `${kept[maxLines - 1]}…`, maxWidth)
  return kept
}

function gradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  from: string,
  to: string
) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h)
  g.addColorStop(0, from)
  g.addColorStop(1, to)
  return g
}

type Accent = 'pink' | 'purple' | 'plain'

function drawCard(ctx: CanvasRenderingContext2D, box: Box, accent: Accent): void {
  const { x, y, w, h } = box
  ctx.save()
  ctx.shadowColor = 'rgba(131, 24, 67, 0.12)'
  ctx.shadowBlur = 14
  ctx.shadowOffsetY = 4
  roundRect(ctx, x, y, w, h, 20)
  ctx.fillStyle = C.surface
  ctx.fill()
  ctx.restore()

  if (accent !== 'plain') {
    ctx.save()
    roundRect(ctx, x, y, w, h, 20)
    ctx.clip()
    const g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h * 0.6)
    g.addColorStop(0, accent === 'pink' ? C.primaryAlpha : C.secondaryAlpha)
    g.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = accent === 'pink' ? C.primary : C.secondary
    ctx.fillRect(x, y, 8, h)
    ctx.restore()
  }

  roundRect(ctx, x, y, w, h, 20)
  ctx.lineWidth = 2
  ctx.strokeStyle =
    accent === 'purple' ? C.secondaryLight : accent === 'pink' ? C.primaryLight : C.borderLight
  ctx.stroke()
}

function drawHeading(ctx: CanvasRenderingContext2D, text: string, box: Box): void {
  const x = box.x + CARD_PAD
  ctx.font = font(30)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(text).width
  ctx.fillStyle = gradient(ctx, x, 0, width, 0, C.primaryDark, C.secondaryDark)
  ctx.fillText(fitText(ctx, text, box.w - CARD_PAD * 2), x, box.y + CARD_PAD + HEADING_H / 2)
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  right: number,
  centerY: number,
  fill: string,
  color: string
): number {
  ctx.font = font(24)
  const w = ctx.measureText(text).width + 28
  const h = 40
  roundRect(ctx, right - w, centerY - h / 2, w, h, h / 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, right - w / 2, centerY + 1)
  return w
}

function drawSongRows(
  ctx: CanvasRenderingContext2D,
  songs: readonly AttendanceSongCount[],
  box: Box,
  top: number,
  kind: 'rank' | 'rare'
): void {
  const left = box.x + CARD_PAD
  const right = box.x + box.w - CARD_PAD
  songs.forEach((song, index) => {
    const cy = top + ROW_H * index + ROW_H / 2

    let markW: number
    if (kind === 'rank') {
      const label = `${song.rank}位`
      ctx.font = font(24)
      markW = Math.max(ctx.measureText(label).width + 28, 76)
      const h = 42
      roundRect(ctx, left, cy - h / 2, markW, h, h / 2)
      const [from, to, color] =
        index === 0
          ? [C.primaryDark, C.secondaryDark, '#ffffff']
          : index === 2
            ? [C.primaryLight, C.secondaryLight, C.text]
            : [C.primary, C.secondary, '#ffffff']
      ctx.fillStyle = gradient(ctx, left, 0, markW, 0, from, to)
      ctx.fill()
      ctx.fillStyle = color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, left + markW / 2, cy + 1)
    } else {
      ctx.font = font(30)
      ctx.fillStyle = C.secondaryDark
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText('★', left, cy)
      markW = 36
    }

    const pillW = drawPill(
      ctx,
      `${song.count}回`,
      right,
      cy,
      kind === 'rank' ? C.primaryAlpha : C.secondaryAlpha,
      kind === 'rank' ? C.textSecondary : C.secondaryDark
    )

    ctx.font = font(32)
    ctx.fillStyle = C.text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const titleX = left + markW + 18
    ctx.fillText(fitText(ctx, song.title, right - pillW - 18 - titleX), titleX, cy + 1)
  })
}

function drawEmpty(ctx: CanvasRenderingContext2D, text: string, box: Box, y: number): void {
  ctx.font = font(26, 'normal')
  ctx.fillStyle = C.textSecondary
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(fitText(ctx, text, box.w - CARD_PAD * 2), box.x + CARD_PAD, y)
}

function drawMap(
  ctx: CanvasRenderingContext2D,
  stats: AttendanceStats,
  box: Box,
  top: number,
  availableH: number
): number {
  const innerW = box.w - CARD_PAD * 2
  // 幅と高さの両方に収まるタイルサイズ
  const tile = Math.min(
    (innerW - MAP_GAP * (PREFECTURE_GRID_COLS - 1)) / PREFECTURE_GRID_COLS,
    (availableH - MAP_GAP * (PREFECTURE_GRID_ROWS - 1)) / PREFECTURE_GRID_ROWS
  )
  const mapW = tile * PREFECTURE_GRID_COLS + MAP_GAP * (PREFECTURE_GRID_COLS - 1)
  const mapH = tile * PREFECTURE_GRID_ROWS + MAP_GAP * (PREFECTURE_GRID_ROWS - 1)
  const left = box.x + CARD_PAD + (innerW - mapW) / 2

  const counts = new Map(
    stats.regions
      .filter((region) => region.isPrefecture)
      .map((region) => [region.name, region.count])
  )
  const max = Math.max(0, ...counts.values())
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = font(Math.round(tile * 0.36))
  for (const prefecture of PREFECTURE_TILES) {
    const x = left + prefecture.col * (tile + MAP_GAP)
    const y = top + prefecture.row * (tile + MAP_GAP)
    const level = getPrefectureShadeLevel(counts.get(prefecture.name) ?? 0, max)
    const colors = TILE_COLORS[level]
    roundRect(ctx, x, y, tile, tile, 8)
    ctx.fillStyle = colors.fill
    ctx.fill()
    if (level === 0) {
      ctx.lineWidth = 2
      ctx.strokeStyle = C.borderLight
      ctx.stroke()
    }
    ctx.fillStyle = colors.text
    ctx.fillText(prefecture.label, x + tile / 2, y + tile / 2 + 1, tile - 4)
  }
  return mapH
}

function drawLegend(ctx: CanvasRenderingContext2D, box: Box, centerY: number): void {
  const right = box.x + box.w - CARD_PAD
  ctx.font = font(22, 'normal')
  ctx.fillStyle = C.textSecondary
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillText('多い', right, centerY)
  let x = right - ctx.measureText('多い').width - 10
  for (let level = PREFECTURE_SHADE_LEVELS; level >= 1; level--) {
    x -= 24
    roundRect(ctx, x, centerY - 12, 24, 24, 5)
    ctx.fillStyle = TILE_COLORS[level].fill
    ctx.fill()
    x -= 5
  }
  ctx.fillStyle = C.textSecondary
  ctx.fillText('少ない', x - 5, centerY)
}

function overseasText(stats: AttendanceStats): string {
  return stats.regions
    .filter((region) => !region.isPrefecture)
    .map((region) => `${region.name}（${region.count}回）`)
    .join('、')
}

/** まとめ画像（1600×900）をcanvasに描く */
export function drawAttendanceStatsImage(
  canvas: HTMLCanvasElement,
  { stats, liveCount }: AttendanceStatsImageInput
): void {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AttendanceStatsImageError('canvas_unavailable')

  // 背景（ピンク→パープル）
  ctx.fillStyle = C.background
  ctx.fillRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, C.primaryAlpha)
  bg.addColorStop(1, C.secondaryAlpha)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // タイトル
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(46)
  ctx.fillStyle = gradient(ctx, PAD, 0, 420, 0, C.primaryDark, C.secondaryDark)
  ctx.fillText('参戦記録のまとめ', PAD, HEADER_H / 2 + 4)
  ctx.font = font(28, 'normal')
  ctx.fillStyle = C.textSecondary
  ctx.textAlign = 'right'
  ctx.fillText(`参戦ライブ ${liveCount}件`, W - PAD, HEADER_H / 2 + 4)

  // ---- 左: 曲ランキング + レア曲 ----
  const hasRare = stats.leastSongs.length > 0
  const topRows = Math.max(stats.topSongs.length, 1)
  const topH = CARD_PAD * 2 + HEADING_H + NOTE_H + topRows * ROW_H
  const topBox: Box = {
    x: PAD,
    y: CONTENT_TOP,
    w: LEFT_W,
    h: hasRare ? topH : CONTENT_H,
  }
  drawCard(ctx, topBox, 'pink')
  drawHeading(ctx, 'あなたがライブで聴いた曲ランキング', topBox)
  ctx.font = font(20, 'normal')
  ctx.fillStyle = C.textMuted
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(ATTENDANCE_TOP_SONGS_NOTE, topBox.x + CARD_PAD, topBox.y + CARD_PAD + HEADING_H + 6)
  const topRowsY = topBox.y + CARD_PAD + HEADING_H + NOTE_H
  if (stats.topSongs.length > 0) {
    drawSongRows(ctx, stats.topSongs, topBox, topRowsY, 'rank')
  } else {
    drawEmpty(
      ctx,
      '持ち曲のセットリストが登録されたライブがありません',
      topBox,
      topRowsY + ROW_H / 2
    )
  }

  if (hasRare) {
    const rareBox: Box = {
      x: PAD,
      y: topBox.y + topBox.h + GAP,
      w: LEFT_W,
      h: CONTENT_H - topBox.h - GAP,
    }
    drawCard(ctx, rareBox, 'purple')
    drawHeading(ctx, 'あなたがライブで聴いた中でレア曲', rareBox)
    ctx.font = font(20, 'normal')
    ctx.fillStyle = C.secondaryDark
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      fitText(ctx, ATTENDANCE_RARE_SONGS_NOTE, rareBox.w - CARD_PAD * 2),
      rareBox.x + CARD_PAD,
      rareBox.y + CARD_PAD + HEADING_H + 6
    )
    drawSongRows(ctx, stats.leastSongs, rareBox, rareBox.y + CARD_PAD + HEADING_H + NOTE_H, 'rare')
  }

  // ---- 右: 参戦した地域 ----
  const mapBox: Box = { x: RIGHT_X, y: CONTENT_TOP, w: RIGHT_W, h: CONTENT_H }
  drawCard(ctx, mapBox, 'plain')
  drawHeading(ctx, 'あなたが参戦した地域', mapBox)
  const mapTop = mapBox.y + CARD_PAD + HEADING_H + 8
  if (stats.regions.length > 0) {
    ctx.font = font(24, 'normal')
    const overseas = overseasText(stats)
    const overseasLines = overseas
      ? wrapText(ctx, `海外・その他：${overseas}`, mapBox.w - CARD_PAD * 2, MAX_OVERSEAS_LINES)
      : []
    const mapAvailableH =
      mapBox.y + mapBox.h - CARD_PAD - mapTop - LEGEND_H - overseasLines.length * OVERSEAS_LINE_H
    const mapH = drawMap(ctx, stats, mapBox, mapTop, mapAvailableH)
    const legendY = mapTop + mapH + LEGEND_H / 2
    drawLegend(ctx, mapBox, legendY)
    ctx.font = font(24, 'normal')
    ctx.fillStyle = C.text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    overseasLines.forEach((line, index) => {
      ctx.fillText(
        line,
        mapBox.x + CARD_PAD,
        legendY + LEGEND_H / 2 + OVERSEAS_LINE_H * index + OVERSEAS_LINE_H / 2
      )
    })
  } else {
    drawEmpty(ctx, '公演地が登録されたライブがありません', mapBox, mapTop + ROW_H / 2)
  }

  // フッター
  ctx.font = font(24)
  ctx.fillStyle = C.textMuted
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillText('マロバブ', W - PAD, H - FOOTER_H / 2)
}

/** まとめ画像をPNGのFileとして作る（共有メニューへ渡す用） */
export async function createAttendanceStatsImageFile(
  input: AttendanceStatsImageInput
): Promise<File> {
  const canvas = document.createElement('canvas')
  drawAttendanceStatsImage(canvas, input)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob || blob.type !== 'image/png') throw new AttendanceStatsImageError('png_blob_failed')
  return new File([blob], ATTENDANCE_STATS_FILENAME, { type: 'image/png' })
}

/** PNGのBlob（File）を保存する */
export function downloadAttendanceStatsImage(blob: Blob): void {
  try {
    downloadPngBlob(blob, ATTENDANCE_STATS_FILENAME)
  } catch {
    throw new AttendanceStatsImageError('download_failed')
  }
}

/** まとめ画像を生成してPNGで保存する */
export async function saveAttendanceStatsImage(input: AttendanceStatsImageInput): Promise<void> {
  downloadAttendanceStatsImage(await createAttendanceStatsImageFile(input))
}

// ============================================
// 参戦したライブ一覧の画像（1600×900）
// ============================================

export interface AttendanceLiveListImageInput {
  /** 参戦したライブ（公演名と日時だけを使う） */
  lives: readonly { title: string; dateTime: string }[]
}

interface LiveListLine {
  title: string
  /** 同じ公演名（ツアーの各公演など）の件数 */
  count: number
}

const LIST_COLUMNS = 2
const LIST_LINE_H = 42
const LIST_COLUMN_GAP = 40

/** 新しい順に並べ、同じ公演名はまとめる */
function toLiveListLines(lives: AttendanceLiveListImageInput['lives']): LiveListLine[] {
  const time = (value: string) => {
    const t = new Date(value).getTime()
    return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY
  }
  const lines = new Map<string, LiveListLine>()
  for (const live of [...lives].sort((a, b) => time(b.dateTime) - time(a.dateTime))) {
    const title = live.title.trim()
    if (title === '') continue
    const current = lines.get(title)
    if (current) current.count += 1
    else lines.set(title, { title, count: 1 })
  }
  return [...lines.values()]
}

/** 参戦したライブ名の一覧画像をcanvasに描く。入りきらない分は「ほかN件」にまとめる。 */
export function drawAttendanceLiveListImage(
  canvas: HTMLCanvasElement,
  { lives }: AttendanceLiveListImageInput
): void {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AttendanceStatsImageError('canvas_unavailable')

  ctx.fillStyle = C.background
  ctx.fillRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, C.primaryAlpha)
  bg.addColorStop(1, C.secondaryAlpha)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // タイトル
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(46)
  // グラデーションを使わず、シンプルなピンク一色で描く
  ctx.fillStyle = C.primaryDark
  ctx.fillText('参戦したライブ一覧', PAD, HEADER_H / 2 + 4)
  ctx.font = font(28, 'normal')
  ctx.fillStyle = C.textSecondary
  ctx.textAlign = 'right'
  ctx.fillText(`参戦ライブ ${lives.length}件`, W - PAD, HEADER_H / 2 + 4)

  const box: Box = { x: PAD, y: CONTENT_TOP, w: W - PAD * 2, h: CONTENT_H }
  drawCard(ctx, box, 'purple')

  const lines = toLiveListLines(lives)
  const innerW = box.w - CARD_PAD * 2
  const columnW = (innerW - LIST_COLUMN_GAP * (LIST_COLUMNS - 1)) / LIST_COLUMNS
  const rows = Math.floor((box.h - CARD_PAD * 2) / LIST_LINE_H)
  const capacity = rows * LIST_COLUMNS
  const overflow = lines.length > capacity
  const shown = overflow ? lines.slice(0, capacity - 1) : lines
  // 省略した分は、まとめた公演名ではなくライブの件数で数える
  const hiddenLiveCount = overflow
    ? lines.slice(capacity - 1).reduce((sum, line) => sum + line.count, 0)
    : 0

  const cellPosition = (index: number) => {
    const column = Math.floor(index / rows)
    const row = index % rows
    return {
      x: box.x + CARD_PAD + column * (columnW + LIST_COLUMN_GAP),
      y: box.y + CARD_PAD + row * LIST_LINE_H + LIST_LINE_H / 2,
    }
  }

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  shown.forEach((line, index) => {
    const { x, y } = cellPosition(index)
    ctx.fillStyle = index % 2 === 0 ? C.primary : C.secondary
    ctx.beginPath()
    ctx.arc(x + 7, y, 6, 0, Math.PI * 2)
    ctx.fill()
    const suffix = line.count > 1 ? `（${line.count}公演）` : ''
    ctx.font = font(22, 'normal')
    const suffixW = suffix ? ctx.measureText(suffix).width : 0
    ctx.font = font(26)
    ctx.fillStyle = C.text
    const titleX = x + 24
    const title = fitText(ctx, line.title, columnW - 24 - suffixW - (suffix ? 6 : 0))
    ctx.fillText(title, titleX, y + 1)
    if (suffix) {
      const titleW = ctx.measureText(title).width
      ctx.font = font(22, 'normal')
      ctx.fillStyle = C.textSecondary
      ctx.fillText(suffix, titleX + titleW + 6, y + 2)
    }
  })

  if (overflow) {
    const { x, y } = cellPosition(capacity - 1)
    ctx.font = font(26)
    ctx.fillStyle = C.secondaryDark
    ctx.fillText(`ほか ${hiddenLiveCount}件のライブに参加`, x + 24, y + 1)
  }

  ctx.font = font(24)
  ctx.fillStyle = C.textMuted
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillText('マロバブ', W - PAD, H - FOOTER_H / 2)
}

/** ライブ一覧の画像を生成してPNGで保存する */
export async function saveAttendanceLiveListImage(
  input: AttendanceLiveListImageInput
): Promise<void> {
  const canvas = document.createElement('canvas')
  drawAttendanceLiveListImage(canvas, input)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob || blob.type !== 'image/png') throw new AttendanceStatsImageError('png_blob_failed')
  try {
    downloadPngBlob(blob, ATTENDANCE_LIVE_LIST_FILENAME)
  } catch {
    throw new AttendanceStatsImageError('download_failed')
  }
}
