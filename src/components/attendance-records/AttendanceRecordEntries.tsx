/**
 * AttendanceRecordEntries コンポーネント
 * 解決済み参戦記録の件数、State順のEntry一覧、参照できない選択の件数を表示する
 *
 * Unavailable IDは件数だけを表示し、raw IDやリンクを表示しない。
 *
 * Requirements: 6.4, 6.5, 6.9, 6.14, 6.15, 12.12, 12.13
 */

import type { AttendanceRecord } from '../../types/attendanceRecord'
import { AttendanceEntryCard } from './AttendanceEntryCard'
import './AttendanceEntryCard.css'

export interface AttendanceRecordEntriesProps {
  record: AttendanceRecord
}

export function AttendanceRecordEntries({ record }: AttendanceRecordEntriesProps) {
  const { entries, unavailableLiveIds } = record

  return (
    <section className="attendance-entries" aria-label="参戦したライブ">
      <p className="attendance-entries__count">参戦ライブ {entries.length}件</p>

      {unavailableLiveIds.length > 0 && (
        <p className="attendance-entries__unavailable">
          現在のライブ情報から参照できない記録が{unavailableLiveIds.length}件あります。
        </p>
      )}

      {entries.length > 0 && (
        <ol className="attendance-entries__list">
          {entries.map((entry) => (
            <li key={entry.live.id} className="attendance-entries__item">
              <AttendanceEntryCard entry={entry} />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export default AttendanceRecordEntries
