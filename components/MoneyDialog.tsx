'use client'

// Para penceresi: müşteriden tahsilat (in) ve borç ödeme (out) aynı düzeni kullanır.
// "Aynı para birimi" ya da "Farklı döviz": farklı dövizde seçilen günün TCMB kuru gelir, elle değiştirilebilir.
// Kayıt veritabanında tek işlemde yapılır (record_collection / pay_debt).

import { useEffect, useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Banknote, Coins, Landmark } from 'lucide-react'
import { Section } from '@/components/FormParts'
import { createClient } from '@/lib/supabase/client'
import { useLookups } from '@/lib/useLookups'
import { useRates, type Bulletin } from '@/lib/useRates'
import { todayIso } from '@/lib/period'
import { cents, moneyError, parseAmount, showAmount, type Side } from '@/lib/money'
import { DateInput } from '@/components/DateInput'
import { SearchSelect } from '@/components/SearchSelect'
import { Modal, Field, fieldCls, fieldSt } from '@/components/Modal'
import { notify } from '@/components/Dialogs'
import { C, tx, fmtDate, fmtMoney } from '@/components/ui'

export type Debt = {
  key: string; label: string; sub?: string; remaining: number; currency: string
  matchId?: number; side?: Side; payableId?: number; salary?: boolean
}
type Request = {
  dir: 'in' | 'out'; debts: Debt[]; pick?: string
  /** Yazılı gelecek tutar (ör. tek taksit); yoksa kalanın tamamı */
  amount?: number
  /** Önce kapanacak taksit */
  first?: number
  close?: boolean
}
type Result = { left: number } | null
type Req = Request & { resolve: (r: Result) => void }
let push: ((r: Req) => void) | null = null

/** Pencereyi açar. Kaydedilirse ödemeden sonra kalan borcu, vazgeçilirse null döner. */
export function openMoney(r: Request): Promise<Result> {
  return new Promise(resolve => { if (push) push({ ...r, resolve }); else resolve(null) })
}

/** Aracı komisyonu ödemesi: kalan komisyonu veritabanından alıp pencereyi açar. */
export async function payCommission(r: { matchId: number; side: Side; agentName: string; currency: string; about?: string; lang: string }): Promise<Result> {
  const { data, error } = await createClient().rpc('commission_left', { p_match: r.matchId, p_side: r.side })
  if (error) { await notify(moneyError(error.message, r.lang)); return null }
  const left = Number(data ?? 0)
  if (left <= 0) { await notify(moneyError('no_balance', r.lang)); return null }
  return openMoney({ dir: 'out', debts: [{ key: 'c', label: r.agentName, sub: r.about, remaining: left, currency: r.currency, matchId: r.matchId, side: r.side }], pick: 'c' })
}

/** Dashboard düzeninde bir kez yerleştirilir. */
export function MoneyDialogHost({ lang }: { lang: string }) {
  const [req, setReq] = useState<Req | null>(null)
  useEffect(() => { push = setReq; return () => { push = null } }, [])
  if (!req) return null
  return <MoneyDialog req={req} lang={lang} onDone={r => { req.resolve(r); setReq(null) }} />
}

/** Seçilen günün kuru: 1 birim kaç TRY. TCMB'de yoksa Admin → Kurlar'daki yedek kur. */
function useDayRates(date: string, enabled: boolean) {
  const { tryRate } = useRates()
  const [got, setGot] = useState<{ asked: string; bulletin: Bulletin | null }>({ asked: '', bulletin: null })
  useEffect(() => {
    if (!enabled || !date) return
    let alive = true
    const ask = () => fetch(`/api/tcmb?date=${date}`).then(r => (r.ok ? r.json() : null)).catch(() => null)
    ask().then(b => b ?? ask()).then(b => { if (alive) setGot({ asked: date, bulletin: b?.rates ? b : null }) })
    return () => { alive = false }
  }, [date, enabled])
  const ready = got.asked === date
  const day = ready ? got.bulletin : null
  const inTry = (cur: string) => (cur === 'TRY' ? 1 : !ready ? null : day?.rates.find(r => r.currency === cur)?.rate ?? tryRate(cur))
  return { inTry, ready, day: day?.date ?? null }
}

function MoneyDialog({ req, lang, onDone }: { req: Req; lang: string; onDone: (r: Result) => void }) {
  const { lookups } = useLookups()
  const income = req.dir === 'in'
  const [key, setKey] = useState(req.pick ?? (req.debts.length === 1 ? req.debts[0].key : ''))
  const debt = req.debts.find(d => d.key === key)
  const [foreign, setForeign] = useState(false)
  const [amount, setAmount] = useState(() => (debt ? showAmount(req.amount ?? debt.remaining) : ''))
  const [paidCur, setPaidCur] = useState('')
  const [paid, setPaid] = useState('')
  const [rateText, setRateText] = useState<string | null>(null)   // null: o günün kuru
  const [date, setDate] = useState(todayIso())
  const [account, setAccount] = useState('')
  const [category, setCategory] = useState('Genel Giderler')
  const [note, setNote] = useState('')
  const [close, setClose] = useState(!!req.close)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const cur = debt?.currency ?? 'USD'
  const codes = lookups.currencies.map(c => c.code).filter(c => c && c !== cur)
  const pCur = paidCur && paidCur !== cur ? paidCur : cur === 'TRY' ? 'USD' : 'TRY'
  const { inTry, ready, day } = useDayRates(date, foreign && !!debt)

  // Kur her zaman okunduğu gibi yazılır: değerli para solda (1 USD = 50,10 TRY)
  const dTry = inTry(cur), pTry = inTry(pCur)
  const debtFirst = dTry != null && pTry != null ? dTry >= pTry : cur !== 'TRY'
  const dayQuote = dTry && pTry ? (debtFirst ? dTry / pTry : pTry / dTry) : null
  const quote = rateText != null ? parseAmount(rateText) : dayQuote
  const toDebt = (v: number) => (quote ? cents(debtFirst ? v / quote : v * quote) : 0)
  const toPaid = (v: number) => (quote ? cents(debtFirst ? v * quote : v / quote) : 0)

  const left = debt?.remaining ?? 0
  const received = foreign ? parseAmount(paid) : parseAmount(amount)
  const worth = foreign ? toDebt(received) : received
  const applied = close ? left : Math.min(worth, left)
  const after = cents(left - applied)
  const over = cents(worth - left)
  const tooMuch = !close && over > 0.05

  const pickDebt = (k: string) => {
    setKey(k)
    const d = req.debts.find(x => x.key === k)
    if (d) setAmount(showAmount(d.remaining))
    setPaid(''); setRateText(null)
  }

  async function save() {
    if (saving) return
    setError('')
    if (!debt) return setError(income ? tx(lang, 'Müşteriyi seçin.', 'Choose the customer.') : tx(lang, 'Borcu seçin.', 'Choose the debt.'))
    if (received <= 0) return setError(tx(lang, 'Tutarı yazın.', 'Enter the amount.'))
    if (foreign && !quote) return setError(tx(lang, 'Kuru yazın.', 'Enter the rate.'))
    if (!account) return setError(tx(lang, 'Hesabı seçin.', 'Choose the account.'))
    if (!date) return setError(tx(lang, 'Tarihi girin.', 'Enter the date.'))
    if (tooMuch) return setError(tx(lang, 'Tutar borçtan fazla. Doğruysa "Borcu tam kapat"ı işaretleyin.', 'The amount is more than the debt. If correct, tick "Close the debt in full".'))
    setSaving(true)
    const common = {
      p_date: date, p_account: account, p_currency: foreign ? pCur : cur, p_amount: received,
      p_credit: foreign ? worth : null, p_rate: foreign ? Math.round((quote ?? 0) * 10000) / 10000 : null, p_close: close, p_note: note.trim() || null,
    }
    const sb = createClient()
    const { data, error } = income
      ? await sb.rpc('record_collection', { ...common, p_match: debt.matchId, p_first: req.first ?? null })
      : await sb.rpc('pay_debt', { ...common, p_payable: debt.payableId ?? null, p_match: debt.payableId ? null : debt.matchId, p_side: debt.payableId ? null : debt.side, p_category: debt.payableId && !debt.salary ? category : null })
    setSaving(false)
    if (error) return setError(moneyError(error.message, lang))
    onDone({ left: Number(data ?? 0) })
  }

  const accounts = useMemo(() => lookups.accounts.map(a => <option key={a.id} value={a.name}>{(lang === 'en' && a.name_en) || a.name}</option>), [lookups.accounts, lang])
  const modes = [
    { on: false, icon: Banknote, label: income ? tx(lang, 'Aynı para birimi ile tahsilat', 'Same currency') : tx(lang, 'Aynı para birimi ile ödeme', 'Same currency') },
    { on: true, icon: Coins, label: income ? tx(lang, 'Farklı döviz ile tahsilat', 'Different currency') : tx(lang, 'Farklı döviz ile ödeme', 'Different currency') },
  ]

  return (
    <Modal wide lang={lang} saving={saving} onClose={() => onDone(null)} onSave={save}
      icon={income ? <ArrowDownLeft size={17} color={C.green} /> : <ArrowUpRight size={17} color="#e1a086" />}
      title={income ? tx(lang, 'Tahsilat Ekle', 'Add payment received') : tx(lang, 'Ödeme Yap', 'Make a payment')}>
      {req.pick ? debt && (
        <p className="text-sm" style={{ color: C.text }}><b>{debt.label}</b>{debt.sub && <span style={{ color: C.muted }}> · {debt.sub}</span>}</p>
      ) : (
        <Field label={income ? tx(lang, 'Müşteri', 'Customer') : tx(lang, 'Kime', 'To')}>
          <SearchSelect value={key} onChange={e => pickDebt(e.target.value)} className={fieldCls} style={fieldSt}>
            <option value="">{tx(lang, 'Seçin (yazıp arayın)', 'Choose (type to search)')}</option>
            {req.debts.map(d => <option key={d.key} value={d.key}>{[d.label, d.sub, `${tx(lang, 'kalan', 'due')} ${fmtMoney(d.remaining, d.currency)}`].filter(Boolean).join(' · ')}</option>)}
          </SearchSelect>
        </Field>
      )}

      <div role="group" aria-label={tx(lang, 'Ödeme şekli', 'Payment type')} className="grid grid-cols-2 gap-2">
        {modes.map(({ on, icon: Icon, label }) => (
          <button key={String(on)} type="button" aria-pressed={foreign === on} onClick={() => { setForeign(on); setError('') }}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-sm font-semibold"
            style={foreign === on ? { border: `1px solid ${C.brand}`, background: 'rgba(240,140,95,0.16)', color: C.text } : { border: `1px solid ${C.border}`, color: C.muted }}>
            <Icon size={16} className="shrink-0" color={foreign === on ? C.brand : undefined} /> {label}
          </button>
        ))}
      </div>

      <Section tint="var(--brand)" icon={<Banknote size={15} strokeWidth={1.5} color="var(--brand)" />} title={income ? tx(lang, 'Gelen para', 'Money received') : tx(lang, 'Ödenen para', 'Money paid')}><div className="space-y-4">
        {!foreign ? (
          <Field label={`${income ? tx(lang, 'Gelen tutar', 'Amount received') : tx(lang, 'Ödenen tutar', 'Amount paid')} (${cur})`}>
            <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" className={`${fieldCls} text-right tabular-nums font-semibold`} style={fieldSt} />
          </Field>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Field label={income ? tx(lang, 'Gelen para birimi', 'Received currency') : tx(lang, 'Ödenen para birimi', 'Paid currency')}>
                <SearchSelect value={pCur} onChange={e => { setPaidCur(e.target.value); setPaid(''); setRateText(null) }} className={fieldCls} style={fieldSt}>
                  {codes.map(c => <option key={c} value={c}>{c}</option>)}
                </SearchSelect>
              </Field>
              <Field label={income ? tx(lang, 'Gelen tutar', 'Amount received') : tx(lang, 'Ödenen tutar', 'Amount paid')}>
                <input inputMode="decimal" value={paid} onChange={e => setPaid(e.target.value)} placeholder="0" className={`${fieldCls} text-right tabular-nums font-semibold`} style={fieldSt} />
              </Field>
              <Field className="col-span-2 sm:col-span-1" label={`${tx(lang, 'Kur', 'Rate')}: 1 ${debtFirst ? cur : pCur} = ? ${debtFirst ? pCur : cur}`}>
                <input inputMode="decimal" value={rateText ?? (dayQuote ? showAmount(dayQuote, 4) : '')} onChange={e => setRateText(e.target.value)}
                  placeholder={ready ? tx(lang, 'Kuru yazın', 'Enter rate') : '…'} className={`${fieldCls} text-right tabular-nums`} style={fieldSt} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: C.muted }}>
              <span>{rateText != null
                ? <button type="button" className="underline" onClick={() => setRateText(null)}>{tx(lang, 'Günün kuruna dön', 'Use the day’s rate')}</button>
                : !ready ? tx(lang, 'Kur alınıyor…', 'Loading rate…')
                  : day ? tx(lang, `TCMB kuru · ${fmtDate(day)}`, `CBRT rate · ${fmtDate(day)}`) : <b style={{ color: C.amber }}>{tx(lang, 'Bu günün TCMB kuru alınamadı, kuru kontrol edin', 'No CBRT rate for this day, check the rate')}</b>}</span>
              {!!quote && left > 0 && (
                <button type="button" onClick={() => setPaid(showAmount(toPaid(req.amount ?? left)))} className="underline" style={{ color: C.text }}>
                  {tx(lang, `${fmtMoney(req.amount ?? left, cur)} karşılığını yaz: ${fmtMoney(toPaid(req.amount ?? left), pCur)}`, `Fill the equivalent of ${fmtMoney(req.amount ?? left, cur)}: ${fmtMoney(toPaid(req.amount ?? left), pCur)}`)}
                </button>
              )}
            </div>
          </>
        )}
        {debt && (
          <label className="flex items-start gap-2 text-sm cursor-pointer" style={{ color: C.text }}>
            <input type="checkbox" className="mt-0.5" checked={close} onChange={e => setClose(e.target.checked)} />
            <span>{tx(lang, 'Borcu tam kapat', 'Close the debt in full')} <span className="text-xs" style={{ color: C.muted }}>{tx(lang, `(${fmtMoney(left, cur)} düşülür, fark yok sayılır)`, `(${fmtMoney(left, cur)} is taken off, the difference is ignored)`)}</span></span>
          </label>
        )}
      </div></Section>

      {debt && (
        <div className="rounded-2xl p-4 grid grid-cols-2 gap-3" style={{ background: 'color-mix(in srgb, var(--tx) 5%, transparent)' }} aria-live="polite">
          <div>
            <p className="text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Ödemeden sonra kalan', 'Remaining after this payment')}</p>
            <p className="text-2xl font-light tabular-nums" style={{ color: after <= 0.004 ? C.green : '#e1a086' }}>{fmtMoney(after, cur)}</p>
            <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Şu anki borç', 'Debt now')}: {fmtMoney(left, cur)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Borçtan düşülecek', 'Taken off the debt')}</p>
            <p className="text-lg font-light tabular-nums" style={{ color: C.text }}>{fmtMoney(applied, cur)}</p>
            <p className="text-xs" style={{ color: C.muted }}>{income ? tx(lang, 'Hesaba girecek', 'Into the account') : tx(lang, 'Hesaptan çıkacak', 'Out of the account')}: {fmtMoney(received, foreign ? pCur : cur)}</p>
          </div>
          {received > 0 && Math.abs(over) > 0.05 && (over > 0 || close) && (
            <p className="col-span-2 text-xs font-semibold" style={{ color: tooMuch ? C.red : C.amber }}>
              {over > 0 ? tx(lang, `${fmtMoney(over, cur)} fazla`, `${fmtMoney(over, cur)} over`) : tx(lang, `${fmtMoney(-over, cur)} eksik`, `${fmtMoney(-over, cur)} short`)}
              {close ? tx(lang, ' · yok sayılır, borç kapanır', ' · ignored, the debt is closed') : tx(lang, ' · doğruysa "Borcu tam kapat"ı işaretleyin', ' · tick "Close the debt in full" if correct')}
            </p>
          )}
        </div>
      )}

      <Section icon={<Landmark size={15} strokeWidth={1.5} color="var(--brand)" />} title={tx(lang, 'Hesap ve tarih', 'Account and date')}><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={income ? tx(lang, 'Hangi hesaba girdi', 'Into which account') : tx(lang, 'Hangi hesaptan', 'From which account')}>
          <SearchSelect value={account} onChange={e => setAccount(e.target.value)} className={fieldCls} style={fieldSt}>
            <option value="">{tx(lang, 'Hesap seçin', 'Choose an account')}</option>{accounts}
          </SearchSelect>
        </Field>
        <Field label={tx(lang, 'Ödeme tarihi', 'Paid on')}>
          <DateInput value={date} onValueChange={v => { setDate(v); setRateText(null) }} className={fieldCls} style={fieldSt} />
        </Field>
        {!income && debt?.payableId && !debt.salary && (
          <Field label={tx(lang, 'Gider kategorisi', 'Expense category')}>
            <SearchSelect value={category} onChange={e => setCategory(e.target.value)} className={fieldCls} style={fieldSt}>
              {lookups.categories.map(c => <option key={c.id} value={c.name}>{(lang === 'en' && c.name_en) || c.name}</option>)}
            </SearchSelect>
          </Field>
        )}
        {!debt?.salary && (
          <Field label={tx(lang, 'Notlar', 'Notes')} className={!income && debt?.payableId ? '' : 'sm:col-span-2'}>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder={tx(lang, 'ör. dekont no', 'e.g. receipt no')} className={fieldCls} style={fieldSt} />
          </Field>
        )}
      </div></Section>
      {error && <p role="alert" className="text-sm font-medium" style={{ color: C.red }}>{error}</p>}
    </Modal>
  )
}
