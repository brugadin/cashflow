import fs from 'fs'
import path from 'path'
import { runUISimulation } from '../server/sim/simulate-ui'

async function waitForServer(url: string, timeoutMs = 45000){
  const start = Date.now()
  while (Date.now() - start < timeoutMs){
    try{
      const res = await fetch(url, { method: 'GET' })
      if (res.ok || res.status === 404) return true
    }catch{}
    await new Promise(r=> setTimeout(r, 1000))
  }
  return false
}

async function ensureOutDir(dir: string){
  fs.mkdirSync(dir, { recursive: true })
}

async function main(){
  const baseUrl = process.env.SIM_BASE_URL || 'http://localhost:8787'
  const months = Number(process.env.SIM_MONTHS || 12)

  const ok = await waitForServer(baseUrl.replace(/\/?$/, '') + '/api/health')
  if (!ok){
    console.error(`Timed out waiting for ${baseUrl}`)
    process.exit(2)
  }

  const res = await runUISimulation({ baseUrl, months })

  // Write a summary.json and a latest pointer for convenience
  const latestDir = path.resolve(process.cwd(), 'artifacts', 'sim', 'latest')
  await ensureOutDir(latestDir)
  const summary = { baseUrl: res.baseUrl, outDir: res.outDir, screenshots: res.screenshots, html: res.htmlSnippets }
  fs.writeFileSync(path.join(latestDir, 'summary.json'), JSON.stringify(summary, null, 2))
  fs.writeFileSync(path.join(latestDir, 'README.txt'), `Latest simulation run\nBase URL: ${baseUrl}\nOutput dir: ${res.outDir}\n`)
  console.log('Simulation complete. Output:', summary)
}

main().catch((e)=>{ console.error(e); process.exit(1) })
