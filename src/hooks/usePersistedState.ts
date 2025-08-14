// React hooks for database-backed state management
// Replaces localStorage usage with API-backed persistence

import { useState, useEffect, useCallback } from 'react'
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
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [isOffline, setIsOffline] = useState(false)

  const dataSync = getDataSync()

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
            setDataState(parsedData)
            setIsOffline(false)
          } else {
            // Attempt a localStorage fallback BEFORE applying default (helps if server write failed previously)
            let restored = null as any
            try {
              const lsRaw = localStorage.getItem(`tacp.v2.${dataType}`)
              if (lsRaw) restored = JSON.parse(lsRaw)
            } catch { /* ignore */ }

            const valueToUse = restored ?? defaultValue
            setDataState(valueToUse)

            // Only auto-initialize once per dataType to avoid overwriting subsequent user edits
            const initMarker = `tacp.init.${dataType}`
            if (!localStorage.getItem(initMarker)) {
              try { localStorage.setItem(initMarker, new Date().toISOString()) } catch {}
              try {
                const serialized = serialize ? serialize(valueToUse) : (valueToUse as any)
                dataSync.set(dataType, serialized)
              } catch { /* ignore */ }
            }
          }
        }
      } catch (err) {
        console.warn(`Failed to load ${dataType}, using offline mode:`, err)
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
    setDataState(prev => {
      const newValue = typeof value === 'function' 
        ? (value as (prev: T) => T)(prev)
        : value

      // Async sync to server
      const syncData = async () => {
        try {
          const serializedData = serialize ? serialize(newValue) : newValue
          await dataSync.set(dataType, serializedData)
          setIsOffline(false)
          setError(null)
        } catch (err) {
          console.warn(`Failed to sync ${dataType} to server:`, err)
          setError(err as Error)
          setIsOffline(true)
        }
      }

      // Don't await - let it sync in background
      syncData()

      return newValue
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

// Hook for batch loading all user data (useful for migration)
export function useUserData() {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const loadAll = useCallback(async (): Promise<Record<string, any>> => {
    setIsLoading(true)
    setError(null)
    
    try {
      const dataSync = getDataSync()
      const allData: Record<string, any> = {}
      
  const dataTypes: DataType[] = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences', 'date_range']
      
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

  const migrateFromLocalStorage = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    
    try {
      const dataSync = getDataSync()
      await dataSync.migrateFromLocalStorage()
    } catch (err) {
      setError(err as Error)
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [])

  return {
    loadAll,
    migrateFromLocalStorage,
    isLoading,
    error
  }
}

// Hook for sync status monitoring
export function useSyncStatus() {
  const [pendingCount, setPendingCount] = useState(0)
  
  useEffect(() => {
    const dataSync = getDataSync()
    
    const checkStatus = () => {
      setPendingCount(dataSync.getPendingSyncCount())
    }
    
    // Check status periodically
    const interval = setInterval(checkStatus, 1000)
    checkStatus() // Initial check
    
    return () => clearInterval(interval)
  }, [])

  const forceSyncAll = useCallback(async () => {
    const dataSync = getDataSync()
    await dataSync.forceSyncAll()
    setPendingCount(0)
  }, [])

  return {
    pendingCount,
    forceSyncAll,
    hasPendingSync: pendingCount > 0
  }
}
