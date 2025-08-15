/**
 * Mock adapter for testing purposes
 * Implements DataRepositoryPort with in-memory storage
 */

import { DataRepositoryPort } from '../../application/ports/DataRepositoryPort'

export class MockDataRepositoryAdapter implements DataRepositoryPort {
  private userData = new Map<string, any>()
  private configData = new Map<string, any>()
  private pendingSyncCount = 0

  async getUserData<T>(dataType: string): Promise<T | null> {
    return this.userData.get(dataType) || null
  }

  async setUserData<T>(dataType: string, data: T): Promise<void> {
    this.userData.set(dataType, data)
    this.pendingSyncCount++
  }

  async getConfig<T>(key: string): Promise<T | null> {
    return this.configData.get(key) || null
  }

  async setConfig<T>(key: string, data: T): Promise<void> {
    this.configData.set(key, data)
  }

  async callOptimizerAPI(endpoint: string, payload: any): Promise<any> {
    // Mock API responses
    if (endpoint === 'recurring-adjustments') {
      return { suggestions: [] }
    }
    if (endpoint === 'safety-plan') {
      return { plan: [] }
    }
    return {}
  }

  getPendingSyncCount(): number {
    return this.pendingSyncCount
  }

  async forceSyncAll(): Promise<void> {
    this.pendingSyncCount = 0
  }

  clearCache(): void {
    this.userData.clear()
    this.configData.clear()
    this.pendingSyncCount = 0
  }
}
