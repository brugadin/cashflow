// The deployment build runs with NODE_ENV=production. React's test renderer
// needs the development test helpers. Change the test process environment only.
const {spawnSync} = require('node:child_process')
const path = require('node:path')
const runner = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs')
const result = spawnSync(process.execPath, [
  runner, 'run', 'src/planner', 'src/lib/dataSync.test.ts', 'src/hooks/verifiedHydration.test.tsx'
], {stdio:'inherit',env:{...process.env,NODE_ENV:'test'}})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
