import { describe, expect, it } from 'vitest'
import { buildLivePostSearchQuery, buildLivePostSearchUrl } from './livePostSearch'

// 2025-09-20 18:00 JST
const liveDateTime = '2025-09-20T18:00:00+09:00'

describe('buildLivePostSearchQuery', () => {
  it('前後1日なら開催日の前日0時〜翌日23:59:59（日本時間）を検索する', () => {
    expect(
      buildLivePostSearchQuery({
        myAccount: 'my_account',
        liveDateTime,
        days: 1,
        includeMinami: true,
      })
    ).toBe(
      '(from:my_account OR from:minamiracle6_6) since:2025-09-19_00:00:00_JST until:2025-09-21_23:59:59_JST'
    )
  })

  it('みな実さんを含めない場合は自分の投稿のみを検索する', () => {
    expect(
      buildLivePostSearchQuery({
        myAccount: 'my_account',
        liveDateTime,
        days: 3,
        includeMinami: false,
      })
    ).toBe('from:my_account since:2025-09-17_00:00:00_JST until:2025-09-23_23:59:59_JST')
  })

  it('開催日は日本時間の日付で判定する（UTCでは前日の早朝公演）', () => {
    // 2025-09-20 08:00 JST = 2025-09-19 23:00 UTC
    expect(
      buildLivePostSearchQuery({
        myAccount: 'me',
        liveDateTime: '2025-09-19T23:00:00.000Z',
        days: 1,
        includeMinami: false,
      })
    ).toBe('from:me since:2025-09-19_00:00:00_JST until:2025-09-21_23:59:59_JST')
  })

  it('月・年をまたぐ期間を正しく計算する', () => {
    expect(
      buildLivePostSearchQuery({
        myAccount: 'me',
        liveDateTime: '2025-12-31T19:00:00+09:00',
        days: 5,
        includeMinami: false,
      })
    ).toBe('from:me since:2025-12-26_00:00:00_JST until:2026-01-05_23:59:59_JST')
  })

  it('日付が解釈できない場合は null を返す', () => {
    expect(
      buildLivePostSearchQuery({
        myAccount: 'me',
        liveDateTime: 'invalid',
        days: 1,
        includeMinami: true,
      })
    ).toBeNull()
  })
})

describe('buildLivePostSearchUrl', () => {
  it('X の最新順検索ページの URL を返す', () => {
    const url = buildLivePostSearchUrl({
      myAccount: 'my_account',
      liveDateTime,
      days: 1,
      includeMinami: true,
    })
    expect(url).not.toBeNull()

    const parsed = new URL(url!)
    expect(parsed.origin + parsed.pathname).toBe('https://x.com/search')
    expect(parsed.searchParams.get('q')).toBe(
      '(from:my_account OR from:minamiracle6_6) since:2025-09-19_00:00:00_JST until:2025-09-21_23:59:59_JST'
    )
    expect(parsed.searchParams.get('f')).toBe('live')
  })
})
