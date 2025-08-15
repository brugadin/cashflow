import type { SettingsState } from '@/planner/model'

export interface ProjectionDay {
  date: string
  personal: number
  shared: number
  invest: number
  [key: string]: any
}

export interface KPICalculationResult {
  minPersonal: number
  minDate: string | null
  nextDip: string | null
  riskZone: 'overdraft' | 'guardrail' | 'ok'
}

export interface BannerInfo {
  kind: 'risk' | 'ok'
  text: string
}

/**
 * Service for KPI calculations and risk assessments
 * Pure functions for financial health metrics and risk analysis
 */
export class KPICalculationService {
  /**
   * Calculate minimum personal balance and associated metrics
   */
  static calculateKPIs(
    projectionDays: ProjectionDay[], 
    settings: SettingsState
  ): KPICalculationResult {
    const minPersonal = Math.min(...projectionDays.map(d => d.personal))
    const minDateDay = projectionDays.find(d => d.personal === minPersonal)
    const minDate = minDateDay?.date || null

    // Find the FIRST dip below guardrail floor, not the minimum
    const firstDipDay = projectionDays.find(d => d.personal < settings.guardrailFloor)
    const nextDip = firstDipDay ? firstDipDay.date : null

    const riskZone = this.calculateRiskZone(minPersonal, settings)

    return {
      minPersonal,
      minDate,
      nextDip,
      riskZone
    }
  }

  /**
   * Calculate risk zone based on minimum personal balance
   */
  static calculateRiskZone(
    minPersonal: number, 
    settings: SettingsState
  ): 'overdraft' | 'guardrail' | 'ok' {
    if (minPersonal < settings.overdraftLimit) {
      return 'overdraft'
    } else if (minPersonal < settings.guardrailFloor) {
      return 'guardrail'
    } else {
      return 'ok'
    }
  }

  /**
   * Generate banner information based on next dip
   */
  static generateBanner(nextDip: string | null): BannerInfo {
    return nextDip 
      ? { kind: 'risk', text: `Risk: projected dip on ${nextDip}` }
      : { kind: 'ok', text: 'All clear next 60 days' }
  }

  /**
   * Check if safety mode should be shown
   */
  static shouldShowSafety(minPersonal: number, settings: SettingsState): boolean {
    return minPersonal < settings.overdraftLimit
  }

  /**
   * Count goals that are on track
   */
  static countGoalsOnTrack(
    goals: any[],
    accounts: any,
    planned: any[],
    start: string,
    goalIsOnTrackFn: (goal: any, start: string, accounts: any) => boolean | null,
    ensureAccountsFn: (accounts: any, goals: any[], planned: any[]) => any
  ): number {
    return goals.filter((g: any) => {
      const safeAccounts = ensureAccountsFn(accounts, goals, planned)
      try { 
        return goalIsOnTrackFn(g, start, safeAccounts) !== false 
      } catch { 
        return true 
      }
    }).length
  }
}
