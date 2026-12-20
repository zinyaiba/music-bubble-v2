/**
 * AttendanceLiveSelector コンポーネント
 * 参戦記録作成用のcontrolledなライブ選択一覧
 *
 * - 検索・絞り込み・並び替えは親が所有する `filters` で制御する。
 * - 選択集合は親が所有する `selectedIds` で制御し、条件変更で非表示になった
 *   Liveの選択もそのまま保持される（このコンポーネントは集合を変更しない）。
 * - ツアーは公演ごとに独立したcheckboxを持ち、group headerにはcheckboxを置かない。
 *
 * - 検索・絞り込みはライブ一覧（LiveList）と同じコンパクトな2段構成で常時表示し、
 *   一覧だけをスクロールさせる（絞り込みは固定ヘッダとして常に操作できる）。
 *
 * Requirements: 2.3–2.9, 3.1–3.12, 13.3–13.5, 13.13, 13.16
 */

import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import type { Live, LiveType } from '../../types'
import { LIVE_TYPE_LABELS } from '../../types'
import type { AttendanceFilterState, AttendanceSortOrder } from '../../types/attendanceRecord'
import {
  DEFAULT_ATTENDANCE_FILTERS,
  filterAttendanceLives,
  getAttendanceFilterOptions,
  getAttendanceYearGroups,
  projectAttendanceDisplayItems,
} from '../../utils/attendanceLiveFilter'
import { AttendanceClearConfirmDialog } from './AttendanceClearConfirmDialog'
import { AttendanceLiveOption } from './AttendanceLiveOption'
import { AttendanceTourGroup } from './AttendanceTourGroup'
import { ATTENDANCE_SELECTOR_ID, getAttendanceSelectorIds } from './attendanceSelectorUtils'
import './AttendanceLiveSelector.css'

export interface AttendanceLiveSelectorProps {
  lives: readonly Live[]
  filters: AttendanceFilterState
  selectedIds: ReadonlySet<string>
  /** 選択エラー要素のID。指定時は選択一覧の `aria-describedby` に関連付ける。 */
  selectionErrorId?: string
  disabled?: boolean
  /** 安定IDの接頭辞（既定: `attendance-live-selector`） */
  idPrefix?: string
  onFiltersChange: (filters: AttendanceFilterState) => void
  onToggle: (liveId: string, checked: boolean) => void
  /** 指定IDをまとめて選択/解除する。指定時だけ年単位の一括選択ボタンを表示する。 */
  onToggleMany?: (liveIds: readonly string[], checked: boolean) => void
  /** 全選択を解除する。指定時だけ確認dialog付きの「選択を全解除」ボタンを表示する。 */
  onClearAll?: () => void
}

const SORT_OPTIONS: { value: AttendanceSortOrder; label: string }[] = [
  { value: 'newest', label: '新しい順' },
  { value: 'oldest', label: '古い順' },
]

function hasActiveFilters(filters: AttendanceFilterState): boolean {
  return (
    filters.query !== DEFAULT_ATTENDANCE_FILTERS.query ||
    filters.liveType !== DEFAULT_ATTENDANCE_FILTERS.liveType ||
    filters.year !== DEFAULT_ATTENDANCE_FILTERS.year ||
    filters.month !== DEFAULT_ATTENDANCE_FILTERS.month ||
    filters.location !== DEFAULT_ATTENDANCE_FILTERS.location ||
    filters.sort !== DEFAULT_ATTENDANCE_FILTERS.sort
  )
}

const ICON_PROPS = {
  className: 'attendance-selector__control-icon',
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

export function AttendanceLiveSelector({
  lives,
  filters,
  selectedIds,
  selectionErrorId,
  disabled = false,
  idPrefix = ATTENDANCE_SELECTOR_ID,
  onFiltersChange,
  onToggle,
  onToggleMany,
  onClearAll,
}: AttendanceLiveSelectorProps) {
  const ids = getAttendanceSelectorIds(idPrefix)
  const clearButtonRef = useRef<HTMLButtonElement>(null)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)

  // 選択肢は全Liveから作り、条件変更で選択中の値が消えないようにする
  const options = useMemo(() => getAttendanceFilterOptions(lives), [lives])
  // 年単位の一括選択は絞り込み条件に関係なく、その年の全公演を対象にする
  const yearGroups = useMemo(() => getAttendanceYearGroups(lives), [lives])
  const filteredLives = useMemo(() => filterAttendanceLives(lives, filters), [lives, filters])
  const displayItems = useMemo(
    () => projectAttendanceDisplayItems(filteredLives, filters.sort),
    [filteredLives, filters.sort]
  )

  const update = (patch: Partial<AttendanceFilterState>) =>
    onFiltersChange({ ...filters, ...patch })

  const handleSelect =
    (key: 'liveType' | 'year' | 'month' | 'location' | 'sort') =>
    (event: ChangeEvent<HTMLSelectElement>) =>
      update({ [key]: event.currentTarget.value } as Partial<AttendanceFilterState>)

  const clearFilters = () => onFiltersChange({ ...DEFAULT_ATTENDANCE_FILTERS })
  const describedBy = [ids.countId, selectionErrorId].filter(Boolean).join(' ')

  return (
    <div className="attendance-selector">
      {/* 検索・絞り込み・並び替え（固定表示） */}
      <div className="attendance-selector__filters">
        <div className="attendance-selector__search-row">
          <div className="attendance-selector__search-wrapper">
            <svg
              className="attendance-selector__search-icon"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              id={ids.searchId}
              type="search"
              className="attendance-selector__search-input"
              placeholder="公演名、会場名、地域など"
              aria-label="ライブを検索"
              value={filters.query}
              disabled={disabled}
              onChange={(event) => update({ query: event.currentTarget.value })}
            />
          </div>
          <span className="attendance-selector__result-count">{filteredLives.length}公演</span>
        </div>

        <div className="attendance-selector__controls">
          <div className="attendance-selector__controls-row">
            <svg {...ICON_PROPS}>
              <line x1="12" y1="5" x2="12" y2="19" />
              <polyline points="19 12 12 19 5 12" />
            </svg>
            <select
              id={ids.sortId}
              className="attendance-selector__select attendance-selector__select--sort"
              aria-label="並び順"
              value={filters.sort}
              disabled={disabled}
              onChange={handleSelect('sort')}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <svg {...ICON_PROPS}>
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            <select
              id={ids.liveTypeId}
              className="attendance-selector__select attendance-selector__select--type"
              aria-label="カテゴリ"
              value={filters.liveType}
              disabled={disabled}
              onChange={handleSelect('liveType')}
            >
              <option value="all">カテゴリ</option>
              {(Object.keys(LIVE_TYPE_LABELS) as LiveType[]).map((liveType) => (
                <option key={liveType} value={liveType}>
                  {LIVE_TYPE_LABELS[liveType]}
                </option>
              ))}
            </select>
            {/* 選択の全解除（誤タップ防止のため確認dialogを挟む）。行数を節約するため同じ行の右端に置く */}
            {onClearAll && (
              <button
                ref={clearButtonRef}
                type="button"
                className="attendance-selector__clear-selection"
                disabled={disabled || selectedIds.size === 0}
                onClick={() => setClearConfirmOpen(true)}
              >
                選択を全解除
              </button>
            )}{' '}
          </div>

          <div className="attendance-selector__controls-row">
            <svg {...ICON_PROPS}>
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <select
              id={ids.yearId}
              className="attendance-selector__select attendance-selector__select--date"
              aria-label="年"
              value={filters.year}
              disabled={disabled}
              onChange={handleSelect('year')}
            >
              <option value="all">年</option>
              {options.years.map((year) => (
                <option key={year} value={year}>
                  {year}年
                </option>
              ))}
            </select>
            <select
              id={ids.monthId}
              className="attendance-selector__select attendance-selector__select--date"
              aria-label="月"
              value={filters.month}
              disabled={disabled}
              onChange={handleSelect('month')}
            >
              <option value="all">月</option>
              {options.months.map((month) => (
                <option key={month} value={month}>
                  {month}月
                </option>
              ))}
            </select>
            <select
              id={ids.locationId}
              className="attendance-selector__select attendance-selector__select--date"
              aria-label="地域"
              value={filters.location}
              disabled={disabled}
              onChange={handleSelect('location')}
            >
              <option value="all">地域</option>
              {options.locations.map((location) => (
                <option key={location} value={location}>
                  {location}
                </option>
              ))}
            </select>
            {hasActiveFilters(filters) && (
              <button
                type="button"
                className="attendance-selector__clear-icon-button"
                disabled={disabled}
                onClick={clearFilters}
                aria-label="条件をクリア"
                title="条件をクリア"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polygon
                    points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"
                    stroke="currentColor"
                  />
                  <line x1="18" y1="6" x2="6" y2="18" stroke="#e74c3c" />
                  <line x1="6" y1="6" x2="18" y2="18" stroke="#e74c3c" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* 年単位の一括選択。押すとその年の全公演を選択し、全選択済みなら解除する */}
        {onToggleMany && yearGroups.length > 0 && (
          <div
            className="attendance-selector__year-bulk"
            role="group"
            aria-label="年でまとめて選択"
          >
            <span className="attendance-selector__year-bulk-label" aria-hidden="true">
              年で一括選択
            </span>
            <div className="attendance-selector__year-bulk-list">
              {yearGroups.map(({ year, liveIds }) => {
                const allSelected = liveIds.every((liveId) => selectedIds.has(liveId))
                return (
                  <button
                    key={year}
                    type="button"
                    className={`attendance-selector__year-chip${allSelected ? ' attendance-selector__year-chip--active' : ''}`}
                    aria-pressed={allSelected}
                    aria-label={`${year}年の${liveIds.length}公演をまとめて選択`}
                    title={allSelected ? `${year}年の選択を解除` : `${year}年をすべて選択`}
                    disabled={disabled}
                    onClick={() => onToggleMany(liveIds, !allSelected)}
                  >
                    {year}年
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* 選択一覧（この領域だけスクロールする） */}
      <div className="attendance-selector__scroll">
        <fieldset
          id={ids.fieldsetId}
          className="attendance-selector__fieldset"
          aria-describedby={describedBy}
          disabled={disabled}
        >
          <legend id={ids.legendId} className="sr-only">
            参加したライブを選択
          </legend>
          {/* 件数は下部の操作バーに表示するため、ここは読み上げ専用 */}
          <p id={ids.countId} className="sr-only">
            {selectedIds.size}件選択中
          </p>

          {displayItems.length > 0 ? (
            <ul
              id={ids.listId}
              className="attendance-selector__list"
              aria-labelledby={ids.legendId}
            >
              {displayItems.map((item) => (
                <li key={item.renderKey} className="attendance-selector__item">
                  {item.kind === 'tour' ? (
                    <AttendanceTourGroup
                      tourName={item.tourName}
                      performances={item.performances}
                      selectedIds={selectedIds}
                      disabled={disabled}
                      onToggle={onToggle}
                    />
                  ) : (
                    <AttendanceLiveOption
                      item={item}
                      variant="live"
                      checked={selectedIds.has(item.liveId)}
                      disabled={disabled}
                      onToggle={onToggle}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div id={ids.listId} className="attendance-selector__empty">
              <p className="attendance-selector__empty-message">ライブが見つかりません</p>
              {hasActiveFilters(filters) && (
                <button
                  type="button"
                  className="attendance-selector__clear-button"
                  onClick={clearFilters}
                >
                  条件をクリア
                </button>
              )}
            </div>
          )}
        </fieldset>
      </div>

      {onClearAll && clearConfirmOpen && (
        <AttendanceClearConfirmDialog
          selectedCount={selectedIds.size}
          triggerRef={clearButtonRef}
          onCancel={() => setClearConfirmOpen(false)}
          onConfirm={() => {
            setClearConfirmOpen(false)
            onClearAll()
          }}
        />
      )}
    </div>
  )
}

export default AttendanceLiveSelector
