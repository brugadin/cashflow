import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import './index.css'
import { initializeAppInsights, trackException } from './lib/appInsights'
import { ErrorBoundary } from './components/ErrorBoundary'
import Planner from './planner/Planner'
import GoalsPage from './pages/Goals'
import { Admin } from './pages/Admin'

// Initialize Application Insights for production monitoring
initializeAppInsights()

// Global error handlers for unhandled errors
window.addEventListener('error', (event) => {
  trackException(new Error(event.message), {
    context: 'window.error',
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    source: event.error?.stack
  })
})

window.addEventListener('unhandledrejection', (event) => {
  trackException(
    event.reason instanceof Error ? event.reason : new Error(String(event.reason)),
    {
      context: 'unhandledrejection',
      type: 'promise'
    }
  )
})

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
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
