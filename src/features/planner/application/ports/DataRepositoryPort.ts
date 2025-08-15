/**
 * Port (interface) for data repository operations
 * Defines contracts for data persistence without specifying implementation
 */

export interface DataRepositoryPort {
  // User data operations
  getUserData<T>(dataType: string): Promise<T | null>
  setUserData<T>(dataType: string, data: T): Promise<void>
  
  // Config operations
  getConfig<T>(key: string): Promise<T | null>
  setConfig<T>(key: string, data: T): Promise<void>
  
  // API operations
  callOptimizerAPI(endpoint: string, payload: any): Promise<any>
  
  // State management
  getPendingSyncCount(): number
  forceSyncAll(): Promise<void>
  clearCache(): void
}

export interface DataStatePort<T> {
  data: T
  setData: (value: T | ((prev: T) => T)) => void
  isLoading: boolean
  error: Error | null
  isOffline: boolean
}
