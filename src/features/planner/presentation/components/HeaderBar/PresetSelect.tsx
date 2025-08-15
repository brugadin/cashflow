import React from 'react'
import { Select, SelectItem } from '@/components/ui/select'

interface PresetSelectProps {
  currentPreset: string
  onPresetChange: (preset: 'minimal' | 'investing' | 'detailed') => void
}

export function PresetSelect({ currentPreset, onPresetChange }: PresetSelectProps) {
  return (
    <div>
      <label className="block text-[10px] uppercase opacity-60">Preset</label>
      <Select 
        onValueChange={(v: any) => onPresetChange(v)} 
        value={currentPreset} 
        className="h-8 px-2 py-1 text-sm w-full sm:w-[120px]"
      >
        <option value="" disabled>Apply…</option>
        <SelectItem value="minimal">Minimal</SelectItem>
        <SelectItem value="investing">Investing</SelectItem>
        <SelectItem value="detailed">Detailed</SelectItem>
      </Select>
    </div>
  )
}
