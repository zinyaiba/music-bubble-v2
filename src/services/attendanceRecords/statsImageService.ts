/**
 * 参戦記録のまとめをX投稿向けのPNG画像4枚にする。
 *   1枚目: 聴いた曲ランキングとレア曲 / 2枚目: 参戦した地域の地図 / 3枚目: 参戦したライブ一覧
 *   / 4枚目: 年別の参加回数の折れ線グラフ
 *
 * - Xで小さく表示されないよう、1枚ごとの内容を絞って大きく描く（論理サイズで組み、拡大して出力）。
 * - ライブ一覧は1列に収まる件数なら1列にして、幅と高さを内容に合わせて縮める。
 * - 画面のHTMLを写すのではなく、集計結果からCanvasに直接描く。外部画像・フォント・
 *   通信は使わず、端末内だけで生成する。
 * - 失敗は内容を含まない固定のエラーに変換する。
 */
import {
  ATTENDANCE_RARE_SONGS_NOTE,
  ATTENDANCE_TOP_SONGS_NOTE,
  getYearlyChartMax,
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

export type AttendanceStatsImageErrorCode = 'canvas_unavailable' | 'png_blob_failed'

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
// Layout（論理サイズで組み、描画時に拡大する）
// ============================================

const PAD = 48
const GAP = 28
const HEADER_H = 96
const FOOTER_H = 44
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

/**
 * 背景・タイトル・「参戦ライブ N件」・フッターを描き、論理サイズ``w×h``を``scale``倍した
 * canvasを用意する。以降の描画は論理座標で行う。
 */
function prepareCanvas(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  scale: number,
  title: string,
  liveCount: number
): CanvasRenderingContext2D {
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AttendanceStatsImageError('canvas_unavailable')
  ctx.setTransform(scale, 0, 0, scale, 0, 0)

  ctx.fillStyle = C.background
  ctx.fillRect(0, 0, w, h)
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, C.primaryAlpha)
  bg.addColorStop(1, C.secondaryAlpha)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(44)
  ctx.fillStyle = C.primaryDark
  ctx.fillText(fitText(ctx, title, w - PAD * 2 - 240), PAD, HEADER_H / 2 + 4)
  ctx.font = font(26, 'normal')
  ctx.fillStyle = C.textSecondary
  ctx.textAlign = 'right'
  ctx.fillText(`参戦ライブ ${liveCount}件`, w - PAD, HEADER_H / 2 + 4)

  ctx.font = font(22)
  ctx.fillStyle = C.textMuted
  ctx.fillText('マロバブ', w - PAD, h - FOOTER_H / 2)
  return ctx
}

function drawNote(ctx: CanvasRenderingContext2D, text: string, box: Box, color: string): void {
  ctx.font = font(20, 'normal')
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    fitText(ctx, text, box.w - CARD_PAD * 2),
    box.x + CARD_PAD,
    box.y + CARD_PAD + HEADING_H + 6
  )
}

// ============================================
// 1枚目: 聴いた曲ランキング + レア曲
// ============================================

const SONGS_W = 900
const SONGS_SCALE = 1.5

/** 1枚目（曲ランキングとレア曲）をcanvasに描く */
export function drawAttendanceSongsImage(
  canvas: HTMLCanvasElement,
  { stats, liveCount }: AttendanceStatsImageInput
): void {
  const cardW = SONGS_W - PAD * 2
  const topRows = Math.max(stats.topSongs.length, 1)
  const topH = CARD_PAD * 2 + HEADING_H + NOTE_H + topRows * ROW_H
  const hasRare = stats.leastSongs.length > 0
  const rareH = hasRare ? CARD_PAD * 2 + HEADING_H + NOTE_H + stats.leastSongs.length * ROW_H : 0
  const h = HEADER_H + topH + (hasRare ? GAP + rareH : 0) + GAP + FOOTER_H
  const ctx = prepareCanvas(canvas, SONGS_W, h, SONGS_SCALE, '参戦記録のまとめ', liveCount)

  const topBox: Box = { x: PAD, y: HEADER_H, w: cardW, h: topH }
  drawCard(ctx, topBox, 'pink')
  drawHeading(ctx, 'あなたがライブで聴いた曲ランキング', topBox)
  drawNote(ctx, ATTENDANCE_TOP_SONGS_NOTE, topBox, C.textMuted)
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
    const rareBox: Box = { x: PAD, y: topBox.y + topH + GAP, w: cardW, h: rareH }
    drawCard(ctx, rareBox, 'purple')
    drawHeading(ctx, 'あなたがライブで聴いた中でレア曲', rareBox)
    drawNote(ctx, ATTENDANCE_RARE_SONGS_NOTE, rareBox, C.secondaryDark)
    drawSongRows(ctx, stats.leastSongs, rareBox, rareBox.y + CARD_PAD + HEADING_H + NOTE_H, 'rare')
  }
}

// ============================================
// 2枚目: 参戦した地域（地図）
// ============================================

const REGIONS_W = 900
const REGIONS_SCALE = 1.4

/** 2枚目（参戦した地域の地図）をcanvasに描く */
export function drawAttendanceRegionsImage(
  canvas: HTMLCanvasElement,
  { stats, liveCount }: AttendanceStatsImageInput
): void {
  const cardW = REGIONS_W - PAD * 2
  const innerW = cardW - CARD_PAD * 2
  const tile = (innerW - MAP_GAP * (PREFECTURE_GRID_COLS - 1)) / PREFECTURE_GRID_COLS
  const mapH = tile * PREFECTURE_GRID_ROWS + MAP_GAP * (PREFECTURE_GRID_ROWS - 1)

  // 海外の行数は描く前に測る
  const measure = document.createElement('canvas').getContext('2d')
  let overseasLines: string[] = []
  const overseas = overseasText(stats)
  if (measure && overseas) {
    measure.font = font(24, 'normal')
    overseasLines = wrapText(measure, `海外・その他：${overseas}`, innerW, MAX_OVERSEAS_LINES)
  }

  const hasRegions = stats.regions.length > 0
  const cardH = hasRegions
    ? CARD_PAD * 2 + HEADING_H + 8 + mapH + LEGEND_H + overseasLines.length * OVERSEAS_LINE_H
    : CARD_PAD * 2 + HEADING_H + ROW_H
  const h = HEADER_H + cardH + GAP + FOOTER_H
  const ctx = prepareCanvas(canvas, REGIONS_W, h, REGIONS_SCALE, '参戦記録のまとめ', liveCount)

  const box: Box = { x: PAD, y: HEADER_H, w: cardW, h: cardH }
  drawCard(ctx, box, 'plain')
  drawHeading(ctx, 'あなたが参戦した地域', box)
  const mapTop = box.y + CARD_PAD + HEADING_H + 8
  if (!hasRegions) {
    drawEmpty(ctx, '公演地が登録されたライブがありません', box, mapTop + ROW_H / 2)
    return
  }
  const drawnH = drawMap(ctx, stats, box, mapTop, mapH)
  const legendY = mapTop + drawnH + LEGEND_H / 2
  drawLegend(ctx, box, legendY)
  ctx.font = font(24, 'normal')
  ctx.fillStyle = C.text
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  overseasLines.forEach((line, index) => {
    ctx.fillText(
      line,
      box.x + CARD_PAD,
      legendY + LEGEND_H / 2 + OVERSEAS_LINE_H * index + OVERSEAS_LINE_H / 2
    )
  })
}

// ============================================
// 3枚目: 参戦したライブ一覧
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

const LIST_LINE_H = 42
const LIST_COLUMN_GAP = 40
/** 2列表示のときのサイズ（論理） */
const LIST_W = 1600
const LIST_H = 900
/** 1列の行数（2列表示はこの2倍まで） */
const LIST_ROWS = Math.floor((LIST_H - HEADER_H - GAP - FOOTER_H - CARD_PAD * 2) / LIST_LINE_H)
/** 1列表示の幅の範囲（論理） */
const LIST_SINGLE_MIN_W = 640
const LIST_SINGLE_MAX_W = 900
const LIST_SINGLE_SCALE = 1.5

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

function suffixOf(line: LiveListLine): string {
  return line.count > 1 ? `（${line.count}公演）` : ''
}

function drawListLine(
  ctx: CanvasRenderingContext2D,
  line: LiveListLine,
  index: number,
  x: number,
  y: number,
  columnW: number
): void {
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = index % 2 === 0 ? C.primary : C.secondary
  ctx.beginPath()
  ctx.arc(x + 7, y, 6, 0, Math.PI * 2)
  ctx.fill()
  const suffix = suffixOf(line)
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
}

/**
 * 参戦したライブ名の一覧画像をcanvasに描く。
 * 1列に収まる件数なら1列にして、幅と高さを内容に合わせて縮める。
 * 2列でも入りきらない分は「ほかN件」にまとめる。
 */
export function drawAttendanceLiveListImage(
  canvas: HTMLCanvasElement,
  { lives }: AttendanceLiveListImageInput
): void {
  const lines = toLiveListLines(lives)
  const title = '参戦したライブ一覧'

  if (lines.length <= LIST_ROWS) {
    // 1列: いちばん長い行に合わせて幅を決める
    const measure = document.createElement('canvas').getContext('2d')
    let maxLineW = 0
    if (measure) {
      for (const line of lines) {
        measure.font = font(26)
        const titleW = measure.measureText(line.title).width
        measure.font = font(22, 'normal')
        const suffix = suffixOf(line)
        maxLineW = Math.max(
          maxLineW,
          24 + titleW + (suffix ? 6 + measure.measureText(suffix).width : 0)
        )
      }
    }
    const w = Math.round(
      Math.min(LIST_SINGLE_MAX_W, Math.max(LIST_SINGLE_MIN_W, maxLineW + CARD_PAD * 2 + PAD * 2))
    )
    const rows = Math.max(lines.length, 1)
    const cardH = CARD_PAD * 2 + rows * LIST_LINE_H
    const h = HEADER_H + cardH + GAP + FOOTER_H
    const ctx = prepareCanvas(canvas, w, h, LIST_SINGLE_SCALE, title, lives.length)
    const box: Box = { x: PAD, y: HEADER_H, w: w - PAD * 2, h: cardH }
    drawCard(ctx, box, 'purple')
    const columnW = box.w - CARD_PAD * 2
    lines.forEach((line, index) => {
      drawListLine(
        ctx,
        line,
        index,
        box.x + CARD_PAD,
        box.y + CARD_PAD + index * LIST_LINE_H + LIST_LINE_H / 2,
        columnW
      )
    })
    return
  }

  // 2列
  const ctx = prepareCanvas(canvas, LIST_W, LIST_H, 1, title, lives.length)
  const box: Box = {
    x: PAD,
    y: HEADER_H,
    w: LIST_W - PAD * 2,
    h: CARD_PAD * 2 + LIST_ROWS * LIST_LINE_H,
  }
  drawCard(ctx, box, 'purple')
  const columnW = (box.w - CARD_PAD * 2 - LIST_COLUMN_GAP) / 2
  const capacity = LIST_ROWS * 2
  const overflow = lines.length > capacity
  const shown = overflow ? lines.slice(0, capacity - 1) : lines
  // 省略した分は、まとめた公演名ではなくライブの件数で数える
  const hiddenLiveCount = overflow
    ? lines.slice(capacity - 1).reduce((sum, line) => sum + line.count, 0)
    : 0
  const cell = (index: number) => ({
    x: box.x + CARD_PAD + Math.floor(index / LIST_ROWS) * (columnW + LIST_COLUMN_GAP),
    y: box.y + CARD_PAD + (index % LIST_ROWS) * LIST_LINE_H + LIST_LINE_H / 2,
  })
  shown.forEach((line, index) => {
    const { x, y } = cell(index)
    drawListLine(ctx, line, index, x, y, columnW)
  })
  if (overflow) {
    const { x, y } = cell(capacity - 1)
    ctx.font = font(26)
    ctx.fillStyle = C.secondaryDark
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(`ほか ${hiddenLiveCount}件のライブに参加`, x + 24, y + 1)
  }
}

// ============================================
// 4枚目: 年別の参加回数（折れ線グラフ）
// ============================================

const YEARLY_W = 1200
const YEARLY_SCALE = 1.2
const YEARLY_CHART_H = 520
const YEARLY_MAX_X_LABELS = 12

/** 4枚目（年別の参加回数の折れ線グラフ）をcanvasに描く */
export function drawAttendanceYearlyImage(
  canvas: HTMLCanvasElement,
  { stats, liveCount }: AttendanceStatsImageInput
): void {
  const cardW = YEARLY_W - PAD * 2
  const cardH = CARD_PAD * 2 + HEADING_H + YEARLY_CHART_H
  const h = HEADER_H + cardH + GAP + FOOTER_H
  const ctx = prepareCanvas(canvas, YEARLY_W, h, YEARLY_SCALE, '参戦記録のまとめ', liveCount)
  const box: Box = { x: PAD, y: HEADER_H, w: cardW, h: cardH }
  drawCard(ctx, box, 'plain')
  drawHeading(ctx, '年別の参加回数', box)

  const data = stats.yearlyCounts
  const chartTop = box.y + CARD_PAD + HEADING_H
  if (data.length === 0) {
    drawEmpty(ctx, '開催日が登録されたライブがありません', box, chartTop + ROW_H / 2)
    return
  }

  const left = box.x + CARD_PAD + 24
  const right = box.x + box.w - CARD_PAD - 24
  const top = chartTop + 36
  const bottom = chartTop + YEARLY_CHART_H - 44
  const max = getYearlyChartMax(Math.max(...data.map((item) => item.count)))
  const n = data.length
  const px = (index: number) =>
    n === 1 ? (left + right) / 2 : left + ((right - left) * index) / (n - 1)
  const py = (count: number) => bottom - ((bottom - top) * count) / max

  // 基準線（縦軸の目盛り数字は出さない。各点の上に回数を表示する）
  ctx.strokeStyle = C.borderLight
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(left, py(0))
  ctx.lineTo(right, py(0))
  ctx.stroke()

  // 折れ線
  ctx.strokeStyle = C.primaryDark
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  data.forEach((item, index) => {
    if (index === 0) ctx.moveTo(px(index), py(item.count))
    else ctx.lineTo(px(index), py(item.count))
  })
  ctx.stroke()

  // 点・回数・年
  const labelEvery = Math.ceil(n / YEARLY_MAX_X_LABELS)
  data.forEach((item, index) => {
    const x = px(index)
    const y = py(item.count)
    ctx.beginPath()
    ctx.arc(x, y, 8, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = C.primaryDark
    ctx.stroke()

    ctx.font = font(22)
    ctx.fillStyle = C.text
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(String(item.count), x, y - 14)

    if (index % labelEvery === 0 || index === n - 1) {
      ctx.font = font(20, 'normal')
      ctx.fillStyle = C.textSecondary
      ctx.textBaseline = 'top'
      ctx.fillText(String(item.year), x, bottom + 14)
    }
  })
}
// ============================================
// PNGファイル
// ============================================

export const ATTENDANCE_SONGS_FILENAME = 'live-attendance-songs.png' as const
export const ATTENDANCE_REGIONS_FILENAME = 'live-attendance-regions.png' as const
export const ATTENDANCE_LIVE_LIST_FILENAME = 'live-attendance-list.png' as const
export const ATTENDANCE_YEARLY_FILENAME = 'live-attendance-yearly.png' as const

async function canvasToPngFile(canvas: HTMLCanvasElement, filename: string): Promise<File> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob || blob.type !== 'image/png') throw new AttendanceStatsImageError('png_blob_failed')
  return new File([blob], filename, { type: 'image/png' })
}

function drawToFile(draw: (canvas: HTMLCanvasElement) => void, filename: string): Promise<File> {
  const canvas = document.createElement('canvas')
  draw(canvas)
  return canvasToPngFile(canvas, filename)
}

/**
 * 保存する4枚（1: 曲ランキング・レア曲、2: 参戦した地域、3: 参戦したライブ一覧、
 * 4: 年別の参加回数）を作る
 */
export function createAttendanceImageFiles(
  stats: AttendanceStatsImageInput,
  list: AttendanceLiveListImageInput
): Promise<File[]> {
  return Promise.all([
    drawToFile((canvas) => drawAttendanceSongsImage(canvas, stats), ATTENDANCE_SONGS_FILENAME),
    drawToFile((canvas) => drawAttendanceRegionsImage(canvas, stats), ATTENDANCE_REGIONS_FILENAME),
    drawToFile(
      (canvas) => drawAttendanceLiveListImage(canvas, list),
      ATTENDANCE_LIVE_LIST_FILENAME
    ),
    drawToFile((canvas) => drawAttendanceYearlyImage(canvas, stats), ATTENDANCE_YEARLY_FILENAME),
  ])
}
