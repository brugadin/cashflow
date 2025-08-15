import React from 'react'
import { Chip } from './KPIChips'
import { DateRangeControls } from './DateRangeControls'
import { PresetSelect } from './PresetSelect'

interface HeaderBarProps {
  // KPI data
  nextDip: string | null
  minPersonal: number
  overdraftLimit: number
  guardrailFloor: number
  // Date range controls
  start: string
  end: string
  onStartChange: (value: string) => void
  onEndChange: (value: string) => void
  // Preset controls
  currentPreset: string
  onPresetChange: (preset: 'minimal' | 'investing' | 'detailed') => void
}

export function HeaderBar({
  nextDip,
  minPersonal,
  overdraftLimit,
  guardrailFloor,
  start,
  end,
  onStartChange,
  onEndChange,
  currentPreset,
  onPresetChange
}: HeaderBarProps) {
  return (
    <div className="sticky top-0 z-10 bg-white/90 backdrop-blur border-b">
      <div className="flex flex-col gap-2 py-2 px-1 sm:px-0">
        {/* Top row: title, KPIs, date range, quick buttons, preset, export */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left cluster: title, KPIs */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-semibold">Cashflow Planner</h1>
            {/* KPI chips - responsive layout */}
            <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
              <Chip 
                label={`Next dip: ${nextDip || '—'}`} 
                tone={nextDip ? 'warn' : 'ok'} 
              />
              <Chip 
                label={`Min: €${minPersonal.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} 
                tone={minPersonal < overdraftLimit ? 'risk' : minPersonal < guardrailFloor ? 'warn' : 'ok'} 
              />
            </div>
          </div>
          {/* Right cluster: date range, quick buttons, preset, export */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2 sm:gap-3 text-xs sm:text-sm">
            <DateRangeControls
              start={start}
              end={end}
              onStartChange={onStartChange}
              onEndChange={onEndChange}
            />
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
              <PresetSelect
                currentPreset={currentPreset}
                onPresetChange={onPresetChange}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
