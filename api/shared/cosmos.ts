import { CosmosClient, Database, Container, ItemResponse, FeedResponse } from '@azure/cosmos'

let cosmosClient: CosmosClient | null = null
let database: Database | null = null
let container: Container | null = null

export interface CosmosConfig {
  endpoint: string
  key: string
  databaseName: string
  containerName: string
}

function getCosmosConfig(): CosmosConfig | null {
  const endpoint = process.env.COSMOS_DB_ENDPOINT
  const key = process.env.COSMOS_DB_KEY
  const databaseName = process.env.COSMOS_DB_DATABASE || 'cashflow'
  const containerName = process.env.COSMOS_DB_CONTAINER || 'appdata'

  if (!endpoint || !key) {
    return null
  }

  return { endpoint, key, databaseName, containerName }
}

export function isCosmosEnabled(): boolean {
  return getCosmosConfig() !== null
}

async function initializeCosmosClient(): Promise<{ database: Database; container: Container } | null> {
  if (database && container) {
    return { database, container }
  }

  const config = getCosmosConfig()
  if (!config) {
    return null
  }

  try {
    if (!cosmosClient) {
      cosmosClient = new CosmosClient({ 
        endpoint: config.endpoint, 
        key: config.key 
      })
    }

    // Create database if it doesn't exist
    const { database: db } = await cosmosClient.databases.createIfNotExists({
      id: config.databaseName
    })
    database = db

    // Create container if it doesn't exist
    const { container: cont } = await database.containers.createIfNotExists({
      id: config.containerName,
      partitionKey: { paths: ['/pk'] }
    })
    container = cont

    console.log(`Cosmos DB initialized: ${config.endpoint}/${config.databaseName}/${config.containerName}`)
    return { database, container }

  } catch (error) {
    console.error('Failed to initialize Cosmos DB:', error)
    return null
  }
}

export async function getCosmosContainer(): Promise<Container | null> {
  const result = await initializeCosmosClient()
  return result?.container || null
}

// Cosmos DB adapter types
export interface CosmosItem {
  id: string
  pk: string
  ts: string
  [key: string]: any
}

export interface TelemetryItem extends CosmosItem {
  pk: 'telemetry'
  event: string
  payload: string
}

export interface SuggestionItem extends CosmosItem {
  pk: 'suggestions'
  kind: string
  payload: string
}

export interface ConfigItem extends CosmosItem {
  pk: 'config'
  value: any
}

export interface UserDataItem extends CosmosItem {
  pk: string // user#{userId}
  userId: string
  dataType: 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range'
  data: any
}

// Cosmos DB operations
export class CosmosAdapter {
  private container: Container | null = null

  constructor() {
    this.initContainer()
  }

  private async initContainer() {
    this.container = await getCosmosContainer()
  }

  private async ensureContainer(): Promise<Container> {
    if (!this.container) {
      this.container = await getCosmosContainer()
      if (!this.container) {
        throw new Error('Cosmos DB not available')
      }
    }
    return this.container
  }

  // Telemetry operations
  async insertTelemetry(event: string, payload: any): Promise<TelemetryItem> {
    const container = await this.ensureContainer()
    const item: TelemetryItem = {
      id: `telemetry-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      pk: 'telemetry',
      ts: new Date().toISOString(),
      event,
      payload: JSON.stringify(payload ?? null)
    }
    
    const { resource } = await container.items.create(item)
    return resource as TelemetryItem
  }

  async listTelemetry(limit: number = 200): Promise<TelemetryItem[]> {
    const container = await this.ensureContainer()
    const query = 'SELECT * FROM c WHERE c.pk = "telemetry" ORDER BY c.ts DESC'
    const { resources } = await container.items.query<TelemetryItem>(query, {
      maxItemCount: limit
    }).fetchAll()
    
    return resources
  }

  // Suggestions operations
  async insertSuggestion(kind: string, payload: any): Promise<SuggestionItem> {
    const container = await this.ensureContainer()
    const item: SuggestionItem = {
      id: `suggestion-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      pk: 'suggestions',
      ts: new Date().toISOString(),
      kind,
      payload: JSON.stringify(payload ?? null)
    }
    
    const { resource } = await container.items.create(item)
    return resource as SuggestionItem
  }

  async listSuggestions(limit: number = 100): Promise<SuggestionItem[]> {
    const container = await this.ensureContainer()
    const query = 'SELECT * FROM c WHERE c.pk = "suggestions" ORDER BY c.ts DESC'
    const { resources } = await container.items.query<SuggestionItem>(query, {
      maxItemCount: limit
    }).fetchAll()
    
    return resources
  }

  // Config operations
  async getConfig<T = any>(key: string): Promise<T | null> {
    const container = await this.ensureContainer()
    try {
      const { resource } = await container.item(key, 'config').read<ConfigItem>()
      return resource?.value ?? null
    } catch (error: any) {
      if (error.code === 404) {
        return null
      }
      throw error
    }
  }

  async setConfig(key: string, value: any): Promise<void> {
    const container = await this.ensureContainer()
    const item: ConfigItem = {
      id: key,
      pk: 'config',
      ts: new Date().toISOString(),
      value
    }
    
    await container.items.upsert(item)
  }

  // User data operations
  async getUserData(userId: string, dataType: UserDataItem['dataType']): Promise<any | null> {
    const container = await this.ensureContainer()
    const pk = `user#${userId}`
    try {
      const { resource } = await container.item(dataType, pk).read<UserDataItem>()
      return resource?.data ?? null
    } catch (error: any) {
      if (error.code === 404) {
        return null
      }
      throw error
    }
  }

  async setUserData(userId: string, dataType: UserDataItem['dataType'], data: any): Promise<void> {
    const container = await this.ensureContainer()
    const pk = `user#${userId}`
    const item: UserDataItem = {
      id: dataType,
      pk,
      ts: new Date().toISOString(),
      userId,
      dataType,
      data: JSON.parse(JSON.stringify(data)) // Deep copy
    }
    
    await container.items.upsert(item)
  }

  async getAllUserData(userId: string): Promise<Record<string, any>> {
    const container = await this.ensureContainer()
    const pk = `user#${userId}`
    const query = 'SELECT * FROM c WHERE c.pk = @pk'
    const querySpec = {
      query,
      parameters: [{ name: '@pk', value: pk }]
    }
    const { resources } = await container.items.query<UserDataItem>(querySpec).fetchAll()
    
    const result: Record<string, any> = {}
    for (const item of resources) {
      result[item.dataType] = item.data
    }
    
    return result
  }
}

// Singleton instance
let cosmosAdapter: CosmosAdapter | null = null

export function getCosmosAdapter(): CosmosAdapter {
  if (!cosmosAdapter) {
    cosmosAdapter = new CosmosAdapter()
  }
  return cosmosAdapter
}
