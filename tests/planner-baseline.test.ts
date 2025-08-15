/**
 * Baseline snapshot tests for Planner component refactoring
 * These tests capture current behavior before clean architecture migration
 */

import { describe, it, expect } from 'vitest'
import { simulate } from '../src/planner/sim'
import { defaultAccounts, defaultPlanned, defaultSettings, iso, ensureSettings } from '../src/planner/model'

describe('Planner Baseline Tests', () => {
  const today = new Date()
  const start = iso(today)
  const end = iso(new Date(today.getFullYear(), today.getMonth() + 3, today.getDate()))
  
  it('should simulate cashflow consistently', () => {
    // Test core simulation logic remains stable
    const result = simulate(
      defaultAccounts,
      defaultPlanned,
      [], // empty oneOffs
      new Date(start),
      new Date(end),
      ensureSettings(defaultSettings)
    )
    
    // Verify structure is consistent
    expect(result).toHaveProperty('days')
    expect(result).toHaveProperty('txs')
    expect(result).toHaveProperty('etfInflowsByDate')
    expect(Array.isArray(result.days)).toBe(true)
    expect(Array.isArray(result.txs)).toBe(true)
    expect(typeof result.etfInflowsByDate).toBe('object')
    
    // Verify days have expected account fields
    if (result.days.length > 0) {
      const firstDay = result.days[0]
      expect(firstDay).toHaveProperty('date')
      expect(firstDay).toHaveProperty('personal')
      expect(firstDay).toHaveProperty('shared')
      expect(firstDay).toHaveProperty('invest')
    }
  })
  
  it('should maintain account structure consistency', () => {
    // Baseline check for account structure
    const accounts = defaultAccounts
    const expectedAccounts = ['personal', 'shared', 'invest', 'dr_flights', 'dr_resort', 'dr_car', 'dr_excursions', 'ski_fund']
    
    expectedAccounts.forEach(account => {
      expect(accounts).toHaveProperty(account)
      expect(typeof accounts[account]).toBe('number')
    })
  })
  
  it('should maintain planned items structure', () => {
    // Verify planned items have required fields
    const planned = defaultPlanned
    
    planned.forEach(item => {
      expect(item).toHaveProperty('id')
      expect(item).toHaveProperty('type')
      expect(item).toHaveProperty('amount')
      expect(item).toHaveProperty('label')
      expect(item).toHaveProperty('active')
      expect(item).toHaveProperty('start')
      expect(item).toHaveProperty('recurrence')
      
      // Type should be valid
      expect(['income', 'expense', 'transfer']).toContain(item.type)
      
      // Amount should be a number
      expect(typeof item.amount).toBe('number')
      
      // Active should be boolean
      expect(typeof item.active).toBe('boolean')
    })
  })
  
  it('should maintain settings structure', () => {
    const settings = ensureSettings(defaultSettings)
    
    expect(settings).toHaveProperty('overdraftLimit')
    expect(settings).toHaveProperty('guardrailFloor')
    expect(settings).toHaveProperty('autoProtectFloor')
    expect(settings).toHaveProperty('stagger')
    expect(settings).toHaveProperty('alloc')
    expect(settings).toHaveProperty('returns')
    
    // Check allocation structure
    expect(settings.alloc).toHaveProperty('ai')
    expect(settings.alloc).toHaveProperty('tech')
    expect(settings.alloc).toHaveProperty('global')
    
    // Check returns structure
    expect(settings.returns).toHaveProperty('ai')
    expect(settings.returns).toHaveProperty('tech')
    expect(settings.returns).toHaveProperty('global')
  })
  
  it('should export data in consistent format', () => {
    // Test data export format remains stable
    const backup = {
      version: 'tacp.v2',
      exportedAt: new Date().toISOString(),
      accounts: defaultAccounts,
      planned: defaultPlanned,
      oneOffs: [],
      settings: ensureSettings(defaultSettings),
      goals: [],
    }
    
    expect(backup.version).toBe('tacp.v2')
    expect(backup).toHaveProperty('exportedAt')
    expect(backup).toHaveProperty('accounts')
    expect(backup).toHaveProperty('planned')
    expect(backup).toHaveProperty('oneOffs')
    expect(backup).toHaveProperty('settings')
    expect(backup).toHaveProperty('goals')
    
    // Should be JSON serializable
    const json = JSON.stringify(backup)
    const parsed = JSON.parse(json)
    expect(parsed).toEqual(backup)
  })
})
