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
        <Link className="ml-auto" to="/admin">Admin</Link>
      </div>
      <Routes>
        <Route path="/" element={<Planner/>} />
        <Route path="/admin" element={<Admin/>} />
      </Routes>
    </BrowserRouter>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
