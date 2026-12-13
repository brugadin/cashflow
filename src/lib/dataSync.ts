import { monitoredFetch } from './monitoredFetch'
// Provides server-backed persistence and real-time sync capabilities

type DataType = 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range' | 'balances_start'

interface DataSyncOptions {
  enableAutoSync?: boolean
  syncInterval?: number
  retryAttempts?: number
  retryDelay?: number
}

class DataSync {
  private cache = new Map<string, any>()
  private inFlight = new Map<DataType, Promise<any>>()
  private syncQueue = new Set<DataType>()
  private revisions = new Map<DataType, number>()
  private listeners = new Set<() => void>()

  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private notify() {
    this.listeners.forEach(listener => listener())
  }

  private syncPromise: Promise<void> | null = null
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

    const response = await monitoredFetch(url, options)
    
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
    const cacheKey = dataType
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }

    const existingRequest = this.inFlight.get(dataType)
    if (existingRequest) {
      return existingRequest
    }

    const revision = this.revisions.get(dataType) || 0
    const request = (async () => {
      const result = await this.retryOperation(async () => {
        return this.apiCall('GET', `/${dataType}`)
      })

      const data = result.data
      if ((this.revisions.get(dataType) || 0) !== revision && this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey)
      }
      this.cache.set(cacheKey, data)
      return data
    })().finally(() => this.inFlight.delete(dataType))

    this.inFlight.set(dataType, request)
    return request
  }

  async set(dataType: DataType, data: any): Promise<void> {
    // Update cache immediately
    this.cache.set(dataType, data)
    this.revisions.set(dataType, (this.revisions.get(dataType) || 0) + 1)
    
    // Add to sync queue
    this.syncQueue.add(dataType)
    this.notify()

    while (this.syncQueue.has(dataType)) {
      try {
        await this.performSync()
      } catch (error) {
        if (this.syncQueue.has(dataType)) throw error
      }
    }
  }

  private async performSync(): Promise<void> {
    if (this.syncPromise) {
      return this.syncPromise
    }

    if (this.syncQueue.size === 0) {
      return
    }

    this.syncPromise = (async () => {
      const failedDataTypes = new Set<DataType>()
      let firstError: unknown = null

      while (true) {
        const dataType = Array.from(this.syncQueue).find((item) => !failedDataTypes.has(item))
        if (!dataType) break

        const revision = this.revisions.get(dataType) || 0
        const data = this.cache.get(dataType)

        try {
          if (data !== undefined) {
            await this.retryOperation(async () => {
              return this.apiCall('PUT', `/${dataType}`, { data })
            })
          }

          if (this.revisions.get(dataType) === revision) {
            this.syncQueue.delete(dataType)
            this.notify()
          }
        } catch (error) {
          console.error(`Failed to sync ${dataType}:`, error)
          failedDataTypes.add(dataType)
          firstError ??= error
        }
      }

      if (firstError) throw firstError
    })().finally(() => {
      this.syncPromise = null
    })

    return this.syncPromise
  }

  private startAutoSync(): void {
    setInterval(() => {
      void this.performSync().catch(() => {})
    }, this.options.syncInterval)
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
    this.inFlight.clear()
    this.syncQueue.clear()
    this.notify()
    this.revisions.clear()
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
