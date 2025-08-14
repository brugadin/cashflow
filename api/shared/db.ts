import { getCosmosAdapter, CosmosAdapter } from './cosmos'

type Row = { id: number; ts: string; [k: string]: any }
type UserData = {
  id: string
  ts: string
  userId: string
  dataType: 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range'
  data: any
}
type Data = {
  telemetry: Row[]
  suggestions: Row[]
  config: Record<string, any>
  userData: UserData[]
}

export class Database {
  private cosmosAdapter: CosmosAdapter | null = null
  
  constructor(file: string = 'data.json') {
    // Always use Cosmos DB for data storage
    console.log('Using Cosmos DB for data storage')
    this.cosmosAdapter = getCosmosAdapter()
    this.initializeCosmosDefaults()
  }
  
  private async initializeCosmosDefaults() {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      // Initialize default config if it doesn't exist
      const plannerSettings = await this.cosmosAdapter.getConfig('planner_settings')
      if (!plannerSettings) {
        await this.cosmosAdapter.setConfig('planner_settings', {
          overdraftLimit: -2000,
          guardrailFloor: -1200,
          autoProtectFloor: true
        })
        console.log('Initialized Cosmos DB with default planner_settings')
      }

      const plannerUIDefaults = await this.cosmosAdapter.getConfig('planner_ui_defaults')
      if (!plannerUIDefaults) {
        await this.cosmosAdapter.setConfig('planner_ui_defaults', {
          showCats: { ai: true, tech: true, global: true },
          showScens: { bear: false, base: true, bull: true },
          priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
        })
        console.log('Initialized Cosmos DB with default planner_ui_defaults')
      }
    } catch (error) {
      console.error('Failed to initialize Cosmos DB defaults:', error)
      throw error
    }
  }

  // User data management methods
  async getUserData(userId: string, dataType: UserData['dataType']): Promise<any | null> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      return await this.cosmosAdapter.getUserData(userId, dataType)
    } catch (error) {
      console.error('Cosmos DB getUserData error:', error)
      throw error
    }
  }

  async setUserData(userId: string, dataType: UserData['dataType'], data: any): Promise<void> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      await this.cosmosAdapter.setUserData(userId, dataType, data)
    } catch (error) {
      console.error('Cosmos DB setUserData error:', error)
      throw error
    }
  }

  async getAllUserData(userId: string): Promise<Record<string, any>> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      return await this.cosmosAdapter.getAllUserData(userId)
    } catch (error) {
      console.error('Cosmos DB getAllUserData error:', error)
      throw error
    }
  }

  async insertTelemetry(event: string, payload: any): Promise<Row> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      const cosmosItem = await this.cosmosAdapter.insertTelemetry(event, payload)
      // Convert to Row format for compatibility
      return {
        id: parseInt(cosmosItem.id.split('-')[1]) || Date.now(),
        ts: cosmosItem.ts,
        event,
        payload: cosmosItem.payload
      }
    } catch (error) {
      console.error('Cosmos DB insertTelemetry error:', error)
      throw error
    }
  }
  
  async listTelemetry(limit = 200): Promise<Row[]> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      const cosmosItems = await this.cosmosAdapter.listTelemetry(limit)
      // Convert to Row format for compatibility
      return cosmosItems.map((item, index) => ({
        id: parseInt(item.id.split('-')[1]) || (Date.now() - index),
        ts: item.ts,
        event: item.event,
        payload: item.payload
      }))
    } catch (error) {
      console.error('Cosmos DB listTelemetry error:', error)
      throw error
    }
  }
  
  async insertSuggestion(kind: string, payload: any): Promise<Row> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      const cosmosItem = await this.cosmosAdapter.insertSuggestion(kind, payload)
      // Convert to Row format for compatibility
      return {
        id: parseInt(cosmosItem.id.split('-')[1]) || Date.now(),
        ts: cosmosItem.ts,
        kind,
        payload: cosmosItem.payload
      }
    } catch (error) {
      console.error('Cosmos DB insertSuggestion error:', error)
      throw error
    }
  }
  
  async listSuggestions(limit = 100): Promise<Row[]> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      const cosmosItems = await this.cosmosAdapter.listSuggestions(limit)
      // Convert to Row format for compatibility
      return cosmosItems.map((item, index) => ({
        id: parseInt(item.id.split('-')[1]) || (Date.now() - index),
        ts: item.ts,
        kind: item.kind,
        payload: item.payload
      }))
    } catch (error) {
      console.error('Cosmos DB listSuggestions error:', error)
      throw error
    }
  }
  
  async getConfig<T = any>(key: string): Promise<T | null> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      return await this.cosmosAdapter.getConfig<T>(key)
    } catch (error) {
      console.error('Cosmos DB getConfig error:', error)
      throw error
    }
  }
  
  async setConfig(key: string, value: any): Promise<void> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      await this.cosmosAdapter.setConfig(key, value)
    } catch (error) {
      console.error('Cosmos DB setConfig error:', error)
      throw error
    }
  }
}

// Singleton instance
let dbInstance: Database | null = null

export function getDatabase(): Database {
  if (!dbInstance) {
    dbInstance = new Database()
  }
  return dbInstance
}
