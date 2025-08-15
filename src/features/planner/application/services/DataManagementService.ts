/**
 * Application service for data management operations
 * Coordinates between domain services and data repository adapters
 */

import { DataRepositoryPort, DataStatePort } from '../ports'
import type { 
  AccountsMap, 
  Planned, 
  OneOff, 
  BudgetActual 
} from '@/planner/model'

export interface PlannerDataState {
  dateRange: DataStatePort<{ start: string; end: string }>
  accounts: DataStatePort<AccountsMap>
  planned: DataStatePort<Planned[]>
  oneOffs: DataStatePort<OneOff[]>
  budgetActuals: DataStatePort<BudgetActual[]>
  goals: DataStatePort<any[]>
  uiPrefs: DataStatePort<any>
}

export class DataManagementService {
  constructor(private dataRepository: DataRepositoryPort) {}

  async loadPlannerSettings(): Promise<any> {
    return await this.dataRepository.getConfig('planner_settings')
  }

  async savePlannerSettings(settings: any): Promise<void> {
    await this.dataRepository.setConfig('planner_settings', settings)
  }

  async loadPlannerUIDefaults(): Promise<any> {
    return await this.dataRepository.getConfig('planner_ui_defaults')
  }

  async callRecurringAdjustmentsOptimizer(payload: {
    planned: Planned[]
    settings: any
    priorities: any
    riskSummary: any
  }): Promise<any> {
    return await this.dataRepository.callOptimizerAPI('recurring-adjustments', payload)
  }

  async callSafetyPlanOptimizer(payload: {
    days: any[]
    planned: Planned[]
    settings: any
    priorities: any
  }): Promise<any> {
    return await this.dataRepository.callOptimizerAPI('safety-plan', payload)
  }

  getPendingSyncCount(): number {
    return this.dataRepository.getPendingSyncCount()
  }

  async forceSyncAll(): Promise<void> {
    await this.dataRepository.forceSyncAll()
  }

  clearCache(): void {
    this.dataRepository.clearCache()
  }
}
