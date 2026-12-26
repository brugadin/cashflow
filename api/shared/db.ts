import { getCosmosAdapter, CosmosAdapter, type UserDataChange, type SaveResult } from './cosmos'

// Local type definitions to avoid import issues
type InvitationStatus = 'valid' | 'expired'

type Invitation = {
  id: string
  pk: 'invitations'
  provider: string
  userDetails: string
  roles: string
  invitationUrlHash: string
  invitationUrlB64Url?: string
  numHoursToExpiration: number
  domain: string
  generatedAt: string
  status: InvitationStatus
}

type Row = { id: number; ts: string; [k: string]: any }
type UserData = {
  id: string
  ts: string
  userId: string
  dataType: 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range' | 'balances_start'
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

  async compareAndSetUserData(userId: string, changes: UserDataChange[]): Promise<SaveResult> {
    if (!this.cosmosAdapter) throw new Error('Cosmos DB adapter not available')
    return this.cosmosAdapter.compareAndSetUserData(userId, changes)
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
  const aggEvent = await this.cosmosAdapter.insertTelemetry(event, payload)
  return { id: aggEvent.seq, ts: aggEvent.ts, event: aggEvent.event, payload: aggEvent.payload }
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
  const events = await this.cosmosAdapter.listTelemetry(limit)
  return events.map(ev => ({ id: ev.seq, ts: ev.ts, event: ev.event, payload: ev.payload }))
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

  // Role invitation methods
  async createInvitation(invitation: Omit<Invitation, 'id'>): Promise<string> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      return await this.cosmosAdapter.createInvitation(invitation)
    } catch (error) {
      console.error('Cosmos DB createInvitation error:', error)
      throw error
    }
  }

  async getInvitation(inviteId: string): Promise<Invitation | null> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      const cosmosItem = await this.cosmosAdapter.getInvitation(inviteId)
      return cosmosItem as Invitation | null
    } catch (error) {
      console.error('Cosmos DB getInvitation error:', error)
      throw error
    }
  }

  async listInvitations(): Promise<Invitation[]> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      const cosmosItems = await this.cosmosAdapter.listInvitations()
      return cosmosItems as Invitation[]
    } catch (error) {
      console.error('Cosmos DB listInvitations error:', error)
      throw error
    }
  }

  async updateInvitationStatus(inviteId: string, status: InvitationStatus): Promise<void> {
    if (!this.cosmosAdapter) {
      throw new Error('Cosmos DB adapter not available')
    }
    
    try {
      await this.cosmosAdapter.updateInvitationStatus(inviteId, status)
    } catch (error) {
      console.error('Cosmos DB updateInvitationStatus error:', error)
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
