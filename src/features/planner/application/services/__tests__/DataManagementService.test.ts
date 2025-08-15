/**
 * Unit tests for DataManagementService
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { DataManagementService } from '../DataManagementService'
import { MockDataRepositoryAdapter } from '../../../infrastructure/adapters/MockDataRepositoryAdapter'

describe('DataManagementService', () => {
  let service: DataManagementService
  let mockRepo: MockDataRepositoryAdapter

  beforeEach(() => {
    mockRepo = new MockDataRepositoryAdapter()
    service = new DataManagementService(mockRepo)
  })

  describe('configuration management', () => {
    it('should load planner settings', async () => {
      const settings = { overdraftLimit: -1000, guardrailFloor: -500 }
      await mockRepo.setConfig('planner_settings', settings)

      const result = await service.loadPlannerSettings()
      expect(result).toEqual(settings)
    })

    it('should save planner settings', async () => {
      const settings = { overdraftLimit: -2000, guardrailFloor: -1200 }
      
      await service.savePlannerSettings(settings)
      
      const saved = await mockRepo.getConfig('planner_settings')
      expect(saved).toEqual(settings)
    })

    it('should load UI defaults', async () => {
      const defaults = { theme: 'light', compactMode: false }
      await mockRepo.setConfig('planner_ui_defaults', defaults)

      const result = await service.loadPlannerUIDefaults()
      expect(result).toEqual(defaults)
    })

    it('should return null for missing config', async () => {
      const result = await service.loadPlannerSettings()
      expect(result).toBeNull()
    })
  })

  describe('optimizer API calls', () => {
    it('should call recurring adjustments optimizer', async () => {
      const payload = {
        planned: [],
        settings: { overdraftLimit: -1000 },
        priorities: { safety: 1 },
        riskSummary: { risk: 'low' }
      }

      const result = await service.callRecurringAdjustmentsOptimizer(payload)
      
      expect(result).toEqual({ suggestions: [] })
    })

    it('should call safety plan optimizer', async () => {
      const payload = {
        days: [{ date: '2025-08-15', personal: 1000 }],
        planned: [],
        settings: { overdraftLimit: -1000 },
        priorities: { safety: 1 }
      }

      const result = await service.callSafetyPlanOptimizer(payload)
      
      expect(result).toEqual({ plan: [] })
    })
  })

  describe('sync operations', () => {
    it('should get pending sync count', () => {
      expect(service.getPendingSyncCount()).toBe(0)
    })

    it('should force sync all', async () => {
      await expect(service.forceSyncAll()).resolves.not.toThrow()
    })

    it('should clear cache', () => {
      expect(() => service.clearCache()).not.toThrow()
    })
  })
})
