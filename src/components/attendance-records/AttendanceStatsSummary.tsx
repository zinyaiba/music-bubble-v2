/**
 * AttendanceStatsSummary コンポーネント
 * 参戦したライブから、聴いた曲のランキングと参戦した地域を表示する
 *
 * 集計結果と楽曲一覧の読み込み状態は親（参戦記録ページ）から受け取る。
 * 曲のランキングは楽曲一覧の「持ち曲」だけを対象にする。楽曲一覧の読み込み中・失敗時も
 * 地域はそのまま表示する。
 */
import type { AttendanceSongsState } from '../../hooks/useAttendanceSongs'
import type { AttendanceRecord } from '../../types/attendanceRecord'
import {
  ATTENDANCE_RARE_SONGS_NOTE,
  ATTENDANCE_TOP_SONGS_NOTE,
  type AttendanceSongCount,
  type AttendanceStats,
} from '../../utils/attendanceStats'
import { AttendancePrefectureMap } from './AttendancePrefectureMap'
import { AttendanceYearlyChart } from './AttendanceYearlyChart'
import './AttendanceStatsSummary.css'

export interface AttendanceStatsSummaryProps {
  record: AttendanceRecord
  stats: AttendanceStats
  songsState: AttendanceSongsState
  onRetrySongs: () => void
}

function SongList({
  songs,
  showRank,
}: {
  songs: readonly AttendanceSongCount[]
  showRank: boolean
}) {
  return (
    <ol className="attendance-stats__songs">
      {songs.map((song) => (
        <li key={song.key} className="attendance-stats__song">
          {showRank ? (
            <span className="attendance-stats__rank">{song.rank}位</span>
          ) : (
            <span className="attendance-stats__rare-mark" aria-hidden="true">
              ★
            </span>
          )}
          <span className="attendance-stats__song-title">{song.title}</span>
          <span className="attendance-stats__count">{song.count}回</span>
        </li>
      ))}
    </ol>
  )
}

export function AttendanceStatsSummary({
  record,
  stats,
  songsState,
  onRetrySongs,
}: AttendanceStatsSummaryProps) {
  if (record.entries.length === 0) return null
  const { topSongs, leastSongs, regions, yearlyCounts, yearlyCountsAllYears } = stats

  return (
    <section className="attendance-stats" aria-label="参戦記録のまとめ">
      <div className="attendance-stats__block">
        <h2 className="attendance-stats__heading">あなたがライブで聴いた曲ランキング</h2>
        <p className="attendance-stats__note">{ATTENDANCE_TOP_SONGS_NOTE}</p>
        {songsState.status === 'loading' ? (
          <p className="attendance-stats__empty">楽曲情報を読み込み中です…</p>
        ) : songsState.status === 'error' ? (
          <div className="attendance-stats__error" role="alert">
            <p className="attendance-stats__empty">楽曲情報を読み込めませんでした。</p>
            <button type="button" className="attendance-stats__retry" onClick={onRetrySongs}>
              再読み込み
            </button>
          </div>
        ) : topSongs.length > 0 ? (
          <SongList songs={topSongs} showRank />
        ) : (
          <p className="attendance-stats__empty">
            持ち曲のセットリストが登録されたライブがありません
          </p>
        )}
      </div>

      {songsState.status === 'ready' && leastSongs.length > 0 && (
        <div className="attendance-stats__block attendance-stats__block--rare">
          <h2 className="attendance-stats__heading">あなたがライブで聴いた中でレア曲</h2>
          <p className="attendance-stats__note">{ATTENDANCE_RARE_SONGS_NOTE}</p>
          <SongList songs={leastSongs} showRank={false} />
        </div>
      )}

      <div className="attendance-stats__block attendance-stats__block--regions">
        <h2 className="attendance-stats__heading">あなたが参戦した地域</h2>
        {regions.length > 0 ? (
          <AttendancePrefectureMap regions={regions} />
        ) : (
          <p className="attendance-stats__empty">公演地が登録されたライブがありません</p>
        )}
      </div>

      {yearlyCounts.length > 0 && (
        <div className="attendance-stats__block attendance-stats__block--yearly">
          <h2 className="attendance-stats__heading">年別の参加回数</h2>
          <AttendanceYearlyChart
            yearlyCounts={yearlyCounts}
            yearlyCountsAllYears={yearlyCountsAllYears}
          />
        </div>
      )}
    </section>
  )
}

export default AttendanceStatsSummary
