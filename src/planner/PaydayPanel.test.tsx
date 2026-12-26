import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {expect,it} from 'vitest'
import {Payday} from './PaydayPanel'
import {defaultSettings} from './model'
import type {Plan} from './changes'

const plan:Plan={anchor:'2027-01-01',settings:defaultSettings,accounts:{personal:100,shared:200},budgetActuals:[],oneOffs:[],planned:[]}
const render=(p:Plan)=>renderToStaticMarkup(<Payday plan={p} today="2027-01-18" goals={[]} custom="" onGoals={()=>{}} onPlanned={()=>{}} onAccounts={()=>{}} onDate={()=>{}}/>)
it('makes missing payments and stale balances visible instead of offering the opening balance as spending room',()=>{
  const html=render(plan)
  expect(html).toContain('Your plan has no payments yet')
  expect(html).toContain('Update balances')
  expect(html).toContain('Add a goal')
  expect(html).toContain('No scheduled salary')
})
it('flags the actual first dip even when the lowest day comes later',()=>{
  const html=render({...plan,oneOffs:[{id:'one',label:'Rent',date:'2027-01-19',type:'expense',account:'personal',amount:120},
    {id:'two',label:'Fee',date:'2027-01-20',type:'expense',account:'personal',amount:10}]})
  expect(html).toContain('First below reserve on 19 Jan 2027')
  expect(html).toContain('Rent')
  expect(html).toContain('on 20 Jan 2027')
})
