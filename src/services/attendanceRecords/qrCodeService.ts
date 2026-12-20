/**
 * QR render specification and Canvas renderer for attendance records.
 *
 * The QR payload is the Canonical Attendance URL only. The image is drawn as a
 * pop, outline-only chestnut (栗) mark in Music Bubble pink: a white panel
 * holding the QR code, the site icon in the center of the code, and an
 * optional name in the chestnut base (座) at the bottom.
 *
 * Display and PNG output share the same drawing; only the bitmap width
 * differs. The image is portrait (`width × width * ATTENDANCE_QR_ASPECT`).
 * Rendering happens on the device (`qrcode` matrix + Canvas 2D). The only image
 * used is the same-origin site icon; no external image or font is used.
 *
 * Failures are converted to a fixed, content-independent code so the URL is
 * never carried by thrown errors or logs.
 */
import QRCode from 'qrcode'
import type { QrDisplayErrorCode } from '../../types/attendanceRecord'

/** Height / width ratio of the chestnut image. */
export const ATTENDANCE_QR_ASPECT = 1.2 as const

/** Maximum number of characters of the optional name drawn below the QR code. */
export const ATTENDANCE_QR_LABEL_MAX_LENGTH = 20 as const

/** Shared render specification for the displayed QR code and the PNG. */
export interface AttendanceQrRenderSpec {
  /** Canonical Attendance URL (the only QR payload). */
  value: string
  /** Optional name drawn in the chestnut base below the QR code. Empty when not set. */
  label: string
}

/** Draws `spec` onto `canvas` at the given bitmap width (injectable in tests). */
export type AttendanceQrCanvasRenderer = (
  canvas: HTMLCanvasElement,
  spec: AttendanceQrRenderSpec,
  width: number
) => Promise<unknown> | void

/** Content-independent error raised when QR rendering fails. */
export class AttendanceQrRenderError extends Error {
  readonly code: QrDisplayErrorCode = 'qr_generation_failed'

  constructor() {
    super('qr_generation_failed')
    this.name = 'AttendanceQrRenderError'
  }
}

/** Trims the name and limits it to `ATTENDANCE_QR_LABEL_MAX_LENGTH` characters. */
export function normalizeAttendanceQrLabel(label: string | undefined): string {
  const chars = Array.from((label ?? '').trim())
  return chars.slice(0, ATTENDANCE_QR_LABEL_MAX_LENGTH).join('')
}

/** Builds the render spec whose sole QR payload is the given Canonical URL. */
export function buildAttendanceQrSpec(canonicalUrl: string, label = ''): AttendanceQrRenderSpec {
  return { value: canonicalUrl, label: normalizeAttendanceQrLabel(label) }
}

/** Display width bounds of the on-page QR canvas in CSS pixels. */
export const QR_DISPLAY_MIN_WIDTH = 160
export const QR_DISPLAY_MAX_WIDTH = 320
const QR_DISPLAY_FALLBACK_WIDTH = 256
const MAX_PIXEL_RATIO = 3

/**
 * Integer bitmap width for the on-page QR canvas, derived from the container
 * width (clamped to 160–320 CSS px, 256 when unknown) and the pixel ratio
 * (capped at 3).
 */
export function computeQrBitmapWidth(containerWidth: number, pixelRatio: number): number {
  const cssWidth =
    Number.isFinite(containerWidth) && containerWidth > 0
      ? Math.min(QR_DISPLAY_MAX_WIDTH, Math.max(QR_DISPLAY_MIN_WIDTH, containerWidth))
      : QR_DISPLAY_FALLBACK_WIDTH
  const ratio =
    Number.isFinite(pixelRatio) && pixelRatio > 0 ? Math.min(pixelRatio, MAX_PIXEL_RATIO) : 1
  return Math.round(cssWidth * ratio)
}

/** Bitmap height for a given width. */
export function getAttendanceQrHeight(width: number): number {
  return Math.round(width * ATTENDANCE_QR_ASPECT)
}

// ============================================
// Chestnut design
// ============================================

// マロバブのデザイントークン（styles/variables.css）に合わせたピンク系
const COLOR_BODY = '#fff1f5'
const COLOR_ICON_BODY = '#ffffff'
const COLOR_OUTLINE = '#f472b6'
const COLOR_HIGHLIGHT = '#fbcfe8'
const COLOR_LABEL = '#831843'
// 読み取りのため、QRのモジュールは白背景に対して十分濃い色にする
const COLOR_MODULE = '#831843'
const COLOR_FINDER = '#be185d'
const COLOR_PANEL = '#ffffff'
const COLOR_PANEL_BORDER = '#f9a8d4'

/** Above this module count, plain square modules are drawn instead of rounded dots. */
const DENSE_MODULE_COUNT = 97

/** H/Q levels are used only while the code stays at or below this module count. */
const MAX_MODULES_FOR_HIGH_LEVEL = 73

/** White space (in modules) between the code and the panel edge. */
const QUIET_ZONE_MODULES = 3

/**
 * Error correction levels tried in order. Higher levels tolerate a larger
 * center icon; long URLs fall back to lower levels.
 */
const LEVELS = [
  { level: 'H', iconRatio: 0.22 },
  { level: 'Q', iconRatio: 0.17 },
  { level: 'M', iconRatio: 0.17 },
] as const

/**
 * Picks the highest error correction level whose code stays at or below
 * `MAX_MODULES_FOR_HIGH_LEVEL` modules (so the center icon fits without making
 * the code too fine to scan). Otherwise uses the lowest level that fits.
 */
function createMatrix(value: string): {
  size: number
  get: (r: number, c: number) => boolean
  iconRatio: number
} {
  let fallback: { size: number; get: (r: number, c: number) => boolean; iconRatio: number } | null =
    null
  for (const { level, iconRatio } of LEVELS) {
    try {
      const { modules } = QRCode.create(value, { errorCorrectionLevel: level })
      const matrix = {
        size: modules.size,
        get: (r: number, c: number) => modules.get(r, c) === 1,
        iconRatio,
      }
      if (level === 'M' || modules.size <= MAX_MODULES_FOR_HIGH_LEVEL) return matrix
      fallback = matrix
    } catch {
      // too long for this level; try the next one
    }
  }
  if (fallback) return fallback
  throw new AttendanceQrRenderError()
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/**
 * Chestnut silhouette in a box of `w × h` at (x, y). The shape is the one of
 * the whole image (unit width 1, height 1.2), scaled to the box.
 */
function chestnutPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const px = (u: number) => x + u * w
  const py = (v: number) => y + (v / ATTENDANCE_QR_ASPECT) * h
  ctx.beginPath()
  ctx.moveTo(px(0.5), py(0.02))
  ctx.bezierCurveTo(px(0.66), py(0.1), px(0.98), py(0.36), px(0.98), py(0.7))
  ctx.bezierCurveTo(px(0.98), py(1.06), px(0.8), py(1.18), px(0.5), py(1.18))
  ctx.bezierCurveTo(px(0.2), py(1.18), px(0.02), py(1.06), px(0.02), py(0.7))
  ctx.bezierCurveTo(px(0.02), py(0.36), px(0.34), py(0.1), px(0.5), py(0.02))
  ctx.closePath()
}

/**
 * Draws an outline-only pop chestnut (Music Bubble pink) into the given box:
 * a pale fill, a thick pink outline, the curved base line, and a small
 * highlight stroke.
 */
function drawChestnut(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lineWidth: number,
  fill: string
): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = COLOR_OUTLINE
  ctx.lineWidth = lineWidth

  // 本体（塗りは淡色、縁取りはピンク）
  chestnutPath(ctx, x, y, w, h)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.stroke()

  // 座の境目（下部のカーブ線）
  ctx.beginPath()
  ctx.moveTo(x + w * 0.1, y + h * 0.84)
  ctx.quadraticCurveTo(x + w / 2, y + h * 0.76, x + w * 0.9, y + h * 0.84)
  ctx.stroke()

  // ハイライト（左上の短い弧）
  ctx.strokeStyle = COLOR_HIGHLIGHT
  ctx.beginPath()
  ctx.moveTo(x + w * 0.2, y + h * 0.36)
  ctx.quadraticCurveTo(x + w * 0.24, y + h * 0.2, x + w * 0.38, y + h * 0.12)
  ctx.stroke()
  ctx.restore()
}
function isFinderModule(row: number, col: number, size: number): boolean {
  const inTop = row < 7
  const inLeft = col < 7
  const inRight = col >= size - 7
  const inBottom = row >= size - 7
  return (inTop && inLeft) || (inTop && inRight) || (inBottom && inLeft)
}

function drawFinder(ctx: CanvasRenderingContext2D, x: number, y: number, m: number): void {
  ctx.fillStyle = COLOR_FINDER
  roundRectPath(ctx, x, y, 7 * m, 7 * m, 2 * m)
  ctx.fill()
  ctx.fillStyle = COLOR_PANEL
  roundRectPath(ctx, x + m, y + m, 5 * m, 5 * m, 1.4 * m)
  ctx.fill()
  ctx.fillStyle = COLOR_FINDER
  roundRectPath(ctx, x + 2 * m, y + 2 * m, 3 * m, 3 * m, 0.9 * m)
  ctx.fill()
}

/** Draws the optional name in the chestnut base (座) below the QR panel. */
function drawLabel(ctx: CanvasRenderingContext2D, label: string, w: number): void {
  if (label === '') return
  // 座の部分（カーブ線の下）は中央付近で幅約0.7w。左右に余白を残して収める
  const maxWidth = w * 0.56
  let fontSize = w * 0.07
  const font = (size: number) =>
    `bold ${size}px "Hiragino Maru Gothic ProN", "Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif`
  ctx.font = font(fontSize)
  const measured = ctx.measureText(label).width
  if (measured > maxWidth) {
    fontSize = Math.max(fontSize * (maxWidth / measured), w * 0.03)
    ctx.font = font(fontSize)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = COLOR_LABEL
  ctx.fillText(label, w / 2, w * 1.07, maxWidth)
}

// ============================================
// Site icon (center of the QR code)
// ============================================

/** マロバブのアプリアイコン（同一オリジンの静的ファイル） */
const SITE_ICON_FILE = 'icon-512.png'

let siteIconPromise: Promise<HTMLImageElement | null> | null = null

/**
 * Loads the site icon once and caches it. Resolves to `null` when it cannot be
 * loaded so the QR code can still be drawn with the fallback icon.
 */
function loadSiteIcon(): Promise<HTMLImageElement | null> {
  if (siteIconPromise) return siteIconPromise
  siteIconPromise = new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null)
      return
    }
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => {
      // 次回の描画で再読み込みできるようにする
      siteIconPromise = null
      resolve(null)
    }
    image.src = `${import.meta.env.BASE_URL}${SITE_ICON_FILE}`
  })
  return siteIconPromise
}

/** Draws the site icon as a rounded square with a pink frame inside the box. */
function drawSiteIcon(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  size: number
): void {
  const frame = Math.max(size * 0.05, 1)
  const inset = frame
  const inner = size - inset * 2
  const radius = inner * 0.22
  ctx.save()
  roundRectPath(ctx, x + inset, y + inset, inner, inner, radius)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, x + inset, y + inset, inner, inner)
  ctx.restore()
  roundRectPath(ctx, x + inset, y + inset, inner, inner, radius)
  ctx.lineWidth = frame
  ctx.strokeStyle = COLOR_PANEL
  ctx.stroke()
}

/**
 * Draws the chestnut QR image for `spec` onto `canvas` (`width × width*1.2`).
 * The site icon is loaded (once) before the canvas is touched, so redraws do
 * not flash an empty canvas. Throws `AttendanceQrRenderError` on any failure.
 */
export async function drawAttendanceChestnutQr(
  canvas: HTMLCanvasElement,
  spec: AttendanceQrRenderSpec,
  width: number
): Promise<void> {
  const matrix = createMatrix(spec.value)
  const siteIcon = await loadSiteIcon()
  const height = getAttendanceQrHeight(width)
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AttendanceQrRenderError()

  ctx.clearRect(0, 0, width, height)

  // 栗の本体
  drawChestnut(ctx, 0, 0, width, height, width * 0.028, COLOR_BODY)

  // 名前（任意）
  drawLabel(ctx, spec.label, width)

  // QRパネル
  const panelSize = width * 0.6
  const panelX = (width - panelSize) / 2
  const panelY = width * 0.32
  ctx.fillStyle = COLOR_PANEL
  roundRectPath(ctx, panelX, panelY, panelSize, panelSize, width * 0.045)
  ctx.fill()
  ctx.lineWidth = width * 0.008
  ctx.strokeStyle = COLOR_PANEL_BORDER
  ctx.stroke()

  // モジュール
  const { size } = matrix
  // モジュール幅は整数pxにそろえ、ぼやけ（読み取り失敗の原因）を防ぐ
  const rawModule = panelSize / (size + QUIET_ZONE_MODULES * 2)
  const m = rawModule >= 2 ? Math.floor(rawModule) : rawModule
  const codeSize = size * m
  const originX = Math.round(panelX + (panelSize - codeSize) / 2)
  const originY = Math.round(panelY + (panelSize - codeSize) / 2)

  // 選択件数が多くモジュールが細かい場合は、読み取りやすさを優先して
  // 角丸の粒をやめ、通常の四角モジュールで描く（中央アイコンは常に描く）
  const dense = size > DENSE_MODULE_COUNT
  const iconRatio = matrix.iconRatio

  // 中央の栗アイコンが覆う範囲（モジュール単位）
  const iconModules = iconRatio > 0 ? Math.ceil(size * iconRatio) : 0
  const iconStart = Math.floor((size - iconModules) / 2)
  const iconEnd = iconStart + iconModules

  ctx.fillStyle = COLOR_MODULE
  const dot = dense ? m : m * 0.9
  const inset = (m - dot) / 2
  const radius = dense ? 0 : dot * 0.35
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!matrix.get(row, col) || isFinderModule(row, col, size)) continue
      if (row >= iconStart && row < iconEnd && col >= iconStart && col < iconEnd) continue
      const x = originX + col * m + inset
      const y = originY + row * m + inset
      if (dense) {
        // 隣接モジュールとの隙間（アンチエイリアスの継ぎ目）を防ぐため少し広げる
        const bleed = Number.isInteger(m) ? 0 : 0.5
        ctx.fillRect(x, y, dot + bleed, dot + bleed)
      } else {
        roundRectPath(ctx, x, y, dot, dot, radius)
        ctx.fill()
      }
    }
  }

  drawFinder(ctx, originX, originY, m)
  drawFinder(ctx, originX + (size - 7) * m, originY, m)
  drawFinder(ctx, originX, originY + (size - 7) * m, m)

  // 中央のアイコン（マロバブのアイコン。読み込めない場合は縁取りの栗）
  if (iconModules === 0) return
  const iconBox = iconModules * m
  const iconX = originX + iconStart * m
  const iconY = originY + iconStart * m
  if (siteIcon) {
    // 周囲に1モジュール分の白い余白を残し、アイコンの絵柄をモジュールと誤認させない
    drawSiteIcon(ctx, siteIcon, iconX + m, iconY + m, iconBox - m * 2)
    return
  }
  // 縁取りがモジュールにかからないよう、線幅ぶん内側に描く
  const iconLine = Math.max(iconBox * 0.07, 1.5)
  const iconH = iconBox - iconLine * 2
  const iconW = iconH / ATTENDANCE_QR_ASPECT
  drawChestnut(
    ctx,
    iconX + (iconBox - iconW) / 2,
    iconY + iconLine,
    iconW,
    iconH,
    iconLine,
    COLOR_ICON_BODY
  )
}

const defaultRenderer: AttendanceQrCanvasRenderer = drawAttendanceChestnutQr

/**
 * Draws the chestnut QR image for `spec` into `canvas` at an integer bitmap
 * `width`. Rejects with `AttendanceQrRenderError` (never the raw exception).
 */
export async function renderAttendanceQr(
  canvas: HTMLCanvasElement,
  spec: AttendanceQrRenderSpec,
  width: number,
  renderer: AttendanceQrCanvasRenderer = defaultRenderer
): Promise<void> {
  if (!Number.isInteger(width) || width <= 0 || spec.value.length === 0) {
    throw new AttendanceQrRenderError()
  }
  try {
    await renderer(canvas, spec, width)
  } catch {
    throw new AttendanceQrRenderError()
  }
}
