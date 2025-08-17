import express from 'express'
import cors from 'cors'
import path from 'path'
import dotenv from 'dotenv'
import { fileURLToPath } from 'url'

import { 
  ApiContext,
  ApiRequest,
  handleChatRequest,
  handleConfigRequest,
  handleHealthRequest,
  handleInvitationRequest,
  handleOptimizerRequest,
  handleSuggestionsRequest,
  handleUserDataRequest,
  handleTelemetryRequest
} from '../shared/dist/index.js'

// ES module compatibility
const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Load environment variables with defaults
dotenv.config()

// Default environment variables (from production .env and local.settings.json)
const DEFAULT_ENV = {
  // Frontend Application Insights
  VITE_APPLICATIONINSIGHTS_CONNECTION_STRING: 'InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb',
  
  // Azure Configuration
  AZURE_TENANT_ID: 'dac595c6-a830-403d-a2a6-94702142e300',
  AZURE_SUBSCRIPTION_ID: '1d916945-7fa6-427f-bef7-a3624b769cd8',
  AZURE_RESOURCE_GROUP: 'mealplan', // Used by createSWAInvitationService
  AZURE_SWA_NAME: 'cashflow-swa', // Used by createSWAInvitationService
  
  // Static Web App Configuration (legacy names)
  SWA_RESOURCE_GROUP: 'mealplan',
  SWA_RESOURCE_NAME: 'cashflow-swa',
  SWA_SUBSCRIPTION_ID: '1d916945-7fa6-427f-bef7-a3624b769cd8',
  SWA_PRIMARY_DOMAIN: 'cashflow.brugadin.com',
  
  // Azure Functions Configuration
  AzureWebJobsStorage: 'UseDevelopmentStorage=true',
  FUNCTIONS_WORKER_RUNTIME: 'node',
  
  // Cosmos DB Configuration
  COSMOS_DB_ENDPOINT: 'https://mailplandb.documents.azure.com:443/',
  COSMOS_DB_KEY: 'KQeKupRDf2IkSSnfOWPiXAOfXBAVRloCAUdqO99QypMvqREE397qD0BUUgtRsBygpiyNygSI28DOACDbkHEsnQ==',
  COSMOS_DB_DATABASE: 'cashflow',
  COSMOS_DB_CONTAINER: 'appdata',
  
  // Backend Application Insights
  APPLICATIONINSIGHTS_CONNECTION_STRING: 'InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb',
  
  // OpenAI Configuration
  OPENAI_API_KEY: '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',
  OPENAI_MODEL: 'gpt-5',
  
  // Server Configuration
  PORT: '8787'
}

// Apply defaults for any missing environment variables
Object.entries(DEFAULT_ENV).forEach(([key, defaultValue]) => {
  if (!process.env[key]) {
    process.env[key] = defaultValue
    console.log(`📝 Applied default ${key}`)
  }
})

const app = express()
app.use(cors())
app.use(express.json({ limit: '10mb' }))

// Mock authentication middleware for development
const mockAuthMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  // Add mock authentication headers similar to Azure Static Web Apps
  req.headers['x-ms-client-principal'] = JSON.stringify({
    identityProvider: 'aad',
    userId: 'dev-user-id',
    userDetails: 'developer@localhost.com',
    userRoles: ['authenticated', 'administrator'],
    claims: []
  })
  next()
}

// Apply mock auth to all API routes (except health and anonymous routes)
app.use('/api', (req, res, next) => {
  if (req.path === '/health') {
    return next() // Skip auth for health endpoint
  }
  mockAuthMiddleware(req, res, next)
})

// Initialize minimal local database stub for config/userdata only (no telemetry storage)
const createMinimalDB = () => {
  let configData: Record<string, any> = {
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
  }
  let userData: Record<string, any> = {}
  let telemetryData: any[] = []
  let suggestionsData: any[] = []
  let invitationsData: any[] = []

  return {
    async getConfig<T = any>(key: string): Promise<T | null> {
      return (configData[key] ?? null) as T | null
    },
    async setConfig(key: string, value: any): Promise<void> {
      configData[key] = value
    },
    async getUserData(userId: string, dataType: string): Promise<any | null> {
      return userData[`${userId}-${dataType}`] || null
    },
    async setUserData(userId: string, dataType: string, data: any): Promise<void> {
      userData[`${userId}-${dataType}`] = data
    },
    async getAllUserData(userId: string): Promise<Record<string, any>> {
      const result: Record<string, any> = {}
      Object.keys(userData).forEach(key => {
        if (key.startsWith(`${userId}-`)) {
          const dataType = key.substring(`${userId}-`.length)
          result[dataType] = userData[key]
        }
      })
      return result
    },
    async insertTelemetry(event: string, payload: any): Promise<any> {
      const entry = {
        id: telemetryData.length + 1,
        ts: new Date().toISOString(),
        event,
        ...payload
      }
      telemetryData.push(entry)
      return entry
    },
    async listTelemetry(limit?: number): Promise<any[]> {
      const sorted = [...telemetryData].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())
      return limit ? sorted.slice(0, limit) : sorted
    },
    async insertSuggestion(kind: string, payload: any): Promise<any> {
      const entry = {
        id: suggestionsData.length + 1,
        ts: new Date().toISOString(),
        kind,
        ...payload
      }
      suggestionsData.push(entry)
      return entry
    },
    async listSuggestions(limit?: number): Promise<any[]> {
      const sorted = [...suggestionsData].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())
      return limit ? sorted.slice(0, limit) : sorted
    },
    // Invitation methods - in-memory implementation for development
    async createInvitation(invitation: any): Promise<any> {
      const id = `invite_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`
      const fullInvitation = { ...invitation, id, createdAt: new Date().toISOString() }
      invitationsData.push(fullInvitation)
      console.log(`Created invitation: ${id}`)
      return id
    },
    async getInvitation(id: string): Promise<any | null> {
      return invitationsData.find(inv => inv.id === id) || null
    },
    async listInvitations(): Promise<any[]> {
      return [...invitationsData]
    },
    async updateInvitationStatus(id: string, status: string): Promise<void> {
      const invitation = invitationsData.find(inv => inv.id === id)
      if (invitation) {
        invitation.status = status
        invitation.updatedAt = new Date().toISOString()
        console.log(`Updated invitation ${id} status to: ${status}`)
      }
    }
  }
}

const db = createMinimalDB()

// Create API context for local development
const createContext = (path: string): ApiContext => ({
  log: (message: string) => console.log(`[${new Date().toISOString()}] ${path}: ${message}`),
  logError: (message: string, error?: any) => {
    console.error(`[${new Date().toISOString()}] ERROR ${path}: ${message}`)
    if (error) console.error(error)
  }
})

// Convert Express request to shared ApiRequest format
const convertRequest = (req: express.Request): ApiRequest => ({
  method: req.method,
  params: req.params,
  body: req.body,
  headers: req.headers as Record<string, string>
})

// Convert shared ApiResponse to Express response
const sendResponse = (res: express.Response, apiResponse: any) => {
  if (apiResponse.headers) {
    Object.entries(apiResponse.headers).forEach(([key, value]) => {
      res.setHeader(key, value as string)
    })
  }
  res.status(apiResponse.status).json(apiResponse.body)
}

// API Routes
app.get('/api/health', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/health')
    const response = await handleHealthRequest(apiReq, context, db as any)
    sendResponse(res, response)
  } catch (error) {
    console.error('Health endpoint error:', error)
    res.status(500).json({ ok: false, error: 'Internal server error' })
  }
})

app.get('/api/config/:key', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext(`/api/config/${req.params.key}`)
    const response = await handleConfigRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Config GET endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.put('/api/config/:key', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext(`/api/config/${req.params.key}`)
    const response = await handleConfigRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Config PUT endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/userdata/:dataType?', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext(`/api/userdata/${req.params.dataType || 'all'}`)
    const response = await handleUserDataRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('UserData GET endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.put('/api/userdata/:dataType', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext(`/api/userdata/${req.params.dataType}`)
    const response = await handleUserDataRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('UserData PUT endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/telemetry', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/telemetry')
    const response = await handleTelemetryRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Telemetry GET endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/telemetry', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/telemetry')
    const response = await handleTelemetryRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Telemetry POST endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/suggestions', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/suggestions')
    const response = await handleSuggestionsRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Suggestions GET endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/suggestions', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/suggestions')
    const response = await handleSuggestionsRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Suggestions POST endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/optimizer/:action', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext(`/api/optimizer/${req.params.action}`)
    const response = await handleOptimizerRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Optimizer endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Invites endpoints (using shared handler)
app.get('/api/invites', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/invites')
    const response = await handleInvitationRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Invites GET endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/invites', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/invites')
    const response = await handleInvitationRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Invites POST endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/invites/:action', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext(`/api/invites/${req.params.action}`)
    const response = await handleInvitationRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Invites action endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Chat endpoint
app.post('/api/chat', async (req, res) => {
  try {
    const apiReq = convertRequest(req)
    const context = createContext('/api/chat')
    const response = await handleChatRequest(db, apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Chat endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

const port = Number(process.env.PORT || 8787)

// Serve static frontend when built
const distPath = path.resolve(process.cwd(), 'dist')
app.use(express.static(distPath))

// SPA fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next()
  res.sendFile(path.join(distPath, 'index.html'))
})

app.listen(port, () => {
  console.log(`🚀 Local development server listening on http://localhost:${port}`)
  console.log(`📊 Minimal database initialized (no telemetry storage)`)
  console.log(`🔧 API endpoints available at http://localhost:${port}/api/`)
  console.log(`📡 Telemetry goes to Cosmos DB via deployed API (local telemetry disabled)`)
})
