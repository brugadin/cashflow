import React, { useMemo, useState, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Goal, estimateEta, isOnTrack, requiredMonthly } from '@/lib/goals'

type Accounts = Record<string, number>

function useGoals(){
  const [goals, setGoals] = useState<Goal[]>(()=>{
    const raw = localStorage.getItem('tacp.v2.goals')
    try{ return raw ? JSON.parse(raw) : [] } catch { return [] }
  })
  useEffect(()=>{ localStorage.setItem('tacp.v2.goals', JSON.stringify(goals)) }, [goals])
  return { goals, setGoals }
}

export function GoalsPage({ accounts }:{ accounts: Accounts }){
  const { goals, setGoals } = useGoals()
  const today = new Date().toISOString().slice(0,10)
  const addGoal = (g: Goal) => setGoals(list => [...list, g])
  const removeGoal = (id: string) => setGoals(list => list.filter(x => x.id !== id))
  const [wizardOpen, setWizardOpen] = useState(false)

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Goals</h2>
        <Button onClick={()=> setWizardOpen(true)}>+ Add goal</Button>
      </div>
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {goals.map(g => (
          <GoalCard key={g.id} goal={g} accounts={accounts} onRemove={()=> removeGoal(g.id)} onUpdate={(ng)=> setGoals(list => list.map(x => x.id===g.id? ng : x))} />
        ))}
        {goals.length===0 && (
          <div className="text-sm text-gray-600">No goals yet. Click "+ Add goal" to create your first trip or investment target.</div>
        )}
      </div>
      {wizardOpen && (
        <GoalWizard onCancel={()=> setWizardOpen(false)} onCreate={(g)=>{ addGoal(g); setWizardOpen(false) }} accounts={accounts} />
      )}
    </div>
  )
}

function GoalCard({ goal, accounts, onRemove, onUpdate }:{ goal: Goal; accounts: Accounts; onRemove: ()=>void; onUpdate: (g:Goal)=>void }){
  const today = new Date().toISOString().slice(0,10)
  const req = requiredMonthly(goal, today, accounts)
  const eta = estimateEta(goal, today, accounts)
  const track = isOnTrack(goal, today, accounts)
  // Use proper fallback logic for custom goal accounts with validation
  const accountValue = goal.accountId in accounts ? accounts[goal.accountId] : goal.startingBalance
  const currentBalance = accountValue != null && !isNaN(Number(accountValue)) ? Number(accountValue) : Number(goal.startingBalance || 0)
  const pct = Math.min(100, Math.round(((currentBalance || 0) / Math.max(1, goal.targetAmount)) * 100))
  return (
    <Card className="rounded-2xl shadow-sm">
      <CardContent className="p-4 grid gap-2">
        <div className="flex items-center justify-between">
          <div className="font-medium truncate">{goal.name}</div>
          <span className={`text-xs px-2 py-0.5 rounded-full ${track===false? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>{track===false? 'Behind' : 'On‑track'}</span>
        </div>
        <div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-blue-600" style={{ width: pct+'%' }} /></div>
        <div className="text-xs text-gray-600">
          {pct}% · target €{goal.targetAmount} · {eta ? `ETA ${eta}` : (goal.targetDate ? `Due ${goal.targetDate}` : 'No date')}
        </div>
        {req!=null && (
          <div className="text-xs text-gray-700">Required monthly: €{Math.round(req)} · Planned: €{goal.autoContribution?.amount||0}</div>
        )}
        <div className="flex gap-2 mt-1">
          <Button size="sm" variant="outline" onClick={()=> onUpdate({ ...goal, allowBorrowFrom: !goal.allowBorrowFrom })}>{goal.allowBorrowFrom? 'Borrow on' : 'Borrow off'}</Button>
          <Button size="sm" variant="outline" onClick={onRemove}>Remove</Button>
        </div>
      </CardContent>
    </Card>
  )
}

function GoalWizard({ onCancel, onCreate, accounts }:{ onCancel: ()=>void; onCreate: (g:Goal)=>void; accounts: Accounts }){
  const [step, setStep] = useState<1|2|3>(1)
  const [name, setName] = useState('New Goal')
  const [accountId, setAccountId] = useState<string>('dr_flights')
  const [targetAmount, setTargetAmount] = useState<number>(1000)
  const [targetDate, setTargetDate] = useState<string>('')
  const [startingBalance, setStartingBalance] = useState<number>(0)
  const [priority, setPriority] = useState<1|2|3|4|5>(3)
  const [autoAmount, setAutoAmount] = useState<number>(0)
  const [autoCadence, setAutoCadence] = useState<'weekly'|'monthly'>('monthly')
  const [autoDay, setAutoDay] = useState<number>(27)
  const today = new Date().toISOString().slice(0,10)

  const preview: Goal = useMemo(()=>({
    id: 'new-'+Date.now(), name, targetAmount, targetDate: targetDate || undefined, startingBalance, priority,
    autoContribution: autoAmount>0 ? { amount: autoAmount, cadence: autoCadence, day: autoDay } : undefined,
    accountId: accountId as any, allowBorrowFrom: true
  }), [name,targetAmount,targetDate,startingBalance,priority,autoAmount,autoCadence,autoDay,accountId])

  const req = requiredMonthly(preview, today, accounts)
  const eta = estimateEta(preview, today, accounts)

  return (
    <Card className="rounded-2xl shadow-sm">
      <CardContent className="p-4 grid gap-3">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Add goal</div>
          <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
        </div>
        <div className="flex gap-2 text-xs">
          <StepDot active={step>=1}>Basics</StepDot>
          <StepDot active={step>=2}>Target</StepDot>
          <StepDot active={step>=3}>Funding</StepDot>
        </div>
        {step===1 && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div>
              <Label>Name</Label>
        <Input className="w-full" value={name} onChange={e=>setName(e.target.value)} />
            </div>
            <div>
              <Label>Account</Label>
        <Input className="w-full" value={accountId} onChange={e=>setAccountId(e.target.value)} />
            </div>
            <div>
              <Label>Starting balance</Label>
        <Input className="w-full" type="number" value={startingBalance} onChange={e=>setStartingBalance(Number(e.target.value)||0)} />
            </div>
            <div>
              <Label>Priority (1-5)</Label>
        <Input className="w-full" type="number" value={priority} onChange={e=>setPriority(Math.min(5, Math.max(1, Number(e.target.value)||3)) as any)} />
            </div>
          </div>
        )}
        {step===2 && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div>
              <Label>Target amount</Label>
        <Input className="w-full" type="number" value={targetAmount} onChange={e=>setTargetAmount(Number(e.target.value)||0)} />
            </div>
            <div>
              <Label>Target date (optional)</Label>
        <Input className="w-full" type="date" value={targetDate} onChange={e=>setTargetDate(e.target.value)} />
            </div>
          </div>
        )}
        {step===3 && (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div>
              <Label>Monthly contribution</Label>
        <Input className="w-full" type="number" value={autoAmount} onChange={e=>setAutoAmount(Number(e.target.value)||0)} />
            </div>
            <div>
              <Label>Cadence</Label>
        <Input className="w-full" value={autoCadence} onChange={e=>setAutoCadence((e.target.value as any) || 'monthly')} />
            </div>
            <div>
              <Label>Day</Label>
        <Input className="w-full" type="number" value={autoDay} onChange={e=>setAutoDay(Number(e.target.value)||27)} />
            </div>
            <div className="col-span-3 text-xs text-gray-600">
              Live preview — Required monthly: {req!=null? '€'+Math.round(req) : 'n/a'} · ETA: {eta || 'n/a'}
            </div>
          </div>
        )}
    <div className="flex flex-wrap gap-2">
          {step>1 && <Button variant="outline" onClick={()=> setStep((s)=> (s-1) as any)}>Back</Button>}
          {step<3 && <Button onClick={()=> setStep((s)=> (s+1) as any)}>Next</Button>}
          {step===3 && <Button onClick={()=> onCreate({ ...preview, id: 'g-'+Date.now() })}>Create</Button>}
        </div>
      </CardContent>
    </Card>
  )
}

function StepDot({ active, children }:{ active:boolean; children: React.ReactNode }){
  return (
    <div className={`px-2 py-1 rounded-full ${active? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{children}</div>
  )
}

export default GoalsPage
