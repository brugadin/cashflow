// Data synchronization layer for moving from localStorage to API-backed storage
// Provides seamless migration and real-time sync capabilities

type DataType = 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range'

interface DataSyncOptions {
  enableAutoSync?: boolean
  syncInterval?: number
  retryAttempts?: number
  retryDelay?: number
}

class DataSync {
  private cache = new Map<string, any>()
  private syncQueue = new Set<string>()
  private syncing = false
  private options: Required<DataSyncOptions>

  constructor(options: DataSyncOptions = {}) {
    this.options = {
      enableAutoSync: true,
      syncInterval: 5000, // 5 seconds
      retryAttempts: 3,
      retryDelay: 1000,
      ...options
    }

    if (this.options.enableAutoSync) {
      this.startAutoSync()
    }
  }

  private async apiCall(method: string, endpoint: string, body?: any): Promise<any> {
    const url = `/api/userdata${endpoint}`
    const options: RequestInit = {
      method,
      headers: { 'Content-Type': 'application/json' }
    }
    
    if (body) {
      options.body = JSON.stringify(body)
    }

    const response = await fetch(url, options)
    
    // Handle authentication redirects
    if (response.status === 302) {
      throw new Error(`Authentication required - redirected to login`)
    }
    
    if (!response.ok) {
      // Provide more specific error messages
      if (response.status === 401) {
        throw new Error(`Authentication failed (401)`)
      } else if (response.status === 403) {
        throw new Error(`Access forbidden - check user permissions (403)`)
      } else if (response.status >= 500) {
        throw new Error(`Server error (${response.status})`)
      } else {
        throw new Error(`API call failed: ${response.status} ${response.statusText}`)
      }
    }
    
    return response.json()
  }

  private async retryOperation<T>(operation: () => Promise<T>): Promise<T> {
    let lastError: Error | null = null
    
    for (let attempt = 1; attempt <= this.options.retryAttempts; attempt++) {
      try {
        return await operation()
      } catch (error) {
        lastError = error as Error
        if (attempt < this.options.retryAttempts) {
          await new Promise(resolve => setTimeout(resolve, this.options.retryDelay * attempt))
        }
      }
    }
    
    throw lastError
  }

  async get<T = any>(dataType: DataType): Promise<T | null> {
    // Check cache first
    const cacheKey = dataType
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }

    // Basic de-dupe throttling: if a fetch for this dataType was very recent,
    // reuse localStorage fallback rather than hammering the API repeatedly.
    // (Lightweight; can be replaced with a more robust timestamp map if needed.)
    // We'll store a transient marker in cache as undefined during in-flight call
    if ((this as any)._inflight?.[cacheKey]) {
      return this.getFromLocalStorage(dataType)
    }
    (this as any)._inflight = (this as any)._inflight || {}
    ;(this as any)._inflight[cacheKey] = true

    // Try to get from API
    try {
      const result = await this.retryOperation(async () => {
        return this.apiCall('GET', `/${dataType}`)
      })
      
      const data = result.data
      this.cache.set(cacheKey, data)
      return data
    } catch (error) {
      console.warn(`Failed to get ${dataType} from API, checking localStorage:`, error)
      
      // Fallback to localStorage
      return this.getFromLocalStorage(dataType)
    }
    finally {
      if ((this as any)._inflight) delete (this as any)._inflight[cacheKey]
    }
  }

  async set(dataType: DataType, data: any): Promise<void> {
    // Update cache immediately
    this.cache.set(dataType, data)
    
    // Add to sync queue
    this.syncQueue.add(dataType)
    
    // Also save to localStorage as backup
    this.saveToLocalStorage(dataType, data)
    
    // Try to sync immediately if not already syncing
    if (!this.syncing) {
      this.performSync()
    }
  }

  private async performSync(): Promise<void> {
    if (this.syncing || this.syncQueue.size === 0) {
      return
    }

    this.syncing = true
    
    try {
      const syncItems = Array.from(this.syncQueue)
      
      for (const dataType of syncItems) {
        try {
          const data = this.cache.get(dataType)
          if (data !== undefined) {
            await this.retryOperation(async () => {
              return this.apiCall('PUT', `/${dataType}`, { data })
            })
            
            // Remove from queue only on successful sync
            this.syncQueue.delete(dataType)
          }
        } catch (error) {
          console.error(`Failed to sync ${dataType}:`, error)
          // Keep in queue for retry
        }
      }
    } finally {
      this.syncing = false
    }
  }

  private startAutoSync(): void {
    setInterval(() => {
      this.performSync()
    }, this.options.syncInterval)
  }

  private getFromLocalStorage<T = any>(dataType: DataType): T | null {
    const keys = this.getLocalStorageKeys(dataType)
    
    for (const key of keys) {
      try {
        const stored = localStorage.getItem(key)
        if (stored) {
          return JSON.parse(stored)
        }
      } catch (error) {
        console.warn(`Failed to parse localStorage key ${key}:`, error)
      }
    }
    
    return null
  }

  private saveToLocalStorage(dataType: DataType, data: any): void {
    const key = this.getPrimaryLocalStorageKey(dataType)
    try {
      localStorage.setItem(key, JSON.stringify(data))
    } catch (error) {
      console.warn(`Failed to save to localStorage:`, error)
    }
  }

  private getLocalStorageKeys(dataType: DataType): string[] {
    switch (dataType) {
      case 'accounts':
        return ['tacp.v2.accounts', 'planner_accounts_v2', 'planner_accounts']
      case 'planned':
        return ['tacp.v2.planned', 'planner_planned']
      case 'oneoffs':
        return ['planner_oneoffs']
      case 'goals':
        return ['tacp.v2.goals']
      case 'ui_preferences':
        return ['planner_ui_preferences']
      case 'budget_actuals':
        return ['planner_budget_actuals']
      default:
        return []
    }
  }

  private getPrimaryLocalStorageKey(dataType: DataType): string {
    switch (dataType) {
      case 'accounts': return 'tacp.v2.accounts'
      case 'planned': return 'tacp.v2.planned'
      case 'oneoffs': return 'planner_oneoffs'
      case 'goals': return 'tacp.v2.goals'
  case 'ui_preferences': return 'planner_ui_preferences'
  case 'budget_actuals': return 'planner_budget_actuals'
      default: return `tacp.v2.${dataType}`
    }
  }

  async migrateFromLocalStorage(): Promise<void> {
    const dataTypes: DataType[] = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences', 'budget_actuals']
    
    for (const dataType of dataTypes) {
      try {
        const localData = this.getFromLocalStorage(dataType)
        if (localData) {
          console.log(`Migrating ${dataType} from localStorage...`)
          await this.set(dataType, localData)
        }
      } catch (error) {
        console.error(`Failed to migrate ${dataType}:`, error)
      }
    }
  }

  // Get pending sync count for UI status
  getPendingSyncCount(): number {
    return this.syncQueue.size
  }

  // Force sync all pending items
  async forceSyncAll(): Promise<void> {
    await this.performSync()
  }

  // Clear all cached data (useful for testing)
  clearCache(): void {
    this.cache.clear()
    this.syncQueue.clear()
  }
}

// Global singleton instance
let dataSyncInstance: DataSync | null = null

export function getDataSync(options?: DataSyncOptions): DataSync {
  if (!dataSyncInstance) {
    dataSyncInstance = new DataSync(options)
  }
  return dataSyncInstance
}

export type { DataType, DataSyncOptions }
export { DataSync }
