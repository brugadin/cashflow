import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import './index.css'
import Planner from './planner/Planner'
import GoalsPage from './pages/Goals'
import { Admin } from './pages/Admin'

function App(){
  return (
    <BrowserRouter>
      <div className="p-2 border-b flex gap-3 text-sm">
        <Link to="/">Forecast</Link>
        <Link to="/goals">Goals</Link>
        <Link to="/planned">Planned</Link>
        <Link to="/settings">Settings</Link>
        <Link className="ml-auto" to="/admin">Admin</Link>
      </div>
      <Routes>
        <Route path="/" element={<Planner/>} />
        <Route path="/goals" element={<GoalsShim/>} />
        <Route path="/planned" element={<PlannerShim tab="planned"/>} />
        <Route path="/settings" element={<PlannerShim tab="settings"/>} />
        <Route path="/admin" element={<Admin/>} />
      </Routes>
    </BrowserRouter>
  )
}

function GoalsShim(){
  // Reuse Planner accounts state through localStorage; read accounts to pass to Goals
  const [accounts, setAccounts] = React.useState<Record<string, number>>(()=>{
    try{ return JSON.parse(localStorage.getItem('planner_accounts_v2')||'{}') }catch{return {}}
  })
  React.useEffect(()=>{
    const id = setInterval(()=>{
      try{ setAccounts(JSON.parse(localStorage.getItem('planner_accounts_v2')||'{}')) }catch{}
    }, 1000)
    return ()=> clearInterval(id)
  }, [])
  return <GoalsPage accounts={accounts} />
}

function PlannerShim({ tab }:{ tab:'planned'|'settings' }){
  // The Planner already supports tabs internally via mainTab; we nudge via sessionStorage hint.
  React.useEffect(()=>{ sessionStorage.setItem('planner.initialTab', tab) }, [tab])
  return <Planner />
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
