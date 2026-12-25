import { act } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { clickForTest, renderForTest } from '../test/reactDom'
import { loadMyPageSettings } from '../services/myPageStorage'
import { MyPage } from './MyPage'

function renderMyPage() {
  const router = createMemoryRouter([{ path: '/mypage', element: <MyPage /> }], {
    initialEntries: ['/mypage'],
  })
  return renderForTest(<RouterProvider router={router} />)
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

afterEach(() => {
  localStorage.clear()
})

describe('MyPage', () => {
  it('Xアカウント名を保存できる', () => {
    const { container } = renderMyPage()

    // 「ライブ当時の投稿を確認」の下に「Xのアカウント名」「検索オプション」を置く
    expect(container.querySelector('h2')?.textContent).toBe('ライブ当時の投稿を確認')
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
      'Xのアカウント名',
      '検索オプション',
    ])
    const input = container.querySelector<HTMLInputElement>('#my-page-x-account')!
    expect(input.placeholder).toBe('アカウント名を入力')

    setInputValue(input, '@my_account')
    clickForTest([...container.querySelectorAll('button')].find((b) => b.textContent === '保存')!)

    expect(loadMyPageSettings().xAccount).toBe('my_account')
    expect(container.textContent).toContain('保存しました')
  })

  it('検索オプションはデフォルトが前後1日・みな実さんONで、変更するとすぐ保存される', () => {
    const { container } = renderMyPage()

    const dayRadios = [
      ...container.querySelectorAll<HTMLInputElement>('input[name="my-page-post-search-days"]'),
    ]
    const toggle = container.querySelector<HTMLButtonElement>('[role="switch"]')!
    expect(dayRadios.map((radio) => radio.value)).toEqual(['1', '2', '3', '4', '5'])
    expect(dayRadios.find((radio) => radio.checked)?.value).toBe('1')
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(container.textContent).toContain('みな実さんのポストも表示')

    clickForTest(dayRadios[4])
    expect(dayRadios.find((radio) => radio.checked)?.value).toBe('5')
    clickForTest(toggle)

    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(loadMyPageSettings()).toEqual({
      xAccount: null,
      postSearchDays: 5,
      includeMinamiPosts: false,
    })
  })
})
