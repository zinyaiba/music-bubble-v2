/**
 * useAttendanceSongs
 * 参戦記録のランキング（持ち曲判定）用に楽曲一覧を読み込む。
 *
 * まず既存の楽曲キャッシュを読み、なければ楽曲一覧を取得する。
 * 参戦記録ページは何も保存しない方針のため、キャッシュへの書き込みもしない。
 */
import { useCallback, useEffect, useState } from 'react'
import { cacheService } from '../services/cacheService'
import { firebaseService } from '../services/firebaseService'
import type { Song } from '../types'

export type AttendanceSongsState =
  | { status: 'loading' }
  | { status: 'ready'; songs: Song[] }
  | { status: 'error' }

/** `enabled`がfalseの間は取得しない（無効な参戦記録URLなど） */
export function useAttendanceSongs(enabled = true): {
  state: AttendanceSongsState
  retry: () => void
} {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<AttendanceSongsState>(() => {
    const cached = cacheService.getCachedSongs()
    return cached ? { status: 'ready', songs: cached } : { status: 'loading' }
  })

  useEffect(() => {
    if (!enabled || state.status === 'ready') return
    let cancelled = false
    firebaseService.getAllSongs().then(
      (songs) => {
        if (cancelled) return
        setState({ status: 'ready', songs })
      },
      () => {
        if (!cancelled) setState({ status: 'error' })
      }
    )
    return () => {
      cancelled = true
    }
    // 有効化と再試行（attempt）のときだけ取り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, enabled])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }, [])

  return { state, retry }
}
