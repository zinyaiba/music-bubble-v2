/**
 * AttendanceTourGroup コンポーネント
 * ツアーを公演地ごとの個別checkboxとして表示する。
 * group headerは表示専用で、ツアー全体を選択するcheckboxを持たない。
 *
 * Requirements: 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 13.3
 */

import { useId } from 'react'
import { LIVE_TYPE_LABELS } from '../../types'
import type { AttendanceSelectableLive } from '../../utils/attendanceLiveFilter'
import { AttendanceLiveOption } from './AttendanceLiveOption'

export interface AttendanceTourGroupProps {
  /** 表示用のツアー名。選択値には使用しない。 */
  tourName: string
  /** 現在の条件で表示される公演（古い順） */
  performances: readonly AttendanceSelectableLive[]
  selectedIds: ReadonlySet<string>
  disabled?: boolean
  onToggle: (liveId: string, checked: boolean) => void
}

export function AttendanceTourGroup({
  tourName,
  performances,
  selectedIds,
  disabled = false,
  onToggle,
}: AttendanceTourGroupProps) {
  const headingId = useId()
  const selectedInGroup = performances.reduce(
    (count, performance) => (selectedIds.has(performance.liveId) ? count + 1 : count),
    0
  )

  return (
    <section className="attendance-tour-group" aria-labelledby={headingId}>
      <div className="attendance-tour-group__header">
        <span className="attendance-option__type live-card__type live-card__type--tour">
          {LIVE_TYPE_LABELS.tour}
        </span>
        <h3 id={headingId} className="attendance-tour-group__title">
          {tourName}
        </h3>
        <span className="attendance-tour-group__count">
          {selectedInGroup}/{performances.length}公演選択
        </span>
      </div>
      <ul className="attendance-tour-group__performances">
        {performances.map((performance) => (
          <li key={performance.liveId} className="attendance-tour-group__performance">
            <AttendanceLiveOption
              item={performance}
              variant="tour-performance"
              checked={selectedIds.has(performance.liveId)}
              disabled={disabled}
              onToggle={onToggle}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

export default AttendanceTourGroup
