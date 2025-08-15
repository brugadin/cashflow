/**
 * API-based adapter implementing DataRepositoryPort
 * Uses the existing dataSync layer for data persistence
 */

import { DataRepositoryPort } from '../../application/ports/DataRepositoryPort'
import { getDataSync, DataType } from '@/lib/dataSync'

export class ApiDataRepositoryAdapter implements DataRepositoryPort {
  private dataSync = getDataSync()

  async getUserData<T>(dataType: string): Promise<T | null> {
    try {
      return await this.dataSync.get(dataType as DataType)
    } catch (error) {
      console.error(`Failed to get user data ${dataType}:`, error)
      throw new Error(`Failed to retrieve ${dataType}: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async setUserData<T>(dataType: string, data: T): Promise<void> {
    try {
      await this.dataSync.set(dataType as DataType, data)
    } catch (error) {
      console.error(`Failed to set user data ${dataType}:`, error)
      throw new Error(`Failed to save ${dataType}: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async getConfig<T>(key: string): Promise<T | null> {
    try {
      const response = await fetch(`/api/config/${key}`)
      if (!response.ok) {
        if (response.status === 404) {
          return null
        }
        throw new Error(`Config API error: ${response.status} ${response.statusText}`)
      }
      const result = await response.json()
      return result.data || result
    } catch (error) {
      console.error(`Failed to get config ${key}:`, error)
      throw new Error(`Failed to retrieve config ${key}: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async setConfig<T>(key: string, data: T): Promise<void> {
    try {
      const response = await fetch(`/api/config/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
      
      if (!response.ok) {
        throw new Error(`Config API error: ${response.status} ${response.statusText}`)
      }
    } catch (error) {
      console.error(`Failed to set config ${key}:`, error)
      throw new Error(`Failed to save config ${key}: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async callOptimizerAPI(endpoint: string, payload: any): Promise<any> {
    try {
      const response = await fetch(`/api/optimizer/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (!response.ok) {
        throw new Error(`Optimizer API error: ${response.status} ${response.statusText}`)
      }

      return await response.json()
    } catch (error) {
      console.error(`Failed to call optimizer API ${endpoint}:`, error)
      throw new Error(`Optimizer API call failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  getPendingSyncCount(): number {
    return this.dataSync.getPendingSyncCount()
  }

  async forceSyncAll(): Promise<void> {
    try {
      await this.dataSync.forceSyncAll()
    } catch (error) {
      console.error('Failed to force sync all:', error)
      throw new Error(`Sync failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  clearCache(): void {
    this.dataSync.clearCache()
  }
}
