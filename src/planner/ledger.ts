import type { AccountsMap, OneOff, Planned } from './model'

export const cents = (amount: number) => Math.round(amount * 100)
export const euros = (amount: number) => amount / 100
// Older imports have no source. Never let a legacy ID override an explicit source.
export const isPosted = (t: OneOff) => t.source === 'bank' ||
  (t.source === undefined && /^bank(?:\d{2,4})?[-_:]/i.test(t.id))
export const accountsOf = (t: OneOff) => (t.type === 'transfer' ? [t.from, t.to] : [t.account]).filter(Boolean) as string[]

export type Actual = {
  id: string
  date: string
  amount: number
  account?: string
  category: string
  label?: string
  posted?: boolean
  matchedBankId?: string
}
export type Coverage = Record<string, { first: string; last: string }>

export function coverageOf(entries: OneOff[]): Coverage {
  const ranges: Coverage = Object.create(null)
  for (const t of entries.filter(isPosted)) {
    for (const key of accountsOf(t)) {
      const r = ranges[key] ??= { first: t.date, last: t.date }
      if (t.date < r.first) r.first = t.date
      if (t.date > r.last) r.last = t.date
    }
  }
  return ranges
}

// A bank import can start on a quiet day for one account. The first posting
// on either cash account is the earliest evidence we have for the import.
// Plans without imported history retain their manual back-calculation.
export function bankHistoryStart(ranges: Coverage, anchor: string): string | undefined {
  return [ranges.personal?.first, ranges.shared?.first]
    .filter(date => date && date < anchor).sort()[0]
}

// Imported accounts are authoritative through the opening anchor. A gap after
// the last posting is a carried balance, never a reason to insert an old bill.
export function covered(t: OneOff, ranges: Coverage, anchor: string) {
  return accountsOf(t).some(key => {
    const range = ranges[key]
    return range && t.date >= range.first && (t.date <= range.last || t.date < anchor)
  })
}

export function classify(t: OneOff): OneOff {
  if (!isPosted(t)) return t
  const label = t.label.toLowerCase()
  const bank = { ...t, source: 'bank' as const }
  if (t.type === 'transfer') return { ...bank, treatment: 'Internal transfer' }
  if (t.treatment) return bank
  if (/\b(degiro|de giro|flatex|brokerage|broker transfer)\b/.test(label))
    return { ...bank, treatment: 'Broker movement' }
  if (/\b(credit ?card|ics cards|international card services)\b/.test(label))
    return { ...bank, treatment: 'Card settlement' }
  if (t.type === 'income') {
    const treatment = /\b(refund|retour|terugbetaling|terugboeking|reversal)\b/.test(label) ? 'Refund'
      : /\b(salary|salaris|payroll)\b/.test(label) ? 'Payroll' : 'Unclassified credit'
    return { ...bank, treatment }
  }
  let category = t.budgetCategory
  if (!category && /\b(albert heijn|ah to go|ah \d{3,}|ah\.nl|lidl|jumbo|aldi|picnic|dirk van den broek|vomar|hoogvliet|ekoplaza)\b/.test(label))
    category = 'Groceries'
  if (!category && /\b(restaurant|thuisbezorgd|uber eats|mcdonald'?s?|starbucks|cinema|pathe|takeaway)\b/.test(label))
    category = 'Wants'
  if (!category && /\b(hypotheek\w*|mortgage|zorgverzeker\w*|kinderopvang|childcare|spotify|netflix)\b/.test(label))
    category = 'Fixed bills'
  const spendClass = t.spendClass ?? (category === 'Wants' ? 'wants'
    : category === 'Groceries' || category === 'Fixed bills' ? 'fixed' : undefined)
  return { ...bank, budgetCategory: category || 'Unclassified', spendClass }
}

// Stable import IDs, not date + amount: two legitimate card purchases or two
// identical invoices on one day must survive. Reject conflicting snapshots.
export function uniqueEntries(entries: OneOff[]) {
  const seen = new Map<string, OneOff>()
  for (const t of entries) {
    const previous = seen.get(t.id)
    if (!previous) {
      seen.set(t.id, t)
      continue
    }
    // OneOff fields are scalar. Compare both sets of fields regardless of wire order.
    const fields = new Set([...Object.keys(previous), ...Object.keys(t)] as (keyof OneOff)[])
    for (const field of fields) {
      if (previous[field] !== t[field]) throw new Error('Conflicting entry ID')
    }
  }
  return Array.from(seen.values())
}

export function ledger(entries: OneOff[], manual: Actual[], planned: Planned[], anchor: string) {
  // Validate IDs before partitioning so a status conflict cannot bypass detection.
  const unique = uniqueEntries(entries)
  const bank = unique.filter(isPosted).map(classify)
  const coverage = coverageOf(bank)
  const postedIds = new Set(bank.map(t => t.id))
  const actuals: Actual[] = []
  const transactions = [...bank]
  const superseded: OneOff[] = []
  for (const t of bank) {
    if (t.type !== 'expense' || t.treatment) continue
    actuals.push({ id: t.id, date: t.date, account: t.account, amount: t.amount,
      category: t.budgetCategory || 'Unclassified', label: t.label, posted: true })
  }
  for (const t of unique.filter(t => !isPosted(t))) {
    if (t.matchedBankId && postedIds.has(t.matchedBankId)) continue
    if (covered(t, coverage, anchor)) superseded.push(t)
    else transactions.push(t)
  }
  for (const a of manual) {
    if (a.matchedBankId && postedIds.has(a.matchedBankId)) continue
    const rule = planned.find(p => p.budgetCategory === a.category && p.account && (!a.account || a.account === p.account))
    const t: OneOff = {
      id: 'budgetactual-' + a.id, date: a.date, account: a.account || rule?.account || 'personal',
      type: 'expense', amount: a.amount, label: a.label || a.category, budgetCategory: a.category,
      source: 'manual', spendClass: rule?.spendClass,
    }
    if (covered(t, coverage, anchor)) superseded.push(t)
    else {
      actuals.push({ ...a, account: t.account })
      transactions.push(t)
    }
  }
  return { transactions, actuals, coverage, superseded }
}

export function signed(t: OneOff, account: string) {
  if (t.type === 'transfer') return cents(t.amount) * (Number(t.to === account) - Number(t.from === account))
  return t.account === account ? cents(t.amount) * (t.type === 'income' ? 1 : -1) : 0
}

export function rangeFlow(txs: OneOff[], closing: AccountsMap, ids: string[]) {
  const rows = ids.map(id => {
    let incoming = 0, outgoing = 0
    for (const t of txs) {
      const delta = signed(t, id)
      if (delta > 0) incoming += delta
      else outgoing -= delta
    }
    const net = incoming - outgoing
    return { id, in: euros(incoming), out: euros(outgoing), net: euros(net),
      opening: euros(cents(closing[id] || 0) - net), closing: closing[id] || 0 }
  })
  let incoming = 0, outgoing = 0
  for (const t of txs) {
    if (t.type === 'income') incoming += cents(t.amount)
    if (t.type === 'expense') outgoing += cents(t.amount)
  }
  return { rows: rows.sort((a,b) => Math.abs(b.net) - Math.abs(a.net)), in: euros(incoming), out: euros(outgoing) }
}

export function status(t: OneOff) {
  if (isPosted(t)) return 'Posted'
  if (t.source === 'manual') return 'Manual'
  return t.source === 'estimate' ? 'Estimated' : 'Scheduled'
}

// Use complete calendar months only. Replace the matching variable allowances
// when comparing scenarios. No extra debit is inserted into the ledger.
export function variableScenario(txs: OneOff[], coverage: Coverage, anchor: string, start: string, end: string) {
  const banks = Object.values(coverage)
  if (!banks.length || end < anchor) return
  const first = banks.map(r => r.first).sort().reverse()[0]
  const last = banks.map(r => r.last).sort()[0].slice(0,7) + '-01'
  let days = 0, sum = 0, months = 0
  for (let i = 1; i <= 3; i++) {
    const d = new Date(last)
    d.setUTCMonth(d.getUTCMonth() - i)
    const lower = d.toISOString().slice(0,10)
    if (lower < first) break
    d.setUTCMonth(d.getUTCMonth() + 1)
    const upper = d.toISOString().slice(0,10)
    months++
    days += (Date.parse(upper) - Date.parse(lower)) / 86400000
    for (const t of txs) {
      if (isPosted(t) && t.date >= lower && t.date < upper && t.type === 'expense' && !t.treatment &&
        (t.variableRetail || t.budgetCategory === 'Groceries' || t.budgetCategory === 'Wants')) sum += cents(t.amount)
    }
  }
  if (!days || !sum) return
  const horizon = 1 + (Date.parse(end) - Date.parse(start > anchor ? start : anchor)) / 86400000
  return { months, days, sum, estimate: Math.round(sum * horizon / days) }
}
