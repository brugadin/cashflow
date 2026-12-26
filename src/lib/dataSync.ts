import { sameJSON } from './equality'
import { monitoredFetch } from './monitoredFetch'
// Provides server-backed persistence and real-time sync capabilities

type DataType = 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range' | 'balances_start'

export type Snapshot = Partial<Record<DataType,any>>
class APIError extends Error {
  constructor(public status:number,message:string) { super(message) }
}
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

  private failedLoads=new Set<DataType>()
  private confirmed = new Map<DataType,any>()
  private checking = new Map<DataType,{revision:number;data:any}>()
  private applying = false
  private uncertain = false
  private commits = new Set<(data:Snapshot)=>void>()
  private verified = 0

  onCommit(listener:(data:Snapshot)=>void) {
    this.commits.add(listener)
    return ()=>{ this.commits.delete(listener) }
  }
  getVerifiedCount() { return this.verified }
  requiresReload() { return this.uncertain }
  isApplying() { return this.applying }

  private async verify(key:DataType,expected:any) {
    return this.retryOperation(async()=>{
      const read=await this.apiCall('GET','/'+key)
      if(!read || !Object.hasOwnProperty.call(read,'data') || !sameJSON(read.data,expected))
        throw Error('Save could not be verified. Reload to check for other edits.')
      return read.data
    })
  }

  // The server compares all expected values and writes them in a single transaction.
  // Leave the visible plan intact until every affected key is confirmed by an uncached read.
  async commit(update:Snapshot):Promise<Snapshot> {
    if(this.uncertain) throw Error('Reload to verify the server plan first.')
    if(this.applying || this.syncQueue.size || this.inFlight.size) throw Error('Wait for sync before saving.')
    const after:Snapshot=JSON.parse(JSON.stringify(update))
    const keys=Object.keys(after) as DataType[]
    const before:Snapshot={}
    for(const key of keys){
      if(!this.confirmed.has(key)) throw Error('Reload the plan before saving.')
      before[key]=this.confirmed.get(key)
    }
    if(!keys.length) throw Error('Select changes first.')
    this.applying=true
    this.notify()
    try {
      try {
        await this.apiCall('PUT','/batch',{before,after})
      } catch(e) {
        if(e instanceof APIError && e.status===409) throw Error('The saved plan has changed. Reload and review both versions before replacing it.')
        if(e instanceof APIError && e.status===413) throw Error('This change is too large to save together. The saved plan was kept.')
        if(e instanceof APIError && e.status<500) throw e
        // A lost response can follow a committed write. Only read back, never replay the batch.
      }
      try {
        await Promise.all(keys.map(key=>this.verify(key,after[key])))
      } catch {
        this.uncertain=true
        throw Error('Unable to verify the complete save. Reload before editing again.')
      }
      for(const key of keys){
        this.confirmed.set(key,after[key])
        this.cache.set(key,after[key])
        this.revisions.set(key,(this.revisions.get(key)||0)+1)
      }
      this.verified++
      this.commits.forEach(fn=>fn(after))
      return before
    } finally {
      this.applying=false
      this.notify()
    }
  }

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
      method, cache:'no-store',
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
    
    if ([400,409,413].includes(response.status)) throw new APIError(response.status,'Server declined change ('+response.status+').')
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
      if(data===undefined) throw Error('Incomplete plan data.')
      if ((this.revisions.get(dataType) || 0) !== revision && this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey)
      }
      this.failedLoads.delete(dataType)
      this.confirmed.set(dataType,data)
      this.cache.set(cacheKey, data)
      return data
    })().catch(error=>{this.failedLoads.add(dataType);throw error}).finally(() => this.inFlight.delete(dataType))

    this.inFlight.set(dataType, request)
    return request
  }

  async set(dataType: DataType, data: any): Promise<void> {
    if(this.uncertain||this.failedLoads.has(dataType)) throw Error('Reload before editing again.')
    if(this.applying) throw Error('Wait for the current plan update.')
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
          let pending=this.checking.get(dataType)
          if(!pending){
            if(data===undefined) throw Error('Missing plan data.')
            const before=this.confirmed.get(dataType)??null
            await this.retryOperation(async () => {
              try {
                await this.apiCall('PUT','/'+dataType,{data,before})
              } catch(e) {
                // A retry after a lost response may find our own write already present.
                if(!(e instanceof APIError && e.status===409)) throw e
              }
            })
            pending={revision,data}
            this.checking.set(dataType,pending)
          }
          const saved=await this.verify(dataType,pending.data)
          this.confirmed.set(dataType,saved)
          this.checking.delete(dataType)
          this.verified++
          if(revision!==pending.revision) continue

          if (this.revisions.get(dataType) === revision) {
            this.syncQueue.delete(dataType)
            this.commits.forEach(fn=>fn({[dataType]:saved}))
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
    return this.syncQueue.size + Number(this.applying)
  }

  // Force sync all pending items
  async forceSyncAll(): Promise<void> {
    await this.performSync()
  }

  // Clear all cached data (useful for testing)
  clearCache(): void {
    this.cache.clear()
    this.confirmed.clear()
    this.failedLoads.clear()
    this.checking.clear()
    this.uncertain=false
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
