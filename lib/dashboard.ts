// Anasayfanın verisi ve ortak hesapları

import { createClient } from '@/lib/supabase/client'
import { equivOf, type Side } from '@/lib/money'
import { REQ_DONE, REQ_LOST } from '@/components/ui'

type Named = { full_name: string | null } | null
export type Order = {
  id: number; employer_id: number | null; employers: Named; service: string | null; stage: string | null; desired_start: string | null
  created_at: string | null; is_active: boolean | null; alert_date: string | null; alert_time: string | null; request_candidates: { status: string }[]
}
export type Match = {
  id: number; employer_id: number | null; request_id: number | null; start_date: string | null; is_active: boolean | null; service_type: string | null
  replacement_requested: boolean | null; replacement_requested_on: string | null; employers: Named; candidates: Named
  bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount: number | null
  employer_agent_id: number | null; employer_agent_rate: number | null; employer_agent_paid: boolean | null
  candidate_agent_id: number | null; candidate_agent_rate: number | null; candidate_agent_paid: boolean | null
}
export type Inst = { match_id: number; account: string | null; amount: number; currency: string; fee_equiv: number | null; paid: boolean; due_date: string | null; paid_date: string | null }
export type Expense = { amount: number; currency: string | null; account: string | null; expense_date: string | null; match_id: number | null; commission_side: Side | null; debt_amount: number | null; payable_id: number | null }
type Transfer = { from_account: string | null; to_account: string | null; amount: number; currency: string }
type Cand = { id: number; origin_country: string | null; availability: string | null; blacklist: boolean | null; created_at: string | null; apply_date: string | null; source: string | null }
export type Base = {
  orders: Order[]; matches: Match[]; cands: Cand[]
  rcs: { status: string; created_at: string | null; updated_at: string | null }[]
  employers: { id: number; source: string | null; created_at: string | null }[]
  agents: { active: boolean | null }[]
  leads: { status: string | null; created_at: string; employer_id: number | null }[]
  apps: { status: string | null; created_at: string; candidate_id: number | null }[]
  placed: { candidate_id: number | null }[]
}
export type Money = { inst: Inst[]; exp: Expense[]; trs: Transfer[]; payables: { id: number; amount: number; currency: string }[] }

const PAGE = 1000
/** Tablonun tamamı: Supabase tek seferde en çok 1000 satır verir. */
async function all<T>(table: string, columns: string): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await createClient().from(table).select(columns).order('id').range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...(data as unknown as T[]))
    if (data.length < PAGE) return rows
  }
}

const MATCH = 'id, employer_id, candidate_id, request_id, start_date, is_active, service_type, replacement_requested, replacement_requested_on, bondlio_fee, fee_currency, fee_waived_amount, employer_agent_id, employer_agent_rate, employer_agent_paid, candidate_agent_id, candidate_agent_rate, candidate_agent_paid, employers(full_name), candidates(full_name)'

export async function loadBase(): Promise<Base> {
  const [orders, matches, rcs, cands, employers, agents, leads, apps] = await Promise.all([
    all<Order>('requests', 'id, employer_id, employers(full_name), service, stage, desired_start, created_at, is_active, alert_date, alert_time, request_candidates(status)'),
    all<Match & { candidate_id: number | null }>('matches', MATCH),
    all<Base['rcs'][number]>('request_candidates', 'status, created_at, updated_at'),
    all<Cand>('candidates', 'id, origin_country, availability, blacklist, created_at, apply_date, source'),
    all<Base['employers'][number]>('employers', 'id, source, created_at'),
    all<Base['agents'][number]>('agents', 'active'),
    all<Base['leads'][number]>('web_leads', 'status, created_at, employer_id'),
    all<Base['apps'][number]>('web_applications', 'status, created_at, candidate_id'),
  ])
  return { orders, matches, rcs, cands, employers, agents, leads, apps, placed: matches }
}

export async function loadMoney(): Promise<Money> {
  const [inst, exp, trs, payables] = await Promise.all([
    all<Inst>('installments', 'match_id, account, amount, currency, fee_equiv, paid, due_date, paid_date'),
    all<Expense>('expenses', 'amount, currency, account, expense_date, match_id, commission_side, debt_amount, payable_id'),
    all<Transfer>('account_transfers', 'from_account, to_account, amount, currency'),
    all<Money['payables'][number]>('payables', 'id, amount, currency'),
  ])
  return { inst, exp, trs, payables }
}

export type Outcome = 'won' | 'lost' | 'passive' | 'waiting'
/** Yerleşti = kazanıldı, vazgeçti / anlaşamadılar = kaybedildi, yerleşmeden pasife alındı = pasif. Gerisi bekliyor. */
export const outcomeOf = (o: Order): Outcome =>
  o.stage === REQ_DONE ? 'won' : REQ_LOST.includes(o.stage ?? '') ? 'lost' : o.is_active === false ? 'passive' : 'waiting'
/** Yerleşmeden kapanan talep: kaybedilen ya da pasife alınan */
export const isMissed = (o: Order) => ['lost', 'passive'].includes(outcomeOf(o))

export const noneSent = (o: Order) => !o.request_candidates.some(c => c.status !== 'Önerildi')

export type LostAt = 'unsent' | 'sent' | 'interview' | 'selected'
/** Yerleşmeden kapanan talep en son nereye kadar gelmişti? Talebin aşaması ile adayların durumundan ileride olanı sayılır. */
export function lostAt(o: Order): LostAt {
  const has = (...s: string[]) => s.includes(o.stage ?? '') || o.request_candidates.some(c => s.includes(c.status))
  if (has('Aday Seçildi', 'Seçildi')) return 'selected'
  if (has('Görüşme Yapıldı', 'Görüşme', 'Görüşme - Olumlu', 'Görüşme - Olumsuz')) return 'interview'
  return has('Adaylar Sunuldu') || !noneSent(o) ? 'sent' : 'unsent'
}

export const feeCur = (m: Match) => m.fee_currency || 'USD'
export const instEquiv = (i: Inst, m: Match) => equivOf(i, feeCur(m))
