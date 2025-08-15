import { describe, it, expect } from 'vitest'
import { AccountManagementService } from '../AccountManagementService'
import type { Goal as GoalModel } from '@/lib/goals'

describe('AccountManagementService', () => {
  const mockGoals: GoalModel[] = [
    { id: '1', accountId: 'dr_flights', name: 'Dream Flights' } as GoalModel,
    { id: '2', accountId: 'ski_fund', name: 'Ski Fund' } as GoalModel,
    { id: '3', accountId: 'personal', name: 'Personal Goal' } as GoalModel, // duplicate of default
  ]

  describe('getAllDynamicAccounts', () => {
    it('should return default accounts when no goals provided', () => {
      const result = AccountManagementService.getAllDynamicAccounts()
      
      expect(result).toEqual(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'])
    })

    it('should return default accounts when empty goals array provided', () => {
      const result = AccountManagementService.getAllDynamicAccounts([])
      
      expect(result).toEqual(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'])
    })

    it('should include goal accounts with default accounts and remove duplicates', () => {
      const result = AccountManagementService.getAllDynamicAccounts(mockGoals)
      
      // Should include base accounts + unique goal accounts, with duplicates removed
      expect(result).toEqual(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'])
    })

    it('should handle goals without accountId', () => {
      const goalsWithoutAccountId = [
        { id: '1', name: 'Goal without account' } as GoalModel,
        { id: '2', accountId: 'new_account', name: 'Goal with new account' } as GoalModel,
      ]
      
      const result = AccountManagementService.getAllDynamicAccounts(goalsWithoutAccountId)
      
      expect(result).toEqual(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund','new_account'])
    })
  })

  describe('getAccountDisplayName', () => {
    it('should convert underscores to spaces', () => {
      expect(AccountManagementService.getAccountDisplayName('dr_flights')).toBe('dr flights')
      expect(AccountManagementService.getAccountDisplayName('ski_fund')).toBe('ski fund')
      expect(AccountManagementService.getAccountDisplayName('personal')).toBe('personal')
    })

    it('should handle multiple underscores', () => {
      expect(AccountManagementService.getAccountDisplayName('long_account_name_test')).toBe('long account name test')
    })

    it('should handle empty string', () => {
      expect(AccountManagementService.getAccountDisplayName('')).toBe('')
    })
  })

  describe('isValidAccountId', () => {
    it('should return true for valid account IDs', () => {
      expect(AccountManagementService.isValidAccountId('personal')).toBe(true)
      expect(AccountManagementService.isValidAccountId('dr_flights')).toBe(true)
      expect(AccountManagementService.isValidAccountId('a')).toBe(true)
    })

    it('should return false for invalid account IDs', () => {
      expect(AccountManagementService.isValidAccountId('')).toBe(false)
      expect(AccountManagementService.isValidAccountId('   ')).toBe(false)
    })

    it('should return false for non-string values', () => {
      expect(AccountManagementService.isValidAccountId(null as any)).toBe(false)
      expect(AccountManagementService.isValidAccountId(undefined as any)).toBe(false)
      expect(AccountManagementService.isValidAccountId(123 as any)).toBe(false)
    })
  })
})
