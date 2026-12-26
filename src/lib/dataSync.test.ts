import { beforeEach, describe, expect, it, vi } from 'vitest'

const { monitoredFetchMock } = vi.hoisted(() => ({
  monitoredFetchMock: vi.fn(),
}))

vi.mock('./monitoredFetch', () => ({
  monitoredFetch: monitoredFetchMock,
}))

import { DataSync } from './dataSync'

const read=(data:unknown)=>new Response(JSON.stringify({data}))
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

    monitoredFetchMock.mockResolvedValueOnce(successResponse()).mockResolvedValueOnce(read("2026-09-14"))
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
      .mockResolvedValueOnce(read('2026-09-14'))
      .mockResolvedValueOnce(successResponse())
      .mockResolvedValueOnce(read('2026-09-15'))

    const firstWrite = dataSync.set('balances_start', '2026-09-14')
    await vi.waitFor(() => expect(monitoredFetchMock).toHaveBeenCalledTimes(1))
    const secondWrite = dataSync.set('balances_start', '2026-09-15')
    finishFirstWrite(successResponse())

    await Promise.all([firstWrite, secondWrite])

    const sentValues = monitoredFetchMock.mock.calls.filter(c=>c[1].method==="PUT").map(([, options]) =>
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
      .mockResolvedValueOnce(read({ start: '2026-09-14', end:'2026-10-14' }))

    const failedWrite = dataSync.set('balances_start', '2026-09-14')
    await vi.waitFor(() => expect(monitoredFetchMock).toHaveBeenCalledTimes(1))
    const successfulWrite = dataSync.set('date_range', { start: '2026-09-14', end: '2026-10-14' })
    failFirstWrite(new Error('invalid balance date'))

    const [failedResult, successfulResult] = await Promise.allSettled([failedWrite, successfulWrite])

    expect(failedResult).toMatchObject({ status: 'rejected', reason: expect.objectContaining({ message: 'invalid balance date' }) })
    expect(successfulResult).toEqual({ status: 'fulfilled', value: undefined })
    expect(monitoredFetchMock).toHaveBeenCalledTimes(3)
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
      .mockResolvedValueOnce(read('2026-09-15'))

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

  it('signals pending edits immediately and persists only a valid final range across reload', async () => {
    const sync = new DataSync({ enableAutoSync: false, retryAttempts: 1 })
    const counts: number[] = []
    const unsubscribe = sync.subscribe(() => counts.push(sync.getPendingSyncCount()))
    let persisted: unknown
    monitoredFetchMock.mockImplementation(async (_url, options) => {
      if (options.method === 'PUT') persisted = JSON.parse(options.body).data
      return new Response(JSON.stringify({data: persisted}), {status: 200})
    })
    const first = sync.set('date_range', {start:'2026-09-01', end:'2026-09-30'})
    expect(counts[0]).toBe(1)
    const final = {start:'2027-01-01', end:'2027-03-31'}
    await Promise.all([first, sync.set('date_range', final)])
    expect(counts[counts.length-1]).toBe(0)
    unsubscribe()
    const reload = new DataSync({ enableAutoSync: false, retryAttempts: 1 })
    expect(await reload.get('date_range')).toEqual(final)
  })
})

describe('verified changes',()=>{
  const ok=(data?:unknown)=>new Response(JSON.stringify({data}),{status:200})
  beforeEach(()=>{monitoredFetchMock.mockReset()})
  it('does not trust its optimistic cache and never replays an acknowledged PUT to retry a read',async()=>{
    const sync=new DataSync({enableAutoSync:false,retryAttempts:1})
    const log=vi.spyOn(console,'error').mockImplementation(()=>{})
    monitoredFetchMock.mockResolvedValueOnce(ok({personal:10})).mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok({personal:3}))
    await sync.get('accounts')
    await expect(sync.set('accounts',{personal:9})).rejects.toThrow(/verif/i)
    expect(sync.getPendingSyncCount()).toBe(1)
    monitoredFetchMock.mockResolvedValueOnce(ok({personal:9}))
    await sync.forceSyncAll()
    expect(monitoredFetchMock.mock.calls.map(c=>c[1].method)).toEqual(['GET','PUT','GET','GET'])
    expect(monitoredFetchMock.mock.calls[2][1].cache).toBe('no-store')
    expect(JSON.parse(monitoredFetchMock.mock.calls[1][1].body).before).toEqual({personal:10})
    log.mockRestore()
  })
  it('hydrates a batch only after fresh reads and undoes against the verified version',async()=>{
    const sync=new DataSync({enableAutoSync:false,retryAttempts:1})
    let server:any={oneoffs:[],accounts:{personal:100,shared:23}}
    const writes:any[]=[]
    monitoredFetchMock.mockImplementation(async(url,options)=>{
      if(options.method==='PUT'){
        const {before,after}=JSON.parse(options.body)
        writes.push(before)
        if(JSON.stringify(before)!==JSON.stringify(server)) return new Response('',{status:409})
        server=after
        return ok()
      }
      return ok(server[url.split('/').pop()])
    })
    await sync.get('oneoffs');await sync.get('accounts')
    const after={oneoffs:[{id:'one'}],accounts:{personal:52,shared:23}}
    const apply=vi.fn()
    sync.onCommit(apply)
    const original=await sync.commit(after)
    expect(apply).toHaveBeenCalledWith(after)
    expect((await sync.get('accounts')).personal).toBe(52)
    await sync.commit(original)
    expect(server).toEqual({oneoffs:[],accounts:{personal:100,shared:23}})
    server.accounts.personal=125
    await expect(sync.commit(after)).rejects.toThrow(/changed/i)
    expect(server.accounts.personal).toBe(125)
    expect(writes.length).toBe(3)
  })
  it('never applies a partial verification or allows later writes over an unknown server state',async()=>{
    const sync=new DataSync({enableAutoSync:false,retryAttempts:1})
    const apply=vi.fn()
    sync.onCommit(apply)
    monitoredFetchMock.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok([1])).mockResolvedValueOnce(ok())
    await sync.get('planned');await sync.get('oneoffs')
    await expect(sync.commit({planned:[1],oneoffs:[2]})).rejects.toThrow(/verif/i)
    expect(apply).not.toHaveBeenCalled()
    expect(await sync.get('planned')).toEqual([])
    await expect(sync.set('oneoffs',[])).rejects.toThrow(/reload/i)
  })
})

it('prevents a missing read from becoming an unconditional overwrite',async()=>{
  monitoredFetchMock.mockReset().mockRejectedValueOnce(Error('Offline')).mockResolvedValueOnce(successResponse())
  const sync=new DataSync({enableAutoSync:false,retryAttempts:1})
  await expect(sync.get('accounts')).rejects.toThrow()
  await expect(sync.set('accounts',{personal:10})).rejects.toThrow(/reload/i)
  expect(monitoredFetchMock).toHaveBeenCalledTimes(1)
})
