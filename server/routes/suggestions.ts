import express from 'express'

export const suggestionsRouter = express.Router()

// POST /api/suggestions - record an AI suggestion (this is where an LLM hook could send proposed changes)
suggestionsRouter.post('/', (req, res)=>{
  const db: any = req.app.get('db')
  db.insertSuggestion(req.body.kind || 'tweak', req.body)
  res.json({ ok: true })
})

// GET /api/suggestions - list suggestions
suggestionsRouter.get('/', (req, res)=>{
  const db: any = req.app.get('db')
  const rows = db.listSuggestions(100)
  res.json(rows)
})

// PUT /api/suggestions/apply - apply a "config" suggestion to server-side config bucket
suggestionsRouter.put('/apply', (req, res)=>{
  const db: any = req.app.get('db')
  const { key, value } = req.body || {}
  if (!key) return res.status(400).json({ error: 'key required' })
  db.setConfig(key, value)
  res.json({ ok: true })
})
