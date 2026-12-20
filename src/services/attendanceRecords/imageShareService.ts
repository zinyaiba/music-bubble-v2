/**
 * 参戦記録のまとめ画像を、端末の共有メニュー（Web Share API）で文章と一緒に共有する。
 *
 * - ``navigator.share``はタップ（ユーザー操作）の中で呼ぶ必要があるため、画像ファイルは
 *   呼び出し側で事前に作っておき、この関数は同期的に``share``を呼ぶ。
 * - 共有メニューで画像を共有できない端末では``unsupported``を返し、代わりの処理は呼び出し側が行う。
 * - ブラウザの例外は内容を含まない固定のエラーに変換する。
 */

export type AttendanceImageShareResult =
  | { kind: 'shared' }
  | { kind: 'cancelled' }
  | { kind: 'unsupported' }

export class AttendanceImageShareError extends Error {
  readonly code = 'image_share_failed' as const

  constructor() {
    super('image_share_failed')
    this.name = 'AttendanceImageShareError'
  }
}

/** 実際に共有するファイルで、共有メニューが画像を受け付けるか確かめる */
export function canShareAttendanceImage(file: File, navigatorLike: Navigator = navigator): boolean {
  try {
    return (
      typeof navigatorLike.share === 'function' &&
      typeof navigatorLike.canShare === 'function' &&
      navigatorLike.canShare({ files: [file] }) === true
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

/**
 * 画像と文章を共有メニューで共有する。タップのハンドラから同期的に呼ぶこと
 * （``share``の呼び出しまでにawaitを挟まない）。
 */
export function shareAttendanceImage(
  file: File,
  text: string,
  navigatorLike: Navigator = navigator
): Promise<AttendanceImageShareResult> {
  if (!canShareAttendanceImage(file, navigatorLike)) {
    return Promise.resolve({ kind: 'unsupported' })
  }
  let sharing: Promise<void>
  try {
    sharing = navigatorLike.share({ files: [file], text })
  } catch {
    return Promise.reject(new AttendanceImageShareError())
  }
  return sharing.then(
    (): AttendanceImageShareResult => ({ kind: 'shared' }),
    (error: unknown): AttendanceImageShareResult => {
      if (isAbortError(error)) return { kind: 'cancelled' }
      throw new AttendanceImageShareError()
    }
  )
}
