import express from 'express'

export const configRouter = express.Router()

configRouter.get('/:key', (req, res)=>{
  const db: any = req.app.get('db')
  const v = db.getConfig(req.params.key)
  res.json({ key: req.params.key, value: v })
})

configRouter.put('/:key', (req, res)=>{
  const db: any = req.app.get('db')
  db.setConfig(req.params.key, req.body?.value)
  res.json({ ok: true })
})
