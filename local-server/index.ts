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
  handleOptimizerRequest,
  handleSuggestionsRequest,
  handleUserDataRequest,
  handleTelemetryRequest
} from '../shared/dist/index.js'

// ES module compatibility
const __dirname = path.dirname(fileURLToPath(import.meta.url))

// This server supplies a synthetic identity for local development only.
dotenv.config()
if (process.env.NODE_ENV === 'production') throw new Error('Use the Azure Functions API in production')

const app = express()
app.use(cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'] }))
app.use((req, res, next) => {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
  if (!local.test('http://' + req.get('host')) || (req.get('origin') && !local.test(req.get('origin')!))) {
    res.sendStatus(403)
    return
  }
  next()
})
// Never give the local mock principal access to Azure management operations.
app.use('/api/invites', (_req, res) => {
  res.status(403).json({ error: 'Invitations require the deployed administrator interface' })
})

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

app.listen(port, '127.0.0.1', () => {
  console.log(`🚀 Local development server listening on http://localhost:${port}`)
  console.log(`📊 Minimal database initialized (no telemetry storage)`)
  console.log(`🔧 API endpoints available at http://localhost:${port}/api/`)
  console.log(`📡 Telemetry goes to Cosmos DB via deployed API (local telemetry disabled)`)
})
