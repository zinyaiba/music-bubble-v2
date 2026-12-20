/**
 * Shared Vitest setup, registered once in `vitest.config.ts`.
 *
 * - Marks the environment as a React `act()` environment for React 19.
 * - Unmounts roots created by `renderForTest` after each test.
 */
import { afterEach } from 'vitest'
import { cleanupRenderedTrees } from './reactDom'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  cleanupRenderedTrees()
})
