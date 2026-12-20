/**
 * 参戦記録の画像保存（セトリ予想ビンゴの「画像で保存する」と同じ方式）
 *
 * - 端末の共有メニュー（Web Share API）で画像を共有できる場合は、共有メニューを開く。
 *   iPhoneでは「画像を保存」で写真アプリへ保存できる。複数枚はまとめて1回で渡す。
 * - 共有できない端末（多くのパソコンのブラウザ）では、PNGをダウンロードする。
 * - 共有メニューを閉じた場合は``cancelled``。ブラウザの例外は内容を含まない固定のエラーにする。
 */
import { downloadPngBlob } from '../browser/pngDownloadService'

export type AttendanceImageSaveResult =
  | { kind: 'shared' }
  | { kind: 'downloaded' }
  | { kind: 'cancelled' }

export class AttendanceImageShareError extends Error {
  readonly code = 'image_share_failed' as const

  constructor() {
    super('image_share_failed')
    this.name = 'AttendanceImageShareError'
  }
}

/** 実際に渡すファイルで、共有メニューが画像を受け付けるか確かめる */
export function canShareAttendanceImages(
  files: readonly File[],
  navigatorLike: Navigator = navigator
): boolean {
  try {
    return (
      files.length > 0 &&
      typeof navigatorLike.share === 'function' &&
      typeof navigatorLike.canShare === 'function' &&
      navigatorLike.canShare({ files: [...files] }) === true
    )
  } catch {
    return false
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  )
}

/** 共有メニューで画像を渡す。使えない場合はPNGを1枚ずつダウンロードする。 */
export async function shareOrDownloadAttendanceImages(
  files: readonly File[],
  navigatorLike: Navigator = navigator,
  download: (blob: Blob, filename: string) => void = downloadPngBlob
): Promise<AttendanceImageSaveResult> {
  if (canShareAttendanceImages(files, navigatorLike)) {
    try {
      await navigatorLike.share({ files: [...files] })
      return { kind: 'shared' }
    } catch (error) {
      if (isAbortError(error)) return { kind: 'cancelled' }
      throw new AttendanceImageShareError()
    }
  }
  try {
    for (const file of files) download(file, file.name)
  } catch {
    throw new AttendanceImageShareError()
  }
  return { kind: 'downloaded' }
}
