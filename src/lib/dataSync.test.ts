import { beforeEach, describe, expect, it, vi } from 'vitest'

const { monitoredFetchMock } = vi.hoisted(() => ({
  monitoredFetchMock: vi.fn(),
}))

vi.mock('./monitoredFetch', () => ({
  monitoredFetch: monitoredFetchMock,
}))

import { DataSync } from './dataSync'

const successResponse = () => new Response(JSON.stringify({ success: true }), {
  status: 200,
  headers: { 'Content-Type': 'application/json' },
})

describe('DataSync', () => {
  beforeEach(() => {
    monitoredFetchMock.mockReset()
  })

  it('keeps failed writes queued and rejects until a retry succeeds', async () => {
    const dataSync = new DataSync({ enableAutoSync: false, retryAttempts: 1 })
    const error = new Error('network unavailable')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    monitoredFetchMock.mockRejectedValueOnce(error)

    await expect(dataSync.set('balances_start', '2026-09-14')).rejects.toThrow(error)
    expect(dataSync.getPendingSyncCount()).toBe(1)

    monitoredFetchMock.mockResolvedValueOnce(successResponse())
    await dataSync.forceSyncAll()

    expect(dataSync.getPendingSyncCount()).toBe(0)
    consoleError.mockRestore()
  })

  it('persists a newer value queued while an older write is in flight', async () => {
    const dataSync = new DataSync({ enableAutoSync: false, retryAttempts: 1 })
    let finishFirstWrite: (response: Response) => void = () => {}
    const firstResponse = new Promise<Response>((resolve) => {
      finishFirstWrite = resolve
    })
    monitoredFetchMock
      .mockReturnValueOnce(firstResponse)
      .mockResolvedValueOnce(successResponse())

    const firstWrite = dataSync.set('balances_start', '2026-09-14')
    await vi.waitFor(() => expect(monitoredFetchMock).toHaveBeenCalledTimes(1))
    const secondWrite = dataSync.set('balances_start', '2026-09-15')
    finishFirstWrite(successResponse())

    await Promise.all([firstWrite, secondWrite])

    const sentValues = monitoredFetchMock.mock.calls.map(([, options]) =>
      JSON.parse(String(options?.body)).data
    )
    expect(sentValues).toEqual(['2026-09-14', '2026-09-15'])
    expect(dataSync.getPendingSyncCount()).toBe(0)
  })

  it('syncs other queued keys when one write fails', async () => {
    const dataSync = new DataSync({ enableAutoSync: false, retryAttempts: 1 })
    let failFirstWrite: (error: Error) => void = () => {}
    const firstResponse = new Promise<Response>((_, reject) => {
      failFirstWrite = reject
    })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    monitoredFetchMock
      .mockReturnValueOnce(firstResponse)
      .mockResolvedValueOnce(successResponse())

    const failedWrite = dataSync.set('balances_start', '2026-09-14')
    await vi.waitFor(() => expect(monitoredFetchMock).toHaveBeenCalledTimes(1))
    const successfulWrite = dataSync.set('date_range', { start: '2026-09-14', end: '2026-10-14' })
    failFirstWrite(new Error('invalid balance date'))

    const [failedResult, successfulResult] = await Promise.allSettled([failedWrite, successfulWrite])

    expect(failedResult).toMatchObject({ status: 'rejected', reason: expect.objectContaining({ message: 'invalid balance date' }) })
    expect(successfulResult).toEqual({ status: 'fulfilled', value: undefined })
    expect(monitoredFetchMock).toHaveBeenCalledTimes(2)
    expect(dataSync.getPendingSyncCount()).toBe(1)
    consoleError.mockRestore()
  })

  it('does not let delayed hydration overwrite a newer value', async () => {
    const dataSync = new DataSync({ enableAutoSync: false, retryAttempts: 1 })
    let finishHydration: (response: Response) => void = () => {}
    const hydrationResponse = new Promise<Response>((resolve) => {
      finishHydration = resolve
    })
    monitoredFetchMock
      .mockReturnValueOnce(hydrationResponse)
      .mockResolvedValueOnce(successResponse())

    const hydration = dataSync.get<string>('balances_start')
    await vi.waitFor(() => expect(monitoredFetchMock).toHaveBeenCalledTimes(1))
    await dataSync.set('balances_start', '2026-09-15')
    finishHydration(new Response(JSON.stringify({ data: '2026-09-14' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))

    await expect(hydration).resolves.toBe('2026-09-15')
    await expect(dataSync.get('balances_start')).resolves.toBe('2026-09-15')
  })
})