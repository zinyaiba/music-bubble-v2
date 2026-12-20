import { describe, expect, it } from 'vitest'
import type { AttendanceOperationState } from '../types/attendanceRecord'
import {
  ATTENDANCE_OPERATIONS,
  AttendanceOperationError,
  createAttendanceOperationGate,
  getAttendanceOperationAnnouncement,
  getAttendanceOperationErrorCodes,
  projectAttendanceOperationError,
  runAttendanceOperation,
} from './attendanceOperationGate'

const SENSITIVE = 'https://example.test/attendance-records/view?a=eyJ2IjoxLCJsIjpbImxpdmUtMSJdfQ'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('createAttendanceOperationGate', () => {
  it('rejects overlapping triggers until the running operation settles', async () => {
    const gate = createAttendanceOperationGate()
    const first = deferred<string>()
    let calls = 0

    const accepted = gate.run(() => {
      calls += 1
      return first.promise
    })
    const rejected = gate.run(async () => {
      calls += 1
      return 'second'
    })

    expect(accepted).toBeDefined()
    expect(rejected).toBeUndefined()
    expect(gate.isInFlight()).toBe(true)

    first.resolve('first')
    await expect(accepted).resolves.toBe('first')
    expect(gate.isInFlight()).toBe(false)
    expect(calls).toBe(1)
  })

  it('unlocks after a failed operation', async () => {
    const gate = createAttendanceOperationGate()
    await expect(gate.run(() => Promise.reject(new Error('x')))).rejects.toThrow()
    expect(gate.isInFlight()).toBe(false)
    expect(gate.run(async () => 1)).toBeDefined()
  })
})

describe('projectAttendanceOperationError', () => {
  it('keeps an allowed AttendanceOperationError code', () => {
    expect(
      projectAttendanceOperationError('save-qr-png', new AttendanceOperationError('download_failed'))
    ).toBe('download_failed')
  })

  it('falls back to the operation code for raw or mismatched errors', () => {
    expect(projectAttendanceOperationError('copy-url', new Error(SENSITIVE))).toBe(
      'clipboard_unavailable'
    )
    expect(
      projectAttendanceOperationError('open-x', new AttendanceOperationError('live_load_failed'))
    ).toBe('x_intent_blocked')
    expect(projectAttendanceOperationError('load-lives', SENSITIVE)).toBe('live_load_failed')
  })

  it('creates errors whose message is only the code and without cause', () => {
    const error = new AttendanceOperationError('qr_generation_failed')
    expect(error.message).toBe('qr_generation_failed')
    expect(error.cause).toBeUndefined()
  })
})

describe('runAttendanceOperation', () => {
  it('reports running then success and returns the value', async () => {
    const gate = createAttendanceOperationGate()
    const states: AttendanceOperationState[] = []
    const result = await runAttendanceOperation(gate, 'copy-url', async () => 'ok', (s) =>
      states.push(s)
    )
    expect(result).toEqual({ ok: true, value: 'ok' })
    expect(states).toEqual([
      { status: 'running', operation: 'copy-url' },
      { status: 'success', operation: 'copy-url' },
    ])
  })

  it('reports a fixed code without the raw exception', async () => {
    const gate = createAttendanceOperationGate()
    const states: AttendanceOperationState[] = []
    const result = await runAttendanceOperation(
      gate,
      'generate-qr',
      () => Promise.reject(new Error(SENSITIVE)),
      (s) => states.push(s)
    )
    expect(result).toEqual({ ok: false, code: 'qr_generation_failed' })
    expect(states[1]).toEqual({
      status: 'error',
      operation: 'generate-qr',
      code: 'qr_generation_failed',
    })
    expect(JSON.stringify(states)).not.toContain(SENSITIVE)
  })

  it('reports no state for a rejected trigger', async () => {
    const gate = createAttendanceOperationGate()
    const pending = deferred<void>()
    const states: AttendanceOperationState[] = []
    const first = runAttendanceOperation(gate, 'save-qr-png', () => pending.promise, (s) =>
      states.push(s)
    )
    const second = runAttendanceOperation(gate, 'save-qr-png', async () => undefined, (s) =>
      states.push(s)
    )
    expect(second).toBeUndefined()
    pending.resolve()
    await first
    expect(states.map((s) => s.status)).toEqual(['running', 'success'])
  })
})

describe('getAttendanceOperationAnnouncement', () => {
  it('returns null for idle', () => {
    expect(getAttendanceOperationAnnouncement({ status: 'idle' })).toBeNull()
  })

  it('maps every running, success, and error state to a non-empty announcement', () => {
    for (const operation of ATTENDANCE_OPERATIONS) {
      const running = getAttendanceOperationAnnouncement({ status: 'running', operation })
      const success = getAttendanceOperationAnnouncement({ status: 'success', operation })
      expect(running?.politeness).toBe('polite')
      expect(running?.message).not.toBe('')
      expect(success?.message).not.toBe('')
      expect(running?.retryOperation).toBeUndefined()

      for (const code of getAttendanceOperationErrorCodes(operation)) {
        const error = getAttendanceOperationAnnouncement({ status: 'error', operation, code })
        expect(error?.politeness).toBe('assertive')
        expect(error?.message).not.toBe('')
        expect(error?.retryOperation).toBe(operation)
        expect(error?.retryLabel).toBe('再試行')
      }
    }
  })
})
