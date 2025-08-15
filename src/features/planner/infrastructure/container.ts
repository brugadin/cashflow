/**
 * Dependency injection container
 * Configures ports and adapters for different environments
 */

import { 
  DataRepositoryPort, 
  TelemetryPort, 
  NotificationPort 
} from '../application/ports'
import { 
  ApiDataRepositoryAdapter,
  MockDataRepositoryAdapter,
  ConsoleTelemetryAdapter,
  ConsoleNotificationAdapter
} from './adapters'
import { DataManagementService } from '../application/services'

export interface PlannerDependencies {
  dataRepository: DataRepositoryPort
  telemetry: TelemetryPort
  notifications: NotificationPort
  dataManagementService: DataManagementService
}

export class DependencyContainer {
  private static instance: DependencyContainer | null = null
  private dependencies: PlannerDependencies | null = null

  static getInstance(): DependencyContainer {
    if (!this.instance) {
      this.instance = new DependencyContainer()
    }
    return this.instance
  }

  configure(env: 'production' | 'development' | 'test' = 'development'): PlannerDependencies {
    if (this.dependencies) {
      return this.dependencies
    }

    let dataRepository: DataRepositoryPort
    let telemetry: TelemetryPort
    let notifications: NotificationPort

    switch (env) {
      case 'test':
        dataRepository = new MockDataRepositoryAdapter()
        telemetry = new ConsoleTelemetryAdapter()
        notifications = new ConsoleNotificationAdapter()
        break
      
      case 'development':
        dataRepository = new ApiDataRepositoryAdapter()
        telemetry = new ConsoleTelemetryAdapter()
        notifications = new ConsoleNotificationAdapter()
        break
      
      case 'production':
      default:
        dataRepository = new ApiDataRepositoryAdapter()
        telemetry = new ConsoleTelemetryAdapter() // TODO: Replace with actual telemetry adapter
        notifications = new ConsoleNotificationAdapter() // TODO: Replace with UI notification adapter
        break
    }

    const dataManagementService = new DataManagementService(dataRepository)

    this.dependencies = {
      dataRepository,
      telemetry,
      notifications,
      dataManagementService
    }

    return this.dependencies
  }

  reset(): void {
    this.dependencies = null
  }
}

// Convenience function for getting configured dependencies
export function getPlannerDependencies(env?: 'production' | 'development' | 'test'): PlannerDependencies {
  return DependencyContainer.getInstance().configure(env)
}
