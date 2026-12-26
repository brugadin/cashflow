// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {it,expect,vi,afterEach} from 'vitest'
import {Line} from 'recharts'
import {BalanceChart,dayChecks} from './BalanceChart'
import {fmtEUR} from './model'
import {sendTelemetry} from './telemetry'
vi.mock('./telemetry',()=>({sendTelemetry:vi.fn()}))

afterEach(()=>{
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('counts only a sustained inspection or deliberate selection and groups rapid checks',()=>{
  vi.useFakeTimers()
  const record=vi.fn()
  const activity=dayChecks(record)
  activity.dwell('2027-01-03')
  vi.advanceTimersByTime(450)
  activity.dwell('2027-01-04')
  vi.advanceTimersByTime(350)
  activity.cancel()
  vi.advanceTimersByTime(700)
  expect(record).not.toHaveBeenCalled()
  activity.dwell('2027-01-05')
  vi.advanceTimersByTime(650)
  activity.check()
  activity.check()
  expect(record.mock.calls).toEqual([[]])
  vi.advanceTimersByTime(10001)
  activity.check()
  expect(record).toHaveBeenCalledTimes(2)
})

it('pins the clicked day on a real chart and navigates to the next close without changing the range',async()=>{
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}})
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,410,240))
  vi.spyOn(HTMLElement.prototype,'offsetWidth','get').mockReturnValue(410)
  const days=['2027-01-31','2027-02-01','2027-02-02'].map((date,i)=>({date,personal:50+i,shared:30-i}))
  const host=document.createElement('main')
  document.body.appendChild(host)
  const root=createRoot(host)
  try {
    await act(async()=>root.render(<BalanceChart days={days} today={days[0].date}><Line dataKey="personal" isAnimationActive={false}/></BalanceChart>))
    const field=host.querySelector('input')!
    const prev=host.querySelector<HTMLButtonElement>('[aria-label="Previous day"]')!
    const next=host.querySelector<HTMLButtonElement>('[aria-label="Next day"]')!
    expect(prev.disabled).toBe(true)
    const chart=host.querySelector('.recharts-wrapper')!
    expect(chart).toBeTruthy()
    act(()=>{chart.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:235,clientY:100}))})
    expect(field.value).toBe('2027-02-01')
    expect(host.textContent).toContain(fmtEUR(51))
    expect(host.textContent).toContain(fmtEUR(29))
    act(()=>next.click())
    expect(field.value).toBe('2027-02-02')
    expect(next.disabled).toBe(true)
    expect(field.min).toBe(days[0].date)
    expect(field.max).toBe(days[2].date)
    expect(sendTelemetry).toHaveBeenCalledTimes(1)
    expect(sendTelemetry).toHaveBeenCalledWith({event:'balance_day_checked'})
    act(()=>prev.click())
    expect(field.value).toBe('2027-02-01')
    // Recharts forwards the released touch to the same selection handler.
    act(()=>{chart.dispatchEvent(new TouchEvent('touchend',{bubbles:true,changedTouches:[{pageX:72,pageY:100} as Touch]}))})
    expect(field.value).toBe('2027-01-31')
    expect(host.textContent).toContain(fmtEUR(50))
    expect(prev.disabled).toBe(true)
    expect(sendTelemetry).toHaveBeenCalledTimes(1)
    act(()=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'2027-02-02')
      field.dispatchEvent(new Event('input',{bubbles:true}))
    })
    expect(host.textContent).toContain(fmtEUR(52))
    expect(next.disabled).toBe(true)
  }finally{act(()=>root.unmount());host.remove()}
})
