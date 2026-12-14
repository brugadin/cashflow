import { beforeEach, describe, expect, it, vi } from 'vitest'

const { setUserDataMock } = vi.hoisted(() => ({
  setUserDataMock: vi.fn(),
}))

vi.mock('../shared/appInsights', () => ({}))
vi.mock('../shared/db', () => ({
  getDatabase: () => ({ setUserData: setUserDataMock }),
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