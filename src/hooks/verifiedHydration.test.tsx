// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect, it, vi} from 'vitest'
import {getDataSync} from '../lib/dataSync'
import {usePersistedState} from './usePersistedState'
const api=vi.hoisted(()=>vi.fn())
vi.mock('../lib/monitoredFetch',()=>({monitoredFetch:api}))

it('renders a verified restore and rollback without issuing additional writes from React',async()=>{
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
  let db={accounts:{personal:100},planned:[{id:'one'}]}
  api.mockImplementation(async(url,options)=>{
    if(options.method==='PUT') db=JSON.parse(options.body).after
    return new Response(JSON.stringify({data:db[url.split('/').pop()]}))
  })
  const sync=getDataSync({enableAutoSync:false,retryAttempts:1})
  const host=document.createElement('main')
  const root=createRoot(host)
  const defaults={personal:0},empty:unknown[]=[]
  function App(){
    const a=usePersistedState('accounts',defaults)
    const p=usePersistedState('planned',empty)
    return <span>{a.data.personal} / {p.data.length}</span>
  }
  await act(async()=>root.render(<App/>))
  expect(host.textContent).toBe('100 / 1')
  let original
  await act(async()=>{original=await sync.commit({accounts:{personal:50},planned:[]})})
  expect(host.textContent).toBe('50 / 0')
  await act(async()=>{await sync.commit(original)})
  expect(host.textContent).toBe('100 / 1')
  expect(api.mock.calls.filter(c=>c[1].method==='PUT')).toHaveLength(2)
  act(()=>root.unmount())
})
