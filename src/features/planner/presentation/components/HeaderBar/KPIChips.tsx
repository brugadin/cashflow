import React from 'react'

interface ChipProps {
  label: string
  tone: 'risk' | 'warn' | 'ok' | 'calm'
}

export function Chip({ label, tone }: ChipProps) {
  const cls = tone === 'risk' 
    ? 'bg-red-50 text-red-700' 
    : tone === 'warn' 
    ? 'bg-amber-50 text-amber-700' 
    : tone === 'ok' 
    ? 'bg-emerald-50 text-emerald-700' 
    : 'bg-gray-100 text-gray-700'
  
  return (
    <span className={`text-xs sm:text-xs px-1.5 sm:px-2 py-1 rounded-full whitespace-nowrap ${cls}`}>
      {label}
    </span>
  )
}
