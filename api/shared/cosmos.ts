import { CosmosClient, Database, Container, ItemResponse, FeedResponse, type OperationInput } from '@azure/cosmos'
import { isDeepStrictEqual } from 'node:util'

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

// New aggregated telemetry document shape
export interface TelemetryAggregate extends CosmosItem {
  id: 'telemetry'
  pk: 'telemetry'
  nextSeq: number
  events: Array<{ seq: number; ts: string; event: string; payload: string }>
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
  dataType: 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range' | 'balances_start'
  data: any
}

export type UserDataChange = Pick<UserDataItem, 'dataType'> & { before: unknown; data: unknown }
export type SaveResult = 'saved' | 'conflict' | 'too-large'

export interface InvitationItem extends CosmosItem {
  pk: 'invitations'
  provider: string
  userDetails: string
  roles: string
  invitationUrlHash: string
  invitationUrlB64Url?: string
  numHoursToExpiration: number
  domain: string
  generatedAt: string
  acceptedAt?: string
  status: string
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
  async insertTelemetry(event: string, payload: any): Promise<{ seq: number; ts: string; event: string; payload: string }> {
    const container = await this.ensureContainer()
    const maxAttempts = 5
    let attempt = 0
    const now = new Date().toISOString()
    const stringPayload = JSON.stringify(payload ?? null)
    while (attempt < maxAttempts) {
      attempt++
      try {
        // Read existing aggregate (create if absent)
        let aggregate: TelemetryAggregate | null = null
        let etag: string | undefined
        try {
          const { resource } = await container.item('telemetry', 'telemetry').read<TelemetryAggregate>()
          if (resource) {
            aggregate = resource
            // @ts-ignore _etag is internal but present
            etag = (resource as any)._etag
          }
        } catch (err: any) {
          if (err.code !== 404) throw err
        }

        if (!aggregate) {
          aggregate = {
            id: 'telemetry',
            pk: 'telemetry',
            ts: now,
            nextSeq: 1,
            events: []
          }
        }

        const seq = aggregate.nextSeq
        aggregate.nextSeq = seq + 1
        aggregate.ts = now
        aggregate.events.push({ seq, ts: now, event, payload: stringPayload })

        // Trim to cap to avoid oversized document (approx payload control)
        const MAX_EVENTS = 5000
        if (aggregate.events.length > MAX_EVENTS) {
          aggregate.events = aggregate.events.slice(aggregate.events.length - MAX_EVENTS)
        }

        // Replace with optimistic concurrency
        const itemRef = container.item('telemetry', 'telemetry')
        const options: any = etag ? { accessCondition: { type: 'IfMatch', condition: etag } } : {}
        const { resource } = await (aggregate.events.length === 1 && seq === 1 && !etag
          ? container.items.create(aggregate)
          : itemRef.replace(aggregate, options))
        return { seq, ts: now, event, payload: stringPayload }
      } catch (err: any) {
        // 412 precondition failed -> retry
        if (err.code === 412 || err.code === 409) {
          await new Promise(r => setTimeout(r, 25 * attempt))
          continue
        }
        console.error('insertTelemetry error attempt', attempt, err)
        if (attempt >= maxAttempts) throw err
      }
    }
    throw new Error('Failed to insert telemetry after retries')
  }

  async listTelemetry(limit: number = 200): Promise<Array<{ seq: number; ts: string; event: string; payload: string }>> {
    const container = await this.ensureContainer()
    try {
      const { resource } = await container.item('telemetry', 'telemetry').read<TelemetryAggregate>()
      if (!resource) return []
      const events = resource.events || []
      return [...events]
        .sort((a, b) => b.seq - a.seq)
        .slice(0, limit)
    } catch (err: any) {
      if (err.code === 404) return []
      throw err
    }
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

  // Point reads let us check the client's snapshot, then the batch preconditions
  // guard the interval between these reads and the atomic commit.
  async compareAndSetUserData(userId: string, changes: UserDataChange[]): Promise<SaveResult> {
    const container = await this.ensureContainer()
    const pk = `user#${userId}`
    const previous = await Promise.all(changes.map(async ({ dataType }) => {
      try {
        const { resource, statusCode } = await container.item(dataType, pk).read<UserDataItem>()
        if (statusCode === 404) return null
        if (!resource || !resource._etag) throw new Error('Missing document version')
        return resource
      } catch (error: any) {
        if (error.code === 404) return null
        throw error
      }
    }))

    const ts = new Date().toISOString()
    const operations: OperationInput[] = []
    for (const [i, { dataType, before, data }] of changes.entries()) {
      const current = previous[i]
      // JSON objects are unordered, whereas the order of ledger entries matters.
      if (!isDeepStrictEqual(current ? current.data : null, before)) return 'conflict'
      const resourceBody: UserDataItem = { id: dataType, pk, ts, userId, dataType, data }
      operations.push(current
        ? { operationType: 'Replace', id: dataType, ifMatch: current._etag, resourceBody }
        : { operationType: 'Create', resourceBody })
    }

    // Never split an oversized transaction into partially successful writes.
    if (Buffer.byteLength(JSON.stringify(operations)) > 2 * 1024 * 1024) return 'too-large'
    let response
    try {
      response = await container.items.batch(operations, pk)
    } catch (error: any) {
      const code = error.code ?? error.statusCode
      if (code === 413) return 'too-large'
      if ([404, 409, 412].includes(code)) return 'conflict'
      throw error
    }
    // A multi-status response can carry one failed operation and 424s for the rest.
    const results = response.result ?? []
    const codes = results.map(row => row.statusCode)
    if (response.code !== undefined) codes.push(response.code)
    if (codes.includes(413)) return 'too-large'
    if (codes.some(code => [404, 409, 412].includes(code))) return 'conflict'
    if (results.length !== operations.length || !codes.every(code => code >= 200 && code < 300)) {
      throw new Error('Unconfirmed user data transaction')
    }
    return 'saved'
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

  // Invitation operations  
  async createInvitation(invitation: Omit<InvitationItem, 'id' | 'ts' | 'pk'>): Promise<string> {
    const container = await this.ensureContainer()
    const inviteId = `invite-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const item = {
      ...invitation,
      id: inviteId,
      pk: 'invitations' as const,
      ts: new Date().toISOString()
    } as InvitationItem
    
    await container.items.create(item)
    return inviteId
  }

  async getInvitation(inviteId: string): Promise<InvitationItem | null> {
    const container = await this.ensureContainer()
    try {
      const { resource } = await container.item(inviteId, 'invitations').read<InvitationItem>()
      return resource || null
    } catch (error: any) {
      if (error.code === 404) {
        return null
      }
      throw error
    }
  }

  async listInvitations(): Promise<InvitationItem[]> {
    const container = await this.ensureContainer()
    const query = 'SELECT * FROM c WHERE c.pk = "invitations" ORDER BY c.generatedAt DESC'
    const { resources } = await container.items.query<InvitationItem>(query).fetchAll()
    return resources
  }

  async updateInvitationStatus(inviteId: string, status: string): Promise<void> {
    const container = await this.ensureContainer()
    try {
      const { resource } = await container.item(inviteId, 'invitations').read<InvitationItem>()
      if (resource) {
        resource.status = status
        resource.ts = new Date().toISOString()
        await container.item(inviteId, 'invitations').replace(resource)
      }
    } catch (error: any) {
      if (error.code === 404) {
        return // Invitation not found, nothing to update
      }
      throw error
    }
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
