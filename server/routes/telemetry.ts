import express from 'express'

export const telemetryRouter = express.Router()

typescriptIgnore()

telemetryRouter.post('/', (req, res)=>{
  const db: any = req.app.get('db')
  db.insertTelemetry(req.body.event || 'unknown', req.body)
  res.json({ ok: true })
})

telemetryRouter.get('/', (req, res)=>{
  const db: any = req.app.get('db')
  const rows = db.listTelemetry(200)
  res.json(rows)
})

function typescriptIgnore(){/* no-op to keep file a module */}
