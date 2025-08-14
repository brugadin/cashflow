import * as fs from 'fs'
import * as path from 'path'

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
  
  constructor(file: string = 'data.sqlite') {
    // In Azure Functions, use the TEMP directory for file storage
    this.file = path.resolve(file)
    this.data = { telemetry: [], suggestions: [], config: {}, userData: [] }
    this.lastId = 0
    this.lastUserDataId = 0
    this.load()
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
    this.data = { 
      telemetry: [], 
      suggestions: [], 
      config: {
        planner_settings: {
          overdraftLimit: -2000,
          guardrailFloor: -1200,
          autoProtectFloor: true
        }
      },
      userData: []
    }
    this.lastId = 0
    this.lastUserDataId = 0
  }
  
  private save() {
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
  getUserData(userId: string, dataType: UserData['dataType']): any | null {
    const entry = this.data.userData
      .filter(u => u.userId === userId && u.dataType === dataType)
      .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())[0]
    
    return entry ? entry.data : null
  }

  setUserData(userId: string, dataType: UserData['dataType'], data: any) {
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

  getAllUserData(userId: string): Record<string, any> {
    const result: Record<string, any> = {}
    const dataTypes: UserData['dataType'][] = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences']
    
    for (const dataType of dataTypes) {
      const data = this.getUserData(userId, dataType)
      if (data !== null) {
        result[dataType] = data
      }
    }
    
    return result
  }

  insertTelemetry(event: string, payload: any) {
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
  
  listTelemetry(limit = 200) {
    return [...this.data.telemetry].sort((a, b) => b.id - a.id).slice(0, limit)
  }
  
  insertSuggestion(kind: string, payload: any) {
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
  
  listSuggestions(limit = 100) {
    return [...this.data.suggestions].sort((a, b) => b.id - a.id).slice(0, limit)
  }
  
  getConfig<T = any>(key: string): T | null {
    return (this.data.config[key] ?? null) as T | null
  }
  
  setConfig(key: string, value: any) {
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
