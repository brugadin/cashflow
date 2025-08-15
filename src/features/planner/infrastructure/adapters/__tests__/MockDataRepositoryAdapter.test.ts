/**
 * Unit tests for MockDataRepositoryAdapter
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { MockDataRepositoryAdapter } from '../MockDataRepositoryAdapter'

describe('MockDataRepositoryAdapter', () => {
  let adapter: MockDataRepositoryAdapter

  beforeEach(() => {
    adapter = new MockDataRepositoryAdapter()
  })

  describe('user data operations', () => {
    it('should store and retrieve user data', async () => {
      const testData = { accounts: { personal: 1000, shared: 500 } }
      
      await adapter.setUserData('accounts', testData)
      const result = await adapter.getUserData('accounts')
      
      expect(result).toEqual(testData)
    })

    it('should return null for missing user data', async () => {
      const result = await adapter.getUserData('nonexistent')
      expect(result).toBeNull()
    })

    it('should track pending sync count on set', async () => {
      expect(adapter.getPendingSyncCount()).toBe(0)
      
      await adapter.setUserData('accounts', { personal: 1000 })
      
      expect(adapter.getPendingSyncCount()).toBe(1)
    })
  })

  describe('config operations', () => {
    it('should store and retrieve config data', async () => {
      const config = { overdraftLimit: -1000, guardrailFloor: -500 }
      
      await adapter.setConfig('planner_settings', config)
      const result = await adapter.getConfig('planner_settings')
      
      expect(result).toEqual(config)
    })

    it('should return null for missing config', async () => {
      const result = await adapter.getConfig('missing_config')
      expect(result).toBeNull()
    })
  })

  describe('optimizer API', () => {
    it('should return mock response for recurring adjustments', async () => {
      const payload = { planned: [], settings: {} }
      
      const result = await adapter.callOptimizerAPI('recurring-adjustments', payload)
      
      expect(result).toEqual({ suggestions: [] })
    })

    it('should return mock response for safety plan', async () => {
      const payload = { days: [], planned: [] }
      
      const result = await adapter.callOptimizerAPI('safety-plan', payload)
      
      expect(result).toEqual({ plan: [] })
    })

    it('should return empty object for unknown endpoints', async () => {
      const result = await adapter.callOptimizerAPI('unknown', {})
      expect(result).toEqual({})
    })
  })

  describe('sync operations', () => {
    it('should reset pending sync count on force sync', async () => {
      await adapter.setUserData('test', { data: true })
      expect(adapter.getPendingSyncCount()).toBe(1)
      
      await adapter.forceSyncAll()
      
      expect(adapter.getPendingSyncCount()).toBe(0)
    })

    it('should clear all data on cache clear', async () => {
      await adapter.setUserData('accounts', { personal: 1000 })
      await adapter.setConfig('settings', { test: true })
      
      adapter.clearCache()
      
      const userData = await adapter.getUserData('accounts')
      const configData = await adapter.getConfig('settings')
      
      expect(userData).toBeNull()
      expect(configData).toBeNull()
      expect(adapter.getPendingSyncCount()).toBe(0)
    })
  })
})
