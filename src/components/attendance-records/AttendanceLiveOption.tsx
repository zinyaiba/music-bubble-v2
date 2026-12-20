/**
 * AttendanceLiveOption コンポーネント
 * 参戦記録作成用の1公演分のnative checkboxと可視label
 *
 * Requirements: 2.3, 2.4, 3.1, 3.7, 13.3, 13.16
 */

import { LIVE_TYPE_LABELS } from '../../types'
import type { AttendanceSelectableLive } from '../../utils/attendanceLiveFilter'
import { formatAttendanceDate } from './attendanceSelectorUtils'
// 種別バッジの配色を既存ライブカードと揃える
import '../live/LiveCard.css'

export interface AttendanceLiveOptionProps {
  item: AttendanceSelectableLive
  checked: boolean
  disabled?: boolean
  /** ツアー内公演では公演名と種別をgroup headerで見せ、labelには非表示テキストで含める */
  variant: 'live' | 'tour-performance'
  onToggle: (liveId: string, checked: boolean) => void
}

export function AttendanceLiveOption({
  item,
  checked,
  disabled = false,
  variant,
  onToggle,
}: AttendanceLiveOptionProps) {
  const { live, liveId, performanceLocation } = item
  const typeLabel = LIVE_TYPE_LABELS[live.liveType] ?? live.liveType
  const formattedDate = formatAttendanceDate(live.dateTime)
  const isTourPerformance = variant === 'tour-performance'

  return (
    <label
      className={`attendance-option${checked ? ' attendance-option--checked' : ''}${
        isTourPerformance ? ' attendance-option--performance' : ''
      }`}
    >
      <input
        type="checkbox"
        className="attendance-option__checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onToggle(liveId, event.currentTarget.checked)}
      />
      <span className="attendance-option__body">
        {isTourPerformance ? (
          <>
            <span className="attendance-option__header">
              <span className="attendance-option__location attendance-option__location--primary">
                {performanceLocation}
              </span>
              <span className="attendance-option__datetime">{formattedDate}</span>
            </span>
            <span className="sr-only">
              {live.title} {typeLabel}
            </span>
            <span className="attendance-option__venue">{live.venueName}</span>
          </>
        ) : (
          <>
            <span className="attendance-option__header">
              <span
                className={`attendance-option__type live-card__type live-card__type--${live.liveType}`}
              >
                {typeLabel}
              </span>
              {live.tourLocation && (
                <span className="attendance-option__location">{live.tourLocation}</span>
              )}
            </span>
            <span className="attendance-option__title">{live.title}</span>
            <span className="attendance-option__venue">{live.venueName}</span>
            <span className="attendance-option__datetime">{formattedDate}</span>
          </>
        )}
      </span>
    </label>
  )
}

export default AttendanceLiveOption
