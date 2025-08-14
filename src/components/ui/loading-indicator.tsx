import React from 'react'

type LoadingIndicatorProps = {
  label?: string
  progress?: number // 0..1
  subtle?: boolean
  done?: boolean // triggers fade out animation
  error?: boolean // shows error state
  offline?: boolean // shows offline state
}

// Professional compact loading indicator with animated ring + progress shimmer.
export function LoadingIndicator({ label='Loading data', progress, subtle, done, error, offline }: LoadingIndicatorProps){
  const pct = typeof progress === 'number' ? Math.min(1, Math.max(0, progress)) : undefined
  
  // Determine display state
  const displayLabel = error ? 'Failed to load' : offline ? 'Working offline' : label
  const isError = error || offline
  const borderColor = error ? 'border-red-200' : offline ? 'border-amber-200' : subtle ? 'border-gray-200' : 'border-blue-200'
  const spinnerColors = error 
    ? 'from-red-400 via-red-500 to-red-400' 
    : offline 
    ? 'from-amber-400 via-amber-500 to-amber-400'
    : 'from-blue-400 via-violet-400 to-blue-400'
  const barColors = error
    ? 'from-red-500 to-red-600'
    : offline
    ? 'from-amber-500 to-amber-600' 
    : 'from-blue-500 to-violet-500'
    
  return (
  <div className={`group relative flex items-center gap-2 rounded-full border bg-white/80 backdrop-blur px-2.5 py-1 shadow-sm ${borderColor} text-xs font-medium text-gray-700 transition-all will-change-transform ${done? 'animate-fade-out pointer-events-none' : ''}`}
      aria-live="polite" aria-busy={!done && !isError}>
      <div className="relative w-4 h-4">
        <span className={`absolute inset-0 rounded-full border-2 border-transparent ${isError ? 'animate-pulse' : 'animate-spin'} [background:conic-gradient(var(--tw-gradient-stops))] ${spinnerColors} bg-[length:200%_200%]`} style={{ WebkitMask: 'radial-gradient(farthest-side,transparent 62%,#000 63%)', mask: 'radial-gradient(farthest-side,transparent 62%,#000 63%)' }} />
        <span className="absolute inset-1 rounded-full bg-white" />
      </div>
      <span className="tracking-wide select-none">
        {displayLabel}
        {pct!=null && !isError && <span className="ml-1 text-gray-500">{Math.round(pct*100)}%</span>}
        {isError && <span className="ml-1 text-gray-500">•</span>}
      </span>
      <div className={`relative ml-1 h-1.5 w-20 overflow-hidden rounded-full ${isError ? 'bg-gray-200' : 'bg-gray-100'}`}>
        {isError ? (
          <div className={`h-full w-2 rounded-full ${error ? 'bg-red-400' : 'bg-amber-400'} animate-pulse`} />
        ) : pct==null ? (
          <div className={`absolute inset-0 -translate-x-1/3 w-1/2 bg-gradient-to-r ${barColors} animate-[shimmer_1.4s_linear_infinite]`} />
        ) : (
          <div className={`h-full rounded-full bg-gradient-to-r ${barColors}`} style={{ width: `${Math.max(8, pct*100)}%`, transition: 'width .45s cubic-bezier(.4,0,.2,1)' }} />
        )}
      </div>
    </div>
  )
}

export default LoadingIndicator
