'use client'

// Tahsilatlar: kimden ne alacağız + gelen ödemeler. Müşteriye basınca kartı açılır; tahsilat, plan ve geri alma oradadır.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Pencil, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { cents, commissionEarned, equivOf } from '@/lib/money'
import { gcalSyncSoon } from '@/lib/gcal-client'
import { openMoney } from '@/components/MoneyDialog'
import { PlanDialog } from '@/components/PlanDialog'
import { PaymentEditDialog } from '@/components/PaymentEditDialog'
import { MoneyStrip, MoneyTable, sumParts, useTotals } from '@/components/MoneyTable'
import { C, tx, Initials, daysUntil, fmtDate, fmtMoney } from '@/components/ui'

type M = {
  id: number; employer_id: number | null; start_date: string | null; bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount: number | null
  employer_agent_id: number | null; employer_agent_rate: number | null; employer_agent_paid: boolean | null
  candidate_agent_id: number | null; candidate_agent_rate: number | null; candidate_agent_paid: boolean | null
  employers: { full_name: string } | null; candidates: { full_name: string } | null
}
type I = { id: number; match_id: number; amount: number; currency: string; fee_equiv: number | null; due_date: string | null; paid: boolean; paid_date: string | null; account: string | null; note: string | null }

export default function CollectionsPage() {
  const router = useRouter()
  const { lang, canSeeMoney, userRole } = useLang()
  const totals = useTotals(lang)
  const [matches, setMatches] = useState<M[]>([])
  const [inst, setInst] = useState<I[]>([])
  const [agents, setAgents] = useState<Map<number, string>>(new Map())
  const [planId, setPlanId] = useState<number | null>(null)
  const [editing, setEditing] = useState<I | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const sb = createClient()
    const [{ data: m }, { data: i }, { data: a }] = await Promise.all([
      sb.from('matches').select('id, employer_id, start_date, bondlio_fee, fee_currency, fee_waived_amount, employer_agent_id, employer_agent_rate, employer_agent_paid, candidate_agent_id, candidate_agent_rate, candidate_agent_paid, employers(full_name), candidates(full_name)'),
      sb.from('installments').select('id, match_id, amount, currency, fee_equiv, due_date, paid, paid_date, account, note'),
      sb.from('agents').select('id, full_name'),
    ])
    setMatches((m ?? []) as unknown as M[]); setInst((i ?? []) as I[]); setAgents(new Map((a ?? []).map(x => [x.id, x.full_name]))); setLoading(false)
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const byMatch = new Map(matches.map(m => [m.id, m]))
  const thisMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }).slice(0, 7)
  const all = matches.filter(m => m.bondlio_fee).map(m => {
    const cur = m.fee_currency ?? 'USD', mine = inst.filter(i => i.match_id === m.id), open = mine.filter(i => !i.paid)
    const paid = mine.filter(i => i.paid).reduce((s, i) => s + equivOf(i, cur), 0)
    const sum = (rows: I[]) => cents(rows.reduce((s, i) => s + equivOf(i, cur), 0))
    return {
      m, cur, fee: Number(m.bondlio_fee), paid, left: m.fee_waived_amount != null ? 0 : Math.max(0, cents(Number(m.bondlio_fee) - paid)),
      next: open.map(i => i.due_date).filter((d): d is string => !!d).sort()[0] ?? null,
      late: sum(open.filter(i => (daysUntil(i.due_date) ?? 0) < 0)), month: sum(open.filter(i => i.due_date?.startsWith(thisMonth))),
    }
  })
  type Row = (typeof all)[number]
  const worth = (v: number, c: string) => totals.total([[c, v]]).total
  const debtors = all.filter(b => b.left > 0.004).sort((a, b) => (a.next ?? '9').localeCompare(b.next ?? '9') || worth(b.left, b.cur) - worth(a.left, a.cur))
  const plan = debtors.find(b => b.m.id === planId)
  const received = inst.filter(i => i.paid).sort((a, b) => (b.paid_date ?? '').localeCompare(a.paid_date ?? '') || b.id - a.id)
  const parts = (get: (b: Row) => number) => sumParts(all.map(b => [b.cur, get(b)]))
  const name = (m?: M) => m?.employers?.full_name ?? '—'
  const card = (m?: M) => `/dashboard/employers/${m?.employer_id}#odeme`

  async function collect() {
    const r = await openMoney({ dir: 'in', debts: debtors.map(b => ({ key: String(b.m.id), label: name(b.m), sub: b.m.candidates?.full_name, remaining: b.left, currency: b.cur, matchId: b.m.id })) })
    if (r) { load(); gcalSyncSoon() }
  }

  // Yerleşmenin aracıları (işveren tarafı ve / veya aday tarafı)
  const agentsOf = (m?: M) => (!m ? [] : (['employer', 'candidate'] as const).flatMap(side => {
    const id = m[`${side}_agent_id`]
    if (!id) return []
    const fee = Number(m.bondlio_fee ?? 0) + Number(m.fee_waived_amount ?? 0)
    return [{ side, id, name: agents.get(id) ?? `#${id}`, share: cents(fee * Number(m[`${side}_agent_rate`] ?? 0) / 100), paid: !!m[`${side}_agent_paid`] }]
  }))
  const agentNames = (m?: M) => [...new Set(agentsOf(m).map(a => a.name))].join(', ')
  const agentCell = (m?: M) => {
    const list = agentsOf(m)
    if (!m || !list.length) return <span style={{ color: C.muted }}>—</span>
    const earned = commissionEarned(m, inst.filter(i => i.paid))
    return <div className="space-y-1">{list.map(a => (
      <div key={a.side}>
        <Link href={`/dashboard/agents/${a.id}#odeme`} onClick={e => e.stopPropagation()} className="hover:underline" style={{ color: '#b694ec' }}>{a.name}</Link>
        {a.share > 0 && (a.paid || m.fee_waived_amount == null) && <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Komisyon', 'Commission')} {fmtMoney(a.share, m.fee_currency ?? 'USD')} · <span style={{ color: a.paid ? C.green : earned ? '#e1a086' : C.muted }}>{a.paid ? tx(lang, 'ödendi', 'paid') : earned ? tx(lang, 'ödenecek', 'to pay')  : tx(lang, 'müşteri ödeyince', 'once client pays')}</span></p>}
      </div>
    ))}</div>
  }

  const who = (m?: M) => (
    <div className="flex items-start gap-2.5">
      <Initials name={name(m)} />
      <div className="min-w-0">
        {m?.employer_id ? <Link href={card(m)} onClick={e => e.stopPropagation()} className="font-semibold" style={{ color: C.text }}>{name(m)}</Link> : <p className="font-semibold">—</p>}
        <p className="text-xs" style={{ color: C.muted }}>{m?.candidates?.full_name ?? '—'}</p>
        {agentNames(m) && <p className="md:hidden text-xs" style={{ color: '#b694ec' }}>{tx(lang, 'Aracı', 'Agent')}: {agentNames(m)}</p>}
      </div>
    </div>
  )
  const due = (b: Row) => {
    const d = daysUntil(b.next)
    const text = d == null ? <span style={{ color: C.amber }}>{tx(lang, 'Vade gir', 'Set due date')}</span> : <span style={{ color: d < 0 ? C.red : C.text }}>{fmtDate(b.next)}{d < 0 ? ` · ${tx(lang, `${-d} gün gecikti`, `${-d} days late`)}` : d === 0 ? ` · ${tx(lang, 'bugün', 'today')}` : ''}</span>
    return <button type="button" onClick={e => { e.stopPropagation(); setPlanId(b.m.id) }} title={tx(lang, 'Vadeyi düzenle', 'Edit due date')} className="inline-flex items-center gap-1.5 py-1 hover:underline">{text} <Pencil size={12} color="var(--muted2)" /></button>
  }

  if (userRole && !canSeeMoney) return <p className="p-6 text-sm" style={{ color: C.muted }}>{tx(lang, 'Bu sayfayı görme yetkiniz yok.', 'You do not have access to this page.')}</p>

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
        <div className="flex-1 min-w-[200px]">
          <h2 className="text-lg font-bold" style={{ color: C.text }}>{tx(lang, 'Tahsilatlar', 'Payments')}</h2>
          <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Kalemle vadeyi veya ödemeyi düzenleyin. Müşteriye tıklayınca kartı açılır.', 'Use the pencil to edit a due date or payment. Click a customer to open their card.')}</p>
        </div>
        {totals.select}
        <button type="button" onClick={collect} disabled={!debtors.length} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50" style={{ background: C.brand }}><Plus size={15} /> {tx(lang, 'Tahsilat Ekle', 'Add payment')}</button>
      </div>

      {loading ? <p className="p-8 text-center text-sm" style={{ color: C.muted }}>{tx(lang, 'Yükleniyor...', 'Loading...')}</p> : (
        <>
          <MoneyStrip totals={totals} items={[
            { label: tx(lang, 'Toplam ücret', 'Total fees'), parts: parts(b => b.fee), color: C.text },
            { label: tx(lang, 'Tahsil edilen', 'Collected'), parts: parts(b => b.paid), color: C.green },
            { label: tx(lang, 'Kalan', 'To collect'), parts: parts(b => b.left), color: '#e1a086' },
            { label: tx(lang, 'Bu ay vadeli', 'Due this month'), parts: parts(b => b.month), color: C.amber },
            { label: tx(lang, 'Gecikmiş', 'Overdue'), parts: parts(b => b.late), color: C.red },
          ]} />
          <MoneyTable title={tx(lang, 'Borçlu müşteriler', 'Customers who owe us')} rows={debtors} rowKey={b => b.m.id} onRow={b => router.push(card(b.m))} empty={tx(lang, 'Borçlu müşteri yok.', 'No customer owes us.')} columns={[
            { key: 'who', label: tx(lang, 'Müşteri', 'Customer'), sort: b => name(b.m), cell: b => who(b.m) },
            { key: 'agent', label: tx(lang, 'Aracı', 'Agent'), wide: true, sort: b => agentNames(b.m), cell: b => agentCell(b.m) },
            { key: 'next', label: tx(lang, 'Vade', 'Due date'), wide: true, sort: b => b.next, cell: due },
            { key: 'fee', label: tx(lang, 'Ücret', 'Fee'), right: true, wide: true, sort: b => worth(b.fee, b.cur), cell: b => fmtMoney(b.fee, b.cur) },
            { key: 'paid', label: tx(lang, 'Ödenen', 'Paid'), right: true, wide: true, sort: b => worth(b.paid, b.cur), cell: b => <span style={{ color: b.paid ? C.green : C.muted }}>{b.paid ? fmtMoney(cents(b.paid), b.cur) : '—'}</span> },
            { key: 'left', label: tx(lang, 'Kalan', 'Remaining'), right: true, sort: b => worth(b.left, b.cur), cell: b => <><b style={{ color: '#e1a086' }}>{fmtMoney(b.left, b.cur)}</b><div className="md:hidden text-xs">{due(b)}</div></> },
          ]} />
          <MoneyTable title={tx(lang, 'Gelen ödemeler', 'Payments received')} rows={received} rowKey={i => i.id} onRow={i => router.push(card(byMatch.get(i.match_id)))} empty={tx(lang, 'Henüz ödeme yok.', 'No payments yet.')} columns={[
            { key: 'who', label: tx(lang, 'Müşteri', 'Customer'), sort: i => name(byMatch.get(i.match_id)), cell: i => who(byMatch.get(i.match_id)) },
            { key: 'agent', label: tx(lang, 'Aracı', 'Agent'), wide: true, sort: i => agentNames(byMatch.get(i.match_id)), cell: i => agentCell(byMatch.get(i.match_id)) },
            { key: 'date', label: tx(lang, 'Ödeme tarihi', 'Paid on'), wide: true, sort: i => i.paid_date, cell: i => fmtDate(i.paid_date) || '—' },
            { key: 'account', label: tx(lang, 'Hesap', 'Account'), wide: true, sort: i => i.account, cell: i => <span className="text-xs">{i.account ?? '—'}</span> },
            { key: 'note', label: tx(lang, 'Notlar', 'Notes'), wide: true, cell: i => <span className="text-xs" style={{ color: C.muted }}>{i.note}</span> },
            { key: 'amount', label: tx(lang, 'Tutar', 'Amount'), right: true, sort: i => worth(Number(i.amount), i.currency), cell: i => {
              const cur = byMatch.get(i.match_id)?.fee_currency ?? 'USD'
              return <div className="flex items-center justify-end gap-2"><div className="whitespace-nowrap"><b style={{ color: C.green }}>{fmtMoney(i.amount, i.currency)}</b>
                {i.currency !== cur && i.fee_equiv != null && <p className="text-xs" style={{ color: C.muted }}>= {fmtMoney(i.fee_equiv, cur)}</p>}
                <p className="md:hidden text-xs" style={{ color: C.muted }}>{fmtDate(i.paid_date)}</p></div>
                {byMatch.get(i.match_id)?.fee_waived_amount == null
                  ? <button type="button" onClick={e => { e.stopPropagation(); setEditing(i) }} title={tx(lang, 'Ödemeyi düzenle', 'Edit payment')} aria-label={tx(lang, 'Ödemeyi düzenle', 'Edit payment')} className="p-1"><Pencil size={13} color="var(--muted2)" /></button>
                  : <span className="w-[21px]" />}
              </div>
            } },
          ]} />
        </>
      )}
      {plan && <PlanDialog matchId={plan.m.id} title={[name(plan.m), plan.m.candidates?.full_name].filter(Boolean).join(' → ')} remaining={plan.left} currency={plan.cur} startDate={plan.m.start_date} lang={lang}
        current={inst.filter(i => i.match_id === plan.m.id && !i.paid).sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9')).map(i => ({ due: i.due_date, amount: equivOf(i, plan.cur) }))}
        onClose={() => setPlanId(null)} onSaved={() => { setPlanId(null); load(); gcalSyncSoon() }} />}
      {editing && <PaymentEditDialog payment={editing} title={[name(byMatch.get(editing.match_id)), byMatch.get(editing.match_id)?.candidates?.full_name].filter(Boolean).join(' → ')} feeCur={byMatch.get(editing.match_id)?.fee_currency ?? 'USD'} lang={lang}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}
