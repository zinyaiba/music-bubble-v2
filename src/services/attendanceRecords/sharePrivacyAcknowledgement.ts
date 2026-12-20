/**
 * 参戦記録X共有のprivacy notice確認済みフラグ。
 *
 * 同一SPA browsing contextだけで保持するmodule memoryのbooleanで、
 * local/session storage、IndexedDB、Cookie、Cacheへは書き込まない。
 * ページ再読み込みや新しいタブでは未確認に戻る。
 *
 * Requirements: 12.2, 12.7
 */

let acknowledged = false

/** 現在の閲覧コンテキストでprivacy noticeを確認済みかどうか。 */
export function isSharePrivacyAcknowledged(): boolean {
  return acknowledged
}

/** 利用者がprivacy noticeで共有を続行したことを記録する。 */
export function acknowledgeSharePrivacy(): void {
  acknowledged = true
}

/** テスト専用: 確認済みフラグを未確認へ戻す。 */
export function resetSharePrivacyAcknowledgementForTest(): void {
  acknowledged = false
}
