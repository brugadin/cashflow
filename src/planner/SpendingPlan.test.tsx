// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { Plan } from './changes'
import { defaultSettings, fmtEUR, type Planned } from './model'
import { SpendingPlan } from './SpendingPlan'

const day = '2030-06-01'
const rule: Planned = { id:'w',label:'Wants',account:'personal',amount:60,active:true,start:day,
  type:'expense',recurrence:{kind:'monthly_fixed',day:12} }
const plan:Plan = {
  accounts:{personal:1000,shared:200,invest:0,buffer:10},settings:defaultSettings,anchor:day,oneOffs:[],budgetActuals:[],
  planned:[rule,{...rule,id:'loan',label:'Loan',amount:125},{...rule,id:'other',account:'shared',label:'Cinema',amount:15}]
}
const host=document.createElement('main')
let root: ReturnType<typeof createRoot>
afterEach(()=>{
  act(()=>root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})
function mount() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  document.body.appendChild(host)
  root=createRoot(host)
  const save=vi.fn(async(next:Plan)=>render(next))
  function render(current: Plan){
    root.render(<SpendingPlan today={day} plan={current} disabled={false} onSave={save} onAccounts={()=>{}}/>)
  }
  act(()=>render(plan))
  host.querySelector('summary')!.click()
  return {save,render}
}
const buttons=()=>Array.from(host.querySelectorAll('button'))
const button=(text:string)=>buttons().find(b=>b.textContent===text)!
const click=(text:string)=>act(async()=>{button(text).click()})
function fill(text:string,value:string){
  const field=Array.from(host.querySelectorAll('label')).find(l=>l.textContent?.startsWith(text))!.querySelector('input,select')!
  const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value')!.set!
  act(()=>{
    setter.call(field,value)
    field.dispatchEvent(new Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}))
  })
}

it('previews optional spending and transfers, explicitly saves and can undo the verified schedule',async()=>{
  const {save}=mount()
  expect(host.textContent).not.toContain('Loan')
  expect(host.textContent).not.toContain('Cinema')
  fill('Wants','30,50')
  fill('Extra savings','10')
  fill('Save to','buffer')
  fill('Extra investment','20')
  await click('Preview 3 months')
  expect(host.textContent).toContain(fmtEUR(88.5))
  expect(host.textContent).toContain('Proposed')
  expect(save).not.toHaveBeenCalled()
  await click('Save to forecast')
  expect(save).toHaveBeenCalledOnce()
  expect(save.mock.calls[0][0].planned.filter(p=>p.type==='transfer')).toHaveLength(2)
  expect(host.textContent).toContain('Saved to your forecast')
  await click('Undo forecast changes')
  expect(save).toHaveBeenLastCalledWith(plan)
  expect(host.textContent).toContain('Previous schedule restored')
})

it('blocks overdraft-funded investing and invalidates previews on edits or a changed plan',async()=>{
  const {save,render}=mount()
  fill('Extra investment','100')
  await click('Preview 3 months')
  expect(button('Save to forecast').disabled).toBe(true)
  expect(host.textContent).toContain('Projected overdraft')
  fill('Extra investment','5')
  expect(button('Save to forecast')).toBeUndefined()
  await click('Preview 3 months')
  expect(button('Save to forecast').disabled).toBe(false)
  act(()=>render({...plan,accounts:{...plan.accounts,personal:0}}))
  expect(host.textContent).toContain('Your plan changed')
  expect(button('Save to forecast')).toBeUndefined()
  expect(save).not.toHaveBeenCalled()
})

it('does not silently pause a blank payment or report a failed save as successful',async()=>{
  const {save}=mount()
  fill('Wants','')
  await click('Preview 3 months')
  expect(host.querySelector('[role=alert]')).toBeTruthy()
  expect(button('Save to forecast')).toBeUndefined()
  fill('Wants','0')
  await click('Preview 3 months')
  save.mockRejectedValueOnce(Error('Conflict'))
  await click('Save to forecast')
  expect(host.querySelector('[role=alert]')?.textContent).toBe('Conflict')
  expect(button('Undo forecast changes')).toBeUndefined()
})

it('labels the scheduled and unpaid-income lows as alternatives',async()=>{
  const {render}=mount()
  act(()=>render({...plan,oneOffs:[{id:'p',label:'Expected refund',amount:50,account:'personal',type:'income',date:'2030-06-05'}]}))
  fill('Wants','40')
  await click('Preview 3 months')
  const preview=host.querySelector('[aria-label="Spending plan preview"]')!
  expect(preview.textContent).toContain('If '+fmtEUR(50)+' in pending income never arrives')
  expect(preview.textContent).toContain('Proposed '+fmtEUR(370))
  expect(preview.textContent).toContain('Proposed '+fmtEUR(320))
})
