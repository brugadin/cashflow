// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import { getDataSync } from '@/lib/dataSync'
import { fmtEUR } from './model'
import Planner from './Planner'

// Planner derives today's local calendar date when its module is loaded.
vi.hoisted(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2027, 0, 18, 12))
})
afterAll(() => { vi.useRealTimers() })

const fixture: Record<string, unknown> = {
  balances_start: '2027-01-18',
  date_range: { start: '2027-01-18', end: '2027-01-31' },
  accounts: { personal: 620, shared: 310, invest: 0, savings: 100 },
  planned: [
    { id: 'save', label: 'Save for trip', type: 'transfer', from: 'personal', to: 'savings',
      amount: 200, active: true, start: '2027-01-20', recurrence: {kind: 'none'} },
    { id: 'pay', label: 'Salary', type: 'income', account: 'personal',
      amount: 1800, active: true, start: '2027-01-25', recurrence: {kind: 'monthly_fixed', day: 25} }
  ],
  oneoffs: [{id:'bill', label:'Insurance premium', type:'expense', account:'personal', amount:500, date:'2027-01-22'}],
  budget_actuals: [],
  goals: [{id:'trip', name:'Trip savings', accountId:'savings', targetAmount:500, startingBalance:100,
    targetDate:'2027-02-20', priority:1, allowBorrowFrom:false}],
  ui_preferences: { showCats:{ai:true, tech:true, global:true}, showScens:{bear:false, base:true, bull:true} }
}

const host = document.createElement('main')
let root: ReturnType<typeof createRoot>
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  getDataSync().clearCache()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function click(scope: Element, text: string) {
  const button = Array.from(scope.querySelectorAll('button,summary')).find(el => el.textContent?.trim() === text)
  expect(button, text).toBeTruthy()
  act(() => { (button as HTMLElement).click() })
}

// Both viewport settings exercise the same live component tree. jsdom does not measure CSS layout.
it.each([360, 1280])('opens on the chart and offers guidance through Insights without writing at %ipx', async width => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('innerWidth', width)
  // Give Recharts a measurable container even in jsdom.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width - 32, 320))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const requests = vi.fn(async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') !== 'GET') return Response.json({}, {status: 405})
    if (url === '/.auth/me') return Response.json({clientPrincipal:{userDetails:'Alex',userRoles:['authenticated']}})
    const key = url.replace(/^\/api\/userdata\//, '')
    return Object.prototype.hasOwnProperty.call(fixture, key) ? Response.json({data:fixture[key]}) : Response.json({}, {status:404})
  })
  vi.stubGlobal('fetch', requests)
  const writes = () => requests.mock.calls.filter(([,init]) => (init?.method ?? 'GET') !== 'GET')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<React.StrictMode><Planner /></React.StrictMode>) })
  await act(async () => { await vi.advanceTimersByTimeAsync(600) })
  expect(writes()).toEqual([])
  expect(host.querySelector('h1')?.textContent).toContain('Alex')
  const nav = host.querySelector('[aria-label="Planner views"]')!
  const selected = () => nav.querySelector('[aria-pressed=true]')?.textContent
  expect(selected()).toBe('Budgets')
  const chart=host.querySelector('[aria-label="Daily balance projection"]')!
  expect(chart).toBeTruthy()
  expect(chart.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(host.querySelector('[aria-label="Cash until payday"]')).toBeNull()
  expect(host.textContent).not.toContain('Forecast accuracy')
  expect(host.textContent).not.toContain('12-month outlook')
  const day=chart.querySelector<HTMLInputElement>('input[type=date]')!
  expect(day.value).toBe('2027-01-18')
  act(()=>{chart.querySelector<HTMLButtonElement>('[aria-label="Next day"]')!.click()})
  expect(day.value).toBe('2027-01-19')
  act(()=>{chart.querySelector<HTMLButtonElement>('[aria-label="Next day"]')!.click()})
  expect(day.value).toBe('2027-01-20')
  expect(chart.textContent).toContain(fmtEUR(420))
  expect(chart.textContent).toContain(fmtEUR(310))
  const spending=host.querySelector('[aria-label="Conscious Spending"]')!
  click(host.querySelector('[aria-label="Chart view"]')!,'Spending')
  expect(spending.textContent).toContain('Living costs')
  click(spending,'Adjust wants, savings & investments')
  await act(async()=>{ await vi.advanceTimersByTimeAsync(30) })
  expect(host.querySelector<HTMLDetailsElement>('#spending-plan')?.open).toBe(true)
  expect(selected()).toBe('Insights')
  expect(host.textContent).toContain('Forecast accuracy')
  expect(host.textContent).toContain('12-month outlook')
  const home = host.querySelector('[aria-label="Cash until payday"]')
  expect(home).toBeTruthy()
  expect(home!.closest('details:not([open]),[hidden]')).toBeNull()
  expect(home!.querySelector('input[type=date]')?.getAttribute('value')).toBe('2027-01-25')
  const [personal, shared] = Array.from(home!.querySelectorAll('article'))
  expect(personal.textContent).toContain('Insurance premium')
  expect(personal.textContent).toContain('22 Jan 2027')
  expect(personal.textContent).toContain(fmtEUR(-80))
  expect(shared.textContent).toContain(fmtEUR(310))
  const savings = home!.querySelector('[aria-label="Savings goal outlook"]')!
  expect(savings.textContent).toContain('Trip savings')
  expect(savings.textContent).toContain(fmtEUR(300))

  click(home!, 'What if I change a payment?')
  click(home!, 'Move a transfer')
  click(home!, 'Compare balances')
  const preview = home!.querySelector('[aria-label="Scenario comparison"] article')
  expect(preview?.textContent).toContain(fmtEUR(-80))
  expect(preview?.textContent).toContain(fmtEUR(120))
  expect(personal.textContent).toContain(fmtEUR(-80))
  click(personal, 'Preview the move')
  expect(home!.querySelector('#payment-preview[open] [aria-label="Scenario comparison"] article')?.textContent).toContain(fmtEUR(120))
  await act(async () => { await vi.advanceTimersByTimeAsync(5100) })
  expect(writes()).toEqual([])

  for (const tab of ['Planned', 'Goals', 'Editor', 'Budgets']) {
    if (tab === 'Planned') click(home!, 'Review and reconcile planned payments')
    else if (tab === 'Goals') {
      click(nav,'Insights')
      click(host.querySelector('[aria-label="Savings goal outlook"]')!,'Review goals')
    }
    else click(nav, tab)
    await act(async () => { await vi.advanceTimersByTimeAsync(20) })
    expect(selected()).toBe(tab)
    if (tab === 'Planned' || tab === 'Goals') expect(document.activeElement).toBe(nav)
    expect(host.querySelector('[aria-label="Cash until payday"]')).toBeNull()
    expect(day.value).toBe('2027-01-20')
    if (tab === 'Planned') expect(host.textContent).toContain('Review multiple entries')
    if (tab === 'Goals') expect(host.textContent).toContain('Goals Overview')
    if (tab === 'Budgets') expect(host.querySelector('#planner-budget-month')).toBeTruthy()
  }
  expect(writes()).toEqual([])
})

it('records just one administrator load and only anonymous event names on intentional comparisons',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,320,240))
  vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}})
  const activity:unknown[]=[]
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    if(url==='/.auth/me') return Response.json({clientPrincipal:{userDetails:'Alex',userRoles:['authenticated','administrator']}})
    if(url==='/api/config/planner_settings') return Response.json({value:{}})
    if(url==='/api/telemetry') {activity.push(JSON.parse(String(init?.body)));return Response.json({})}
    return Response.json({data:fixture[url.split('/').pop()!]})
  })
  document.body.appendChild(host)
  root=createRoot(host)
  await act(async()=>root.render(<React.StrictMode><Planner/></React.StrictMode>))
  await act(async()=>{await vi.advanceTimersByTimeAsync(600)})
  expect(activity).toEqual([{event:'planner_loaded'}])
  const next=host.querySelector<HTMLButtonElement>('[aria-label="Next day"]')!
  act(()=>{next.click();next.click()})
  click(host,'Insights')
  click(host,'Insights')
  click(host,'Preview the move')
  await act(async()=>{await vi.advanceTimersByTimeAsync(40)})
  expect(activity).toEqual([{event:'planner_loaded'},{event:'balance_day_checked'},{event:'insights_opened'},{event:'scenario_compared'}])
  vi.setSystemTime(new Date(2027,0,19,12))
  act(()=>{window.dispatchEvent(new Event('focus'))})
  expect(host.querySelector('[aria-label="Cash until payday"]')?.textContent).toContain('19 Jan 2027')
})

it('pauses projections and edits for a legacy booked/estimated ID conflict and exports both original rows', async () => {
  vi.setSystemTime(new Date(2027, 0, 18, 12))
  const booked = { id:'bank-legacy-conflict', type:'income', account:'personal', date:'2027-01-20', amount:300, label:'Repayment', source:'bank' }
  const estimated = { ...booked, label:'Expected repayment', source:'estimate' }
  const saved = { ...fixture, oneoffs:[booked,estimated] }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,320,240))
  vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}})
  const requests=vi.fn(async(url:string,init?:RequestInit)=>{
    if((init?.method??'GET')!=='GET') return Response.json({}, {status:405})
    if(url==='/.auth/me') return Response.json({clientPrincipal:{userDetails:'Fixture',userRoles:['authenticated']}})
    const key=url.replace(/^\/api\/userdata\//,'')
    return Object.prototype.hasOwnProperty.call(saved,key) ? Response.json({data:saved[key]}) : Response.json({}, {status:404})
  })
  vi.stubGlobal('fetch',requests)
  let exported = ''
  vi.stubGlobal('Blob',class extends Blob {
    constructor(parts?:BlobPart[],options?:BlobPropertyBag){super(parts,options);exported=String(parts?.[0]??'')}
  })
  vi.stubGlobal('URL',class extends URL {
    static createObjectURL(){return 'blob:fixture-recovery'}
    static revokeObjectURL(){}
  })
  vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  document.body.appendChild(host)
  root=createRoot(host)
  await act(async()=>root.render(<React.StrictMode><Planner/></React.StrictMode>))
  await act(async()=>{await vi.advanceTimersByTimeAsync(600)})
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Two saved entries share a transaction ID but disagree')
  expect(host.querySelector('[aria-label="Daily balance projection"]')).toBeNull()
  expect(host.querySelector('[aria-label="Planner views"]')).toBeNull()
  const recovery=Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='Download recovery JSON')!
  expect(recovery.disabled).toBe(false)
  act(()=>recovery.click())
  const recovered=JSON.parse(exported.replace(/^\uFEFF/,''))
  expect(recovered.oneOffs).toEqual([booked,estimated])
  const { readBackup }=await import('./backup')
  expect(()=>readBackup(exported)).toThrow('Conflicting entry ID')
  await act(async()=>{await vi.advanceTimersByTimeAsync(5100)})
  expect(requests.mock.calls.filter(([,init])=>(init?.method??'GET')!=='GET')).toEqual([])
  expect(saved.oneoffs).toEqual([booked,estimated])
})
