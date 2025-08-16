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
import crypto from 'crypto'

// Optional dynamic import of Azure invitation service if env vars are present
let createSWAInvitationService: any = null
let AzureSWAInvitationService: any = null
try {
  if (process.env.AZURE_SUBSCRIPTION_ID && process.env.AZURE_RESOURCE_GROUP && process.env.AZURE_SWA_NAME) {
    const mod: any = await import('../api/shared/swa-invitation-service.js')
    createSWAInvitationService = mod.createSWAInvitationService
    AzureSWAInvitationService = mod.AzureSWAInvitationService
  }
} catch (e: any) {
  console.warn('Azure invitation service unavailable locally:', e.message)
}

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
  let invitations: any[] = []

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
    // Invitation methods (in‑memory implementations for local development)
    async createInvitation(invitation: any): Promise<any> {
      const id = String(invitations.length + 1)
      invitations.push({ id, ...invitation })
      return id
    },
    async getInvitation(id: string): Promise<any | null> {
      return invitations.find(i => i.id === id) || null
    },
    async listInvitations(): Promise<any[]> {
      return [...invitations]
    },
    async updateInvitationStatus(id: string, status: string): Promise<void> {
      const inv = invitations.find(i => i.id === id)
      if (inv) inv.status = status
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

// Invitations (parity with Azure Function route: invites/{action?})
app.get('/api/invites/:action?', async (req, res) => {
  try {
    const action = req.params.action
    const now = new Date()
    if (action && action !== 'reconcile') {
      // Treat action as invite ID
      const invite = await (db as any).getInvitation(action)
      if (!invite) return res.status(404).json({ error: 'Invitation not found' })
      // Expiration check
      const expiry = new Date(invite.generatedAt)
      expiry.setHours(expiry.getHours() + (invite.numHoursToExpiration || 168))
      if (now > expiry && invite.status === 'pending') {
        await (db as any).updateInvitationStatus(invite.id, 'expired')
        invite.status = 'expired'
      }
      return res.json(invite)
    }
    // List invitations
    const invitations = await (db as any).listInvitations()
    // Basic reconciliation (expire pending ones past TTL)
    const updated = await Promise.all(invitations.map(async (inv: any) => {
      if (inv.status === 'pending') {
        const expiry = new Date(inv.generatedAt)
        expiry.setHours(expiry.getHours() + (inv.numHoursToExpiration || 168))
        if (now > expiry) {
          await (db as any).updateInvitationStatus(inv.id, 'expired')
          return { ...inv, status: 'expired' }
        }
      }
      return inv
    }))
    res.json({ invitations: updated, reconciled: action === 'reconcile' })
  } catch (error) {
    console.error('Invites GET endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/invites/:action?', async (req, res) => {
  try {
    const action = req.params.action
    if (action && action !== 'create') {
      return res.status(405).json({ error: 'Method not allowed' })
    }
    const { provider = 'aad', userDetails, roles, domain, numHoursToExpiration = 168 } = req.body || {}
    if (!userDetails || !roles) {
      return res.status(400).json({ error: 'Missing required fields: userDetails, roles' })
    }
    const finalDomain = domain || process.env.SWA_PRIMARY_DOMAIN || 'localhost'
    let invitationUrl: string
    try {
      if (createSWAInvitationService) {
        const svc = createSWAInvitationService()
        invitationUrl = await svc.createInvitation(provider, userDetails, roles, finalDomain, Math.min(numHoursToExpiration, 168))
      } else {
        invitationUrl = `https://${finalDomain}/.auth/invite/LOCAL-${Date.now()}`
      }
    } catch (e: any) {
      console.warn('Falling back to stub invitation (Azure call failed):', e.message)
      invitationUrl = `https://${finalDomain}/.auth/invite/STUB-${Date.now()}`
    }
    const invitationUrlHash = crypto.createHash('sha256').update(invitationUrl).digest('hex')
    const invitationUrlB64Url = Buffer.from(invitationUrl).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+/g,'')
    const invitation = {
      pk: 'invitations' as const,
      provider,
      userDetails,
      roles,
      invitationUrlHash,
      invitationUrlB64Url,
      numHoursToExpiration: Math.min(numHoursToExpiration, 168),
      domain: finalDomain,
      generatedAt: new Date().toISOString(),
      status: 'pending' as const
    }
    const storedId = await (db as any).createInvitation(invitation)
    const origin = req.headers.origin || `http://localhost:${port}`
    const shareLink = `${origin.replace(/\/$/, '')}/invite?i=${invitationUrlB64Url}`
    res.status(201).json({ invitationUrl, inviteId: storedId, shareLink })
  } catch (error: any) {
    console.error('Invites POST endpoint error:', error)
    res.status(500).json({ error: 'Internal server error', details: error.message || String(error) })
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
