import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorService } from '../services/errorService'
import { liveService } from '../services/liveService'
import { clickForTest, flushAsyncUpdates, renderForTest } from '../test/reactDom'
import type { Live } from '../types'
import {
  createAttendanceLivesController,
  useAttendanceLives,
  type AttendanceLivesSnapshot,
} from './useAttendanceLives'

function makeLive(id: string): Live {
  return {
    id,
    liveType: 'solo',
    title: `Live ${id}`,
    venueName: 'Tokyo Hall',
    dateTime: '2026-08-10T18:00:00.000Z',
    setlist: [],
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function settle(): Promise<void> {
  for (let index = 0; index < 5; index += 1) await Promise.resolve()
}

describe('createAttendanceLivesController', () => {
  it('reports loading and then the loaded lives', async () => {
    const lives = [makeLive('a'), makeLive('b')]
    const snapshots: AttendanceLivesSnapshot[] = []
    const controller = createAttendanceLivesController(
      async () => lives,
      (snapshot) => snapshots.push(snapshot)
    )

    controller.load()
    expect(snapshots.at(-1)?.status).toBe('loading')
    expect(snapshots.at(-1)?.operationState).toEqual({ status: 'running', operation: 'load-lives' })

    await settle()
    expect(snapshots.at(-1)).toMatchObject({ status: 'ready', errorCode: null })
    expect(snapshots.at(-1)?.lives.map((live) => live.id)).toEqual(['a', 'b'])
  })

  it.each([
    ['rejected promise', () => Promise.reject(new Error('secret live-id-123 failure'))],
    [
      'synchronous throw',
      () => {
        throw new Error('secret live-id-123 failure')
      },
    ],
    ['duplicate repository IDs', async () => [makeLive('a'), makeLive('a')]],
    ['non-array response', async () => ({ id: 'a' }) as unknown as Live[]],
  ])('converts %s to the fixed live_load_failed code', async (_label, loader) => {
    const snapshots: AttendanceLivesSnapshot[] = []
    const controller = createAttendanceLivesController(loader, (snapshot) =>
      snapshots.push(snapshot)
    )

    controller.load()
    await settle()

    const last = snapshots.at(-1)
    expect(last).toMatchObject({ status: 'error', errorCode: 'live_load_failed', lives: [] })
    expect(last?.operationState).toEqual({
      status: 'error',
      operation: 'load-lives',
      code: 'live_load_failed',
    })
    expect(JSON.stringify(last)).not.toContain('secret')
  })

  it('ignores a response from an older request generation', async () => {
    const first = deferred<Live[]>()
    const second = deferred<Live[]>()
    const loader = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const snapshots: AttendanceLivesSnapshot[] = []
    const controller = createAttendanceLivesController(loader, (snapshot) =>
      snapshots.push(snapshot)
    )

    controller.load()
    controller.load()
    second.resolve([makeLive('new')])
    await settle()
    first.resolve([makeLive('old')])
    await settle()

    expect(snapshots.at(-1)?.lives.map((live) => live.id)).toEqual(['new'])
    expect(snapshots.filter((snapshot) => snapshot.status === 'ready')).toHaveLength(1)
  })

  it('reports nothing after dispose', async () => {
    const pending = deferred<Live[]>()
    const loader = vi.fn(() => pending.promise)
    const onChange = vi.fn()
    const controller = createAttendanceLivesController(loader, onChange)

    controller.load()
    controller.dispose()
    pending.resolve([makeLive('a')])
    await settle()
    controller.load()

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(loader).toHaveBeenCalledTimes(1)
  })
})

function Harness({ enabled = true }: { enabled?: boolean }) {
  const { status, lives, errorCode, retry } = useAttendanceLives({ enabled })
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set())

  return (
    <div>
      <output data-testid="status">{status}</output>
      <output data-testid="error">{errorCode ?? ''}</output>
      <output data-testid="lives">{lives.map((live) => live.id).join(',')}</output>
      <output data-testid="selected">{[...selectedIds].join(',')}</output>
      <button type="button" onClick={() => setSelectedIds(new Set(['kept-1', 'kept-2']))}>
        select
      </button>
      <button type="button" onClick={retry}>
        retry
      </button>
    </div>
  )
}

function text(container: ParentNode, testId: string): string {
  return container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? ''
}

function button(container: ParentNode, label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === label
  )
  if (!found) throw new Error(`Button not found: ${label}`)
  return found
}

describe('useAttendanceLives', () => {
  let logError: ReturnType<typeof vi.spyOn>
  let consoleError: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    logError = vi.spyOn(errorService, 'logError').mockImplementation(() => undefined)
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows loading, then failure, and retries without clearing the selection', async () => {
    const getAllLives = vi
      .spyOn(liveService, 'getAllLives')
      .mockRejectedValueOnce(new Error('raw firestore failure'))
      .mockResolvedValueOnce([makeLive('a')])

    const { container } = renderForTest(<Harness />)
    expect(text(container, 'status')).toBe('loading')

    await flushAsyncUpdates()
    expect(text(container, 'status')).toBe('error')
    expect(text(container, 'error')).toBe('live_load_failed')

    clickForTest(button(container, 'select'))
    clickForTest(button(container, 'retry'))
    expect(text(container, 'status')).toBe('loading')
    expect(text(container, 'selected')).toBe('kept-1,kept-2')

    await flushAsyncUpdates()
    expect(getAllLives).toHaveBeenCalledTimes(2)
    expect(text(container, 'status')).toBe('ready')
    expect(text(container, 'lives')).toBe('a')
    expect(text(container, 'selected')).toBe('kept-1,kept-2')
    expect(logError).not.toHaveBeenCalled()
  })

  it('does not update state after unmount', async () => {
    const pending = deferred<Live[]>()
    vi.spyOn(liveService, 'getAllLives').mockReturnValue(pending.promise)

    const { unmount } = renderForTest(<Harness />)
    unmount()
    pending.resolve([makeLive('a')])
    await flushAsyncUpdates()

    expect(consoleError).not.toHaveBeenCalled()
    expect(logError).not.toHaveBeenCalled()
  })

  it('does not fetch while disabled', async () => {
    const getAllLives = vi.spyOn(liveService, 'getAllLives').mockResolvedValue([])

    const { container } = renderForTest(<Harness enabled={false} />)
    await flushAsyncUpdates()
    clickForTest(button(container, 'retry'))

    expect(getAllLives).not.toHaveBeenCalled()
    expect(text(container, 'status')).toBe('idle')
  })
})
