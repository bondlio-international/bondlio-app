'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Landmark, Banknote, UserRound, HelpCircle, ArrowRightLeft, Plus, Trash2, X, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { fetchRates, convertTotals, type ExchangeRate } from '@/lib/rates'
import { askConfirm, notify } from '@/components/Dialogs'
import { C, tx, Tip, Card, Empty, fmtDate, fmtMoney } from '@/components/ui'

type Kind = 'bank' | 'cash' | 'personal' | 'none'
type Inst = { id: number; amount: number; currency: string; account: string | null; paid_date: string | null; due_date: string | null; match_id: number; matches: { employer_id: number | null; employers: { full_name: string } | null; candidates: { full_name: string } | null } | null }
type Exp = { id: number; amount: number | null; currency: string | null; account: string | null; expense_date: string | null; description: string | null; category: string | null }
type Tr = { id: number; transfer_date: string; from_account: string | null; to_account: string | null; amount: number; currency: string; note: string | null }

/** One line of the ledger (positive = into the account). */
type Move = {
  key: string; date: string | null; account: string; amount: number; currency: string
  kind: 'collection' | 'expense' | 'transferIn' | 'transferOut'
  title: string; sub?: string; href?: string; transferId?: number
}
type Bal = { in: number; out: number; tin: number; tout: number; balance: number }

const NONE = '__none__'
const PERIOD_KEY = 'bondlio_cash_period'
type Period = 'month' | 'lastMonth' | 'year' | 'all'

function rangeOf(period: Period): [string, string] | null {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth()
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (period === 'month') return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))]
  if (period === 'lastMonth') return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))]
  if (period === 'year') return [iso(new Date(y, 0, 1)), iso(new Date(y, 11, 31))]
  return null
}

const KIND_META: Record<Kind, { icon: typeof Landmark; tint: string; color: string; tr: string; en: string }> = {
  bank: { icon: Landmark, tint: '#e3eefc', color: '#2563EB', tr: 'Banka', en: 'Bank' },
  cash: { icon: Banknote, tint: '#dcf5e6', color: '#16A34A', tr: 'Nakit kasa', en: 'Cash box' },
  personal: { icon: UserRound, tint: '#efe9fb', color: '#7C3AED', tr: 'Kişisel hesap', en: 'Personal account' },
  none: { icon: HelpCircle, tint: '#f3f4f6', color: '#6B7280', tr: 'Hesap seçilmemiş', en: 'No account set' },
}

export default function CashPage() {
  const supabase = createClient()
  const { lookups, reload } = useLookups()
  const { lang, isAdmin, canSeeMoney, userRole } = useLang()
  const [inst, setInst] = useState<Inst[]>([])
  const [exp, setExp] = useState<Exp[]>([])
  const [trs, setTrs] = useState<Tr[]>([])
  const [rates, setRates] = useState<ExchangeRate[]>([])
  const [loading, setLoading] = useState(true)
  const [target, setTarget] = useState('TRY')
  const [accFilter, setAccFilter] = useState('')
  const [period, setPeriodState] = useState<Period>(() =>
    (typeof localStorage !== 'undefined' && (localStorage.getItem(PERIOD_KEY) as Period)) || 'all')
  const setPeriod = (p: Period) => { setPeriodState(p); localStorage.setItem(PERIOD_KEY, p) }
  const [form, setForm] = useState<null | { from: string; to: string; amount: string; currency: string; date: string; note: string }>(null)

  const load = useCallback(async () => {
    const [{ data: i }, { data: e }, { data: t }, r] = await Promise.all([
      supabase.from('installments').select('id, amount, currency, account, paid_date, due_date, match_id, matches(employer_id, employers(full_name), candidates(full_name))').eq('paid', true),
      supabase.from('expenses').select('id, amount, currency, account, expense_date, description, category'),
      supabase.from('account_transfers').select('*').order('transfer_date', { ascending: false }),
      fetchRates(),
    ])
    setInst((i ?? []) as unknown as Inst[])
    setExp((e ?? []) as Exp[])
    setTrs((t ?? []) as Tr[])
    setRates(r)
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const accLabel = (name: string) => {
    if (name === NONE) return tx(lang, 'Hesapsız kayıtlar', 'Records without account')
    const a = lookups.accounts.find(x => x.name === name)
    return (lang === 'en' && a?.name_en) || name
  }
  const kindOf = (name: string): Kind => {
    if (name === NONE) return 'none'
    const c = lookups.accounts.find(x => x.name === name)?.code
    return c === 'cash' || c === 'personal' || c === 'bank' ? c : 'bank'
  }

  /** All money movements, newest first. */
  const moves = useMemo<Move[]>(() => {
    const out: Move[] = []
    for (const i of inst) {
      const m = i.matches
      out.push({
        key: 'i' + i.id, date: i.paid_date ?? i.due_date, account: i.account || NONE, amount: Number(i.amount), currency: i.currency, kind: 'collection',
        title: m?.employers?.full_name ?? tx(lang, 'Tahsilat', 'Collection'),
        sub: [tx(lang, 'Taksit tahsilatı', 'Installment collected'), m?.candidates?.full_name].filter(Boolean).join(' · '),
        href: m?.employer_id ? `/dashboard/employers/${m.employer_id}` : undefined,
      })
    }
    for (const e of exp) {
      out.push({
        key: 'e' + e.id, date: e.expense_date, account: e.account || NONE, amount: -(Number(e.amount) || 0), currency: e.currency || 'TRY', kind: 'expense',
        title: e.description || e.category || tx(lang, 'Gider', 'Expense'), sub: e.category ?? undefined, href: '/dashboard/expenses',
      })
    }
    for (const t of trs) {
      const note = t.note || ''
      if (t.from_account) out.push({
        key: 'to' + t.id, date: t.transfer_date, account: t.from_account, amount: -Number(t.amount), currency: t.currency, kind: 'transferOut', transferId: t.id,
        title: t.to_account ? `→ ${accLabel(t.to_account)}` : tx(lang, 'Dışarıya çıkış', 'Out of the company'), sub: note,
      })
      if (t.to_account) out.push({
        key: 'ti' + t.id, date: t.transfer_date, account: t.to_account, amount: Number(t.amount), currency: t.currency, kind: 'transferIn', transferId: t.id,
        title: t.from_account ? `← ${accLabel(t.from_account)}` : tx(lang, 'Açılış bakiyesi / dışarıdan giriş', 'Opening balance / money in'), sub: note,
      })
    }
    return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst, exp, trs, lang, lookups])

  /** Balances per account per currency (always all time). */
  const balances = useMemo(() => {
    const map = new Map<string, Map<string, Bal>>()
    const get = (acc: string, cur: string) => {
      if (!map.has(acc)) map.set(acc, new Map())
      const m = map.get(acc)!
      if (!m.has(cur)) m.set(cur, { in: 0, out: 0, tin: 0, tout: 0, balance: 0 })
      return m.get(cur)!
    }
    for (const a of lookups.accounts) map.set(a.name, new Map())
    for (const mv of moves) {
      const b = get(mv.account, mv.currency)
      if (mv.kind === 'collection') b.in += mv.amount
      else if (mv.kind === 'expense') b.out -= mv.amount
      else if (mv.kind === 'transferIn') b.tin += mv.amount
      else b.tout -= mv.amount
      b.balance += mv.amount
    }
    return map
  }, [moves, lookups.accounts])

  const accountOrder = useMemo(() => {
    const rank: Record<Kind, number> = { bank: 0, cash: 1, personal: 2, none: 3 }
    const sortIdx = (n: string) => { const i = lookups.accounts.findIndex(a => a.name === n); return i < 0 ? 999 : i }
    return [...balances.keys()].sort((a, b) => rank[kindOf(a)] - rank[kindOf(b)] || sortIdx(a) - sortIdx(b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balances, lookups.accounts])

  /** Top summary: per kind, per currency. Personal split into "company owes" and "held by person". */
  const summary = useMemo(() => {
    const groups = { cash: new Map<string, number>(), bank: new Map<string, number>(), owed: new Map<string, number>(), held: new Map<string, number>() }
    const add = (m: Map<string, number>, c: string, v: number) => m.set(c, (m.get(c) ?? 0) + v)
    for (const [acc, byCur] of balances) {
      const k = kindOf(acc)
      for (const [cur, b] of byCur) {
        if (Math.abs(b.balance) < 0.005) continue
        if (k === 'cash') add(groups.cash, cur, b.balance)
        else if (k === 'bank') add(groups.bank, cur, b.balance)
        else if (k === 'personal') add(b.balance < 0 ? groups.owed : groups.held, cur, Math.abs(b.balance))
      }
    }
    return groups
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balances, lookups.accounts])

  const r = rangeOf(period)
  const inR = (d: string | null) => !r || (!!d && d.slice(0, 10) >= r[0] && d.slice(0, 10) <= r[1])
  const ledger = moves.filter(m => inR(m.date) && (!accFilter || m.account === accFilter))

  const setKind = async (name: string, code: Kind) => {
    const a = lookups.accounts.find(x => x.name === name)
    if (!a) return
    const { error } = await supabase.from('lookups').update({ code }).eq('id', a.id)
    if (error) return notify(error.message)
    reload()
  }

  const saveTransfer = async () => {
    if (!form) return
    const amount = Number(form.amount.replace(',', '.'))
    if (!amount || amount <= 0) return notify(tx(lang, 'Tutar girin.', 'Enter an amount.'))
    if (!form.from && !form.to) return notify(tx(lang, 'En az bir hesap seçin.', 'Choose at least one account.'))
    if (form.from && form.from === form.to) return notify(tx(lang, 'Aynı hesap seçilemez.', 'Choose two different accounts.'))
    const { error } = await supabase.from('account_transfers').insert({
      from_account: form.from || null, to_account: form.to || null, amount, currency: form.currency,
      transfer_date: form.date, note: form.note.trim() || null,
    })
    if (error) return notify(error.message)
    setForm(null)
    load()
  }
  const deleteTransfer = async (id: number) => {
    if (!await askConfirm(tx(lang, 'Bu transfer silinsin mi?', 'Delete this transfer?'))) return
    const { error } = await supabase.from('account_transfers').delete().eq('id', id)
    if (error) return notify(error.message)
    load()
  }
  const openForm = (from = '', to = '', currency = 'TRY', note = '', amount = '') =>
    setForm({ from, to, amount, currency, date: new Date().toISOString().slice(0, 10), note })

  if (!userRole) return <div className="p-6 text-sm" style={{ color: C.muted }}>…</div>
  if (!canSeeMoney) return <div className="p-6 text-sm" style={{ color: C.muted }}>{tx(lang, 'Bu sayfayı görme yetkiniz yok.', 'You do not have access to this page.')}</div>

  const currencies = lookups.currencies.length ? lookups.currencies.map(c => c.code) : ['TRY', 'USD', 'EUR']
  const periods: { key: Period; label: string }[] = [
    { key: 'month', label: tx(lang, 'Bu ay', 'This month') },
    { key: 'lastMonth', label: tx(lang, 'Geçen ay', 'Last month') },
    { key: 'year', label: tx(lang, 'Bu yıl', 'This year') },
    { key: 'all', label: tx(lang, 'Tümü', 'All time') },
  ]

  const box = { target, rates, lang }

  const inputCls = 'w-full rounded-lg px-3 py-2 text-sm outline-none'
  const inputStyle = { border: `1px solid ${C.border}`, color: C.text }
  const accountOptions = lookups.accounts.map(a => <option key={a.name} value={a.name}>{(lang === 'en' && a.name_en) || a.name}</option>)

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-7xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold flex-1" style={{ color: C.text }}>
          {tx(lang, 'Kasa & Hesaplar', 'Cash & Accounts')} <span className="font-normal" style={{ color: C.muted }}>({lookups.accounts.length})</span>
        </h1>
        <select value={target} onChange={e => setTarget(e.target.value)} className="rounded-lg px-2 py-1.5 text-xs bg-white" style={inputStyle}>
          {currencies.map(c => <option key={c} value={c}>≈ {c}</option>)}
        </select>
        <button onClick={() => openForm()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-white" style={{ background: C.brand }}>
          <ArrowRightLeft size={15} /> {tx(lang, 'Transfer / mahsup', 'Transfer / settle')}
        </button>
      </div>

      {loading ? <p className="text-sm" style={{ color: C.muted }}>…</p> : (<>
        {/* Özet */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <SummaryBox {...box} icon={Banknote} color="#16A34A" m={summary.cash} title={tx(lang, 'Kasada nakit', 'Cash on hand')} hint={tx(lang, 'Nakit kasa hesaplarının bakiyesi', 'Balance of cash-box accounts')} />
          <SummaryBox {...box} icon={Landmark} color="#2563EB" m={summary.bank} title={tx(lang, 'Bankada', 'In the bank')} hint={tx(lang, 'Banka hesaplarının bakiyesi', 'Balance of bank accounts')} />
          <SummaryBox {...box} icon={UserRound} color="#DC2626" m={summary.owed} title={tx(lang, 'Kişilere borcumuz', 'We owe people')} hint={tx(lang, 'Kişisel hesaptan ödenen şirket giderleri — geri ödenecek', 'Company costs paid from personal accounts — to be paid back')} />
          <SummaryBox {...box} icon={UserRound} color="#7C3AED" m={summary.held} title={tx(lang, 'Kişilerdeki şirket parası', 'Company money held by people')} hint={tx(lang, 'Kişisel hesaba giren şirket parası — şirkete dönecek', 'Company money received into personal accounts — to come back')} />
        </div>

        {/* Hesap kartları */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {accountOrder.map(acc => {
            const k = kindOf(acc)
            const meta = KIND_META[k]
            const Icon = meta.icon
            const rows = [...(balances.get(acc) ?? new Map()).entries()].filter(([, b]) => Math.abs(b.in) + Math.abs(b.out) + Math.abs(b.tin) + Math.abs(b.tout) > 0.004)
            if (acc === NONE && !rows.length) return null
            return (
              <Card key={acc} tint={meta.tint}
                icon={<Icon size={16} color={meta.color} />}
                title={<button onClick={() => setAccFilter(accFilter === acc ? '' : acc)} className="text-left hover:underline">{accLabel(acc)}</button>}
                action={acc !== NONE && isAdmin ? (
                  <select value={k} onChange={e => setKind(acc, e.target.value as Kind)} className="text-[11px] rounded-md px-1 py-0.5 bg-white/70" style={{ color: meta.color, border: 'none' }}>
                    {(['bank', 'cash', 'personal'] as Kind[]).map(x => <option key={x} value={x}>{tx(lang, KIND_META[x].tr, KIND_META[x].en)}</option>)}
                  </select>
                ) : <span className="text-[11px]" style={{ color: meta.color }}>{tx(lang, meta.tr, meta.en)}</span>}>
                {!rows.length ? <Empty>{tx(lang, 'Henüz hareket yok.', 'No movement yet.')}</Empty> : (
                  <div className="divide-y" style={{ borderColor: C.border }}>
                    {rows.map(([cur, b]) => {
                      const personalNote = k === 'personal' && Math.abs(b.balance) > 0.004
                        ? (b.balance < 0 ? tx(lang, 'Şirket bu kişiye borçlu', 'Company owes this person') : tx(lang, 'Kişide şirket parası', 'Company money with this person'))
                        : null
                      return (
                        <div key={cur} className="px-4 py-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-semibold" style={{ color: C.muted }}>{cur}</span>
                            <span className="text-lg font-bold" style={{ color: b.balance < 0 ? C.red : C.text }}>{fmtMoney(b.balance, cur)}</span>
                          </div>
                          {personalNote && (
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <span className="text-[11px] font-semibold" style={{ color: b.balance < 0 ? C.red : '#7C3AED' }}>{personalNote}</span>
                              {b.balance < 0 && (
                                <button onClick={() => openForm('', acc, cur, tx(lang, 'Geri ödeme', 'Reimbursement'), String(Math.abs(b.balance)))}
                                  className="text-[11px] font-semibold underline" style={{ color: C.brand }}>
                                  {tx(lang, 'Geri ödeme gir', 'Record payback')}
                                </button>
                              )}
                            </div>
                          )}
                          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 mt-2 text-[11px]" style={{ color: C.muted }}>
                            <span>{tx(lang, 'Tahsilat', 'Collected')}: <b style={{ color: C.green }}>{fmtMoney(b.in, '')}</b></span>
                            <span>{tx(lang, 'Gider', 'Spent')}: <b style={{ color: C.red }}>{fmtMoney(b.out, '')}</b></span>
                            <span>{tx(lang, 'Gelen transfer', 'Transfers in')}: <b>{fmtMoney(b.tin, '')}</b></span>
                            <span>{tx(lang, 'Giden transfer', 'Transfers out')}: <b>{fmtMoney(b.tout, '')}</b></span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </Card>
            )
          })}
        </div>
        <p className="text-[11px]" style={{ color: C.muted }}>
          {tx(lang,
            'Bakiye = tahsilat − gider + gelen transfer − giden transfer (tüm zamanlar). Kişisel hesapta eksi bakiye, şirketin o kişiye borcudur. Kasada önceden duran para varsa "Transfer / mahsup" ile hesap seçmeden açılış bakiyesi girin.',
            'Balance = collected − spent + transfers in − transfers out (all time). A negative personal balance is what the company owes that person. If an account held money before, add it once as an opening balance with "Transfer / settle".')}
        </p>

        {/* Hareketler */}
        <Card title={tx(lang, 'Hareketler', 'Movements') + ` (${ledger.length})`} icon={<ArrowRightLeft size={15} color={C.brand} />}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select value={accFilter} onChange={e => setAccFilter(e.target.value)} className="rounded-lg px-2 py-1 text-xs bg-white" style={inputStyle}>
                <option value="">{tx(lang, 'Tüm hesaplar', 'All accounts')}</option>
                {accountOrder.map(a => <option key={a} value={a}>{accLabel(a)}</option>)}
              </select>
              <div className="inline-flex rounded-lg p-0.5 bg-white" style={{ border: `1px solid ${C.border}` }}>
                {periods.map(p => (
                  <button key={p.key} onClick={() => setPeriod(p.key)} className="px-2 py-1 rounded-md text-[11px] font-semibold"
                    style={period === p.key ? { background: C.brand, color: '#fff' } : { color: '#6B7280' }}>{p.label}</button>
                ))}
              </div>
            </div>
          }>
          {!ledger.length ? <Empty>{tx(lang, 'Bu filtrede hareket yok.', 'No movements for this filter.')}</Empty> : (
            <div className="divide-y max-h-[640px] overflow-y-auto" style={{ borderColor: C.border }}>
              {ledger.map(m => {
                const plus = m.amount >= 0
                const Arrow = plus ? ArrowDownLeft : ArrowUpRight
                const label = { collection: tx(lang, 'Tahsilat', 'Collection'), expense: tx(lang, 'Gider', 'Expense'), transferIn: tx(lang, 'Transfer', 'Transfer'), transferOut: tx(lang, 'Transfer', 'Transfer') }[m.kind]
                const title = m.href ? <Link href={m.href} className="hover:underline">{m.title}</Link> : m.title
                return (
                  <div key={m.key} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={{ background: plus ? '#dcfce7' : '#fee2e2' }}>
                      <Arrow size={14} color={plus ? C.green : C.red} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: C.text }}>{title}</p>
                      <p className="text-[11px] truncate" style={{ color: C.muted }}>
                        {fmtDate(m.date)} · {label} · {accLabel(m.account)}{m.sub ? ` · ${m.sub}` : ''}
                      </p>
                    </div>
                    <span className="text-sm font-semibold whitespace-nowrap" style={{ color: plus ? C.green : C.red }}>
                      {plus ? '+' : '−'}{fmtMoney(Math.abs(m.amount), m.currency)}
                    </span>
                    {m.transferId && isAdmin ? (
                      <button onClick={() => deleteTransfer(m.transferId!)} title={tx(lang, 'Sil', 'Delete')} className="p-1 rounded hover:bg-red-50">
                        <Trash2 size={13} color={C.red} />
                      </button>
                    ) : <span className="w-[21px]" />}
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      </>)}

      {/* Transfer formu */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,.35)' }} onClick={() => setForm(null)}>
          <div className="bg-white rounded-2xl w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-semibold" style={{ color: C.text }}>{tx(lang, 'Transfer / mahsup ekle', 'Add transfer / settlement')}</p>
              <button onClick={() => setForm(null)}><X size={18} color={C.muted} /></button>
            </div>
            <p className="text-[11px]" style={{ color: C.muted }}>
              {tx(lang,
                'Örnek: Oğuz\'a geri ödeme → Nereden: Bondlio-Isbank, Nereye: OğuzYılmaz - Bireysel. Açılış bakiyesi → Nereden boş bırakın.',
                'Example: paying Oğuz back → From: Bondlio-Isbank, To: OğuzYılmaz - Personal. Opening balance → leave From empty.')}
            </p>
            <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Nereden', 'From')}
              <select value={form.from} onChange={e => setForm({ ...form, from: e.target.value })} className={inputCls + ' mt-1 bg-white'} style={inputStyle}>
                <option value="">{tx(lang, '— Açılış bakiyesi / dışarıdan', '— Opening balance / from outside')}</option>
                {accountOptions}
              </select>
            </label>
            <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Nereye', 'To')}
              <select value={form.to} onChange={e => setForm({ ...form, to: e.target.value })} className={inputCls + ' mt-1 bg-white'} style={inputStyle}>
                <option value="">{tx(lang, '— Dışarıya (şirketten çıkış)', '— Out of the company')}</option>
                {accountOptions}
              </select>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Tutar', 'Amount')}
                <input inputMode="decimal" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} className={inputCls + ' mt-1'} style={inputStyle} />
              </label>
              <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Para birimi', 'Currency')}
                <select value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })} className={inputCls + ' mt-1 bg-white'} style={inputStyle}>
                  {currencies.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Tarih', 'Date')}
              <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className={inputCls + ' mt-1'} style={inputStyle} />
            </label>
            <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Not', 'Note')}
              <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} className={inputCls + ' mt-1'} style={inputStyle} />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setForm(null)} className="px-3 py-2 rounded-xl text-sm" style={{ color: C.muted }}>{tx(lang, 'Vazgeç', 'Cancel')}</button>
              <button onClick={saveTransfer} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white" style={{ background: C.brand }}>
                <Plus size={15} /> {tx(lang, 'Kaydet', 'Save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SummaryBox({ title, hint, m, color, icon: Icon, target, rates, lang }: {
  title: string; hint: string; m: Map<string, number>; color: string; icon: typeof Landmark; target: string; rates: ExchangeRate[]; lang: string
}) {
  const lines = [...m.entries()].filter(([, v]) => Math.abs(v) > 0.004)
  const c = convertTotals(m, target, rates)
  return (
    <div className="bg-white rounded-2xl p-4" style={{ border: `1px solid ${C.border}` }}>
      <div className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: color + '1a' }}><Icon size={15} color={color} /></span>
        <Tip label={hint} wide><p className="text-xs font-semibold" style={{ color: C.text }}>{title}</p></Tip>
      </div>
      {lines.length ? lines.map(([cur, v]) => (
        <p key={cur} className="text-lg font-bold leading-tight" style={{ color: v < 0 ? C.red : color }}>{fmtMoney(v, cur)}</p>
      )) : <p className="text-lg font-bold" style={{ color: C.faint }}>0</p>}
      {lines.length > 1 && <p className="text-[11px] mt-1" style={{ color: C.muted }}>≈ {fmtMoney(c.total, target)}{c.missing.length ? ` (${tx(lang, 'kur yok', 'no rate')}: ${c.missing.join(', ')})` : ''}</p>}
    </div>
  )
}
