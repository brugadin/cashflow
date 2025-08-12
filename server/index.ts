import express from 'express'
import cors from 'cors'
import path from 'path'
import dotenv from 'dotenv'
import { Database } from './lib/db'
import { suggestionsRouter } from './routes/suggestions'
import { telemetryRouter } from './routes/telemetry'
import { configRouter } from './routes/config'
import { optimizerRouter } from './routes/optimizer'
import { autopilotRouter } from './routes/autopilot'

// Load environment variables from .env if present
dotenv.config()

const app = express()
app.use(cors())
app.use(express.json())

// simple health
app.get('/api/health', (_req, res)=> res.json({ ok: true }))

// db
const db = new Database(path.resolve(process.cwd(), 'data.sqlite'))
app.set('db', db)

// routes
app.use('/api/telemetry', telemetryRouter)
app.use('/api/suggestions', suggestionsRouter)
app.use('/api/config', configRouter)
app.use('/api/optimizer', optimizerRouter)
app.use('/api/autopilot', autopilotRouter)

const port = Number(process.env.PORT || 8787)

// serve static frontend when built
const distPath = path.resolve(process.cwd(), 'dist')
app.use(express.static(distPath))
// SPA fallback
app.get('*', (req, res, next)=>{
  if (req.path.startsWith('/api/')) return next()
  res.sendFile(path.join(distPath, 'index.html'))
})

app.listen(port, ()=> {
  console.log(`Server listening on http://localhost:${port}`)
})
