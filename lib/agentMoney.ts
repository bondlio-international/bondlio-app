// Aracı kartının para satırları: yönetici ve personel tablolardan okur;
// aracı yalnız kendi satırlarını veren iki veritabanı işlevinden (041_agent_own_page.sql).

import { createClient } from '@/lib/supabase/client'
import type { Side } from '@/lib/money'

export type AgentExpense = {
  id: number; amount: number; currency: string; expense_date: string | null; description: string | null; category: string | null
  match_id: number | null; commission_side: Side | null; debt_amount: number | null
}
export type ClientPayment = { match_id: number; amount: number; currency: string; fee_equiv: number | null }

export async function loadAgentMoney(agentId: number, matchIds: number[], own: boolean) {
  const sb = createClient()
  const [e, i] = await Promise.all(own
    ? [sb.rpc('my_agent_payments'), sb.rpc('my_client_payments')]
    : [
      sb.from('expenses').select('id, amount, currency, expense_date, description, category, match_id, commission_side, debt_amount').eq('agent_id', agentId).order('expense_date', { ascending: false }),
      matchIds.length ? sb.from('installments').select('match_id, amount, currency, fee_equiv').eq('paid', true).in('match_id', matchIds) : { data: [], error: null },
    ])
  return { expenses: (e.data ?? []) as AgentExpense[], clientPaid: (i.data ?? []) as ClientPayment[], error: e.error ?? i.error }
}
