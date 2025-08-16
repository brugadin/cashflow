import express from 'express'
import cors from 'cors'
import path from 'path'
import dotenv from 'dotenv'
import { fileURLToPath } from 'url'

import { 
  ApiContext,
  ApiRequest,
  handleConfigRequest,
  handleHealthRequest,
  handleOptimizerRequest,
  handleSuggestionsRequest,
  handleUserDataRequest,
  handleTelemetryRequest
} from '../shared/index'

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
  
  // Static Web App Configuration
  SWA_RESOURCE_GROUP: 'mealplan',
  SWA_RESOURCE_NAME: 'cashflow-swa',
  SWA_SUBSCRIPTION_ID: '1d916945-7fa6-427f-bef7-a3624b769cd8',
  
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
    // Invitation methods (stub implementations for local development)
    async createInvitation(invitation: any): Promise<any> {
      console.warn('createInvitation called in local server - invitation system requires Azure deployment')
      throw new Error('Invitation system not supported in local development')
    },
    async getInvitation(id: string): Promise<any | null> {
      console.warn('getInvitation called in local server - invitation system requires Azure deployment')
      return null
    },
    async listInvitations(): Promise<any[]> {
      console.warn('listInvitations called in local server - invitation system requires Azure deployment')
      return []
    },
    async updateInvitationStatus(id: string, status: string): Promise<void> {
      console.warn('updateInvitationStatus called in local server - invitation system requires Azure deployment')
      // Do nothing in local development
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

// Invites endpoints (development stubs)
app.get('/api/invites', async (req, res) => {
  try {
    const context = createContext('/api/invites')
    context.log('List invitations endpoint called (development stub)')
    
    // Return empty list for local development
    const invitations = await db.listInvitations()
    
    res.status(200).json({ 
      invitations,
      message: 'Local development mode - invitation system requires Azure deployment for full functionality'
    })
  } catch (error) {
    console.error('Invites GET endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/invites', async (req, res) => {
  try {
    const context = createContext('/api/invites')
    context.log('Create invitation endpoint called (development stub)')
    
    const { provider, userDetails, roles, domain, numHoursToExpiration = 168 } = req.body || {}
    
    // Validate required fields
    if (!provider || !userDetails || !roles) {
      return res.status(400).json({ error: 'Missing required fields: provider, userDetails, roles' })
    }
    
    // Return a mock response for local development
    const mockInvitationUrl = `https://management.azure.com/dev-mock-invitation-${Date.now()}`
    const shareLink = `http://localhost:5173/invite?i=dev-mock-${Date.now()}`
    
    context.log(`Mock invitation created for ${userDetails} (local development)`)
    
    res.status(201).json({
      invitationUrl: mockInvitationUrl,
      inviteId: `dev-mock-${Date.now()}`,
      shareLink,
      message: 'Local development mode - this is a mock invitation. Real invitations require Azure deployment.'
    })
  } catch (error) {
    console.error('Invites POST endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/invites/:action', async (req, res) => {
  try {
    const context = createContext(`/api/invites/${req.params.action}`)
    context.log(`Get invitation ${req.params.action} endpoint called (development stub)`)
    
    if (req.params.action === 'reconcile') {
      // Return empty list with reconcile flag
      res.status(200).json({ 
        invitations: [], 
        reconciled: true,
        message: 'Local development mode - invitation system requires Azure deployment'
      })
    } else {
      // Return mock invitation data
      res.status(404).json({ 
        error: 'Invitation not found',
        message: 'Local development mode - invitation system requires Azure deployment'
      })
    }
  } catch (error) {
    console.error('Invites action endpoint error:', error)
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
