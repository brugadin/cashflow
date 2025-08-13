import { chromium, Page } from 'playwright'
import fs from 'fs'
import path from 'path'

export type UISimResult = {
  outDir: string
  baseUrl: string
  screenshots: string[]
  htmlSnippets: Array<{ url: string; file: string }>
}

function ensureDir(p: string){ fs.mkdirSync(p, { recursive: true }) }

async function safeClick(page: Page, selector: string){
  try{
    await page.locator(selector).first().click({ timeout: 1500 })
    return true
  }catch{ return false }
}

async function snap(page: Page, outDir: string, name: string, fullPage=false){
  const file = path.join(outDir, `${name}.png`)
  await page.screenshot({ path: file, fullPage })
  return file
}

export async function runUISimulation(opts?: { baseUrl?: string; outDir?: string; months?: number }): Promise<UISimResult>{
  const baseUrl = opts?.baseUrl || process.env.SIM_BASE_URL || 'http://localhost:5173'
  const months = Number(opts?.months || process.env.SIM_MONTHS || 6)
  const stamp = new Date().toISOString().replace(/[:.]/g,'-')
  const outDir = opts?.outDir || path.resolve(process.cwd(), 'artifacts', 'sim', stamp)
  ensureDir(outDir)

  const browser = await chromium.launch({ headless: true })

  // helper to interact with main tabs
  async function clickMainTab(page: Page, name: 'Safety'|'Editor'|'Settings'|'Planned'|'Weekly'){
    await page.getByRole('button', { name }).first().click({ timeout: 1500 }).catch(()=>{})
  }

  // Desktop/tablet flow
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, recordVideo: { dir: outDir } })
  await ctx.tracing.start({ screenshots: true, snapshots: true, sources: true })
  const page = await ctx.newPage()

  const screenshots: string[] = []
  const htmlSnippets: Array<{ url: string; file: string }> = []

  // Planner
  await page.goto(baseUrl + '/')
  await page.waitForLoadState('domcontentloaded')
  screenshots.push(await snap(page, outDir, 'planner-home', true))
  htmlSnippets.push({ url: page.url(), file: await dumpHTML(page, outDir, 'planner-home.html') })

  // Heuristic: ensure financial safety. If "Min personal" looks negative, bump starting balance and enable stagger.
  try{
    const riskLine = await page.locator('text=Min personal:').first().textContent({ timeout: 1000 })
    if (riskLine){
      const m = riskLine.match(/Min personal:\s*([^\s]+)\s*on/i)
      if (m && m[1]){
        const eur = m[1].replace(/[^0-9,.-]/g,'').replace(/\./g,'').replace(/,/g,'.')
        const val = parseFloat(eur)
        if (!isNaN(val) && val < 0){
          // Scroll to Starting balances and set personal to a safer buffer
          await page.evaluate(()=> window.scrollTo(0, document.body.scrollHeight))
          await page.getByText('Starting balances', { exact: false }).scrollIntoViewIfNeeded({ timeout: 1000 })
          const personalInput = page.locator('label:has-text("personal")').locator('xpath=..').locator('input[type="number"]').first()
          await personalInput.fill('1500').catch(()=>{})
          // Enable stagger if Off
          const staggerRow = page.getByText('Stagger post‑salary debits', { exact: false }).locator('xpath=..')
          const btn = staggerRow.locator('button').first()
          const txt = await btn.textContent().catch(()=>null)
          if (txt && /Off/i.test(txt)){
            await btn.click({ timeout: 1000 }).catch(()=>{})
          }
          screenshots.push(await snap(page, outDir, 'planner-after-safety'))
        }
      }
    }
  }catch{}

  // Set date range to cover requested months using quick chips if present
  try{
    const label = months <= 3 ? '3m' : months <= 6 ? '6m' : '12m'
    await page.getByRole('button', { name: label }).first().click({ timeout: 1500 })
  }catch{}

  // Try some interactions: toggle charts/overlays and tooltip
  await safeClick(page, 'button:has-text("Export")')
  await safeClick(page, 'button:has-text("Settings")')
  await safeClick(page, 'button:has-text("Overlays")')
  // Invest overlays quick toggles in header (Base/Bull/Bear)
  await safeClick(page, 'label:has-text("Invest overlays:")')
  await safeClick(page, 'label:has-text("Base") input')
  await safeClick(page, 'label:has-text("Bull") input')
  await safeClick(page, 'label:has-text("Bear") input')
  // Profits in tooltip
  await safeClick(page, 'label:has-text("Profits in tooltip") input')
  screenshots.push(await snap(page, outDir, 'planner-after-clicks'))

  // Explicitly test main tabs and their functionality
  await clickMainTab(page, 'Safety')

  // Try LLM recurring adjustments if Safety advisor (risk) is shown
  try{
    // Scroll up a bit to find Safety advisor section
    await page.evaluate(()=> window.scrollTo(0, 0))
    await page.getByText('Safety advisor', { exact: false }).scrollIntoViewIfNeeded({ timeout: 1000 })
    // Toggle priorities for better signal
    await safeClick(page, 'label:has-text("Reduce Wants") input')
    await safeClick(page, 'label:has-text("Smooth EOM") input')
    await safeClick(page, 'label:has-text("Keep ETF") input')
    // Ask for proposals
    await page.getByRole('button', { name: 'Get proposals' }).click({ timeout: 1500 })
    await page.waitForTimeout(1800)
    screenshots.push(await snap(page, outDir, 'planner-after-llm-proposals'))
    // Try applying if button appears
    await page.getByRole('button', { name: 'Apply' }).click({ timeout: 1000 }).catch(()=>{})
  // Safety plan
  await page.getByRole('button', { name: 'Get safety plan' }).click({ timeout: 1500 }).catch(()=>{})
  await page.waitForTimeout(1500)
  screenshots.push(await snap(page, outDir, 'planner-after-llm-safety-plan'))
  }catch{}

  // Editor tab: add one-off and a planned recurring item
  await clickMainTab(page, 'Editor')
  await page.evaluate(()=> window.scrollTo(0, document.body.scrollHeight)).catch(()=>{})
  try{
    // switch to One‑off panel
    await page.getByRole('button', { name: 'One‑off' }).first().click({ timeout: 1000 }).catch(()=>{})
    await page.getByText('Add one‑off', { exact: false }).scrollIntoViewIfNeeded({ timeout: 1000 })
    const amountInput = page.locator('text=Add one‑off').locator('xpath=..').locator('input[type="number"]').first()
    await amountInput.fill('45')
    const labelInput = page.locator('text=Add one‑off').locator('xpath=..').locator('input:not([type])').first()
    await labelInput.fill('Groceries (one-off)')
    await page.getByRole('button', { name: 'Add one‑off' }).click({ timeout: 1500 })
  }catch{}
  try{
    // switch to Recurring panel
    await page.getByRole('button', { name: 'Recurring' }).first().click({ timeout: 1000 }).catch(()=>{})
    await page.getByText('Add planned (recurring)', { exact: false }).scrollIntoViewIfNeeded({ timeout: 1000 })
    const amountInput2 = page.locator('text=Add planned (recurring)').locator('xpath=..').locator('input[type="number"]').first()
    await amountInput2.fill('50')
    const labelInput2 = page.locator('text=Add planned (recurring)').locator('xpath=..').locator('input:not([type])').first()
    await labelInput2.fill('Gym subscription')
    await page.getByText('Recurrence', { exact: false }).first().scrollIntoViewIfNeeded({ timeout: 500 })
    await page.getByRole('combobox').filter({ hasText: /monthly/ }).first().click({ timeout: 1000 }).catch(()=>{})
    await page.getByRole('option').getByText('monthly (day)').click({ timeout: 1000 }).catch(()=>{})
    const dayInput = page.locator('label:has-text("Day of month")').locator('xpath=..').locator('input[type="number"]').first()
    await dayInput.fill('15').catch(()=>{})
    await page.getByRole('button', { name: 'Add planned' }).click({ timeout: 1500 })
  }catch{}

  // Settings tab: toggle stagger or auto-protect
  await clickMainTab(page, 'Settings')
  try{
    const staggerRow = page.getByText('Stagger post‑salary debits', { exact: false }).locator('xpath=..')
    await staggerRow.locator('button').first().click({ timeout: 1000 }).catch(()=>{})
  }catch{}
  try{
    const autoRow = page.getByText('Auto‑protect overdraft', { exact: false }).locator('xpath=..')
    await autoRow.locator('button').first().click({ timeout: 1000 }).catch(()=>{})
  }catch{}

  // Planned tab: filter Active only
  await clickMainTab(page, 'Planned')
  await safeClick(page, 'label:has-text("Active only") input')
  screenshots.push(await snap(page, outDir, 'planner-planned-overview'))

  // Weekly tab: snapshot
  await clickMainTab(page, 'Weekly')
  screenshots.push(await snap(page, outDir, 'planner-weekly'))

  // Navigate to Admin
  await page.goto(baseUrl + '/admin')
  await page.waitForLoadState('domcontentloaded')
  screenshots.push(await snap(page, outDir, 'admin-home', true))
  htmlSnippets.push({ url: page.url(), file: await dumpHTML(page, outDir, 'admin-home.html') })

  // Run simulator & suggestions if buttons exist
  await safeClick(page, 'button:has-text("Run 30-day usage simulation")')
  await page.waitForTimeout(1200)
  screenshots.push(await snap(page, outDir, 'admin-after-sim'))

  await safeClick(page, 'button:has-text("Analyze telemetry and propose enhancements")')
  await page.waitForTimeout(1800)
  screenshots.push(await snap(page, outDir, 'admin-after-suggest'))
  htmlSnippets.push({ url: page.url(), file: await dumpHTML(page, outDir, 'admin-after-suggest.html') })

  // Save trace and video
  const tracePath = path.join(outDir, 'trace.zip')
  try { await ctx.tracing.stop({ path: tracePath }) } catch {}
  try { await page.close() } catch {}
  try { await ctx.close() } catch {}

  // Mobile flow
  const ctxM = await browser.newContext({ viewport: { width: 375, height: 800 }, recordVideo: { dir: outDir } })
  await ctxM.tracing.start({ screenshots: true, snapshots: true, sources: true })
  const m = await ctxM.newPage()
  await m.goto(baseUrl + '/')
  await m.waitForLoadState('domcontentloaded')
  screenshots.push(await snap(m, outDir, 'planner-home-mobile', true))
  htmlSnippets.push({ url: m.url(), file: await dumpHTML(m, outDir, 'planner-home-mobile.html') })
  // Mobile chart tabs
  await safeClick(m, 'button:has-text("Projection")')
  await safeClick(m, 'button:has-text("Balances")')
  await safeClick(m, 'button:has-text("Projection")')
  // Main tabs click-through
  await clickMainTab(m, 'Safety')
  await clickMainTab(m, 'Editor')
  // Minimal interactions: switch Editor sub-panels
  await safeClick(m, 'button:has-text("Balances")')
  await safeClick(m, 'button:has-text("One‑off")')
  await safeClick(m, 'button:has-text("Recurring")')
  await clickMainTab(m, 'Settings')
  await clickMainTab(m, 'Planned')
  await safeClick(m, 'label:has-text("Active only") input')
  await clickMainTab(m, 'Weekly')
  screenshots.push(await snap(m, outDir, 'planner-after-clicks-mobile'))
  const tracePathM = path.join(outDir, 'trace-mobile.zip')
  try { await ctxM.tracing.stop({ path: tracePathM }) } catch {}
  try { await m.close() } catch {}
  try { await ctxM.close() } catch {}

  try { await browser.close() } catch {}

  return { outDir, baseUrl, screenshots, htmlSnippets }
}

async function dumpHTML(page: Page, outDir: string, filename: string){
  const html = await page.content()
  const file = path.join(outDir, filename)
  fs.writeFileSync(file, html)
  return file
}

// Allow running directly via tsx
if (typeof require !== 'undefined' && (require as any).main === module){
  runUISimulation().then(r=>{
    console.log(JSON.stringify(r, null, 2))
  }).catch(err=>{
    console.error(err)
    process.exit(1)
  })
}
