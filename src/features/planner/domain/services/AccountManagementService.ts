import type { AccountId, AccountsMap, Planned } from '@/planner/model'
import type { Goal as GoalModel } from '@/lib/goals'
import { ensureAccountsForGoals } from '@/planner/model'

/**
 * Service for account-related calculations and management
 * Pure functions for account operations and validations
 */
export class AccountManagementService {
  /**
   * Get all dynamic account IDs including default accounts + goal accounts
   */
  static getAllDynamicAccounts(goals?: GoalModel[]): string[] {
    const baseAccounts = ['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund']
    const goalAccounts = goals ? goals.map(g => g.accountId).filter((id): id is string => !!id) : []
    // Use Set to remove duplicates in case goal accounts overlap with base accounts
    return [...new Set([...baseAccounts, ...goalAccounts])]
  }

  /**
   * Ensure accounts map includes all accounts needed for goals and planned items
   * Delegates to existing ensureAccountsForGoals function
   */
  static ensureAccountsForGoalsAndPlanned(
    accounts: AccountsMap, 
    goals: GoalModel[], 
    planned: Planned[]
  ): AccountsMap {
    return ensureAccountsForGoals(accounts, goals, planned)
  }

  /**
   * Get account display name (converts underscores to spaces)
   */
  static getAccountDisplayName(accountId: string): string {
    return accountId.replace(/_/g, ' ')
  }

  /**
   * Validate if account ID is valid
   */
  static isValidAccountId(accountId: string): boolean {
    return typeof accountId === 'string' && accountId.trim().length > 0
  }
}
