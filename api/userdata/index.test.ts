import { beforeEach, describe, expect, it, vi } from 'vitest'

const { setUserDataMock, getUserDataMock, getAllUserDataMock } = vi.hoisted(() => ({
  setUserDataMock: vi.fn(), getUserDataMock: vi.fn(), getAllUserDataMock: vi.fn(),
}))

vi.mock('../shared/appInsights', () => ({}))
vi.mock('../shared/db', () => ({
  getDatabase: () => ({ setUserData: setUserDataMock, getUserData: getUserDataMock, getAllUserData: getAllUserDataMock }),
}))

import handleUserData from './index.ts'

function createContext() {
  const log = Object.assign(vi.fn(), { error: vi.fn() })
  return { log, res: undefined as any }
}

describe('userdata balances_start validation', () => {
  beforeEach(() => {
    setUserDataMock.mockReset()
  })

  it('rejects an invalid calendar date before writing', async () => {
    const context = createContext()

    await handleUserData(context, {
      method: 'PUT',
      headers: {
        'x-ms-client-principal': Buffer.from(JSON.stringify({
          userId: 'test-user', userRoles: ['authenticated']
        })).toString('base64')
      },
      params: { dataType: 'balances_start' },
      body: { data: '2026-02-29' },
    })

    expect(context.res.status).toBe(400)
    expect(setUserDataMock).not.toHaveBeenCalled()
  })

  it('persists a valid calendar date', async () => {
    const context = createContext()
    setUserDataMock.mockResolvedValueOnce(undefined)

    await handleUserData(context, {
      method: 'PUT',
      headers: {
        'x-ms-client-principal': Buffer.from(JSON.stringify({
          userId: 'test-user', userRoles: ['authenticated']
        })).toString('base64')
      },
      params: { dataType: 'balances_start' },
      body: { data: '2026-09-14' },
    })

    expect(context.res.status).toBe(200)
    expect(setUserDataMock).toHaveBeenCalledWith('test-user', 'balances_start', '2026-09-14')
  })
})

describe('generic planner GET allowlist',()=>{
 const headers={'x-ms-client-principal':Buffer.from(JSON.stringify({userId:'fictional-user',userRoles:['authenticated']})).toString('base64')};
 it('rejects unknown dataType before storage',async()=>{const ctx=createContext();await handleUserData(ctx,{method:'GET',headers,params:{dataType:'unrecognized_dataset'}});expect(ctx.res.status).toBe(400);expect(getUserDataMock).not.toHaveBeenCalled();expect(getAllUserDataMock).not.toHaveBeenCalled()});
 it('GET-all exports only planner datasets, even if hidden item exists',async()=>{getAllUserDataMock.mockResolvedValueOnce({accounts:{personal:1},planned:[],unrecognized_dataset:'UNEXPORTED-SENTINEL',unrecognized_second:'UNEXPORTED-SENTINEL'});const ctx=createContext();await handleUserData(ctx,{method:'GET',headers,params:{}});expect(ctx.res.status).toBe(200);expect(ctx.res.body).toEqual({accounts:{personal:1},planned:[]});expect(getAllUserDataMock).toHaveBeenCalledWith('fictional-user')});
 it('single valid planner GET remains available',async()=>{getUserDataMock.mockResolvedValueOnce({personal:1});const ctx=createContext();await handleUserData(ctx,{method:'GET',headers,params:{dataType:'accounts'}});expect(ctx.res.status).toBe(200);expect(ctx.res.body).toEqual({dataType:'accounts',data:{personal:1}})});
})
