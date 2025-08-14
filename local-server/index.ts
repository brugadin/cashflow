import express from 'express'
import cors from 'cors'
import path from 'path'
import dotenv from 'dotenv'
import { fileURLToPath } from 'url'

import { 
  LocalDatabase,
  ApiContext,
  ApiRequest,
  handleConfigRequest,
  handleHealthRequest,
  handleOptimizerRequest,
  handleSuggestionsRequest,
  handleTelemetryRequest,
  handleUserDataRequest
} from '../shared/index'

// ES module compatibility
const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Load environment variables
dotenv.config()

const app = express()
app.use(cors())
app.use(express.json({ limit: '10mb' }))

// Initialize database
const db = new LocalDatabase(path.resolve(process.cwd(), 'data.json'))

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
    const response = await handleHealthRequest(apiReq, context)
    sendResponse(res, response)
  } catch (error) {
    console.error('Health endpoint error:', error)
    res.status(500).json({ error: 'Internal server error' })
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
  console.log(`📊 Database initialized with default configuration`)
  console.log(`🔧 API endpoints available at http://localhost:${port}/api/`)
})
