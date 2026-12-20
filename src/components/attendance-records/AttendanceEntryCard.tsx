/**
 * AttendanceEntryCard コンポーネント
 * 参戦記録に含まれる1公演を、既存ライブ詳細ページへの実在リンクとして表示する
 *
 * - リンク先は解決済みrepository Liveの`id`だけから構築し、URLから復号した
 *   raw IDを直接hrefへ使わない。
 * - 公演名、種別、日時、会場名、公演地はReact text nodeとして表示する。
 * - ツアー公演では公演地未登録時も会場名をPerformance Locationとして表示する。
 *
 * Requirements: 6.6, 6.7, 6.8, 6.10, 12.12, 12.13, 13.18
 */

import { Link } from 'react-router-dom'
import { LIVE_TYPE_LABELS } from '../../types'
import type { AttendanceEntry } from '../../types/attendanceRecord'
import { getPerformanceLocation } from '../../utils/attendanceResolver'
import { formatAttendanceDate } from './attendanceSelectorUtils'
// 種別バッジの配色を既存ライブカードと揃える
import '../live/LiveCard.css'
import './AttendanceEntryCard.css'

export interface AttendanceEntryCardProps {
  entry: AttendanceEntry
}

/** basename相対のライブ詳細パス。解決済みLiveのIDだけから生成する。 */
function buildAttendanceEntryDetailPath(live: AttendanceEntry['live']): string {
  return `/lives/${encodeURIComponent(live.id)}`
}

export function AttendanceEntryCard({ entry }: AttendanceEntryCardProps) {
  const { live } = entry
  const typeLabel = LIVE_TYPE_LABELS[live.liveType] ?? live.liveType
  const formattedDate = formatAttendanceDate(live.dateTime)
  const location =
    live.liveType === 'tour' ? getPerformanceLocation(live) : live.tourLocation || null

  return (
    <Link
      className="attendance-entry-card"
      to={buildAttendanceEntryDetailPath(live)}
      // ライブ詳細の戻るボタンで参戦記録ページへ戻れるようにする
      state={{ fromAttendanceRecord: true }}
    >
      <span className="attendance-entry-card__header">
        <span className={`live-card__type live-card__type--${live.liveType}`}>{typeLabel}</span>
        <span className="attendance-entry-card__datetime">{formattedDate}</span>
      </span>
      <span className="attendance-entry-card__title">{live.title}</span>
      {location && (
        <span className="attendance-entry-card__location">
          <span className="attendance-entry-card__label">公演地</span> {location}
        </span>
      )}
      <span className="attendance-entry-card__venue">
        <span className="attendance-entry-card__label">会場</span> {live.venueName}
      </span>
    </Link>
  )
}

export default AttendanceEntryCard
