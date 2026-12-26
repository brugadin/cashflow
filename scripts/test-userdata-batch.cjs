// Run after the Functions build, or set CASHFLOW_API_BUILD to a temporary compiled api directory.
// Exercise the packaged handler, database and adapter together. No live credentials or requests.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = process.env.CASHFLOW_API_BUILD || path.resolve(__dirname, '../api')

function load(file, imports) {
  const exports = {}
  const source = fs.readFileSync(path.join(root, file), 'utf8')
  vm.runInNewContext(source, {
    exports, Buffer, require(id) {
      if (!Object.hasOwn(imports, id)) throw Error('Unexpected dependency ' + id)
      return imports[id]
    }
  }, { filename: file })
  return exports
}

const cosmos = load('shared/cosmos.js', { '@azure/cosmos': {}, 'node:util': require('node:util') })
const { Database } = load('shared/db.js', { './cosmos': cosmos })
const access = load('shared/access.js', {})
const principal = Buffer.from(JSON.stringify({ userId:'fixture', userRoles:['authenticated'] })).toString('base64')
const pk = 'user#fixture'

function fixture(initial = {}) {
  const docs = new Map(Object.entries(initial).map(([id, data]) => [id, { id, pk, data, _etag: 'original-' + id }]))
  const reads = [], batches = [], upserts = [], logs = []
  const container = {
    item(id, partition) {
      reads.push([id, partition])
      return { read: async () => docs.has(id)
        ? { resource: structuredClone(docs.get(id)), statusCode: 200 }
        : { statusCode: 404 }
      }
    },
    items: {
      async upsert(item) { upserts.push(item) },
      async batch(operations, partition) {
        batches.push({ operations, partition })
        const result = operations.map(op => ({ statusCode: op.operationType === 'Create' ? 201 : 200 }))
        for (const { resourceBody: item } of operations) {
          docs.set(item.id, structuredClone({ ...item, _etag:'saved-' + item.id }))
        }
        return { code:200, result }
      }
    }
  }
  // Skip constructors to avoid real Cosmos connections and default config writes.
  const adapter = Object.assign(Object.create(cosmos.CosmosAdapter.prototype), { container })
  const db = Object.assign(Object.create(Database.prototype), { cosmosAdapter: adapter })
  const run = load('userdata/index.js', {
    '../shared/access': access, '../shared/appInsights': {}, '../shared/db': { getDatabase: () => db }
  }).default
  async function send(body, dataType = 'batch', method = 'PUT', auth = principal) {
    const log = (...args) => logs.push(args)
    const context = { log: Object.assign(log, { error: log }) }
    await run(context, { method, headers: { 'x-ms-client-principal': auth }, params: { dataType }, body })
    return context.res
  }
  return { send, container, batches, upserts, reads, docs, logs }
}

const oldAccounts = { personal: 1, shared: 2 }
const change = { before: { accounts: { shared: 2, personal: 1 }, goals: null },
  after: { accounts: { personal: 3, shared: 2 }, goals: [] } }

test('authentication, method and shape validation run before any data access', async () => {
  const { send, reads, upserts, batches } = fixture()
  for (const key of ['batch','accounts']) {
    assert.equal((await send(change, key, 'PUT', '')).status, 403)
  }
  for (const method of ['GET','POST']) assert.equal((await send(change, 'batch', method)).status, 405)
  for (const body of [null, [], {}, {before:{}, after:{}}, {before:[], after:[]},
    {before:{goals:null}, after:{planned:[]}}, {before:{goals:null,planned:null}, after:{goals:[]}},
    {before:{admin:null}, after:{admin:[]}}, {before:{accounts:null}, after:{accounts:null}},
    {before:{planned:null}, after:{planned:{}}}, {before:{goals:null}, after:{goals:[null]}},
    {before:{accounts:null}, after:{accounts:{personal:'invalid'}}},
    {before:{balances_start:null}, after:{balances_start:'2026-02-29'}},
    {before:{date_range:null}, after:{date_range:{start:'2026-05-01',end:'2026-04-01'}}}]) {
    assert.equal((await send(body)).status, 400)
  }
  assert.equal((await send({before:null,data:[]}, 'not_a_dataset')).status, 400)
  assert.equal(reads.length + upserts.length + batches.length, 0)
})

test('one atomic batch uses principal partition, ifMatch and create-only for absent keys, then fresh GET', async () => {
  const { send, batches, reads, upserts } = fixture({ accounts:oldAccounts })
  const response = await send({ ...change, userId:'other', pk:'other' })
  assert.equal(response.status, 200)
  assert.equal(response.body.success, true)
  assert.equal(response.headers['Cache-Control'], 'no-store')
  assert.deepEqual(reads, [['accounts', pk], ['goals', pk]])
  assert.equal(batches.length, 1)
  assert.equal(batches[0].partition, pk)
  const [replace, create] = batches[0].operations
  assert.equal(replace.operationType, 'Replace')
  assert.equal(replace.id, 'accounts')
  assert.equal(replace.ifMatch, 'original-accounts')
  assert.equal(create.operationType, 'Create')
  for (const { resourceBody: item } of [replace,create]) {
    assert.equal(item.pk, pk)
    assert.equal(item.userId, 'fixture')
    assert.equal(item.dataType, item.id)
    const get = await send(undefined, item.id, 'GET')
    assert.equal(get.headers['Cache-Control'], 'no-store')
    assert.deepEqual(get.body.data, change.after[item.id])
  }
  assert.equal(upserts.length, 0)
})

test('stale snapshots and array reordering reject the whole transaction before writing', async () => {
  const { send, batches, upserts } = fixture({ accounts:oldAccounts, goals:[{id:'a'},{id:'b'}] })
  assert.equal((await send(change)).status, 409)
  assert.equal((await send({ ...change, before:{ accounts:oldAccounts, goals:[{id:'b'},{id:'a'}] } })).status, 409)
  assert.equal((await send({before:null, data:oldAccounts}, 'accounts')).status, 409)
  assert.equal(batches.length + upserts.length, 0)
})

test('guarded single-key save and undo preserve newer edits while original PUT stays compatible', async () => {
  const { send, batches, upserts } = fixture({ accounts:oldAccounts })
  const body = { before:oldAccounts, data:change.after.accounts }
  const undo = { before:body.data, data:body.before }
  assert.equal((await send(body, 'accounts')).status, 200)
  assert.equal((await send(undo, 'accounts')).status, 200)
  assert.equal(batches[1].operations[0].ifMatch, 'saved-accounts')
  assert.equal((await send(undo, 'accounts')).status, 409)
  assert.equal((await send({data:oldAccounts}, 'accounts')).status, 200)
  assert.equal(batches.length, 2)
  assert.equal(upserts.length, 1)
})

test('conditional races, incomplete results and service errors never trigger partial retries or expose data', async () => {
  for (const [result, status] of [
    [{code:207,result:[{statusCode:424},{statusCode:412}]},409],
    [{code:207,result:[{statusCode:409},{statusCode:424}]},409],
    [{code:413},413], [{code:200,result:[{statusCode:200}]},500],
    [{code:207,result:[{statusCode:500},{statusCode:424}]},500],
    [Object.assign(new Error('private detail'), {code:412}),409],
    [new Error('private detail'),500]
  ]) {
    const { send, container, upserts, logs } = fixture({ accounts:oldAccounts })
    let calls = 0
    container.items.batch = async () => {
      calls++
      if (result instanceof Error) throw result
      return result
    }
    const response = await send(change)
    assert.equal(response.status, status)
    assert.doesNotMatch(JSON.stringify({response, logs}), /private detail/)
    assert.equal(calls, 1)
    assert.equal(upserts.length, 0)
  }
})

test('missing versions and oversized UTF-8 batches fail closed', async () => {
  const { send, docs, batches, upserts } = fixture({ accounts:oldAccounts })
  delete docs.get('accounts')._etag
  assert.equal((await send(change)).status, 500)
  const value = [{label:'é'.repeat(1024 * 1024)}]
  assert.equal((await send({before:{oneoffs:null}, after:{oneoffs:value}})).status, 413)
  assert.equal(upserts.length + batches.length, 0)
})
