// Tahsilatlar ve borçlar için ortak hesaplar

import { createClient } from '@/lib/supabase/client'

export type Side = 'employer' | 'candidate'

/** "40.000", "40.000,50", "40000.5" yazımlarının hepsini okur. */
export function parseAmount(v: string): number {
  const s = v.replace(/\s/g, '')
  if (!s) return 0
  const n = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s
  const x = Number(n)
  return Number.isFinite(x) ? x : 0
}
export const showAmount = (n: number, digits = 2) => n.toLocaleString('tr-TR', { maximumFractionDigits: digits, useGrouping: true })
export const cents = (n: number) => Math.round(n * 100) / 100

/** Taksitin ücret para birimindeki karşılığı. */
export const equivOf = (i: { amount: number; currency: string; fee_equiv: number | null }, feeCur: string) =>
  Number(i.fee_equiv ?? (i.currency === feeCur ? i.amount : 0))

/** Veritabanı işlevlerinin hata kodlarını okunur cümleye çevirir. */
export function moneyError(message: string, lang: string) {
  const en = lang === 'en'
  if (message.includes('over_balance')) return en ? 'The amount is more than the remaining balance.' : 'Tutar kalan borçtan fazla.'
  if (message.includes('no_balance')) return en ? 'There is no open balance left. Refresh the page.' : 'Açık borç kalmamış. Sayfayı yenileyin.'
  if (message.includes('waived')) return en ? 'The balance of this placement was waived.' : 'Bu yerleşmenin kalan tahsilatından vazgeçilmiş.'
  if (message.includes('Permission denied')) return en ? 'You do not have permission for this.' : 'Bunun için yetkiniz yok.'
  return message
}

/** Alınmış ödemeyi geri alır: tutar, ücretin para biriminde bekleyen taksit olur. */
export async function undoCollection(i: { id: number; amount: number; currency: string; fee_equiv: number | null }, feeCur: string) {
  const back = i.fee_equiv != null ? { amount: i.fee_equiv, currency: feeCur } : {}
  const { error } = await createClient().from('installments').update({ ...back, paid: false, paid_date: null, fx_rate: null }).eq('id', i.id)
  return error?.message ?? null
}

/** Bu komisyona bağlı ödeme kaydı var mı? Varsa "ödendi" işareti ancak ödeme silinerek kalkar. */
export async function hasCommissionPayment(matchId: number, side: Side) {
  const { count } = await createClient().from('expenses').select('id', { count: 'exact', head: true }).eq('match_id', matchId).eq('commission_side', side)
  return (count ?? 0) > 0
}

/** Müşterinin bu yerleşmeden kalan borcu (vazgeçilen ücrette 0). */
export const clientLeft = (m: { id: number; bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount?: number | null }, paid: { match_id: number; amount: number; currency: string; fee_equiv: number | null }[]) =>
  m.fee_waived_amount != null ? 0 : Math.max(0, cents(Number(m.bondlio_fee ?? 0) - paid.filter(i => i.match_id === m.id).reduce((s, i) => s + equivOf(i, m.fee_currency ?? 'USD'), 0)))

type AgentSides = {
  id: number; bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount?: number | null
  employer_agent_id: number | null; employer_agent_rate: number | null; employer_agent_paid: boolean | null
  candidate_agent_id: number | null; candidate_agent_rate: number | null; candidate_agent_paid: boolean | null
}
/** Hakediş, müşterinin ödediği para yerleşmenin aracı komisyonlarını (iki aracı varsa ikisini) karşılayınca doğar. */
export function commissionEarned(m: AgentSides, paid: Parameters<typeof clientLeft>[1]) {
  const fee = Number(m.bondlio_fee ?? 0), left = clientLeft(m, paid)
  const rates = (['employer', 'candidate'] as Side[]).reduce((s, side) => s + (m[`${side}_agent_id`] ? Number(m[`${side}_agent_rate`] ?? 0) : 0), 0)
  return left <= 0.05 || fee - left >= fee * rates / 100 - 0.05
}

/** Aracının komisyon satırları: her yerleşme 1 veya 2 satır doğurabilir (iki tarafta da olabilir). */
export const agentCommissions = <P extends AgentSides>(placements: P[], agentId: number, expenses: { match_id: number | null; commission_side: Side | null; debt_amount: number | null }[]) =>
  placements.flatMap(p => (['employer', 'candidate'] as Side[])
    .filter(side => p[`${side}_agent_id`] === agentId && (p.fee_waived_amount == null || p[`${side}_agent_paid`]))
    .map(side => {
      const rate = Number(p[`${side}_agent_rate`] ?? 0)
      const fee = Number(p.bondlio_fee ?? 0) + Number(p.fee_waived_amount ?? 0)
      const share = Math.round(fee * rate) / 100, paid = !!p[`${side}_agent_paid`]
      const part = expenses.filter(e => e.match_id === p.id && e.commission_side === side).reduce((s, e) => s + Number(e.debt_amount ?? 0), 0)
      return { p, side, rate, fee, cur: p.fee_currency ?? 'USD', share, paid, part: paid ? share : Math.min(part, share) }
    }))
