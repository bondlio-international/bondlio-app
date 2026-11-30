import { createClient } from '@/lib/supabase/client'

export type ExchangeRate = { id: number; from_currency: string; to_currency: string; rate: number; updated_at: string }

export async function fetchRates(): Promise<ExchangeRate[]> {
  const { data } = await createClient().from('exchange_rates').select('*').order('from_currency').order('to_currency')
  return (data ?? []) as ExchangeRate[]
}

/** Rate to convert 1 unit of `from` into `to` (direct pair, else inverse pair, else via a common third currency). */
export function findRate(rates: ExchangeRate[], from: string, to: string): number | null {
  if (from === to) return 1
  const direct = rates.find(r => r.from_currency === from && r.to_currency === to)
  if (direct) return Number(direct.rate)
  const inverse = rates.find(r => r.from_currency === to && r.to_currency === from)
  if (inverse && Number(inverse.rate)) return 1 / Number(inverse.rate)
  // bir ara para birimi üzerinden (ör. TRY → USD → EUR)
  const codes = new Set(rates.flatMap(r => [r.from_currency, r.to_currency]))
  for (const mid of codes) {
    if (mid === from || mid === to) continue
    const a = findDirect(rates, from, mid), b = findDirect(rates, mid, to)
    if (a && b) return a * b
  }
  return null
}

function findDirect(rates: ExchangeRate[], from: string, to: string): number | null {
  const d = rates.find(r => r.from_currency === from && r.to_currency === to)
  if (d) return Number(d.rate)
  const i = rates.find(r => r.from_currency === to && r.to_currency === from)
  return i && Number(i.rate) ? 1 / Number(i.rate) : null
}

/** Sum a per-currency map into one target currency. Returns the total and the currencies without a rate. */
export function convertTotals(byCur: Map<string, number> | [string, number][], target: string, rates: ExchangeRate[]) {
  let total = 0
  const missing: string[] = []
  for (const [cur, v] of byCur instanceof Map ? byCur.entries() : byCur) {
    if (!v) continue
    const r = findRate(rates, cur, target)
    if (r == null) missing.push(cur)
    else total += v * r
  }
  return { total, missing }
}
