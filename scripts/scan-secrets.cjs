// Run before a build. Report filenames only, never matched text.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const files = fs.existsSync(path.join(root, '.git'))
  ? execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  : null
// Azure's second build runs on an exported copy without .git.
function *walk(dir = '') {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const name = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!['.git', 'node_modules', 'dist', 'dist-api', 'artifacts'].includes(entry.name)) yield *walk(name)
    } else if (entry.isFile()) yield name
  }
}
const patterns = [
  /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{30,}/,
  /(?:AccountKey|COSMOS(?:DB|_DB)?_KEY|AZURE_CLIENT_SECRET|OPENAI_API_KEY)["']?\s*[:=]\s*["']?(?!process\.env\.)[A-Za-z0-9_~./+=-]{24,}/i,
  /InstrumentationKey=[a-f0-9]{8}-[a-f0-9-]{27}/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/
]
const blocked = []
for (const name of files || walk()) {
  const full = path.join(root, name)
  if (!fs.existsSync(full) || !fs.lstatSync(full).isFile()) continue
  if (/(^|\/)(?:local\.settings(?:\.[^.]+)?\.json|\.env(?:\..*)?|.*\.(?:publishsettings|pfx|pem))$/i.test(name)
      && !/(^|\/)(?:\.env\.example|local\.settings\.example\.json)$/.test(name)) {
    blocked.push(name)
    continue
  }
  if (/(\.lock|package-lock\.json|\.(?:jpg|jpeg|webp|png|gif|woff2?|ico))$/i.test(name)) continue
  const content = fs.readFileSync(full, 'utf8')
  if (patterns.some(p => p.test(content))) blocked.push(name)
}
if (blocked.length) {
  console.error('Remove local settings or embedded credentials before deployment:', blocked.join(', '))
  process.exitCode = 1
} else console.log('Checked source for local settings and embedded credentials.')
