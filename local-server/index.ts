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

// Load environment variables
dotenv.config()

const app = express()
app.use(cors())
app.use(express.json({ limit: '10mb' }))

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
