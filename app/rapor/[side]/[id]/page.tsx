'use client'

// Çıktı kartı (Terapi app'teki Bakiye Kartı gibi): /rapor/araci/9 ve /rapor/musteri/15.
// Yazdır penceresinde "PDF olarak kaydet" seçilince PDF olur.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import domtoimage from 'dom-to-image-more'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Download, Moon, Printer, Sun } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'
import { loadAgentMoney } from '@/lib/agentMoney'
import { agentCommissions, cents, clientLeft, commissionEarned, equivOf, type Side } from '@/lib/money'
import { DialogHost, notify } from '@/components/Dialogs'
import { sumParts, type Parts } from '@/components/MoneyTable'
import { partsText, placedCounts, placementSpan, spanText } from '@/components/DebtBox'
import { fmtDate, fmtMoney, tx } from '@/components/ui'

// Renkler theme-light.css'te: ekranda temaya uyar, kâğıtta ve JPG'de hep açık
const INK = 'var(--r-ink)', SOFT = 'var(--r-soft)', LINE = 'var(--r-line)', ORANGE = 'var(--r-orange)', GREEN = 'var(--r-green)', AMBER = 'var(--r-amber)'

type Person = { full_name: string; phone: string | null; email: string | null; city: string | null; country: string | null; created_at: string }
type Match = {
  id: number; request_id: number | null; employer_id: number | null; candidate_id: number | null; start_date: string | null; end_date: string | null; status: string | null; is_active: boolean | null; service_type: string | null
  bondlio_fee: number | null; fee_currency: string | null; fee_waived_amount: number | null
  employer_agent_id: number | null; employer_agent_rate: number | null; employer_agent_paid: boolean | null
  candidate_agent_id: number | null; candidate_agent_rate: number | null; candidate_agent_paid: boolean | null
  employers: { full_name: string } | null; candidates: { full_name: string } | null
}
type Inst = { id: number; match_id: number; amount: number; currency: string; fee_equiv: number | null; due_date: string | null; paid: boolean; paid_date: string | null }
type Expense = { id: number; amount: number; currency: string; expense_date: string | null; description: string | null; match_id: number | null; commission_side: Side | null; debt_amount: number | null }
type Data = { person: Person; matches: Match[]; inst: Inst[]; expenses: Expense[]; employers: number; applicants: number }

type Cell = ReactNode
function Sheet({ title, head, rows, foot, empty }: { title: string; head: [string, boolean?][]; rows: { key: string | number; cells: Cell[] }[]; foot?: Cell[]; empty: string }) {
  return (
    <section className="mt-7">
      <h2 className="text-sm font-bold pb-1.5" style={{ color: ORANGE }}>{title}</h2>
      {rows.length === 0 ? <p className="text-sm py-3" style={{ color: SOFT }}>{empty}</p> : (
        <table className="w-full text-xs">
          <thead><tr>{head.map(([h, right]) => <th key={h} className={`px-2 py-2 font-semibold ${right ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(r => <tr key={r.key} style={{ borderBottom: `1px solid ${LINE}` }}>{r.cells.map((c, i) => <td key={i} className={`px-2 py-2 align-top ${head[i][1] ? 'text-right tabular-nums whitespace-nowrap' : ''}`}>{c}</td>)}</tr>)}</tbody>
          {foot && <tfoot><tr className="font-bold" style={{ borderTop: `2px solid ${ORANGE}` }}>{foot.map((c, i) => <td key={i} className={`px-2 py-2 align-top ${head[i][1] ? 'text-right tabular-nums' : ''}`}>{c}</td>)}</tr></tfoot>}
        </table>
      )}
    </section>
  )
}

export default function StatementPage() {
  const { side, id } = useParams<{ side: string; id: string }>()
  const isAgent = side === 'araci'
  const { lang: appLang, userRole, canSeeMoney, agentId } = useLang()
  const own = isAgent && agentId != null && agentId === Number(id)   // aracı yalnız kendi kartını açar
  const allowed = canSeeMoney || own
  const { lookups } = useLookups()
  // Çıktının dili ayrı seçilir (aracıya İngilizce verilebilir); programın dili değişmez
  const [pick, setPick] = useState<'tr' | 'en' | null>(null)
  const lang = pick ?? appLang
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState('')
  const [saving, setSaving] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  // Kart çıktı için hep açık temada açılır; buradaki tema geçicidir, karttan çıkınca kullanıcının programdaki tercihi geri gelir
  const [dark, setDark] = useState(false)
  useLayoutEffect(() => {
    const root = document.documentElement
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDark(false)
    root.classList.add('light')
    return () => { root.classList.toggle('light', localStorage.getItem('bondlio-theme') === 'light') }
  }, [])
  const switchTheme = () => { setDark(!dark); document.documentElement.classList.toggle('light', dark) }

  useEffect(() => {
    if (!allowed) return
    let live = true
    const sb = createClient(), n = Number(id)
    const columns = 'id, request_id, employer_id, candidate_id, start_date, end_date, status, is_active, service_type, bondlio_fee, fee_currency, fee_waived_amount, employer_agent_id, employer_agent_rate, employer_agent_paid, candidate_agent_id, candidate_agent_rate, candidate_agent_paid, employers(full_name), candidates(full_name)'
    const load = async () => {
      const matches = sb.from('matches').select(columns).order('start_date', { ascending: false })
      const [p, m, be, bc] = await Promise.all([
        sb.from(isAgent ? 'agents' : 'employers').select('full_name, phone, email, city, country, created_at').eq('id', n).single(),
        isAgent ? matches.or(`employer_agent_id.eq.${n},candidate_agent_id.eq.${n}`) : matches.eq('employer_id', n),
        isAgent ? sb.from('employers').select('id', { count: 'exact', head: true }).eq('agent_id', n) : null,
        isAgent ? sb.from('candidates').select('id', { count: 'exact', head: true }).eq('agent_id', n) : null,
      ])
      const list = (m.data ?? []) as unknown as Match[]
      const i = !isAgent && list.length ? await sb.from('installments').select('id, match_id, amount, currency, fee_equiv, due_date, paid, paid_date').in('match_id', list.map(x => x.id)) : null
      const money = isAgent ? await loadAgentMoney(n, list.map(x => x.id), own) : null
      if (!live) return
      // Eksik veriyle yanlış bakiye basılmasın
      const error = p.error ?? m.error ?? money?.error ?? be?.error ?? bc?.error ?? i?.error
      if (error) return setFailed(error.message)
      setData({ person: p.data as Person, matches: list, inst: (money ? money.clientPaid.map((x, k) => ({ ...x, id: k, due_date: null, paid: true, paid_date: null })) : i?.data ?? []) as Inst[], expenses: (money?.expenses ?? []) as Expense[], employers: be?.count ?? 0, applicants: bc?.count ?? 0 })
    }
    load()
    return () => { live = false }
  }, [id, isAgent, allowed, own])

  const title = isAgent ? tx(lang, 'Aracı Kartı', 'Agent Statement') : tx(lang, 'Müşteri Kartı', 'Customer Statement')
  const today = fmtDate(new Date().toLocaleDateString('sv-SE'))
  const name = data?.person.full_name ?? ''

  async function jpg() {
    if (!sheet.current || saving) return
    setSaving(true)
    try {
      await document.fonts.ready
      sheet.current.classList.add('paper')
      const blob: Blob = await domtoimage.toBlob(sheet.current, { scale: 2, bgcolor: '#ffffff' })
      sheet.current?.classList.remove('paper')
      const img = new Image(), src = URL.createObjectURL(blob)
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src })
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0)
      URL.revokeObjectURL(src)
      const out = await new Promise<Blob | null>(done => c.toBlob(done, 'image/jpeg', 0.95))
      if (!out) throw new Error('jpg')
      const a = document.createElement('a'), url = URL.createObjectURL(out)
      a.href = url; a.download = `${title} - ${name.replace(/[<>:"/\\|?*]/g, '-').trim()} - ${today}.jpg`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch { sheet.current?.classList.remove('paper'); notify(tx(lang, 'JPG hazırlanamadı, tekrar deneyin.', 'Could not create the JPG, please try again.')) }
    setSaving(false)
  }

  const message = userRole && !allowed ? tx(lang, 'Bu sayfa için yetkiniz yok.', 'You do not have access to this page.') : failed ? tx(lang, `Kart açılamadı: ${failed}`, `Could not open: ${failed}`) : !data ? tx(lang, 'Yükleniyor...', 'Loading...') : ''
  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold disabled:opacity-50'

  return (
    <div className="rapor min-h-screen" style={{ background: 'var(--r-page)', color: INK }}>
      <DialogHost lang={lang} />
      <title>{[title, name, today].filter(Boolean).join(' · ')}</title>
      <div className="print:hidden sticky top-0 z-10" style={{ background: 'var(--r-paper)', borderBottom: `1px solid ${LINE}` }}>
        <div className="max-w-[960px] mx-auto px-4 py-2.5 flex flex-wrap items-center gap-2">
          <Link href={`/dashboard/${isAgent ? 'agents' : 'employers'}/${id}`} className={btn} style={{ color: INK }}><ArrowLeft size={15} /> {isAgent ? tx(lang, 'Aracı kartına dön', 'Back to agent card') : tx(lang, 'Müşteri kartına dön', 'Back to customer card')}</Link>
          <span className="flex-1" />
          <div className="flex gap-1 p-1 rounded-xl" style={{ background: 'var(--r-page)' }}>
            {(['tr', 'en'] as const).map(l => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setPick(l)} className="px-2.5 py-1 rounded-lg text-xs font-semibold" style={lang === l ? { background: 'var(--r-orange-bg)', color: 'var(--r-on-orange)' } : { color: SOFT }}>{l.toUpperCase()}</button>)}
          </div>
          <button type="button" onClick={switchTheme} className={btn} style={{ border: `1px solid ${LINE}`, color: INK }}>{dark ? <Sun size={15} /> : <Moon size={15} />} {dark ? tx(lang, 'Açık tema', 'Light') : tx(lang, 'Koyu tema', 'Dark')}</button>
          <button type="button" onClick={jpg} disabled={!data || saving} className={btn} style={{ border: `1px solid ${LINE}`, color: INK }}><Download size={15} /> {saving ? tx(lang, 'Hazırlanıyor...', 'Preparing...') : tx(lang, 'JPG İndir', 'Download JPG')}</button>
          <button type="button" onClick={() => window.print()} disabled={!data} className={btn} style={{ background: 'var(--r-orange-bg)', color: 'var(--r-on-orange)' }}><Printer size={15} /> {tx(lang, 'Yazdır / PDF', 'Print / PDF')}</button>
        </div>
      </div>
      {!data || message ? <p className="p-10 text-center text-sm" style={{ color: SOFT }}>{message}</p> : (
        <div className="overflow-x-auto print:overflow-visible py-5 px-3 print:p-0">
          <div ref={sheet} className="sheet w-[960px] print:w-full mx-auto rounded-2xl print:rounded-none px-10 py-9 print:p-0" style={{ background: 'var(--r-paper)', color: INK }}>
            <Body {...{ data, isAgent, id: Number(id), lang, title, today, lookups }} />
          </div>
        </div>
      )}
    </div>
  )
}

function Body({ data, isAgent, id, lang, title, today, lookups }: { data: Data; isAgent: boolean; id: number; lang: string; title: string; today: string; lookups: ReturnType<typeof useLookups>['lookups'] }) {
  const { person: p, matches, inst, expenses } = data
  const paidInst = inst.filter(i => i.paid), span = placementSpan(matches)
  const curOf = (i: Inst) => matches.find(m => m.id === i.match_id)?.fee_currency ?? 'USD'
  const place = [showName(p.city ?? '', lookups.cities, lang), showName(p.country ?? '', lookups.countries, lang)].filter(x => x && x !== '—').join(', ')
  const service = (m: Match) => { const s = showName(m.service_type ?? '', lookups.services, lang); return s === '—' ? '' : s }
  const endOf = (m: Match) => fmtDate(m.end_date) || (m.is_active ? tx(lang, 'Devam', 'Ongoing') : '—')
  const sum = (rows: Parts) => partsText(sumParts(rows)) || '—'
  const dash = (n: number, cur: string) => n > 0.004 ? fmtMoney(n, cur) : '—'

  // Hakedişi doğmamış komisyon kalana yazılmaz
  const comm = agentCommissions(matches, id, expenses).map(c => {
    const left = c.paid || !commissionEarned(c.p, paidInst) ? 0 : cents(c.share - c.part)
    return { ...c, left, waiting: !c.paid && c.share - c.part - left > 0.004 }
  })
  // Tahsilatından vazgeçilen yerleşmenin komisyonu doğmaz, ama sayıda var: listede de görünsün
  const noComm = matches.filter(m => !comm.some(c => c.p.id === m.id))
  const fees = matches.map(m => {
    const cur = m.fee_currency ?? 'USD'
    return { m, cur, fee: Number(m.bondlio_fee ?? 0), paid: cents(paidInst.filter(i => i.match_id === m.id).reduce((s, i) => s + equivOf(i, cur), 0)), left: clientLeft(m, paidInst) }
  })
  const due = sumParts(isAgent ? comm.map(c => [c.cur, c.left]) : fees.map(f => [f.cur, f.left]))
  // Bekleyen taksitler yalnız borcu süren yerleşmelerden
  // Yerine aynı talepte başkası geldiyse ücret onda durur
  const swapped = (m: Match) => !m.bondlio_fee && m.request_id != null && matches.some(x => x.request_id === m.request_id && x.id > m.id)
  const plan = inst.filter(i => i.paid || fees.some(f => f.m.id === i.match_id && f.left > 0.004))
    .sort((a, b) => String(a.paid_date ?? a.due_date ?? '9').localeCompare(String(b.paid_date ?? b.due_date ?? '9')))

  const placed = placedCounts(matches, id)
  const facts: [string, ReactNode][] = isAgent ? [
    [tx(lang, 'Getirdiği aday', 'Applicants referred'), data.applicants],
    [tx(lang, 'Yerleşen aday', 'Applicants placed'), placed.applicants],
    [tx(lang, 'Getirdiği işveren', 'Employers referred'), data.employers],
    [tx(lang, 'Yerleşen işveren', 'Employers placed'), placed.employers],
  ] : [
    [tx(lang, 'Yerleşme', 'Placements'), matches.length],
    [tx(lang, 'Çalışan', 'Working'), span.active],
    [tx(lang, 'Yerleşim Tarihleri', 'Placement dates'), spanText(span)],
    [tx(lang, 'Kayıt', 'Registered'), fmtDate(p.created_at)],
  ]

  return (
    <>
      <div className="flex items-start justify-between gap-6 pb-5" style={{ borderBottom: `3px solid ${ORANGE}` }}>
        <div>
          <h1 className="text-3xl font-bold leading-tight" style={{ color: ORANGE }}>{title}</h1>
          <p className="text-xs mt-1" style={{ color: SOFT }}>{tx(lang, 'Rapor tarihi', 'Report date')}: {today}</p>
        </div>
        <div className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bondlio-logo.png" alt="Bondlio" width={200} height={50} className="r-logo-paper" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bondlio-logo-light.png" alt="" width={200} height={50} className="r-logo-dark" />
        </div>
      </div>

      <div className="flex items-start justify-between gap-8 mt-6">
        <div>
          <p className="text-xl font-bold">{p.full_name}</p>
          <p className="text-xs mt-1" style={{ color: SOFT }}>{[p.phone, p.email, place].filter(Boolean).join('  ·  ')}</p>
        </div>
        <div className="rounded-2xl px-5 py-3 text-right shrink-0" style={{ background: due.length ? 'var(--r-due)' : 'var(--r-clear)' }}>
          <p className="text-xs font-semibold">{isAgent ? tx(lang, 'Ödenecek komisyon', 'Commission due') : tx(lang, 'Kalan borç', 'Balance due')}</p>
          <p className="text-2xl font-bold tabular-nums" style={{ color: due.length ? ORANGE : GREEN }}>{due.length ? partsText(due) : tx(lang, 'Borç yok', 'Nothing due')}</p>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 mt-5">
        {facts.map(([k, v]) => <div key={k} className="rounded-xl px-3 py-2" style={{ border: `1px solid ${LINE}` }}><p className="text-[11px]" style={{ color: SOFT }}>{k}</p><p className="text-sm font-bold">{v}</p></div>)}
      </div>

      {isAgent ? (
        <>
          <Sheet title={tx(lang, 'Yerleşmeler ve komisyon', 'Placements and commission')} empty={tx(lang, 'Yerleşme yok.', 'No placements.')}
            head={[[tx(lang, 'Aday', 'Applicant')], [tx(lang, 'İşveren', 'Employer')], [tx(lang, 'Başlama', 'Start')], [tx(lang, 'Bitiş', 'End')], [tx(lang, 'Oran', 'Rate'), true], [tx(lang, 'Komisyon', 'Commission'), true], [tx(lang, 'Ödenen', 'Paid'), true], [tx(lang, 'Kalan', 'Due'), true], [tx(lang, 'Durum', 'Status')]]}
            rows={[...comm.map(c => ({ key: `${c.p.id}-${c.side}`, cells: [
              <b key="a">{c.p.candidates?.full_name ?? '—'}</b>, c.p.employers?.full_name ?? '—', fmtDate(c.p.start_date) || '—', endOf(c.p), `%${c.rate}`,
              dash(c.share, c.cur), <span key="p" style={{ color: GREEN }}>{dash(c.part, c.cur)}</span>, <b key="l" style={{ color: c.left > 0.004 ? ORANGE : SOFT }}>{dash(c.left, c.cur)}</b>,
              c.waiting ? <span key="s" style={{ color: AMBER }}>{tx(lang, 'Müşteri ödemesi bekleniyor', 'Awaiting client payment')}</span> : c.left <= 0.004 ? <span key="s" style={{ color: GREEN }}>{c.share > 0 ? tx(lang, 'Ödendi', 'Paid') : '—'}</span> : <span key="s" style={{ color: GREEN }}>{tx(lang, 'Ödenebilir', 'Ready to pay')}</span>,
            ] })), ...noComm.map(m => ({ key: m.id, cells: [<b key="a">{m.candidates?.full_name ?? '—'}</b>, m.employers?.full_name ?? '—', fmtDate(m.start_date) || '—', endOf(m), '—', '—', '—', '—', <span key="s" style={{ color: SOFT }}>{swapped(m) ? tx(lang, 'Değişim', 'Replaced') : tx(lang, 'Komisyon yok', 'No commission')}</span>] }))]}
            foot={[tx(lang, 'Toplam', 'Total'), '', '', '', '', sum(comm.map(c => [c.cur, c.share])), sum(comm.map(c => [c.cur, c.part])), sum(comm.map(c => [c.cur, c.left])), '']} />
          <Sheet title={tx(lang, 'Yapılan ödemeler', 'Payments made')} empty={tx(lang, 'Ödeme kaydı yok.', 'No payment records.')}
            head={[[tx(lang, 'Tarih', 'Date')], [tx(lang, 'Açıklama', 'Description')], [tx(lang, 'Tutar', 'Amount'), true]]}
            rows={expenses.map(e => ({ key: e.id, cells: [fmtDate(e.expense_date) || '—', e.description ?? '—', <b key="t">{fmtMoney(e.amount, e.currency)}</b>] }))} />
        </>
      ) : (
        <>
          <Sheet title={tx(lang, 'Yerleşmeler', 'Placements')} empty={tx(lang, 'Yerleşme yok.', 'No placements.')}
            head={[[tx(lang, 'Aday', 'Applicant')], [tx(lang, 'Hizmet', 'Service')], [tx(lang, 'Başlama', 'Start')], [tx(lang, 'Bitiş', 'End')], [tx(lang, 'Ücret', 'Fee'), true], [tx(lang, 'Ödenen', 'Paid'), true], [tx(lang, 'Kalan', 'Due'), true]]}
            rows={fees.map(f => ({ key: f.m.id, cells: [
              <b key="a">{f.m.candidates?.full_name ?? '—'}</b>, service(f.m) || '—', fmtDate(f.m.start_date) || '—', endOf(f.m),
              swapped(f.m) ? <span key="f" style={{ color: SOFT }}>{tx(lang, 'Değişim', 'Replaced')}</span> : dash(f.fee, f.cur), <span key="p" style={{ color: GREEN }}>{dash(f.paid, f.cur)}</span>, <b key="l" style={{ color: f.left > 0.004 ? ORANGE : SOFT }}>{dash(f.left, f.cur)}</b>,
            ] }))}
            foot={[tx(lang, 'Toplam', 'Total'), '', '', '', sum(fees.map(f => [f.cur, f.fee])), sum(fees.map(f => [f.cur, f.paid])), sum(fees.map(f => [f.cur, f.left]))]} />
          <Sheet title={tx(lang, 'Ödemeler', 'Payments')} empty={tx(lang, 'Ödeme kaydı yok.', 'No payment records.')}
            head={[[tx(lang, 'Aday', 'Applicant')], [tx(lang, 'Vade', 'Due date')], [tx(lang, 'Ödeme tarihi', 'Paid on')], [tx(lang, 'Tutar', 'Amount'), true], [tx(lang, 'Ücret karşılığı', 'Fee equivalent'), true], [tx(lang, 'Durum', 'Status')]]}
            rows={plan.map(i => ({ key: i.id, cells: [
              matches.find(m => m.id === i.match_id)?.candidates?.full_name ?? '—', fmtDate(i.due_date) || '—', (i.paid && fmtDate(i.paid_date)) || '—', fmtMoney(i.amount, i.currency), fmtMoney(equivOf(i, curOf(i)), curOf(i)),
              <span key="s" style={{ color: i.paid ? GREEN : AMBER }}>{i.paid ? tx(lang, 'Ödendi', 'Paid') : tx(lang, 'Bekliyor', 'Pending')}</span>,
            ] }))} />
        </>
      )}
      <p className="text-[11px] mt-8 text-center" style={{ color: SOFT }}>{tx(lang, `Bu döküm ${today} tarihi itibarıyla hazırlanmıştır.`, `Prepared on ${today}.`)} bondlio.com</p>
    </>
  )
}
