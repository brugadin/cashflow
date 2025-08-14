import React from 'react'

type LoadingIndicatorProps = {
  label?: string
  progress?: number // 0..1
  subtle?: boolean
  done?: boolean // triggers fade out animation
}

// Professional compact loading indicator with animated ring + progress shimmer.
export function LoadingIndicator({ label='Loading data', progress, subtle, done }: LoadingIndicatorProps){
  const pct = typeof progress === 'number' ? Math.min(1, Math.max(0, progress)) : undefined
  return (
  <div className={`group relative flex items-center gap-2 rounded-full border bg-white/80 backdrop-blur px-2.5 py-1 shadow-sm ${subtle? 'border-gray-200' : 'border-blue-200'} text-xs font-medium text-gray-700 transition-all will-change-transform ${done? 'animate-fade-out pointer-events-none' : ''}`}
      aria-live="polite" aria-busy="true">
      <div className="relative w-4 h-4">
        <span className="absolute inset-0 rounded-full border-2 border-transparent animate-spin [background:conic-gradient(var(--tw-gradient-stops))] from-blue-400 via-violet-400 to-blue-400 bg-[length:200%_200%]" style={{ WebkitMask: 'radial-gradient(farthest-side,transparent 62%,#000 63%)', mask: 'radial-gradient(farthest-side,transparent 62%,#000 63%)' }} />
        <span className="absolute inset-1 rounded-full bg-white" />
      </div>
      <span className="tracking-wide select-none">{label}{pct!=null && <span className="ml-1 text-gray-500">{Math.round(pct*100)}%</span>}</span>
      <div className="relative ml-1 h-1.5 w-20 overflow-hidden rounded-full bg-gray-100">
        {pct==null ? (
          <div className="absolute inset-0 -translate-x-1/3 w-1/2 bg-gradient-to-r from-blue-500 via-violet-500 to-blue-500 animate-[shimmer_1.4s_linear_infinite]" />
        ) : (
          <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-violet-500" style={{ width: `${Math.max(8, pct*100)}%`, transition: 'width .45s cubic-bezier(.4,0,.2,1)' }} />
        )}
      </div>
    </div>
  )
}

export default LoadingIndicator
