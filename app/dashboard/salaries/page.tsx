'use client'

// Maaşlar (yalnız admin): seçilen ayda kim ne alacak, ödendi mi. Ayın kaydı ilk "Öde"de kendiliğinden açılır.

import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, HandCoins, Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { todayIso } from '@/lib/period'
import { cents, moneyError } from '@/lib/money'
import { openMoney } from '@/components/MoneyDialog'
import { DebtDialog, StaffDialog, monthName, payableLeft, type Payable, type Staff } from '@/components/DebtDialogs'
import { MoneyTable } from '@/components/MoneyTable'
import { notify } from '@/components/Dialogs'
import { C, tx, Initials, Pill, fmtMoney } from '@/components/ui'

export default function SalariesPage() {
  const { lang, isAdmin, userRole } = useLang()
  const [staff, setStaff] = useState<Staff[]>([])
  const [salaries, setSalaries] = useState<Payable[]>([])
  const [payments, setPayments] = useState<{ payable_id: number | null; debt_amount: number | null }[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const now = todayIso().slice(0, 7)
  const [month, setMonth] = useState(now)
  const [staffForm, setStaffForm] = useState<Staff | null>(null)
  const [monthForm, setMonthForm] = useState<Payable | null>(null)

  const load = useCallback(async () => {
    const sb = createClient()
    const [{ data: st }, { data: p }, { data: e }] = await Promise.all([
      sb.from('staff_members').select('id, full_name, monthly_salary, salary_currency, active').order('id'),
      sb.from('payables').select('*').eq('kind', 'salary').order('period'),
      sb.from('expenses').select('payable_id, debt_amount').not('payable_id', 'is', null),
    ])
    setStaff((st ?? []) as Staff[]); setSalaries((p ?? []) as Payable[]); setPayments(e ?? [])
    setLoading(false)
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const step = (n: number) => { const [y, m] = month.split('-').map(Number); setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)) }

  async function pay(s: Staff, record?: Payable) {
    if (busy) return
    setBusy(true)
    let p = record
    if (!p) {
      const [y, m] = month.split('-').map(Number)
      const { data, error } = await createClient().from('payables').insert({
        kind: 'salary', staff_id: s.id, party: s.full_name, period: `${month}-01`, amount: s.monthly_salary, currency: s.salary_currency,
        due_date: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
      }).select('*').single()
      if (error || !data) { setBusy(false); notify(error ? moneyError(error.message, lang) : tx(lang, 'Kaydedilemedi.', 'Not saved.')); load(); return }
      p = data as Payable
    }
    setBusy(false)
    await openMoney({ dir: 'out', pick: 's', debts: [{ key: 's', label: s.full_name, sub: monthName(p.period!.slice(0, 7), lang), remaining: payableLeft(p, payments), currency: p.currency, payableId: p.id, salary: true }] })
    load()
  }

  if (userRole && !isAdmin) return <p className="p-6 text-sm" style={{ color: C.muted }}>{tx(lang, 'Bu sayfayı görme yetkiniz yok.', 'You do not have access to this page.')}</p>

  // Seçilen ay + önceki aylardan kalanlar, hepsi tek listede
  const rows = staff.flatMap(s => {
    const mine = salaries.filter(p => p.staff_id === s.id), p = mine.find(x => x.period?.startsWith(month))
    const row = (rec: Payable | undefined, old: boolean) => {
      const amount = Number(rec ? rec.amount : s.monthly_salary ?? 0)
      return { key: `${s.id}-${rec?.id ?? 'yeni'}`, s, p: rec, old, amount, cur: rec?.currency ?? s.salary_currency, left: rec ? payableLeft(rec, payments) : amount }
    }
    return [...(s.active || p ? [row(p, false)] : []), ...mine.filter(x => x.period!.slice(0, 7) < month && payableLeft(x, payments) > 0.004).map(x => row(x, true))]
  })

  const arrow = 'p-1.5 rounded-lg disabled:opacity-30'
  const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold'
  const payBtn = (onClick: () => void) => <button type="button" disabled={busy} onClick={onClick} className={`${btn} text-white disabled:opacity-50`} style={{ background: C.brand }}><HandCoins size={13} /> {tx(lang, 'Öde', 'Pay')}</button>

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-3" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold flex-1" style={{ color: C.text }}>{tx(lang, 'Maaşlar', 'Salaries')}</h2>
        <button type="button" onClick={() => step(-1)} aria-label={tx(lang, 'Önceki ay', 'Previous month')} className={arrow} style={{ background: C.bg }}><ChevronLeft size={15} color={C.text} /></button>
        <b className="text-sm min-w-[110px] text-center" style={{ color: C.text }}>{monthName(month, lang)}</b>
        <button type="button" onClick={() => step(1)} disabled={month >= now} aria-label={tx(lang, 'Sonraki ay', 'Next month')} className={arrow} style={{ background: C.bg }}><ChevronRight size={15} color={C.text} /></button>
      </div>

      {loading ? <p className="p-8 text-center text-sm" style={{ color: C.muted }}>{tx(lang, 'Yükleniyor...', 'Loading...')}</p> : (
        <MoneyTable rows={rows} rowKey={x => x.key} empty={tx(lang, 'Kayıt yok.', 'Nothing here.')} columns={[
          { key: 'who', label: tx(lang, 'Kişi', 'Person'), cell: x => (
            <div className="flex items-start gap-2.5">
              <Initials name={x.s.full_name} />
              <div><p className="font-semibold" style={{ color: C.text }}>{x.s.full_name}</p>{x.old && <p className="text-xs" style={{ color: C.amber }}>{monthName(x.p!.period!.slice(0, 7), lang)} {tx(lang, 'ayından kalan', 'still due')}</p>}</div>
            </div>
          ) },
          { key: 'salary', label: tx(lang, 'Aylık maaş', 'Monthly salary'), right: true, wide: true, cell: x => (
            <button type="button" onClick={() => (x.p ? setMonthForm(x.p) : setStaffForm(x.s))} className="inline-flex items-center gap-1.5 hover:underline" style={{ color: C.text }}>{x.amount ? fmtMoney(x.amount, x.cur) : '—'} <Pencil size={12} color="var(--muted2)" /></button>
          ) },
          { key: 'paid', label: tx(lang, 'Ödenen', 'Paid'), right: true, wide: true, cell: x => <span style={{ color: x.amount - x.left > 0.004 ? C.green : C.muted }}>{x.amount - x.left > 0.004 ? fmtMoney(cents(x.amount - x.left), x.cur) : '—'}</span> },
          { key: 'left', label: tx(lang, 'Kalan', 'Remaining'), right: true, cell: x => x.amount > 0 ? <b style={{ color: x.left > 0.004 ? '#e1a086' : C.green }}>{fmtMoney(x.left, x.cur)}</b> : '—' },
          { key: 'do', label: '', right: true, cell: x => x.amount <= 0
            ? <button type="button" onClick={() => setStaffForm(x.s)} className={`${btn} text-white`} style={{ background: C.brand }}><Pencil size={13} /> {tx(lang, 'Maaşını gir', 'Set salary')}</button>
            : x.left > 0.004 ? payBtn(() => pay(x.s, x.p)) : <Pill color={C.green}>{tx(lang, 'Ödendi', 'Paid')}</Pill> },
        ]} />
      )}
      <p className="px-1 text-xs" style={{ color: C.muted }}>{tx(lang, 'Bu sayfayı yalnızca adminler görür. Ödeme, Giderler ve Kasa’da isimsiz "Personel ödemesi" olarak yazılır.', 'Only admins see this page. The payment appears in Expenses and Cash without a name, as "Personel ödemesi".')}</p>

      {staffForm && <StaffDialog staff={staffForm} lang={lang} onClose={() => setStaffForm(null)} onSaved={() => { setStaffForm(null); load() }} />}
      {monthForm && <DebtDialog debt={monthForm} lang={lang} onClose={() => setMonthForm(null)} onSaved={() => { setMonthForm(null); load() }} />}
    </div>
  )
}
