import * as fs from 'fs'
import * as path from 'path'
import { isCosmosEnabled, getCosmosAdapter, CosmosAdapter } from './cosmos'

type Row = { id: number; ts: string; [k: string]: any }
type UserData = {
  id: string
  ts: string
  userId: string
  dataType: 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences'
  data: any
}
type Data = {
  telemetry: Row[]
  suggestions: Row[]
  config: Record<string, any>
  userData: UserData[]
}

export class Database {
  private file: string
  private data: Data
  private lastId: number
  private lastUserDataId: number
  private cosmosAdapter: CosmosAdapter | null = null
  private useCosmosDB: boolean = false
  
  constructor(file: string = 'data.sqlite') {
    // Check if Cosmos DB is enabled
    this.useCosmosDB = isCosmosEnabled()
    
    if (this.useCosmosDB) {
      console.log('Using Cosmos DB for data storage')
      this.cosmosAdapter = getCosmosAdapter()
      // Still need file path for fallback scenarios
      this.file = file
      this.data = { telemetry: [], suggestions: [], config: {}, userData: [] }
      this.lastId = 0
      this.lastUserDataId = 0
      this.initializeCosmosDefaults()
    } else {
      console.log('Using local file storage for data')
      // In Azure Functions, use a path that will persist across cold starts
      // Azure Functions can write to the temporary directory, but we need to handle the environment
      const isAzureFunction = process.env.FUNCTIONS_WORKER_RUNTIME !== undefined
      
      if (isAzureFunction) {
        // Azure Functions: Use the home directory or temp directory
        const homeDir = process.env.HOME || process.env.TEMP || '/tmp'
        this.file = path.resolve(homeDir, file)
      } else {
        // Local development: Use the current working directory
        this.file = path.resolve(file)
      }
      
      console.log(`Database file path: ${this.file}`)
      this.data = { telemetry: [], suggestions: [], config: {}, userData: [] }
      this.lastId = 0
      this.lastUserDataId = 0
      this.load()
    }
  }
  
  private async initializeCosmosDefaults() {
    if (!this.cosmosAdapter) return
    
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
    }
  }

  private load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf-8')) as Data
        this.data = {
          telemetry: raw.telemetry || [],
          suggestions: raw.suggestions || [],
          config: raw.config || {},
          userData: raw.userData || []
        }
        const maxId = Math.max(0,
          ...this.data.telemetry.map(r => r.id || 0),
          ...this.data.suggestions.map(r => r.id || 0)
        )
        this.lastId = maxId
        const maxUserDataId = Math.max(0, ...this.data.userData.map(r => parseInt(r.id) || 0))
        this.lastUserDataId = maxUserDataId
      } else {
        // Initialize with default configuration for first-time setup
        this.initializeDefaults()
        fs.mkdirSync(path.dirname(this.file), { recursive: true })
        this.save()
      }
    } catch (error) {
      console.error('Database load error:', error)
      // Start fresh on parse errors and initialize defaults
      this.initializeDefaults()
      this.save()
    }
  }

  private initializeDefaults() {
    console.log('Initializing database with default values...')
    this.data = { 
      telemetry: [], 
      suggestions: [], 
      config: {
        planner_settings: {
          overdraftLimit: -2000,
          guardrailFloor: -1200,
          autoProtectFloor: true
        },
        planner_ui_defaults: {
          showCats: { ai: true, tech: true, global: true },
          showScens: { bear: false, base: true, bull: true },
          priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
        }
      },
      userData: []
    }
    this.lastId = 0
    this.lastUserDataId = 0
    console.log('Database initialized with config:', this.data.config)
  }
  
  private save() {
    if (this.useCosmosDB) {
      // No need to save to file when using Cosmos DB
      return
    }
    
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2))
    } catch (error) {
      console.error('Database save error:', error)
    }
  }
  
  private nextId() { 
    return ++this.lastId 
  }

  private nextUserDataId() {
    return ++this.lastUserDataId
  }

  // User data management methods
  async getUserData(userId: string, dataType: UserData['dataType']): Promise<any | null> {
    if (this.useCosmosDB && this.cosmosAdapter) {
      try {
        return await this.cosmosAdapter.getUserData(userId, dataType)
      } catch (error) {
        console.error('Cosmos DB getUserData error:', error)
        return null
      }
    }

    const entry = this.data.userData
      .filter(u => u.userId === userId && u.dataType === dataType)
      .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())[0]
    
    return entry ? entry.data : null
  }

  async setUserData(userId: string, dataType: UserData['dataType'], data: any): Promise<void> {
    if (this.useCosmosDB && this.cosmosAdapter) {
      try {
        await this.cosmosAdapter.setUserData(userId, dataType, data)
        return
      } catch (error) {
        console.error('Cosmos DB setUserData error:', error)
        // Fall through to file storage as backup
      }
    }

    // Remove existing entries for this user/dataType combination
    this.data.userData = this.data.userData.filter(
      u => !(u.userId === userId && u.dataType === dataType)
    )
    
    // Add new entry
    const entry: UserData = {
      id: this.nextUserDataId().toString(),
      ts: new Date().toISOString(),
      userId,
      dataType,
      data: JSON.parse(JSON.stringify(data)) // Deep copy
    }
    
    this.data.userData.push(entry)
    this.save()
  }

  async getAllUserData(userId: string): Promise<Record<string, any>> {
    if (this.useCosmosDB && this.cosmosAdapter) {
      try {
        return await this.cosmosAdapter.getAllUserData(userId)
      } catch (error) {
        console.error('Cosmos DB getAllUserData error:', error)
        // Fall through to file storage as backup
      }
    }

    const result: Record<string, any> = {}
    const dataTypes: UserData['dataType'][] = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences']
    
    for (const dataType of dataTypes) {
      const data = await this.getUserData(userId, dataType)
      if (data !== null) {
        result[dataType] = data
      }
    }
    
    return result
  }

  async insertTelemetry(event: string, payload: any): Promise<Row> {
    if (this.useCosmosDB && this.cosmosAdapter) {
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
        // Fall through to file storage as backup
      }
    }

    const row: Row = { 
      id: this.nextId(), 
      ts: new Date().toISOString(), 
      event, 
      payload: JSON.stringify(payload ?? null) 
    }
    this.data.telemetry.push(row)
    this.save()
    return row
  }
  
  async listTelemetry(limit = 200): Promise<Row[]> {
    if (this.useCosmosDB && this.cosmosAdapter) {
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
        // Fall through to file storage as backup
      }
    }

    return [...this.data.telemetry].sort((a, b) => b.id - a.id).slice(0, limit)
  }
  
  async insertSuggestion(kind: string, payload: any): Promise<Row> {
    if (this.useCosmosDB && this.cosmosAdapter) {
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
        // Fall through to file storage as backup
      }
    }

    const row: Row = { 
      id: this.nextId(), 
      ts: new Date().toISOString(), 
      kind, 
      payload: JSON.stringify(payload ?? null) 
    }
    this.data.suggestions.push(row)
    this.save()
    return row
  }
  
  async listSuggestions(limit = 100): Promise<Row[]> {
    if (this.useCosmosDB && this.cosmosAdapter) {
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
        // Fall through to file storage as backup
      }
    }

    return [...this.data.suggestions].sort((a, b) => b.id - a.id).slice(0, limit)
  }
  
  async getConfig<T = any>(key: string): Promise<T | null> {
    if (this.useCosmosDB && this.cosmosAdapter) {
      try {
        return await this.cosmosAdapter.getConfig<T>(key)
      } catch (error) {
        console.error('Cosmos DB getConfig error:', error)
        // Fall through to file storage as backup
      }
    }

    return (this.data.config[key] ?? null) as T | null
  }
  
  async setConfig(key: string, value: any): Promise<void> {
    if (this.useCosmosDB && this.cosmosAdapter) {
      try {
        await this.cosmosAdapter.setConfig(key, value)
        return
      } catch (error) {
        console.error('Cosmos DB setConfig error:', error)
        // Fall through to file storage as backup
      }
    }

    this.data.config[key] = value
    this.save()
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
