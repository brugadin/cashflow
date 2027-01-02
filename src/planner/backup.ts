import { ensureSettings, isIsoDate, sanitizePlanned } from './model'
import { isPosted, uniqueEntries } from './ledger'

const invalid = () => { throw new Error('Invalid plan') }
function validAmount(n: unknown) {
  return typeof n === 'number' && Number.isFinite(n) && Number.isSafeInteger(Math.round(n * 100))
}

// Validate the complete payload before invoking any persistence setter. A v2
// export omits the view, opening date, manual actuals and preferences. Leaving
// those keys undefined preserves the user's existing values on older restores.
export function readBackup(json: string) {
  const b = JSON.parse(json.replace(/^\uFEFF/, ''))
  if(!b?.settings)invalid()
  validateCashBackup(b)
  const extended=b.version==='tacp.v3'
  return {
    accounts: b.accounts, planned: sanitizePlanned(b.planned), oneOffs: uniqueEntries(b.oneOffs),
    goals: b.goals, settings: ensureSettings(b.settings),
    extra: extended ? { balancesStart: b.balancesStart, dateRange: b.dateRange,
      budgetActuals: b.budgetActuals, uiPrefs: b.uiPrefs } : undefined
  }
}
// Validation of exact stored cash rows does not read or require settings.
export function validateCashBackup(b:any){
  if (!b || !['tacp.v2', 'tacp.v3'].includes(b.version) || !b.accounts || Array.isArray(b.accounts)
    || typeof b.accounts !== 'object' || !Object.keys(b.accounts).length || !Object.values(b.accounts).every(validAmount)
    || !Array.isArray(b.planned) || !Array.isArray(b.oneOffs) || !Array.isArray(b.goals)) invalid()

  for (const t of [...b.oneOffs, ...b.planned]) {
    const has = (id: string) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(b.accounts, id)
    if (!t || !t.id || typeof t.label !== 'string' || !validAmount(t.amount) || t.amount < 0 ||
      !['expense', 'income', 'transfer'].includes(t.type) ||
      (t.type === 'transfer' ? !has(t.from) || !has(t.to) || t.from === t.to : !has(t.account))) invalid()
  }
  for (const t of b.oneOffs) if (!isIsoDate(t.date)) invalid()
  const bankIds = new Set(b.oneOffs.filter(isPosted).map((t:any)=>t.id))
  const matched = new Set()
  function checkLink(t:any) {
    if (t.matchedBankId === undefined) return
    if (!bankIds.has(t.matchedBankId) || matched.has(t.matchedBankId)) invalid()
    matched.add(t.matchedBankId)
  }
  for (const t of b.oneOffs) checkLink(t)
  for (const p of b.planned) {
    if (p.overrides !== undefined) {
      if (!Array.isArray(p.overrides)) invalid()
      const seen = new Set()
      for (const o of p.overrides) {
        if (!o || !isIsoDate(o.original) || seen.has(o.original) || !isIsoDate(o.date) || !validAmount(o.amount) || o.amount<=0) invalid()
        checkLink(o)
        seen.add(o.original)
      }
    }
    if (!isIsoDate(p.start) || (p.recurrence?.until && !isIsoDate(p.recurrence.until)) ||
      !['none','weekly','monthly_fixed','monthly_eom','monthly_lbd'].includes(p.recurrence?.kind)) invalid()
  }
  if (new Set(b.planned.map((p: any) => p.id)).size !== b.planned.length) invalid()
  const extended = b.version === 'tacp.v3'
  if (extended) {
    if (!isIsoDate(b.balancesStart) || !isIsoDate(b.dateRange?.start) || !isIsoDate(b.dateRange?.end)
      || b.dateRange.start > b.dateRange.end || !Array.isArray(b.budgetActuals)
      || !b.uiPrefs?.showCats || !b.uiPrefs?.showScens) invalid()
    for (const a of b.budgetActuals) checkLink(a)
    for (const a of b.budgetActuals) if (!a.id || !a.category || !isIsoDate(a.date) || !validAmount(a.amount) || a.amount < 0) invalid()
  }
  uniqueEntries(b.oneOffs)
}
