/**
 * AttendancePrefectureMap コンポーネント
 * 参戦した都道府県をタイル型の日本地図で表示する。参戦回数が多いほど濃いピンクで塗る。
 *
 * - 色は5段階（参戦なし + 回数に応じた4段階）。最多回数を基準に、対数で段階を決める。
 * - 海外など都道府県に当たらない地域は、地図の下に一覧で表示する。
 */
import type { AttendanceRegionCount } from '../../utils/attendanceStats'
import {
  getPrefectureShadeLevel,
  PREFECTURE_GRID_COLS,
  PREFECTURE_SHADE_LEVELS,
  PREFECTURE_GRID_ROWS,
  PREFECTURE_TILES,
} from '../../utils/japanPrefectures'
import './AttendancePrefectureMap.css'

export interface AttendancePrefectureMapProps {
  regions: readonly AttendanceRegionCount[]
}

export function AttendancePrefectureMap({ regions }: AttendancePrefectureMapProps) {
  const counts = new Map(
    regions.filter((region) => region.isPrefecture).map((region) => [region.name, region.count])
  )
  const overseas = regions.filter((region) => !region.isPrefecture)
  const max = Math.max(0, ...counts.values())
  const visitedCount = counts.size

  return (
    <div className="attendance-map">
      <div
        className="attendance-map__grid"
        role="img"
        aria-label={`参戦した都道府県の日本地図（${visitedCount}都道府県）`}
        style={{
          gridTemplateColumns: `repeat(${PREFECTURE_GRID_COLS}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${PREFECTURE_GRID_ROWS}, minmax(0, 1fr))`,
          aspectRatio: `${PREFECTURE_GRID_COLS} / ${PREFECTURE_GRID_ROWS}`,
        }}
      >
        {PREFECTURE_TILES.map((tile) => {
          const count = counts.get(tile.name) ?? 0
          const level = getPrefectureShadeLevel(count, max)
          return (
            <span
              key={tile.name}
              className={`attendance-map__tile attendance-map__tile--level-${level}`}
              style={{ gridColumn: tile.col + 1, gridRow: tile.row + 1 }}
              title={count > 0 ? `${tile.name} ${count}回` : tile.name}
              aria-hidden="true"
            >
              {tile.label}
            </span>
          )
        })}
      </div>

      {/* 凡例（少ない ← → 多い） */}
      <div className="attendance-map__legend" aria-hidden="true">
        <span>少ない</span>
        {Array.from({ length: PREFECTURE_SHADE_LEVELS }, (_, index) => (
          <span
            key={index}
            className={`attendance-map__legend-swatch attendance-map__tile--level-${index + 1}`}
          />
        ))}
        <span>多い</span>
      </div>

      {overseas.length > 0 && (
        <p className="attendance-map__overseas">
          <span className="attendance-map__overseas-label">海外・その他</span>
          {overseas.map((region) => `${region.name}（${region.count}回）`).join('、')}
        </p>
      )}
    </div>
  )
}

export default AttendancePrefectureMap
