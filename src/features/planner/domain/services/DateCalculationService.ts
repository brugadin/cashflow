import { iso, addMonths } from '@/planner/model'

/**
 * Service for date-related calculations in the planner
 * Pure functions for date manipulation and range calculations
 */
export class DateCalculationService {
  /**
   * Calculate default date range (today + 3 months)
   */
  static getDefaultDateRange(): { start: string; end: string } {
    const today = new Date()
    const startDefault = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const endDefault = new Date(today.getFullYear(), today.getMonth() + 3, today.getDate())
    
    return {
      start: iso(startDefault),
      end: iso(endDefault)
    }
  }

  /**
   * Calculate KPI end date (12 months from start)
   */
  static getKpiEndDate(balancesStart: string): Date {
    return addMonths(new Date(balancesStart), 12)
  }

  /**
   * Get default balances start date (same as date range start by default)
   */
  static getDefaultBalancesStart(): string {
    const { start } = this.getDefaultDateRange()
    return start
  }
}
