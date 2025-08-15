/**
 * React hook that provides access to our new service layer methods
 * without duplicating the existing usePersistedState data fetching.
 * 
 * This hook only provides abstracted service methods - the main Planner 
 * component retains all the existing usePersistedState calls for data.
 */

import { useCallback } from 'react'
import { getPlannerDependencies } from '../../infrastructure/container'

export function usePlannerData() {
  const deps = getPlannerDependencies()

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
