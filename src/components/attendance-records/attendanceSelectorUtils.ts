/**
 * Attendance selector shared helpers (non-component exports).
 */

/** 既定の安定ID接頭辞。選択用fieldsetのIDとして使用する。 */
export const ATTENDANCE_SELECTOR_ID = 'attendance-live-selector'

/** 接頭辞から選択用fieldset、一覧、各操作要素の安定IDを返す。 */
export function getAttendanceSelectorIds(idPrefix: string = ATTENDANCE_SELECTOR_ID) {
  return {
    fieldsetId: idPrefix,
    legendId: `${idPrefix}-legend`,
    listId: `${idPrefix}-list`,
    countId: `${idPrefix}-count`,
    searchId: `${idPrefix}-search`,
    sortId: `${idPrefix}-sort`,
    liveTypeId: `${idPrefix}-type`,
    yearId: `${idPrefix}-year`,
    monthId: `${idPrefix}-month`,
    locationId: `${idPrefix}-location`,
    filterToggleId: `${idPrefix}-filter-toggle`,
    filterDisclosureId: `${idPrefix}-filter-disclosure`,
  }
}

/** 日時を既存LiveCardと同じ `YYYY/M/D` 形式で表示する。解析不能な値はそのまま表示する。 */
export function formatAttendanceDate(dateTime: string): string {
  const date = new Date(dateTime)
  if (Number.isNaN(date.getTime())) return dateTime
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}
