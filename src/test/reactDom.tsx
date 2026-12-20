/**
 * Shared React DOM test helpers (React 19 + Vitest + jsdom).
 *
 * Components are rendered with `react-dom/client` inside `act()`, matching the
 * existing component tests. Every root created here is unmounted and removed
 * by the shared setup (`src/test/setup.ts`) after each test.
 */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

export interface RenderedTree {
  container: HTMLDivElement
  rerender: (ui: ReactNode) => void
  unmount: () => void
}

interface MountedRoot {
  container: HTMLDivElement
  root: Root
  unmounted: boolean
}

const mountedRoots: MountedRoot[] = []

/** Renders `ui` into a fresh container attached to `document.body`. */
export function renderForTest(ui: ReactNode): RenderedTree {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const mounted: MountedRoot = { container, root, unmounted: false }
  mountedRoots.push(mounted)

  act(() => root.render(ui))

  return {
    container,
    rerender: (next) => act(() => root.render(next)),
    unmount: () => unmountRoot(mounted),
  }
}

function unmountRoot(mounted: MountedRoot): void {
  if (mounted.unmounted) return
  mounted.unmounted = true
  act(() => mounted.root.unmount())
  mounted.container.remove()
}

/** Unmounts every root created by `renderForTest`. Called from the shared setup. */
export function cleanupRenderedTrees(): void {
  while (mountedRoots.length > 0) {
    const mounted = mountedRoots.pop()
    if (mounted) unmountRoot(mounted)
  }
}

/** Lets pending promise callbacks settle inside `act()`. */
export async function flushAsyncUpdates(rounds = 3): Promise<void> {
  await act(async () => {
    for (let index = 0; index < rounds; index += 1) {
      await Promise.resolve()
    }
  })
}

/** Clicks an element inside `act()`. */
export function clickForTest(element: HTMLElement): void {
  act(() => element.click())
}
