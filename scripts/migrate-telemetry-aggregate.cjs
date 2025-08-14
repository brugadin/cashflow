#!/usr/bin/env node
/**
 * Migration (JS version): Consolidate individual telemetry documents into single aggregate document.
 * Idempotent: re-runs will only append missing legacy docs and skip already-migrated ones.
 */
const { CosmosClient } = require('@azure/cosmos')

const {
  COSMOS_DB_ENDPOINT,
  COSMOS_DB_KEY,
  COSMOS_DB_DATABASE = 'cashflow',
  COSMOS_DB_CONTAINER = 'appdata'
} = process.env

if (!COSMOS_DB_ENDPOINT || !COSMOS_DB_KEY) {
  console.error('Missing COSMOS_DB_ENDPOINT or COSMOS_DB_KEY environment variables.')
  process.exit(1)
}

async function main(){
  const client = new CosmosClient({ endpoint: COSMOS_DB_ENDPOINT, key: COSMOS_DB_KEY })
  const db = client.database(COSMOS_DB_DATABASE)
  const container = db.container(COSMOS_DB_CONTAINER)

  // Load existing aggregate if present
  let aggregate = null
  let etag
  try {
    const { resource } = await container.item('telemetry','telemetry').read()
    if (resource) { aggregate = resource; etag = resource._etag }
  } catch (e){ if (e.code !== 404) throw e }
  if (!aggregate){
    aggregate = { id:'telemetry', pk:'telemetry', ts:new Date().toISOString(), nextSeq:1, events:[] }
  }

  const existingIds = new Set(aggregate.events.map(e=> e._docId).filter(Boolean))

  // Fetch legacy items
  const query = 'SELECT * FROM c WHERE c.pk = "telemetry" AND c.id != "telemetry"'
  const { resources } = await container.items.query(query).fetchAll()
  console.log(`Legacy telemetry docs found: ${resources.length}`)
  resources.sort((a,b)=> a.ts.localeCompare(b.ts))

  let appended = 0
  for (const doc of resources){
    if (existingIds.has(doc.id)) continue
    const seq = aggregate.nextSeq++
    aggregate.events.push({ seq, ts: doc.ts, event: doc.event, payload: doc.payload, _docId: doc.id })
    appended++
  }
  aggregate.events.sort((a,b)=> a.seq - b.seq)
  aggregate.ts = new Date().toISOString()

  console.log(`Appending ${appended} new events (total ${aggregate.events.length})`)

  if (etag){
    await container.item('telemetry','telemetry').replace(aggregate, { accessCondition: { type:'IfMatch', condition: etag } })
  } else {
    await container.items.upsert(aggregate)
  }

  // Delete legacy docs
  let deleted = 0
  for (const doc of resources){
    try {
      await container.item(doc.id, 'telemetry').delete()
      deleted++
    } catch (e){
      console.warn('Delete failed for', doc.id, e.code || e.message)
    }
  }
  console.log(`Deleted ${deleted} legacy docs.`)

  const { resource: finalAgg } = await container.item('telemetry','telemetry').read()
  console.log('Final aggregate stats:', { events: finalAgg.events.length, nextSeq: finalAgg.nextSeq })
  console.log('Migration complete.')
}

main().catch(err => { console.error(err); process.exit(1) })
