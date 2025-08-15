import { describe, it, expect } from 'vitest'
import { KPICalculationService, type ProjectionDay } from '../KPICalculationService'
import type { SettingsState } from '@/planner/model'

describe('KPICalculationService', () => {
  const mockSettings: SettingsState = {
    overdraftLimit: -1000,
    guardrailFloor: 500,
    // Add other required settings properties as needed
  } as SettingsState

  const mockProjectionDays: ProjectionDay[] = [
    { date: '2025-08-01', personal: 1000, shared: 500, invest: 2000 },
    { date: '2025-08-15', personal: 200, shared: 600, invest: 2100 }, // dip below guardrail
    { date: '2025-09-01', personal: 800, shared: 700, invest: 2200 },
    { date: '2025-09-15', personal: 100, shared: 800, invest: 2300 }, // minimum
    { date: '2025-10-01', personal: 1200, shared: 900, invest: 2400 },
  ]

  describe('calculateKPIs', () => {
    it('should calculate minimum personal balance correctly', () => {
      const result = KPICalculationService.calculateKPIs(mockProjectionDays, mockSettings)
      
      expect(result.minPersonal).toBe(100)
      expect(result.minDate).toBe('2025-09-15')
    })

    it('should find first dip below guardrail, not minimum', () => {
      const result = KPICalculationService.calculateKPIs(mockProjectionDays, mockSettings)
      
      expect(result.nextDip).toBe('2025-08-15') // First dip, not the minimum at 2025-09-15
    })

    it('should return null for nextDip when no dip occurs', () => {
      const safeDays: ProjectionDay[] = [
        { date: '2025-08-01', personal: 1000, shared: 500, invest: 2000 },
        { date: '2025-08-15', personal: 800, shared: 600, invest: 2100 },
        { date: '2025-09-01', personal: 600, shared: 700, invest: 2200 }, // Still above guardrail (500)
      ]
      
      const result = KPICalculationService.calculateKPIs(safeDays, mockSettings)
      
      expect(result.nextDip).toBeNull()
    })

    it('should calculate correct risk zone', () => {
      const result = KPICalculationService.calculateKPIs(mockProjectionDays, mockSettings)
      
      expect(result.riskZone).toBe('guardrail') // 100 is above overdraft (-1000) but below guardrail (500)
    })
  })

  describe('calculateRiskZone', () => {
    it('should return overdraft when below overdraft limit', () => {
      const result = KPICalculationService.calculateRiskZone(-1500, mockSettings)
      
      expect(result).toBe('overdraft')
    })

    it('should return guardrail when between overdraft and guardrail', () => {
      const result = KPICalculationService.calculateRiskZone(200, mockSettings)
      
      expect(result).toBe('guardrail')
    })

    it('should return ok when above guardrail floor', () => {
      const result = KPICalculationService.calculateRiskZone(1000, mockSettings)
      
      expect(result).toBe('ok')
    })

    it('should handle edge cases correctly', () => {
      expect(KPICalculationService.calculateRiskZone(-1000, mockSettings)).toBe('guardrail') // exactly at overdraft limit
      expect(KPICalculationService.calculateRiskZone(500, mockSettings)).toBe('ok') // exactly at guardrail floor
    })
  })

  describe('generateBanner', () => {
    it('should generate risk banner when dip exists', () => {
      const result = KPICalculationService.generateBanner('2025-08-15')
      
      expect(result).toEqual({
        kind: 'risk',
        text: 'Risk: projected dip on 2025-08-15'
      })
    })

    it('should generate ok banner when no dip', () => {
      const result = KPICalculationService.generateBanner(null)
      
      expect(result).toEqual({
        kind: 'ok',
        text: 'All clear next 60 days'
      })
    })
  })

  describe('shouldShowSafety', () => {
    it('should return true when below overdraft limit', () => {
      const result = KPICalculationService.shouldShowSafety(-1500, mockSettings)
      
      expect(result).toBe(true)
    })

    it('should return false when above overdraft limit', () => {
      const result = KPICalculationService.shouldShowSafety(200, mockSettings)
      
      expect(result).toBe(false)
    })

    it('should handle edge case at overdraft limit', () => {
      const result = KPICalculationService.shouldShowSafety(-1000, mockSettings)
      
      expect(result).toBe(false) // exactly at limit should be safe
    })
  })

  describe('countGoalsOnTrack', () => {
    it('should count goals correctly', () => {
      const mockGoals = [{ id: '1' }, { id: '2' }, { id: '3' }]
      const mockAccounts = { personal: 1000 }
      const mockPlanned = []
      const mockGoalIsOnTrack = (goal: any) => goal.id !== '2' // Goal 2 is not on track
      const mockEnsureAccounts = (accounts: any) => accounts
      
      const result = KPICalculationService.countGoalsOnTrack(
        mockGoals,
        mockAccounts,
        mockPlanned,
        '2025-08-01',
        mockGoalIsOnTrack,
        mockEnsureAccounts
      )
      
      expect(result).toBe(2) // Goals 1 and 3 are on track
    })

    it('should handle exceptions gracefully', () => {
      const mockGoals = [{ id: '1' }, { id: '2' }]
      const mockGoalIsOnTrack = (goal: any) => {
        if (goal.id === '2') throw new Error('Test error')
        return true
      }
      const mockEnsureAccounts = (accounts: any) => accounts
      
      const result = KPICalculationService.countGoalsOnTrack(
        mockGoals,
        {},
        [],
        '2025-08-01',
        mockGoalIsOnTrack,
        mockEnsureAccounts
      )
      
      expect(result).toBe(2) // Both goals counted as on track (exception handled)
    })
  })
})
