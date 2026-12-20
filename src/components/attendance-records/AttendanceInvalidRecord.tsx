/**
 * AttendanceInvalidRecord コンポーネント
 * 無効な参戦記録URLの理由と、New Create Stateの作成画面を開く操作だけを表示する
 *
 * 理由は固定文言だけで、URLや復号値を表示しない。作成画面へはstateもqueryも渡さない。
 *
 * Requirements: 6.16, 6.17, 6.18, 12.12, 12.13
 */

import { Link } from 'react-router-dom'
import type { AttendanceReadFailureCode } from '../../types/attendanceRecord'
import {
  ATTENDANCE_NEW_CREATE_ROUTE,
  getAttendanceInvalidReasonMessage,
} from '../../utils/attendanceViewResolution'
import './AttendanceEntryCard.css'

export interface AttendanceInvalidRecordProps {
  code: AttendanceReadFailureCode
}

export function AttendanceInvalidRecord({ code }: AttendanceInvalidRecordProps) {
  return (
    <section className="attendance-invalid" aria-labelledby="attendance-invalid-title">
      <h2 id="attendance-invalid-title" className="attendance-invalid__title">
        この参戦記録は表示できません
      </h2>
      <p className="attendance-invalid__reason">{getAttendanceInvalidReasonMessage(code)}</p>
      <Link className="attendance-invalid__action" to={ATTENDANCE_NEW_CREATE_ROUTE}>
        新しく参戦記録を作成
      </Link>
    </section>
  )
}

export default AttendanceInvalidRecord
