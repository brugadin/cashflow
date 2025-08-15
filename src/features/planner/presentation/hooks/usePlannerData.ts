/**
 * React hook that bridges the existing usePersistedState pattern with our new ports/adapters
 * Provides a smooth migration path without breaking existing functionality
 */

import { useCallback } from 'react'
import { usePersistedState } from '@/hooks/usePersistedState'
import { getPlannerDependencies } from '../../infrastructure/container'
import type { 
  AccountsMap, 
  Planned, 
  OneOff, 
  BudgetActual 
} from '@/planner/model'

export function usePlannerData() {
  const deps = getPlannerDependencies()

  // Keep the existing usePersistedState calls for now - these provide the reactive state management
  const dateRangeState = usePersistedState<{ start: string; end: string }>(
    'date_range',
    { start: '', end: '' },
    undefined,
    undefined
  )

  const accountsState = usePersistedState<AccountsMap>(
    'accounts',
    {},
    undefined,
    undefined
  )

  const plannedState = usePersistedState<Planned[]>(
    'planned',
    [],
    undefined,
    undefined
  )

  const oneOffsState = usePersistedState<OneOff[]>(
    'oneoffs',
    [],
    undefined,
    undefined
  )

  const budgetActualsState = usePersistedState<BudgetActual[]>(
    'budget_actuals',
    [],
    undefined,
    undefined
  )

  const goalsState = usePersistedState<any[]>(
    'goals',
    [],
    undefined,
    undefined
  )

  const uiPrefsState = usePersistedState<any>(
    'ui_preferences',
    {},
    undefined,
    undefined
  )

  // Wrap data management service methods for easier access
  const loadPlannerSettings = useCallback(async () => {
    return await deps.dataManagementService.loadPlannerSettings()
  }, [deps.dataManagementService])

  const savePlannerSettings = useCallback(async (settings: any) => {
    await deps.dataManagementService.savePlannerSettings(settings)
  }, [deps.dataManagementService])

  const loadPlannerUIDefaults = useCallback(async () => {
    return await deps.dataManagementService.loadPlannerUIDefaults()
  }, [deps.dataManagementService])

  const callRecurringAdjustmentsOptimizer = useCallback(async (payload: any) => {
    return await deps.dataManagementService.callRecurringAdjustmentsOptimizer(payload)
  }, [deps.dataManagementService])

  const callSafetyPlanOptimizer = useCallback(async (payload: any) => {
    return await deps.dataManagementService.callSafetyPlanOptimizer(payload)
  }, [deps.dataManagementService])

  return {
    // Data states (existing pattern)
    dateRange: dateRangeState,
    accounts: accountsState,
    planned: plannedState,
    oneOffs: oneOffsState,
    budgetActuals: budgetActualsState,
    goals: goalsState,
    uiPrefs: uiPrefsState,

    // Service methods (new abstracted APIs)
    loadPlannerSettings,
    savePlannerSettings,
    loadPlannerUIDefaults,
    callRecurringAdjustmentsOptimizer,
    callSafetyPlanOptimizer,

    // Dependencies for advanced usage
    deps
  }
}
