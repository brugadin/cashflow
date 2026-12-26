// Run against the Functions entrypoints actually packaged for Azure. No network or secrets.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const routes = JSON.parse(read('public/staticwebapp.config.json')).routes
const origin = 'https://planner.example'
const subject = { userId: 'fixture', identityProvider: 'aad', userRoles: ['authenticated'] }
const admin = { ...subject, userRoles: ['authenticated', 'administrator'] }
const header = claims => Buffer.from(JSON.stringify(claims)).toString('base64')
const invitation = { provider: 'aad', userDetails: 'member@example.org' }
const calls = []
let stored
const db = {
  async createInvitation(row) { stored = row; return 'example-id' },
  async listInvitations() { return [{ ...stored, invitationUrlB64Url: 'legacy', invitationUrl: 'legacy' }] },
  async getInvitation() { return (await this.listInvitations())[0] },
  async getConfig() { return {} },
  async setConfig() {},
  async insertSuggestion() { return { id: 1 } },
  async insertTelemetry() { return { id: 1 } },
  async listSuggestions() { return [] },
  async listTelemetry() { return [] },
  async getUserData(id) { return id }
}
let serviceUrl = origin + '/.auth/invitations/accept?sig=example'
const service = {
  createSWAInvitationService: () => ({
    async createInvitation(...args) {
      calls.push(args)
      return serviceUrl
    }
  }),
  AzureSWAInvitationService: {
    createUrlHash: () => 'digest',
    createBase64UrlSafe: value => Buffer.from(value).toString('base64url')
  }
}
function load(file, imports) {
  const exports = {}
  const localRequire = id => {
    if (!Object.hasOwn(imports, id)) throw Error('Unexpected dependency ' + id)
    return imports[id]
  }
  vm.runInNewContext(read(file), {
    exports, require: localRequire, Buffer, URL, process: { env: { SWA_PRIMARY_DOMAIN: 'planner.example' } }
  }, { filename: file })
  return exports
}
const access = load('api/shared/access.js', {})
const handlers = load('api/shared/handlers.js', { './swa-invitation-service': service })
const imports = {
  '../shared/access': access, '../shared/appInsights': {}, '../shared/handlers': handlers,
  '../shared/db': { getDatabase: () => { calls.push('db'); return db } }
}
const invoke = async (group, method, raw, body = {}, action, key = 'planner_settings', query = {}) => {
  const handler = load('api/' + group + '/index.js', imports).default
  const context = { log: Object.assign(() => {}, { error() {} }) }
  const headers = { 'x-ms-client-principal': raw, origin: 'https://unrelated.example' }
  await handler(context, { method, headers, params: { action, key, dataType: 'accounts' }, query, body })
  return context.res
}
const operations = {
  config: [['GET'], ['PUT']],
  telemetry: [['GET'], ['POST']],
  suggestions: [['GET'], ['POST'], ['PUT', 'apply']],
  invites: [['GET'], ['GET', 'reconcile'], ['GET', 'id'], ['POST'], ['POST', 'create']]
}
for (const [group, methods] of Object.entries(operations)) {
  test(group + ' requires administrator at the gateway and before database access', async () => {
    const index = routes.findIndex(r => r.route === '/api/' + group + '*')
    assert.ok(index >= 0 && index < routes.findIndex(r => r.route === '/*'))
    assert.deepEqual(routes[index].allowedRoles, ['administrator'])
    const before = calls.length
    for (const [method, action] of methods) {
      for (const raw of [undefined, '', 'malformed', header(subject), header(null),
        header({ ...admin, userId: '' }), header({ ...admin, userRoles: 'administrator' }),
        header({ ...admin, userRoles: ['administrator'] }), header(admin) + '!']) {
        const res = await invoke(group, method, raw, { ...invitation, roles: 'administrator' }, action)
        assert.equal(res.status, 403)
      }
    }
    assert.equal(calls.length, before)
  })
}
test('admin operations work, config accepts only known settings and types', async () => {
  const raw = header(admin)
  for (const group of ['config','telemetry','suggestions']) {
    assert.equal((await invoke(group, 'GET', raw)).status, 200)
  }
  assert.equal((await invoke('telemetry','POST',raw,{event:'example'})).status, 200)
  assert.equal((await invoke('suggestions','POST',raw,{kind:'example'})).status, 200)
  assert.equal((await invoke('suggestions','PUT',raw,{},'apply')).status, 200)
  const put = (value, key) => invoke('config', 'PUT', raw, {value}, undefined, key)
  assert.equal((await put({overdraftLimit:-500,guardrailFloor:-100})).status, 200)
  assert.equal((await put({overdraftLimit:'bad'})).status, 400)
  assert.equal((await put({unrecognized:true})).status, 400)
  assert.equal((await put({},'unknown')).status, 404)
})
test('telemetry history pages are bounded, stable on insert and exclude private details', async () => {
  const saved = db.listTelemetry
  const rows = Array.from({length: 403}, (_, i) => ({
    id: 403 - i, ts: '2026-01-01T00:00:00Z', event: 'main_tab_changed',
    payload: JSON.stringify({tab:'planned', label:'private detail'})
  }))
  const page = (query = {}, raw = header(admin)) =>
    invoke('telemetry', 'GET', raw, {}, undefined, undefined, {view:'history', ...query})
  try {
    db.listTelemetry = async limit => rows.slice(0, limit)
    const start = calls.length
    assert.equal((await page({before:'200'},header(subject))).status, 403)
    assert.equal(calls.length, start)
    for (const before of ['0', '-1', '1.2', '1x', '', '9007199254740992', ['10']]) {
      assert.equal((await page({before})).status, 400)
    }
    const original = await invoke('telemetry', 'GET', header(admin))
    assert.ok(Array.isArray(original.body))
    assert.equal(original.body.length, 200)
    rows[1].event = 'private detail'
    rows[2].payload = '{"tab":"private detail"}'
    rows[3].payload = '{'
    const first = await page({limit:'999'})
    assert.equal(first.headers['Cache-Control'], 'no-store')
    assert.equal(first.body.total, 403)
    assert.equal(first.body.items.length, 200)
    assert.equal(first.body.nextBefore, 204)
    assert.equal(first.body.items[0].view, 'planned')
    assert.equal(first.body.items[1].event, 'other')
    assert.doesNotMatch(JSON.stringify(first.body), /payload|private detail/)
    rows.unshift({...rows[0], id:404})
    const second = (await page({before:String(first.body.nextBefore)})).body
    assert.equal(second.items[0].id, 203)
    assert.equal(second.nextBefore, 4)
    const last = (await page({before:'4'})).body
    assert.equal(last.items.length, 3)
    assert.equal(last.nextBefore, null)
    assert.equal(new Set([...first.body.items, ...second.items, ...last.items].map(r=>r.id)).size,403)
    const empty = (await page({before:'1'})).body
    assert.equal(empty.items.length,0)
    assert.equal(empty.nextBefore,null)
  } finally { db.listTelemetry = saved }
})
test('balance and insight activity stores and displays only event names and system metadata', async () => {
  const { insertTelemetry, listTelemetry } = db
  const rows = []
  const events = ['balance_day_checked', 'insights_opened']
  const extra = { date: '2099-12-31', amount: 9876, label: 'private detail', tab: 'goals' }
  try {
    db.insertTelemetry = async (event, payload) => {
      const row = { id: rows.length + 1, ts: '2027-01-01T12:00:00Z', event, payload: JSON.stringify(payload) }
      rows.push(row)
      return row
    }
    for (const event of events) {
      assert.equal((await invoke('telemetry', 'POST', header(subject), {event})).status, 403)
      assert.equal((await invoke('telemetry', 'POST', header(admin), {event, ...extra})).status, 200)
    }
    assert.deepEqual(rows.map(row => JSON.parse(row.payload)), [{}, {}])
    // Even an old record with a payload must never surface its contents as a navigation choice.
    db.listTelemetry = async () => rows.map(row => ({ ...row, payload: JSON.stringify(extra) }))
    const page = await invoke('telemetry', 'GET', header(admin), {}, undefined, undefined, {view:'history'})
    assert.deepEqual(JSON.parse(JSON.stringify(page.body.items)), rows.map(({id, ts, event}) => ({id, ts, event})))
  } finally { db.insertTelemetry = insertTelemetry; db.listTelemetry = listTelemetry }
})
test('plans require an authenticated user and remain personal', async () => {
  assert.equal((await invoke('userdata', 'GET', undefined)).status, 403)
  const res = await invoke('userdata', 'GET', header(subject))
  assert.equal(res.body.data, 'fixture')
})
test('invitations grant only member access and disclose the link once', async () => {
  const create = args => invoke('invites', 'POST', header(admin), { ...invitation, ...args })
  for (const bad of [{roles:'administrator'},{domain:'other.example'},{provider:'unknown'},
    {numHoursToExpiration:169},{numHoursToExpiration:0}]) assert.equal((await create(bad)).status, 400)
  const res = await create({})
  assert.equal(res.status, 201)
  assert.equal(res.headers['Cache-Control'], 'no-store')
  assert.deepEqual(calls.at(-1), ['aad',invitation.userDetails,'member','planner.example',168])
  assert.ok(res.body.shareLink.startsWith(origin + '/invite.html#i='))
  assert.equal(stored.invitationUrlHash, 'digest')
  assert.equal(stored.invitationUrlB64Url, undefined)
  for (const action of [undefined,'reconcile','id']) {
    const list = await invoke('invites','GET', header(admin), {}, action)
    assert.equal(list.status, 200)
    assert.doesNotMatch(JSON.stringify(list.body), /invitationUrl|legacy|digest|shareLink/)
  }
})
function render(target, legacy = false) {
  const token = Buffer.from(target).toString('base64url')
  const location = { href: origin + '/invite.html' + (legacy ? '?' : '#') + 'i=' + token,
    replace(url) { this.destination = url } }
  const message = {}
  const button = { addEventListener(event, fn) { this[event] = fn } }
  vm.runInNewContext(read('public/invite.js'), {
    URL, URLSearchParams, atob, location, history: { replaceState() {} },
    document: { getElementById: id => id === 'accept-btn' ? button : message }
  })
  button.click?.()
  return { button, message, location }
}
test('both public routes serve a script-restricted landing page with no HTML injection', () => {
  for (const route of ['/invite', '/invite.html']) {
    const rule = routes.find(r => r.route === route)
    assert.match(rule.headers['Content-Security-Policy'], /script-src 'self'/)
    assert.equal(rule.headers['Referrer-Policy'], 'no-referrer')
  }
  assert.doesNotMatch(read('public/invite.js'), /innerHTML|outerHTML|document\.write|insertAdjacentHTML/i)
  assert.doesNotMatch(read('public/invite.html'), /<script(?![^>]*src=)|\son\w+=/i)
  const accept = '/.auth/invitations/accept?sig=example'
  for (const target of ['http://planner.example' + accept, origin + '.invalid' + accept,
    origin + ':444' + accept, origin + '/other' + accept, origin + '/api/invitation',
    origin + accept + '&se=2000-01-01', origin + accept + '&redirect=elsewhere','invalid']) {
    const view = render(target)
    assert.equal(view.button.disabled, true)
    assert.equal(view.location.destination, undefined)
  }
  for (const target of [origin + accept + '&userDetails=untrusted',origin + '/?invite=example']) {
    for (const legacy of [true,false]) {
      const view = render(target, legacy)
      assert.equal(view.location.destination, target)
      assert.doesNotMatch(view.message.textContent, /untrusted/)
    }
  }
})

test('the legacy shared invitation adapter cannot call Azure or storage', async () => {
  const legacy = load('api/shared/handlers/invitations.js', {})
  for (const method of ['GET', 'POST']) {
    assert.equal((await legacy.handleInvitationRequest(null, { method, body: invitation }, null)).status, 403)
  }
})

test('unexpected invitation service responses never reach storage or the caller', async () => {
  const previous = serviceUrl
  const existing = stored
  try {
    for (const target of ['https://unrelated.example/?invite=example',
      origin + '/unexpected', origin + '/?invite=example&next=other',
      previous + '&returnUrl=other', previous + '&se=2000-01-01', previous + '&sig=duplicate']) {
      serviceUrl = target
      const res = await invoke('invites', 'POST', header(admin), invitation)
      assert.equal(res.status, 500)
      assert.equal(stored, existing)
      assert.doesNotMatch(JSON.stringify(res.body), /example|invite|redirect/i)
    }
  } finally { serviceUrl = previous }
})

test('health reports availability without publishing runtime or database details', async () => {
  assert.deepEqual(Object.keys((await invoke('health', 'GET')).body), ['ok'])
  const get = db.getConfig
  try {
    db.getConfig = async () => { throw Error('private database details') }
    const res = await invoke('health','GET')
    assert.equal(res.status, 500)
    assert.equal(JSON.stringify(res.body), '{"ok":false}')
  } finally { db.getConfig = get }
})

test('the build rejects embedded secrets and private settings without printing contents', () => {
  const os = require('node:os')
  const { spawnSync } = require('node:child_process')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cashflow-check-'))
  try {
    const temp = path.join(dir,'scripts')
    fs.mkdirSync(temp)
    const checker = path.join(temp,'scan-secrets.cjs')
    fs.writeFileSync(checker, read('scripts/scan-secrets.cjs'))
    const check = () => spawnSync(process.execPath, [checker], { cwd: dir, encoding: 'utf8' })
    const fixture = path.join(dir,'fixture.js')
    fs.writeFileSync(fixture, 'const COSMOS_DB_KEY = process.env.COSMOS_DB_KEY')
    assert.equal(check().status, 0)
    const synthetic = 'x'.repeat(46)
    for (const text of ['const apiKey = process.env.OPENAI_API_KEY || "sk-' + synthetic + '"',
      'COSMOS_DB_KEY="' + synthetic + '"','AccountKey=' + synthetic, 'AZURE_CLIENT_SECRET=' + synthetic]) {
      fs.writeFileSync(fixture,text)
      const result = check()
      assert.equal(result.status, 1)
      assert.match(result.stderr, /fixture\.js/)
      assert.equal((result.stdout + result.stderr).includes(synthetic), false)
    }
    fs.unlinkSync(fixture)
    fs.writeFileSync(path.join(dir,'local.settings.json'),'{}')
    assert.equal(check().status, 1)
  } finally { fs.rmSync(dir, {recursive:true, force:true}) }
})
