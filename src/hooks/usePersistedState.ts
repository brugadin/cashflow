// React hooks for server-backed state management

import { useState, useEffect, useCallback, useRef } from 'react'
import { getDataSync, DataType } from '@/lib/dataSync'

type SetterFunction<T> = (value: T | ((prev: T) => T)) => void

interface UsePersistedStateResult<T> {
  data: T
  setData: SetterFunction<T>
  isLoading: boolean
  error: Error | null
  isOffline: boolean
}

export function usePersistedState<T>(
  dataType: DataType,
  defaultValue: T,
  serialize?: (value: T) => any,
  deserialize?: (value: any) => T
): UsePersistedStateResult<T> {
  const [data, setDataState] = useState<T>(defaultValue)
  const latest = useRef(defaultValue)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [isOffline, setIsOffline] = useState(false)

  const dataSync = getDataSync()

  // Adopt a verified server transaction without issuing another write.
  useEffect(()=>dataSync.onCommit(values=>{
    if(!Object.prototype.hasOwnProperty.call(values,dataType)) return
    const saved=values[dataType]
    latest.current=deserialize?deserialize(saved):saved
    setDataState(latest.current)
    setIsOffline(false)
    setError(null)
  }),[dataSync,dataType,deserialize])

  // Load data on mount
  useEffect(() => {
    let mounted = true

    const loadData = async () => {
      try {
        setIsLoading(true)
        setError(null)
        
        const serverData = await dataSync.get(dataType)

        if (mounted) {
          if (serverData !== null) {
            const parsedData = deserialize ? deserialize(serverData) : serverData
            latest.current = parsedData
            setDataState(parsedData)
            setIsOffline(false)
          } else {
            latest.current = defaultValue
            setDataState(defaultValue)
            setIsOffline(false)
            const serialized = serialize ? serialize(defaultValue) : defaultValue
            await dataSync.set(dataType, serialized)
          }
        }
      } catch (err) {
        console.warn(`Failed to load ${dataType} from the server:`, err)
        if (mounted) {
          setError(err as Error)
          setIsOffline(true)
          // Keep the default value
        }
      } finally {
        if (mounted) {
          setIsLoading(false)
        }
      }
    }

    loadData()

    return () => {
      mounted = false
    }
  }, [dataType, defaultValue, deserialize])

  const setData: SetterFunction<T> = useCallback((value) => {
    // Keep side effects outside React state updaters. Strict Mode may replay
    // them, and rapidly edited fields must compose against the newest value.
    if(dataSync.requiresReload() || dataSync.isApplying()) return
    const next = typeof value === 'function' ? (value as (prev:T) => T)(latest.current) : value
    latest.current = next
    setDataState(next)
    void dataSync.set(dataType, serialize ? serialize(next) : next).then(() => {
      setIsOffline(false)
      setError(null)
    }).catch(err => {
      setError(err as Error)
      setIsOffline(true)
    })
  }, [dataType, serialize])

  return {
    data,
    setData,
    isLoading,
    error,
    isOffline
  }
}

// Hook for batch loading all user data
export function useUserData() {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const loadAll = useCallback(async (): Promise<Record<string, any>> => {
    setIsLoading(true)
    setError(null)
    
    try {
      const dataSync = getDataSync()
      const allData: Record<string, any> = {}
      
  const dataTypes: DataType[] = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences', 'budget_actuals', 'date_range', 'balances_start']
      
      for (const dataType of dataTypes) {
        try {
          const data = await dataSync.get(dataType)
          if (data !== null) {
            allData[dataType] = data
          }
        } catch (err) {
          console.warn(`Failed to load ${dataType}:`, err)
        }
      }
      
      return allData
    } catch (err) {
      setError(err as Error)
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [])

  return {
    loadAll,
    isLoading,
    error
  }
}

// Hook for sync status monitoring
export function useSyncStatus() {
  const [pendingCount, setPendingCount] = useState(0)
  const [verified,setVerified]=useState(0)
  const [reload,setReload]=useState(false)
  
  useEffect(() => {
    const dataSync = getDataSync()
    
    const checkStatus = () => {
      setPendingCount(dataSync.getPendingSyncCount())
      setVerified(dataSync.getVerifiedCount())
      setReload(dataSync.requiresReload())
    }
    
    const unsubscribe = dataSync.subscribe(checkStatus)
    const warn = (event: BeforeUnloadEvent) => {
      if (!dataSync.getPendingSyncCount()) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    checkStatus()
    return () => {
      unsubscribe()
      window.removeEventListener('beforeunload', warn)
    }
  }, [])

  const forceSyncAll = useCallback(async () => {
    const dataSync = getDataSync()
    await dataSync.forceSyncAll()
    setPendingCount(0)
  }, [])

  return {
    pendingCount, verified, reload,
    forceSyncAll,
    hasPendingSync: pendingCount > 0
  }
}
