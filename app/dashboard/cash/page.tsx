'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { DateInput } from '@/components/DateInput'
import Link from 'next/link'
import { Landmark, Banknote, UserRound, HelpCircle, ArrowRightLeft, Plus, Trash2, X, ArrowDownLeft, ArrowUpRight, ListOrdered, Coins, Info, Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useLang } from '@/lib/LangContext'
import { useRates } from '@/lib/useRates'
import { askConfirm, notify } from '@/components/Dialogs'
import { CashCount } from '@/components/CashCount'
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
  bank: { icon: Landmark, tint: 'rgba(227,238,252,0.13)', color: '#92b1f5', tr: 'Banka', en: 'Bank' },
  cash: { icon: Banknote, tint: 'rgba(220,245,230,0.13)', color: '#8bd1a5', tr: 'Nakit kasa', en: 'Cash box' },
  personal: { icon: UserRound, tint: 'rgba(239,233,251,0.13)', color: '#be9df6', tr: 'Kişisel hesap', en: 'Personal account' },
  none: { icon: HelpCircle, tint: 'rgba(243,244,246,0.13)', color: 'var(--muted2)', tr: 'Hesap seçilmemiş', en: 'No account set' },
}

export default function CashPage() {
  const supabase = createClient()
  const { lookups, reload: reloadLookups } = useLookups()
  const { lang, isAdmin, canSeeMoney, userRole } = useLang()
  const [inst, setInst] = useState<Inst[]>([])
  const [exp, setExp] = useState<Exp[]>([])
  const [trs, setTrs] = useState<Tr[]>([])
  const { sumIn } = useRates()   // TCMB kuru, yoksa Admin → Kurlar
  const [loading, setLoading] = useState(true)
  const [target, setTarget] = useState('TRY')
  const [accFilter, setAccFilter] = useState('')
  const [view, setView] = useState<'moves' | 'count' | 'info'>('moves')   // seçili hesabın sekmesi
  const [period, setPeriodState] = useState<Period>(() =>
    (typeof localStorage !== 'undefined' && (localStorage.getItem(PERIOD_KEY) as Period)) || 'all')
  const setPeriod = (p: Period) => { setPeriodState(p); localStorage.setItem(PERIOD_KEY, p) }
  const [form, setForm] = useState<null | { from: string; to: string; amount: string; currency: string; date: string; note: string }>(null)

  const load = useCallback(async () => {
    const [{ data: i }, { data: e }, { data: t }] = await Promise.all([
      supabase.from('installments').select('id, amount, currency, account, paid_date, due_date, match_id, matches(employer_id, employers(full_name), candidates(full_name))').eq('paid', true),
      supabase.from('expenses').select('id, amount, currency, account, expense_date, description, category'),
      supabase.from('account_transfers').select('*').order('transfer_date', { ascending: false }),
    ])
    setInst((i ?? []) as unknown as Inst[])
    setExp((e ?? []) as Exp[])
    setTrs((t ?? []) as Tr[])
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

  const box = { target, sumIn, lang }

  const inputCls = 'w-full rounded-lg px-3 py-2 text-sm outline-none'
  const inputStyle = { border: `1px solid ${C.border}`, color: C.text }
  const accountOptions = lookups.accounts.map(a => <option key={a.name} value={a.name}>{(lang === 'en' && a.name_en) || a.name}</option>)

  const sel = accFilter || accountOrder[0] || ''
  const selMoves = moves.filter(m => m.account === sel && inR(m.date))
  const ins = selMoves.filter(m => m.amount > 0)
  const outs = selMoves.filter(m => m.amount < 0)
  const currencyRank = (code: string) => code === 'USD' ? 0 : code === 'TRY' ? 1 : 2
  const totals = (list: Move[]) => {
    const t = new Map<string, number>()
    for (const m of list) t.set(m.currency, (t.get(m.currency) ?? 0) + Math.abs(m.amount))
    return [...t.entries()].sort(([a], [b]) => currencyRank(a) - currencyRank(b) || a.localeCompare(b))
  }
  const selBal = [...(balances.get(sel) ?? new Map<string, Bal>()).entries()].filter(([, x]) => Math.abs(x.balance) > 0.004)
  const owedRows = kindOf(sel) === 'personal' ? selBal.filter(([, x]) => x.balance < 0) : []
  const rowProps = { lang, isAdmin, onDelete: deleteTransfer }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold w-full sm:w-auto sm:flex-1" style={{ color: C.text }}>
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
          <SummaryBox {...box} icon={Banknote} color="#8bd1a5" m={summary.cash} title={tx(lang, 'Kasada nakit', 'Cash on hand')} hint={tx(lang, 'Nakit kasaların bakiyesi', 'Balance of the cash boxes')} />
          <SummaryBox {...box} icon={Landmark} color="#92b1f5" m={summary.bank} title={tx(lang, 'Bankada', 'In the bank')} hint={tx(lang, 'Banka hesaplarının bakiyesi', 'Balance of bank accounts')} />
          <SummaryBox {...box} icon={UserRound} color="#ee9393" m={summary.owed} title={tx(lang, 'Kişilere borcumuz', 'We owe people')} hint={tx(lang, 'Kişilerin kendi cebinden ödediği şirket giderleri — geri ödenecek', 'Company costs people paid themselves — to be paid back')} />
          <SummaryBox {...box} icon={UserRound} color="#be9df6" m={summary.held} title={tx(lang, 'Kişilerdeki şirket parası', 'Company money held by people')} hint={tx(lang, 'Kişisel hesaba giren şirket parası — şirkete dönecek', 'Company money received into personal accounts — to come back')} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-4 items-start">
          {/* Sol: hesap listesi */}
          <Card title={tx(lang, 'Hesaplar', 'Accounts')} icon={<Landmark size={15} color={C.brand} />}>
            <div className="p-2 space-y-1">
              {accountOrder.map(acc => {
                const meta = KIND_META[kindOf(acc)]
                const Icon = meta.icon
                const bals = [...(balances.get(acc) ?? new Map<string, Bal>()).entries()].filter(([, x]) => Math.abs(x.balance) > 0.004)
                if (acc === NONE && !bals.length) return null
                const active = acc === sel
                return (
                  <button key={acc} onClick={() => { setAccFilter(acc); if (view === 'count' && kindOf(acc) !== 'cash') setView('moves') }}
                    className="w-full flex items-start gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors"
                    style={active ? { background: meta.tint, outline: `2px solid color-mix(in srgb, ${meta.color} 20%, transparent)` } : undefined}>
                    <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: meta.tint }}><Icon size={15} color={meta.color} /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate" style={{ color: C.text }}>{accLabel(acc)}</span>
                      {bals.length ? bals.map(([cur, x]) => (
                        <span key={cur} className="block text-xs font-semibold" style={{ color: x.balance < 0 ? C.red : C.green }}>{kindOf(acc) === 'personal' && x.balance < 0 ? `${tx(lang, 'Borcumuz', 'We owe')} ${fmtMoney(-x.balance, cur)}` : fmtMoney(x.balance, cur)}</span>
                      )) : <span className="block text-xs" style={{ color: C.muted }}>0</span>}
                    </span>
                  </button>
                )
              })}
            </div>
          </Card>

          {/* Sağ: seçili hesabın girenleri ve çıkanları */}
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-bold flex-1" style={{ color: C.text }}>{accLabel(sel)}</p>
              {view === 'moves' && <div className="inline-flex rounded-lg p-0.5 bg-white" style={{ border: `1px solid ${C.border}` }}>
                {periods.map(p => (
                  <button key={p.key} onClick={() => setPeriod(p.key)} className="px-2.5 py-1 rounded-md text-xs font-semibold"
                    style={period === p.key ? { background: C.brand, color: '#fff' } : { color: 'var(--muted2)' }}>{p.label}</button>
                ))}
              </div>}
            </div>

            {sel !== NONE && (
              <div className="flex flex-wrap gap-1 bg-white rounded-2xl p-1.5" style={{ border: `1px solid ${C.border}` }}>
                {([
                  ['moves', tx(lang, 'Hareketler', 'Movements'), ListOrdered],
                  ['count', tx(lang, 'Kasa sayımı', 'Cash count'), Coins],
                  ['info', tx(lang, 'Hesap bilgileri', 'Details'), Info],
                ] as const).filter(([k]) => k !== 'count' || kindOf(sel) === 'cash').map(([k, label, Icon]) => (
                  <button key={k} type="button" onClick={() => setView(k)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium"
                    style={view === k ? { background: C.brand, color: '#fff' } : { color: 'var(--muted2)' }}>
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>
            )}

            {sel !== NONE && view === 'count' && kindOf(sel) === 'cash' ? (
              <CashCount key={sel} account={sel} accountLabel={accLabel(sel)} lang={lang} isAdmin={isAdmin}
                systemBalance={cur => balances.get(sel)?.get(cur)?.balance ?? 0} />
            ) : sel !== NONE && view === 'info' ? (
              <AccountInfo key={sel} name={sel} kind={kindOf(sel)} accountId={lookups.accounts.find(a => a.name === sel)?.id ?? null}
                nameEn={lookups.accounts.find(a => a.name === sel)?.name_en ?? null}
                onSaved={async newName => { await reloadLookups(); if (newName !== sel) { setAccFilter(newName); load() } }}
                bals={[...(balances.get(sel) ?? new Map<string, Bal>()).entries()]} moves={moves.filter(m => m.account === sel)} lang={lang} isAdmin={isAdmin} />
            ) : (<>

            {owedRows.map(([cur, x]) => (
              <div key={cur} className="flex flex-wrap items-center gap-2 rounded-xl px-4 py-2.5 text-sm" style={{ background: 'rgba(254,226,226,0.13)', color: '#cc8d8d' }}>
                <span className="flex-1">{tx(lang, 'Bu kişi şirket için kendi cebinden ödedi. Şirketin ona borcu:', 'This person paid company costs themselves. The company owes them:')} <b>{fmtMoney(Math.abs(x.balance), cur)}</b></span>
                <button onClick={() => openForm('', sel, cur, tx(lang, 'Geri ödeme', 'Reimbursement'), String(Math.abs(x.balance)))}
                  className="px-3 py-1 rounded-lg text-xs font-semibold text-white" style={{ background: C.brand }}>
                  {tx(lang, 'Geri ödeme gir', 'Record payback')}
                </button>
              </div>
            ))}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {([
                { list: ins, plus: true, title: tx(lang, 'Bu hesaba giren', 'Money in'), empty: tx(lang, 'Bu dönemde giriş yok.', 'Nothing came in this period.') },
                { list: outs, plus: false, title: tx(lang, 'Bu hesaptan çıkan / harcanan', 'Money out / spent'), empty: tx(lang, 'Bu dönemde çıkış yok.', 'Nothing went out this period.') },
              ]).map(col => (
                <Card key={String(col.plus)} tint={col.plus ? 'rgba(236,253,243,0.13)' : 'rgba(254,242,242,0.13)'}
                  icon={col.plus ? <ArrowDownLeft size={15} color={C.green} /> : <ArrowUpRight size={15} color={C.red} />}
                  title={`${col.title} (${col.list.length})`}
                  action={<span className="text-sm font-bold text-right" style={{ color: col.plus ? C.green : C.red }}>
                    {totals(col.list).map(([cur, v]) => <span key={cur} className="block">{fmtMoney(v, cur)}</span>)}
                  </span>}>
                  {!col.list.length ? <Empty>{col.empty}</Empty> : (
                    <div className="divide-y divide-[var(--line)] max-h-[560px] overflow-y-auto" style={{ borderColor: C.border }}>
                      {col.list.map(m => <MoveRow key={m.key} m={m} {...rowProps} />)}
                    </div>
                  )}
                </Card>
              ))}
            </div>
            </>)}
          </div>
        </div>
        <p className="text-[11px]" style={{ color: C.muted }}>
          {tx(lang,
            'Bakiye = giren − çıkan (tüm zamanlar). Bir kasada önceden duran para varsa "Transfer / mahsup" ile "Nereden" boş bırakarak açılış bakiyesi girin.',
            'Balance = money in − money out (all time). If an account already held money, add it once as an opening balance with "Transfer / settle", leaving "From" empty.')}
        </p>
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
            <div>
              <label htmlFor="cash-transfer-date" className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Tarih', 'Date')}</label>
              <DateInput id="cash-transfer-date" value={form.date} onValueChange={value => setForm({ ...form, date: value })} className={inputCls + ' mt-1'} style={inputStyle} />
            </div>
            <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Notlar', 'Notes')}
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

function SummaryBox({ title, hint, m, color, icon: Icon, target, sumIn, lang }: {
  title: string; hint: string; m: Map<string, number>; color: string; icon: typeof Landmark; target: string
  sumIn: ReturnType<typeof useRates>['sumIn']; lang: string
}) {
  const lines = [...m.entries()].filter(([, v]) => Math.abs(v) > 0.004)
  const c = sumIn(m, target)
  return (
    <div className="bg-white rounded-2xl p-4" style={{ border: `1px solid ${C.border}` }}>
      <div className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: `color-mix(in srgb, ${color} 10%, transparent)` }}><Icon size={15} color={color} /></span>
        <Tip label={hint} wide><p className="text-xs font-semibold" style={{ color: C.text }}>{title}</p></Tip>
      </div>
      {lines.length ? lines.map(([cur, v]) => (
        <p key={cur} className="text-lg font-bold leading-tight" style={{ color: v < 0 ? C.red : color }}>{fmtMoney(v, cur)}</p>
      )) : <p className="text-lg font-bold" style={{ color: C.faint }}>0</p>}
      {lines.length > 1 && <p className="text-[11px] mt-1" style={{ color: C.muted }}>≈ {fmtMoney(c.total, target)}{c.missing.length ? ` (${tx(lang, 'kur yok', 'no rate')}: ${c.missing.join(', ')})` : ''}</p>}
    </div>
  )
}

function MoveRow({ m, lang, isAdmin, onDelete }: { m: Move; lang: string; isAdmin: boolean; onDelete: (id: number) => void }) {
  const plus = m.amount >= 0
  const label = { collection: tx(lang, 'Tahsilat', 'Collection'), expense: tx(lang, 'Gider', 'Expense'), transferIn: tx(lang, 'Transfer', 'Transfer'), transferOut: tx(lang, 'Transfer', 'Transfer') }[m.kind]
  const title = m.href ? <Link href={m.href} className="hover:underline">{m.title}</Link> : m.title
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate" style={{ color: C.text }}>{title}</p>
        <p className="text-[11px] truncate" style={{ color: C.muted }}>{fmtDate(m.date)} · {label}{m.sub ? ` · ${m.sub}` : ''}</p>
      </div>
      <span className="text-sm font-semibold whitespace-nowrap" style={{ color: plus ? C.green : C.red }}>
        {plus ? '+' : '−'}{fmtMoney(Math.abs(m.amount), m.currency)}
      </span>
      {m.transferId && isAdmin && (
        <button onClick={() => onDelete(m.transferId!)} title={tx(lang, 'Sil', 'Delete')} className="p-1 rounded hover:bg-red-50">
          <Trash2 size={13} color={C.red} />
        </button>
      )}
    </div>
  )
}

/** Hesap bilgileri: türü, adları, hareket özeti; admin hesabı düzenleyebilir. Sağda para birimine göre giren / çıkan / bakiye. */
function AccountInfo({ name, kind, accountId, nameEn, bals, moves, lang, isAdmin, onSaved }: {
  name: string; kind: Kind; accountId: number | null; nameEn: string | null; bals: [string, Bal][]; moves: Move[]; lang: string; isAdmin: boolean
  onSaved: (newName: string) => void
}) {
  const supabase = createClient()
  const meta = KIND_META[kind]
  const Icon = meta.icon
  const dated = moves.map(m => m.date).filter(Boolean).sort() as string[]
  const [edit, setEdit] = useState<null | { name: string; name_en: string; code: string }>(null)
  const [saving, setSaving] = useState(false)

  async function save() {
    if (!edit || accountId == null) return
    const newName = edit.name.trim()
    if (!newName) return notify(tx(lang, 'Hesap adı boş olamaz.', 'Account name is required.'))
    setSaving(true)
    if (newName !== name) {
      const r = await supabase.rpc('rename_account', { p_id: accountId, p_new: newName })
      if (r.error) { setSaving(false); return notify(r.error.message) }
    }
    const u = await supabase.from('lookups').update({ name_en: edit.name_en.trim() || null, code: edit.code }).eq('id', accountId)
    setSaving(false)
    if (u.error) return notify(u.error.message)
    setEdit(null)
    onSaved(newName)
  }

  const tile = (label: string, value: string) => (
    <div className="rounded-xl px-3 py-2.5" style={{ background: C.bg }}>
      <p className="text-[11px]" style={{ color: C.muted }}>{label}</p>
      <p className="text-sm font-bold" style={{ color: C.text }}>{value}</p>
    </div>
  )
  const inputSt = { border: `1px solid ${C.border}`, color: C.text }
  const lbl = 'block text-[11px] font-medium mb-1'

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
      <div className="bg-white rounded-2xl p-4" style={{ border: `1px solid ${C.border}` }}>
        {!edit ? (
          <>
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: meta.tint }}><Icon size={20} color={meta.color} /></span>
              <div className="flex-1 min-w-0">
                <p className="text-base font-bold truncate" style={{ color: C.text }}>{name}</p>
                {nameEn && nameEn !== name && <p className="text-xs truncate" style={{ color: C.muted }}>{nameEn}</p>}
                <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: meta.tint, color: meta.color }}>{tx(lang, meta.tr, meta.en)}</span>
              </div>
              {isAdmin && accountId != null && (
                <button type="button" onClick={() => setEdit({ name, name_en: nameEn ?? '', code: kind === 'none' ? 'bank' : kind })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold hover:bg-orange-50" style={{ color: C.brand, border: `1px solid ${C.border}` }}>
                  <Pencil size={12} /> {tx(lang, 'Düzenle', 'Edit')}
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4">
              {tile(tx(lang, 'Hareket', 'Movements'), String(moves.length))}
              {tile(tx(lang, 'İlk hareket', 'First'), fmtDate(dated[0]) || '—')}
              {tile(tx(lang, 'Son hareket', 'Last'), fmtDate(dated[dated.length - 1]) || '—')}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-bold" style={{ color: C.text }}>{tx(lang, 'Hesabı düzenle', 'Edit account')}</p>
            <div>
              <label className={lbl} style={{ color: C.muted }}>{tx(lang, 'Hesap adı', 'Account name')}</label>
              <input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={inputSt} />
              {edit.name.trim() !== name && (
                <p className="text-[11px] mt-1" style={{ color: C.amber }}>{tx(lang, 'Ad, bu hesabın geçtiği tüm tahsilat, gider, transfer ve sayımlarda da değişir.', 'The name also changes on every collection, expense, transfer and count of this account.')}</p>
              )}
            </div>
            <div>
              <label className={lbl} style={{ color: C.muted }}>{tx(lang, 'İngilizce adı', 'English name')}</label>
              <input value={edit.name_en} onChange={e => setEdit({ ...edit, name_en: e.target.value })} className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={inputSt} />
            </div>
            <div>
              <label className={lbl} style={{ color: C.muted }}>{tx(lang, 'Türü', 'Type')}</label>
              <div className="flex flex-wrap gap-1.5">
                {(['bank', 'cash', 'personal'] as const).map(k => (
                  <button key={k} type="button" onClick={() => setEdit({ ...edit, code: k })} className="px-3 py-1.5 rounded-full text-xs font-semibold"
                    style={edit.code === k ? { background: KIND_META[k].color, color: '#fff' } : { background: KIND_META[k].tint, color: KIND_META[k].color }}>
                    {tx(lang, KIND_META[k].tr, KIND_META[k].en)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEdit(null)} className="px-3 py-1.5 rounded-xl text-sm" style={{ color: C.muted }}>{tx(lang, 'Vazgeç', 'Cancel')}</button>
              <button type="button" onClick={save} disabled={saving} className="px-4 py-1.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50" style={{ background: C.brand }}>
                {saving ? '…' : tx(lang, 'Kaydet', 'Save')}
              </button>
            </div>
          </div>
        )}
      </div>
      <Card title={tx(lang, 'Para birimine göre (tüm zamanlar)', 'By currency (all time)')} icon={<Banknote size={15} color={C.green} />}>
        {!bals.length ? <Empty>{tx(lang, 'Henüz hareket yok.', 'No movements yet.')}</Empty> : (
          <table className="w-full text-sm">
            <thead><tr className="text-xs" style={{ background: 'rgba(250,247,242,0.13)', color: C.muted }}>
              <th className="text-left px-3 py-1.5 font-semibold">{tx(lang, 'Para b.', 'Cur.')}</th>
              <th className="text-right px-3 py-1.5 font-semibold">{tx(lang, 'Giren', 'In')}</th>
              <th className="text-right px-3 py-1.5 font-semibold">{tx(lang, 'Çıkan', 'Out')}</th>
              <th className="text-right px-3 py-1.5 font-semibold">{tx(lang, 'Bakiye', 'Balance')}</th>
            </tr></thead>
            <tbody>
              {bals.map(([cur, b]) => (
                <tr key={cur} style={{ borderTop: `1px solid ${C.border}` }}>
                  <td className="px-3 py-1.5 font-semibold" style={{ color: C.text }}>{cur}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap" style={{ color: C.green }}>{fmtMoney(b.in + b.tin, cur)}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap" style={{ color: C.red }}>{fmtMoney(b.out + b.tout, cur)}</td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap font-bold" style={{ color: b.balance < 0 ? C.red : C.text }}>{fmtMoney(b.balance, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
