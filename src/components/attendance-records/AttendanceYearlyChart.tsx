/**
 * AttendanceYearlyChart コンポーネント
 * 年別の参加回数を折れ線グラフで表示する（SVG。ライブラリは使わない）。
 *
 * - 横軸は最初の年から最後の年まで（参加0回の年も含める）。縦軸の目盛り数字は出さず、
 *   各点の上に回数を表示する。年が多いときは横軸の年ラベルを間引く。
 * - グラフをタップすると、その年に開催されたイベントの総数を点線で重ねて表示する
 *   （もう一度タップで隠す）。表示中は参加していない年も含めて全ライブの年の範囲で描く。
 * - 読み上げ用に、同じ内容の表を画面外に置く。
 */
import { useState } from 'react'
import { getYearlyChartMax, type AttendanceYearCount } from '../../utils/attendanceStats'
import './AttendanceYearlyChart.css'

export interface AttendanceYearlyChartProps {
  /** 最初に参加した年〜最後に参加した年 */
  yearlyCounts: readonly AttendanceYearCount[]
  /** 全ライブの最初の年〜最後の年（総数を重ねて表示するときに使う） */
  yearlyCountsAllYears?: readonly AttendanceYearCount[]
}

const VIEW_W = 640
const VIEW_H = 320
const PAD_X = 28
const PAD_TOP = 44
const PAD_BOTTOM = 48
/** 総数を重ねて表示している間は、点の下の回数と年ラベルが重ならないよう下を広げる */
const PAD_BOTTOM_WITH_TOTALS = 84
/** 横軸ラベルを最大いくつ出すか */
const MAX_X_LABELS = 6

export function AttendanceYearlyChart({
  yearlyCounts: attendedCounts,
  yearlyCountsAllYears,
}: AttendanceYearlyChartProps) {
  const [showTotals, setShowTotals] = useState(false)
  if (attendedCounts.length === 0) return null

  const allYears =
    yearlyCountsAllYears && yearlyCountsAllYears.length > 0 ? yearlyCountsAllYears : attendedCounts
  const hasTotals = allYears.some((item) => item.total > 0)
  const totalsVisible = showTotals && hasTotals
  // 総数を表示している間は、参加していない年も含めて全ライブの年の範囲で描く
  const yearlyCounts = totalsVisible ? allYears : attendedCounts
  const peak = Math.max(
    ...yearlyCounts.map((item) => (totalsVisible ? Math.max(item.count, item.total) : item.count))
  )
  const max = getYearlyChartMax(peak)
  const plotW = VIEW_W - PAD_X * 2
  const padBottom = totalsVisible ? PAD_BOTTOM_WITH_TOTALS : PAD_BOTTOM
  const plotH = VIEW_H - PAD_TOP - padBottom
  const n = yearlyCounts.length
  const x = (index: number) => PAD_X + (n === 1 ? plotW / 2 : (plotW * index) / (n - 1))
  const y = (count: number) => PAD_TOP + plotH - (plotH * count) / max
  const countPoints = yearlyCounts.map((item, index) => `${x(index)},${y(item.count)}`).join(' ')
  const totalPoints = yearlyCounts.map((item, index) => `${x(index)},${y(item.total)}`).join(' ')
  const labelEvery = Math.ceil(n / MAX_X_LABELS)
  // 最後の年は、直前のラベルと近すぎる場合は出さない（重なり防止）
  const showYearLabel = (index: number) =>
    index % labelEvery === 0 || (index === n - 1 && index % labelEvery >= labelEvery / 2)
  // 年が多いときは点と数字を小さくして重なりを抑える
  const dense = n > 14
  const valueFont = dense ? 15 : 24
  const totalFont = dense ? 13 : 20
  const dotR = dense ? 5 : 8
  // 読み上げの要約は、表示範囲に関係なく参加した年の範囲で伝える
  const sum = attendedCounts.reduce((total, item) => total + item.count, 0)
  const first = attendedCounts[0].year
  const last = attendedCounts[attendedCounts.length - 1].year

  return (
    <div className="attendance-yearly">
      <button
        type="button"
        className="attendance-yearly__toggle"
        onClick={() => setShowTotals((value) => !value)}
        disabled={!hasTotals}
        aria-pressed={totalsVisible}
        aria-label={totalsVisible ? '総イベント数を隠す' : '総イベント数を点線で表示する'}
      >
        <svg
          className="attendance-yearly__chart"
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label={`年別の参加回数の折れ線グラフ（${first}年〜${last}年、合計${sum}回）`}
        >
          {/* 基準線 */}
          <line
            className="attendance-yearly__grid"
            x1={PAD_X}
            x2={VIEW_W - PAD_X}
            y1={y(0)}
            y2={y(0)}
          />

          {/* その年の総イベント数（点線） */}
          {totalsVisible && (
            <>
              <polyline className="attendance-yearly__total-line" points={totalPoints} />
              {yearlyCounts.map((item, index) => (
                <text
                  key={`total-${item.year}`}
                  className="attendance-yearly__total-value"
                  x={x(index)}
                  y={y(item.total) - 10}
                  textAnchor="middle"
                  style={{ fontSize: totalFont }}
                >
                  {item.total}
                </text>
              ))}
            </>
          )}

          {/* 参加回数 */}
          <polyline className="attendance-yearly__line" points={countPoints} />
          {yearlyCounts.map((item, index) => (
            <g key={item.year}>
              <circle
                className="attendance-yearly__dot"
                cx={x(index)}
                cy={y(item.count)}
                r={dotR}
              />
              {/* 総数を表示している間は、参加0回の年の「0」は出さない */}
              {!(totalsVisible && item.count === 0) && (
                <text
                  className="attendance-yearly__value"
                  x={x(index)}
                  // 総数を重ねて表示している間は、点の下に回数を出して重なりを避ける
                  y={
                    totalsVisible ? y(item.count) + dotR + valueFont + 4 : y(item.count) - dotR - 8
                  }
                  textAnchor="middle"
                  style={{ fontSize: valueFont }}
                >
                  {item.count}
                </text>
              )}
              {showYearLabel(index) && (
                <text
                  className="attendance-yearly__axis"
                  x={x(index)}
                  y={VIEW_H - padBottom + (totalsVisible ? 70 : 34)}
                  textAnchor="middle"
                >
                  {item.year}
                </text>
              )}
            </g>
          ))}
        </svg>
      </button>

      <p className="attendance-yearly__legend" aria-hidden="true">
        <span className="attendance-yearly__legend-item">
          <span className="attendance-yearly__legend-line" />
          あなたの参加回数
        </span>
        {totalsVisible ? (
          <span className="attendance-yearly__legend-item">
            <span className="attendance-yearly__legend-line attendance-yearly__legend-line--total" />
            総イベント数
          </span>
        ) : (
          hasTotals && (
            <span className="attendance-yearly__legend-hint">タップで総イベント数を表示</span>
          )
        )}
      </p>

      {/* 読み上げ用の表 */}
      <table className="sr-only">
        <caption>年別の参加回数</caption>
        <thead>
          <tr>
            <th scope="col">年</th>
            <th scope="col">あなたの参加回数</th>
            {hasTotals && <th scope="col">総イベント数</th>}
          </tr>
        </thead>
        <tbody>
          {(hasTotals ? allYears : attendedCounts).map((item) => (
            <tr key={item.year}>
              <th scope="row">{item.year}年</th>
              <td>{item.count}回</td>
              {hasTotals && <td>{item.total}件</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default AttendanceYearlyChart
