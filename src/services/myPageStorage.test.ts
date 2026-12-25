import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_MY_PAGE_SETTINGS,
  isValidXAccount,
  loadMyPageSettings,
  MY_PAGE_SETTINGS_KEY,
  normalizeXAccount,
  updateMyPageSettings,
} from './myPageStorage'

afterEach(() => {
  localStorage.clear()
})

describe('normalizeXAccount / isValidXAccount', () => {
  it('前後の空白と先頭の @ を取り除く', () => {
    expect(normalizeXAccount('  @my_account ')).toBe('my_account')
  })

  it('X のユーザー名形式のみを有効とする', () => {
    expect(isValidXAccount('my_Account_01')).toBe(true)
    expect(isValidXAccount('')).toBe(false)
    expect(isValidXAccount('a'.repeat(16))).toBe(false)
    expect(isValidXAccount('my-account')).toBe(false)
    expect(isValidXAccount('my account')).toBe(false)
  })
})

describe('loadMyPageSettings / updateMyPageSettings', () => {
  it('未保存の場合はデフォルト（未登録・前後1日・みな実さんON）を返す', () => {
    expect(loadMyPageSettings()).toEqual({
      xAccount: null,
      postSearchDays: 1,
      includeMinamiPosts: true,
    })
  })

  it('一部の項目だけを更新し、他の項目を保つ', () => {
    updateMyPageSettings({ xAccount: 'my_account' })
    updateMyPageSettings({ postSearchDays: 3, includeMinamiPosts: false })
    expect(loadMyPageSettings()).toEqual({
      xAccount: 'my_account',
      postSearchDays: 3,
      includeMinamiPosts: false,
    })

    updateMyPageSettings({ xAccount: null })
    expect(loadMyPageSettings()).toEqual({
      xAccount: null,
      postSearchDays: 3,
      includeMinamiPosts: false,
    })
  })

  it('破損・不正な値はデフォルトで補う', () => {
    localStorage.setItem(MY_PAGE_SETTINGS_KEY, '{broken')
    expect(loadMyPageSettings()).toEqual(DEFAULT_MY_PAGE_SETTINGS)

    localStorage.setItem(
      MY_PAGE_SETTINGS_KEY,
      JSON.stringify({ xAccount: 'bad name', postSearchDays: 9, includeMinamiPosts: 'yes' })
    )
    expect(loadMyPageSettings()).toEqual(DEFAULT_MY_PAGE_SETTINGS)
  })
})
