// Standalone demonstration. No bank, database, external API or writable routes.
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const args = process.argv.slice(2)
if (args.some(arg => !['--received', '--check'].includes(arg))) {
  throw Error('Usage: bash scripts/start-cash.sh [--received] [--check]')
}
const received = args.includes('--received')
const check = args.includes('--check')
const today = new Date()
function date(offset) {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + offset))
  return d.toISOString().slice(0, 10)
}
const receipt = {
  id: 'repayment', type: 'income', amount: 300, account: 'personal',
  label: received ? 'Repayment received' : 'Expected repayment',
  date: date(received ? 0 : 2), source: received ? 'bank' : 'estimate',
}
const plan = {
  balances_start: date(0), date_range: { start: date(0), end: date(7) },
  accounts: { personal: 620, shared: 310 },
  budget_actuals: [], planned: [], goals: [], ui_preferences: {},
  oneoffs: [
    receipt,
    { id: 'shop', label: 'Groceries', account: 'personal', date: date(1), type: 'expense', amount: 80 },
    { id: 'pair', label: 'Household', from: 'personal', to: 'shared', date: date(3), type: 'transfer', amount: 200 },
    { id: 'bill', label: 'Bill', account: 'personal', date: date(4), type: 'expense', amount: 420 },
    { id: 'ride', label: 'Travel', account: 'personal', date: date(6), type: 'expense', amount: 40 },
    { id: 'pay', label: 'Salary', account: 'personal', date: date(7), type: 'income', amount: 1800 },
  ],
}

function serveMock(req, res, next) {
  const path = new URL(req.url, 'http://localhost').pathname
  function reply(status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  if (req.method !== 'GET') return reply(405, { error: 'Read-only preview' })
  if (path === '/.auth/me') {
    return reply(200, { clientPrincipal: { userDetails: 'Demo', userRoles: ['authenticated'] } })
  }
  if (path === '/api/health') return reply(200, { ok: true, synthetic: true })
  const key = path.match(/^\/api\/userdata\/([a-z_]+)$/)?.[1]
  if (key && Object.hasOwn(plan, key)) return reply(200, { data: plan[key] })
  if (/^\/(api|\.auth)(\/|$)/.test(path)) return reply(404, { error: 'No such mock' })
  next()
}

const server = await createServer({
  envFile: false,
  server: { host: '127.0.0.1', port: check ? 0 : 5173, strictPort: true, cors: false },
  plugins: [{
    name: 'synthetic-cash',
    configResolved(config) {
      // The regular development proxy must never receive preview traffic.
      config.server.proxy = undefined
    },
    configureServer(vite) { vite.middlewares.use(serveMock) },
    transformIndexHtml() {
      const status = received ? 'received' : 'pending'
      return [{
        tag: 'div', injectTo: 'body-prepend', attrs: { role: 'note', class: 'text-center text-sm' },
        children: `Fictional data · Read-only · Repayment ${status}`,
      }]
    },
  }],
})
try {
  await server.listen()
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const get = path => fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(5000) })
  assert.deepEqual(await (await get('/api/health')).json(), { ok: true, synthetic: true })
  assert.deepEqual(await (await get('/api/userdata/accounts')).json(), { data: plan.accounts })
  assert.deepEqual(await (await get('/api/userdata/oneoffs')).json(), { data: plan.oneoffs })
  assert.equal((await get('/api/payments')).status, 404)
  assert.equal((await fetch(origin + '/api/userdata/accounts', { method: 'PUT', redirect: 'error' })).status, 405)
  assert.match(await (await get('/')).text(), /Fictional data/)
  console.log(check ? 'Read-only preview checks passed' : 'Cashflow preview ready at ' + origin)
} catch (error) {
  await server.close()
  throw error
}
if (check) await server.close()
