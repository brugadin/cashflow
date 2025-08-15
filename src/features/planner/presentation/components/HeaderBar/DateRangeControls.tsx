import React from 'react'
import { Button } from '@/components/ui/button'
import { addMonths, iso } from '@/planner/model'

interface DateRangeControlsProps {
  start: string
  end: string
  onStartChange: (value: string) => void
  onEndChange: (value: string) => void
}

export function DateRangeControls({ start, end, onStartChange, onEndChange }: DateRangeControlsProps) {
  return (
    <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-2">
        <div>
          <label className="block text-[10px] uppercase opacity-60">Start</label>
          <input 
            type="date" 
            value={start} 
            onChange={e => onStartChange(e.target.value)} 
            className="border rounded px-2 py-1 text-sm w-full sm:w-auto" 
          />
        </div>
        <div>
          <label className="block text-[10px] uppercase opacity-60">End</label>
          <input 
            type="date" 
            value={end} 
            onChange={e => onEndChange(e.target.value)} 
            className="border rounded px-2 py-1 text-sm w-full sm:w-auto" 
          />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1 sm:flex sm:gap-1 mt-1 sm:mt-0 sm:mb-[-2px] sm:ml-1">
        <Button 
          size="sm" 
          variant="outline" 
          onClick={() => { 
            const s = new Date(start)
            onEndChange(iso(addMonths(s, 1))) 
          }} 
          className="text-xs"
        >
          1m
        </Button>
        <Button 
          size="sm" 
          variant="outline" 
          onClick={() => { 
            const s = new Date(start)
            onEndChange(iso(addMonths(s, 3))) 
          }} 
          className="text-xs"
        >
          3m
        </Button>
        <Button 
          size="sm" 
          variant="outline" 
          onClick={() => { 
            const s = new Date(start)
            onEndChange(iso(addMonths(s, 6))) 
          }} 
          className="text-xs"
        >
          6m
        </Button>
        <Button 
          size="sm" 
          variant="outline" 
          onClick={() => { 
            const s = new Date(start)
            onEndChange(iso(addMonths(s, 12))) 
          }} 
          className="text-xs"
        >
          12m
        </Button>
      </div>
    </div>
  )
}
