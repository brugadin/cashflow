#!/usr/bin/env ts-node
/**
 * Migration: Consolidate individual telemetry documents into single aggregate document.
 * Safe to re-run (idempotent): existing aggregate keeps newer events; skips already migrated items.
 */
import { CosmosClient } from '@azure/cosmos'

const COSMOS_DB_ENDPOINT = process.env.COSMOS_DB_ENDPOINT!
const COSMOS_DB_KEY = process.env.COSMOS_DB_KEY!
const COSMOS_DB_DATABASE = process.env.COSMOS_DB_DATABASE || 'cashflow'
const COSMOS_DB_CONTAINER = process.env.COSMOS_DB_CONTAINER || 'appdata'

if (!COSMOS_DB_ENDPOINT || !COSMOS_DB_KEY) {
  console.error('Missing COSMOS_DB_ENDPOINT or COSMOS_DB_KEY env vars.')
  process.exit(1)
}

interface TelemetryEventDoc { id: string; pk: string; ts: string; event: string; payload: string }
interface TelemetryAggregate { id: 'telemetry'; pk: 'telemetry'; ts: string; nextSeq: number; events: any[] }

async function main() {
  const client = new CosmosClient({ endpoint: COSMOS_DB_ENDPOINT, key: COSMOS_DB_KEY })
  const db = client.database(COSMOS_DB_DATABASE)
  const container = db.container(COSMOS_DB_CONTAINER)

  // Fetch existing aggregate (if any)
  let aggregate: TelemetryAggregate | null = null
  let etag: string | undefined
  try {
    const { resource } = await container.item('telemetry', 'telemetry').read<TelemetryAggregate>()
    if (resource) { aggregate = resource; /* @ts-ignore */ etag = (resource as any)._etag }
  } catch (err: any) { if (err.code !== 404) throw err }

  if (!aggregate) {
    aggregate = { id: 'telemetry', pk: 'telemetry', ts: new Date().toISOString(), nextSeq: 1, events: [] }
  }

  const existingSeqs = new Set(aggregate.events.map(e => e.seq))
  const existingIds = new Set(aggregate.events.map(e => e._docId).filter(Boolean))

  // Query all legacy telemetry docs (exclude id='telemetry')
  const query = 'SELECT * FROM c WHERE c.pk = "telemetry" AND c.id != "telemetry"'
  const { resources } = await container.items.query<TelemetryEventDoc>(query).fetchAll()
  console.log(`Found ${resources.length} legacy telemetry docs`)

  // Sort ascending by ts to assign seq chronologically
  resources.sort((a,b)=> a.ts.localeCompare(b.ts))

  let appended = 0
  for (const doc of resources) {
    if (existingIds.has(doc.id)) continue
    const seq = aggregate.nextSeq++
    aggregate.events.push({ seq, ts: doc.ts, event: doc.event, payload: doc.payload, _docId: doc.id })
    appended++
  }

  console.log(`Appending ${appended} events to aggregate (total now ${aggregate.events.length})`)
  aggregate.events.sort((a,b)=> a.seq - b.seq)
  aggregate.ts = new Date().toISOString()

  // Upsert aggregate (optimistic replace if existed)
  if (etag) {
    await container.item('telemetry','telemetry').replace(aggregate, { accessCondition: { type: 'IfMatch', condition: etag } })
  } else {
    await container.items.upsert(aggregate)
  }

  // Delete legacy docs
  let deleted = 0
  for (const doc of resources) {
    try {
      await container.item(doc.id, 'telemetry').delete()
      deleted++
    } catch (err) {
      console.warn('Delete failed for', doc.id, err instanceof Error ? err.message : err)
    }
  }
  console.log(`Deleted ${deleted} legacy telemetry docs.`)

  // Verification
  const { resource: finalAgg } = await container.item('telemetry','telemetry').read<TelemetryAggregate>()
  console.log('Final aggregate stats:', { events: finalAgg?.events.length, nextSeq: finalAgg?.nextSeq })
  console.log('Migration complete.')
}

main().catch(err => { console.error(err); process.exit(1) })
