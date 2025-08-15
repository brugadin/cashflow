import type { SettingsState } from '@/planner/model'
import type { ProjectionDay } from './KPICalculationService'
import { computeProfitSeries } from '@/planner/sim'
import { ensureSettings } from '@/planner/model'

export interface ChartDataPoint extends ProjectionDay {
  invest_base: number
  invest_bull: number
  invest_bear: number
  [key: string]: any
}

export interface BalanceDataPoint {
  key: string
  name: string
  value: number
  color: string
}

export interface SpendingSegment {
  key: 'fixed' | 'investments' | 'savings' | 'wants'
  label: string
  value: number
  color: string
}

/**
 * Service for chart data preparation and financial data aggregations
 * Pure functions for transforming raw projection data into chart-ready formats
 */
export class ChartDataService {
  private static PIE_COLORS: Record<string, string> = {
    personal: '#3b82f6',
    shared: '#10b981', 
    invest: '#8b5cf6',
    dr_flights: '#f59e0b',
    dr_resort: '#ef4444',
    dr_car: '#06b6d4',
    dr_excursions: '#84cc16',
    ski_fund: '#f97316'
  }

  /**
   * Transform projection data into chart-ready format with profit calculations
   */
  static prepareChartData(
    projectionDays: ProjectionDay[],
    etfInflowsByDate: Record<string, number>,
    settings: SettingsState,
    viewDays: ProjectionDay[]
  ): ChartDataPoint[] {
    const safeSettings = ensureSettings(settings)
    const profit = computeProfitSeries(projectionDays, etfInflowsByDate, safeSettings.alloc, safeSettings.returns)
    
    return viewDays.map(d => {
      const p = profit[d.date] || {}
      const baseProfitSum = (p.ai_base_profit||0) + (p.tech_base_profit||0) + (p.global_base_profit||0)
      const bullProfitSum = (p.ai_bull_profit||0) + (p.tech_bull_profit||0) + (p.global_bull_profit||0)
      const bearProfitSum = (p.ai_bear_profit||0) + (p.tech_bear_profit||0) + (p.global_bear_profit||0)
      
      return { 
        ...d, 
        ...p, 
        invest_base: d.invest + baseProfitSum, 
        invest_bull: d.invest + bullProfitSum, 
        invest_bear: d.invest + bearProfitSum 
      }
    })
  }

  /**
   * Prepare end balances data for pie chart
   */
  static prepareEndBalancesData(
    viewDays: ProjectionDay[],
    projectionDays: ProjectionDay[],
    getAllAccountsFn: () => string[]
  ): BalanceDataPoint[] {
    const windowLast = viewDays[viewDays.length - 1] as any
    const last = (windowLast || projectionDays[projectionDays.length - 1]) as any
    
    if (!last) return []

    const keys = getAllAccountsFn()
    const rows = keys.map((k) => ({ 
      key: k, 
      name: k.replace(/_/g, ' '), 
      value: Math.max(0, Number(last[k] || 0)), 
      color: this.PIE_COLORS[k] || '#94a3b8' 
    }))
    
    // Hide tiny/zero segments
    return rows.filter(r => r.value > 0.01)
  }

  /**
   * Calculate total from balance data points
   */
  static calculateBalanceTotal(balanceData: BalanceDataPoint[]): number {
    return balanceData.reduce((a, b) => a + b.value, 0)
  }

  /**
   * Prepare conscious spending data aggregation
   */
  static prepareConsciousSpendingData(
    transactions: any[],
    start: string,
    end: string
  ): SpendingSegment[] {
    const sums: Record<'fixed'|'investments'|'savings'|'wants', number> = { 
      fixed: 0, 
      investments: 0, 
      savings: 0, 
      wants: 0 
    }

    for (const t of transactions) {
      if (t.date < start || t.date > end) continue
      
      const cls = (t as any).spendClass as keyof typeof sums | undefined
      
      if (t.type === 'expense') {
        // Directly classified expense
        if (cls && sums[cls] != null) sums[cls] += t.amount
      } else if (t.type === 'transfer') {
        // If user explicitly classified the transfer, respect that
        if (cls && sums[cls] != null) {
          sums[cls] += t.amount
        } else {
          // Otherwise infer Investments / Savings from destination accounts
          if (t.to === 'invest') sums.investments += t.amount
          else if (['dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'].includes(String(t.to))) {
            sums.savings += t.amount
          }
        }
      }
    }

    const segments: SpendingSegment[] = [
      { key: 'fixed', label: 'Fixed', value: sums.fixed, color: '#64748b' },
      { key: 'investments', label: 'Investments', value: sums.investments, color: '#2563eb' },
      { key: 'savings', label: 'Savings', value: sums.savings, color: '#16a34a' },
      { key: 'wants', label: 'Wants', value: sums.wants, color: '#d97706' }
    ]
    
    return segments.filter(s => s.value > 0.01)
  }

  /**
   * Calculate total from spending segments
   */
  static calculateSpendingTotal(spendingData: SpendingSegment[]): number {
    return spendingData.reduce((a, b) => a + b.value, 0)
  }
}
