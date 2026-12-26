// @vitest-environment jsdom
import React,{ act } from 'react'
import {createRoot} from 'react-dom/client'
import {expect, it, vi} from 'vitest'
import {BulkReview} from './BulkReview'
import type {Plan} from './changes'
import {defaultSettings} from './model'

it('stages two payments, cancels cleanly, saves once and undoes the same batch',async()=>{
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
  const host=document.createElement('main')
  document.body.appendChild(host)
  const root=createRoot(host)
  const p:Plan={accounts:{personal:100,shared:50},anchor:'2027-01-02',settings:defaultSettings,
    planned:[],budgetActuals:[],oneOffs:[1,2].map(n=>({id:'m'+n,type:'expense',account:'personal',date:'2027-01-03',label:'Bill '+n,amount:10}))}
  const save=vi.fn(async(next:Plan)=>render(next))
  function render(plan:Plan){root.render(<BulkReview plan={plan} today={p.anchor} disabled={false} onSave={save}/>)}
  await act(async()=>render(p))
  const click=async(label:string)=>act(async()=>{Array.from(host.querySelectorAll('button')).find(b=>b.textContent===label)!.click()})
  async function prepare(){
    await act(async()=>{for(const t of Array.from(host.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))) t.click()})
    await act(async()=>{for(const t of Array.from(host.querySelectorAll<HTMLInputElement>('input[type=number]'))){
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(t,'20')
      t.dispatchEvent(new Event('input',{bubbles:true}))
    }})
    await click('Preview changes')
    expect(host.querySelector('[aria-label="Balance preview"]')?.textContent).toContain('60,00')
    expect(p.oneOffs[0].amount).toBe(10)
  }
  await prepare()
  await click('Cancel edits')
  expect(save).not.toHaveBeenCalled()
  await prepare()
  await click('Save changes')
  expect(save.mock.calls[0][0].oneOffs.map(t=>t.amount)).toEqual([20,20])
  await click('Undo last save')
  expect(save).toHaveBeenLastCalledWith(p)
  expect(save).toHaveBeenCalledTimes(2)
  act(()=>root.unmount())
  host.remove()
})
