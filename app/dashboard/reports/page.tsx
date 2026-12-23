'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Users, Globe, Languages, BookOpen, Calendar, Home, PawPrint, BadgeInfo, ClipboardList, MapPin, BedDouble, UserPlus, ChevronUp, ChevronDown, ChevronsUpDown, CigaretteOff, WineOff, ShieldCheck, Download, Share2, Send, Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import domtoimage from 'dom-to-image-more'
import Link from 'next/link'
import { Poppins } from 'next/font/google'
import { C, TINT, Tip, tx, daysUntil, fmtDate, fmtMoney } from '@/components/ui'
import { useLang } from '@/lib/LangContext'

// Kart yazı tipi: sunucudan yüklenir, böylece JPG'ye de gömülür (telefonda yüklü olmasa bile)
const poppins = Poppins({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700', '800'] })
import { useLookups } from '@/lib/useLookups'
import { showName } from '@/lib/i18n'


type Request = {
  id: number
  service: string
  city: string
  work_type: string
  work_start: string | null
  work_end: string | null
  max_salary: number
  salary_currency: string
  desired_nationality: string[]
  language_pref: string[]
  religion_pref: string
  min_age: number
  max_age: number
  num_kids: number
  kids_ages: string
  legal_required: boolean
  smoking_ok: boolean
  drinking_ok: boolean
  has_pet: boolean
  desired_start: string
  notes: string
  private_room: boolean
  responsibilities: string[]
  allowance: number
  allowance_currency: string
  home_type: string | null
  other_help: boolean | null
  employer_id: number
  created_at: string
  alert_date: string | null
  employers?: { city: string; district: string; country: string; full_name: string; blacklist?: boolean | null }
}

type SortKey = 'left' | 'start' | 'employer' | 'location' | 'order' | 'salary'

export default function ReportsPage() {
  // Uygulama dili (tablo, başlıklar); ilan kartının kendi TR/EN düğmesi ayrı
  const { lang } = useLang()
  const { lookups } = useLookups()
  const supabase = createClient()
  const [requests, setRequests] = useState<Request[]>([])
  const [natLookup, setNatLookup] = useState<{ name: string; name_en?: string }[]>([])
  const [langLookup, setLangLookup] = useState<{ name: string; name_en?: string }[]>([])
  const [relLookup, setRelLookup] = useState<{ name: string; name_en?: string }[]>([])
  const [svcLookup, setSvcLookup] = useState<{ name: string; name_en?: string }[]>([])
  const [workLookup, setWorkLookup] = useState<{ name: string; name_en?: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [current, setCurrent] = useState(0)
  const [bulk, setBulk] = useState<string | null>(null)
  // Liste sıralaması: varsayılan aciliyet (kalan gün)
  const [sortBy, setSortBy] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'left', dir: 1 })
  const [cardScale, setCardScale] = useState(1)
  useEffect(() => {
    const fit = () => setCardScale(Math.min(1, (window.innerWidth - 48) / 390))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  const [reportLang, setReportLang] = useState<'tr' | 'en'>('en')
  const [respLookup, setRespLookup] = useState<{ name: string; name_en?: string }[]>([])



  useEffect(() => { fetchRequests() }, [])

  const labels = {
    tr: {
      searching: 'YENİ İŞ FIRSATI',
      people: 'Kişi Sayısı',
      nationality: 'Uyruk',
      language: 'Dil',
      religion: 'Din',
      age: 'Yaş',
      start: 'Başlangıç',
      room: 'Özel Oda',
      pets: 'Evcil Hayvan',
      salary: 'MAAŞ',
      noSmoking: 'Sigara İçemez',
      noAlcohol: 'Alkol İçemez',
      legal: 'Legal',
      privateRoom: 'Özel Oda Mevcut',
      petsHome: 'Evcil Hayvan',
      responsibilities: 'Sorumluluklar',
      religionPreference: 'Din Farketmez',
      person: 'kişi',
      allowance: 'Harçlık',
      otherHelpYes: 'Başka yardımcı var',
      kids: 'çocuklar',
      anyNationality: 'Uyruk farketmez',
      otherHelpNo: 'Başka yardımcı yok',
    },
    en: {
      searching: 'NEW JOB OFFER',
      people: 'No. of People',
      nationality: 'Nationality',
      language: 'Language',
      religion: 'Religion',
      age: 'Age',
      start: 'Start',
      room: 'Private Room',
      pets: 'PETS',
      salary: 'SALARY',
      noSmoking: 'Non-Smoker',
      noAlcohol: 'No Alcohol',
      legal: 'Legal Required',
      privateRoom: 'Private Room Provided',
      petsHome: 'Pets at Home',
      responsibilities: 'RESPONSIBILITIES',
      religionPreference: 'Any Religion',
      person: 'people',
      allowance: 'Allowance',
      otherHelpYes: 'Other helper at home',
      kids: 'kids',
      anyNationality: 'Any nationality',
      otherHelpNo: 'No other helper',
    }
  }


  const toEn = (name: string, lookup: { name: string; name_en?: string }[]) => {
    if (!name) return ''
    const found = lookup.find(l => l.name === name)
    return found?.name_en || name
  }

  const toTr = (name: string) => {
    if (!name) return ''
    return name
  }

  const fetchRequests = async () => {
    const [
      { data },
      { data: natLookup },
      { data: langLookup },
      { data: relLookup },
      { data: svcLookup },
      { data: workLookup },
    ] = await Promise.all([
      supabase.from('requests').select('*, employers(city, district, country, private_room, full_name, blacklist)')
        .not('stage', 'in', '("Aday Seçildi","Yerleşti","Anlaşamadılar","Vazgeçti")')
        .eq('is_active', true)
        .order('created_at', { ascending: false }),
      supabase.from('lookups').select('name, name_en').eq('type', 'nationalities'),
      supabase.from('lookups').select('name, name_en').eq('type', 'languages'),
      supabase.from('lookups').select('name, name_en').eq('type', 'religions'),
      supabase.from('lookups').select('name, name_en').eq('type', 'services'),
      supabase.from('lookups').select('name, name_en').eq('type', 'work_types')
    ])
    // Kara listedeki işverenlerin ilanları çıkmaz
    if (data) setRequests(data.filter((r: { employers?: { blacklist?: boolean | null } | null }) => !r.employers?.blacklist))
    if (natLookup) setNatLookup(natLookup)
    if (langLookup) setLangLookup(langLookup)
    if (relLookup) setRelLookup(relLookup)
    if (svcLookup) setSvcLookup(svcLookup)
    if (workLookup) setWorkLookup(workLookup)
    setLoading(false)

    const { data: respData } = await supabase.from('lookups').select('name, name_en').eq('type', 'services')
    if (respData) setRespLookup(respData)
  }

  // JPG çekerken cam bulanıklığını kapat: Safari/iPhone onu siyah kutu olarak çiziyordu
  const capture = async (card: HTMLElement) => {
    card.classList.add('capturing')
    await document.fonts.ready
    try { return await domtoimage.toBlob(card, { scale: 2, bgcolor: '#142029' }) } finally { card.classList.remove('capturing') }
  }
  const toJpg = async (card: HTMLElement, type = 'image/jpeg') => {
    const blob: Blob = await capture(card)
    return new Promise<Blob>(res => {
      const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.fillStyle = '#142029'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0); c.toBlob(b => res(b!), type, 0.95) }; img.src = URL.createObjectURL(blob)
    })
  }
  const downloadImage = async () => {
    const card = document.getElementById('story-card')
    if (!card) return
    const jpg = await toJpg(card)
    const link = document.createElement('a')
    link.download = `bondlio-${r.service?.split('/')[0].trim() || 'ilan'}-${r.id}.jpg`
    link.href = URL.createObjectURL(jpg)
    link.click()
  }

  // Seçili ilanların kartlarını tek tek çizip JPG yapar
  const [picked, setPicked] = useState<number[]>([])
  const [ready, setReady] = useState<File[] | null>(null)
  const makeFiles = async (list: { id: number; service?: string | null }[], ids: number[], type = 'image/jpeg') => {
    const start = current
    const files: File[] = []
    try {
      const targets = list.map((q, i) => ({ q, i })).filter(x => ids.includes(x.q.id))
      for (let k = 0; k < targets.length; k++) {
        const { q, i } = targets[k]
        setBulk(`${k + 1}/${targets.length}`)
        setCurrent(i)
        await new Promise(res => setTimeout(res, 450))
        const card = document.getElementById('story-card')
        if (!card) continue
        const jpg = await toJpg(card, type)
        files.push(new File([jpg], `bondlio-${q.service?.split('/')[0].trim() || 'ilan'}-${q.id}.${type === 'image/png' ? 'png' : 'jpg'}`, { type }))
      }
    } finally {
      setCurrent(start); setBulk(null)
    }
    return files
  }
  const saveFiles = async (files: File[]) => {
    for (const file of files) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click()
      await new Promise(res => setTimeout(res, 300))
    }
  }
  // Paylaş iki adım: önce resimler hazırlanır, sonra "Gönder" ile paylaş menüsü açılır
  // (tarayıcı paylaşımı yalnızca tıklamanın hemen ardından izin veriyor; uzun hazırlıktan sonra reddediyordu)
  // Mac: WhatsApp sistemin paylaş menüsünde çıkmıyor; resim panoya kopyalanır, WhatsApp açılır, sohbete Cmd+V yapılır.
  // Pano tek resim alıyor, birden çok ilan sırayla gider. (iPad de kendini Mac diye tanıtır, dokunmatik olmasından ayırıyoruz)
  const isMac = typeof navigator !== 'undefined' && /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints <= 1
  const [mac, setMac] = useState<{ done: number; file: File | null; error?: boolean }>({ done: 0, file: null })
  const copyNext = async (list: { id: number; service?: string | null }[]) => {
    const queue = list.filter(q => picked.includes(q.id))
    const at = mac.done >= queue.length ? 0 : mac.done
    let file: File | undefined
    try {
      // Safari panoya yazmaya yalnızca tıklama anında izin veriyor: resmi söz (promise) olarak veriyoruz
      const png = makeFiles(list, [queue[at].id], 'image/png').then(f => { file = f[0]; if (!file) throw new Error('no image'); return file as Blob })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      setMac({ done: at + 1, file: file ?? null })
      window.location.href = 'whatsapp://'
    } catch {
      setMac({ done: at, file: null, error: true })
    }
  }
  const sendReady = async () => {
    if (!ready) return
    const files = ready
    if (navigator.canShare?.({ files })) {
      try { await navigator.share({ files }) } catch { /* kapatıldı */ }
    } else {
      await saveFiles(files)
      window.open('https://web.whatsapp.com/', '_blank')
    }
    setReady(null)
  }
  useEffect(() => { setReady(null); setMac({ done: 0, file: null }) }, [picked, reportLang])

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#1a1a1a' }}>
      <p className="text-gray-400">{tx(lang, 'Yükleniyor...', 'Loading...')}</p>
    </div>
  )

  if (requests.length === 0) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#1a1a1a' }}>
      <p className="text-gray-400">{tx(lang, 'Açık talep bulunmuyor.', 'No open orders.')}</p>
    </div>
  )

  // Aciliyet: istenen başlangıca kalan gün (geçmiş olan en üstte), tarihi olmayanlar en altta
  const byUrgency = (a: Request, b: Request) => {
    const da = daysUntil(a.desired_start), db = daysUntil(b.desired_start)
    if (da == null && db == null) return (b.created_at ?? '').localeCompare(a.created_at ?? '')
    if (da == null) return 1
    if (db == null) return -1
    return da - db
  }
  const cityOf = (q: Request) => (q.employers?.city ? showName(q.employers.city, lookups.cities, lang) : q.city ? showName(q.city, lookups.cities, lang) : '')
  const areaOf = (q: Request) => (q.employers?.district ?? '').trim()
  const text = (a: string, b: string) => {
    if (!a && !b) return 0
    if (!a) return 1          // boş olanlar hep en altta
    if (!b) return -1
    return a.localeCompare(b, 'tr', { sensitivity: 'base' })
  }
  const ordered = (key: SortKey, dir: 1 | -1) => [...requests].sort((a, b) => {
    let r = 0
    if (key === 'left' || key === 'start') r = byUrgency(a, b)
    else if (key === 'employer') r = text(a.employers?.full_name ?? '', b.employers?.full_name ?? '')
    else if (key === 'location') r = text(cityOf(a), cityOf(b)) || text(areaOf(a), areaOf(b))
    else if (key === 'order') r = text(showName(a.service, lookups.services, lang), showName(b.service, lookups.services, lang))
    else if (key === 'salary') r = (a.max_salary || 0) - (b.max_salary || 0)
    return r * dir || byUrgency(a, b)
  })
  const sorted = ordered(sortBy.key, sortBy.dir)
  const sortOn = (key: SortKey) => {
    const selectedId = sorted[current]?.id
    const dir = (sortBy.key === key ? -sortBy.dir : 1) as 1 | -1
    setSortBy({ key, dir })
    // seçili ilan seçili kalsın
    setCurrent(Math.max(0, ordered(key, dir).findIndex(q => q.id === selectedId)))
  }
  const th = (k: SortKey, label: string, className = '') => {
    const on = sortBy.key === k
    const Icon = !on ? ChevronsUpDown : sortBy.dir === 1 ? ChevronUp : ChevronDown
    return (
      <th key={k} className={`text-left px-2.5 py-3 text-xs font-semibold tracking-wide ${className}`}>
        <button type="button" onClick={() => sortOn(k)} className="inline-flex items-center gap-0.5 hover:underline">
          {label} <Icon size={12} style={{ opacity: on ? 1 : 0.45 }} />
        </button>
      </th>
    )
  }
  const r = sorted[current]

  if (!r) return null
  const location = [r.employers?.city, r.employers?.district].filter(Boolean).join(', ') || r.city || ''

  const L = labels[reportLang]

  const urgency = (d: number | null) =>
    d == null ? { label: '—', bg: C.bg, fg: C.muted }
      : d < 0 ? { label: tx(lang, `${-d} gün geçti`, `${-d} days overdue`), bg: 'rgba(254,226,226,0.13)', fg: '#dc8e8e' }
        : d === 0 ? { label: tx(lang, 'Bugün', 'Today'), bg: 'rgba(254,226,226,0.13)', fg: '#dc8e8e' }
          : d <= 7 ? { label: tx(lang, `${d} gün`, `${d} days`), bg: 'rgba(255,237,213,0.13)', fg: '#e1a086' }
            : d <= 30 ? { label: tx(lang, `${d} gün`, `${d} days`), bg: 'rgba(254,249,195,0.13)', fg: '#d0b183' }
              : { label: tx(lang, `${d} gün`, `${d} days`), bg: 'rgba(220,252,231,0.13)', fg: '#8bb29a' }

  return (
    <div className="flex flex-col xl:flex-row gap-3 items-start">

      {/* ---------- Sol: aciliyete göre talepler ---------- */}
      <div className="bg-white rounded-2xl overflow-hidden w-full xl:w-[60%] flex-shrink-0" style={{ border: `1px solid ${C.border}` }}>
        <div className="px-4 py-3 flex flex-wrap items-center gap-2" style={{ borderBottom: `1px solid ${C.border}` }}>
          <h2 className="text-lg font-bold" style={{ color: C.text }}>{tx(lang, 'İş İlanları', 'Job Offers')} <span className="text-sm font-semibold" style={{ color: C.muted }}>({sorted.length})</span></h2>
          <span className="text-xs" style={{ color: C.muted }}>· {sortBy.key === 'left' || sortBy.key === 'start'
            ? (sortBy.dir === 1 ? tx(lang, 'en acil en üstte (istenen başlangıca kalan gün)', 'most urgent first (days left to wanted start)') : tx(lang, 'en az acil en üstte', 'least urgent first'))
            : tx(lang, 'sıralamak için sütun başlığına tıkla', 'click a column title to sort')}</span>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={async () => saveFiles(await makeFiles(sorted, picked))} disabled={!!bulk || picked.length === 0}
              title={tx(lang, 'Seçilenleri indir', 'Download selected')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold disabled:opacity-40" style={{ color: 'var(--brand)', border: '1px solid var(--brand)' }}>
              {bulk && !ready ? <><Loader2 size={15} className="animate-spin" />{bulk}</> : <><Download size={15} />{tx(lang, 'İndir', 'Download')} ({picked.length})</>}
            </button>
            {isMac ? (
              <button onClick={() => copyNext(sorted)} disabled={!!bulk || picked.length === 0}
                title={tx(lang, "Resmi kopyala ve WhatsApp'ı aç", 'Copy the image and open WhatsApp')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white disabled:opacity-40" style={{ background: '#25D366' }}>
                {bulk ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                {mac.done > 0 && mac.done < picked.length ? tx(lang, 'Sıradaki', 'Next') : 'WhatsApp'} ({picked.length > 1 ? `${mac.done >= picked.length ? 1 : mac.done + 1}/${picked.length}` : picked.length})
              </button>
            ) : ready ? (
              <button onClick={sendReady} title={tx(lang, "WhatsApp'a gönder", 'Send to WhatsApp')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white animate-pulse" style={{ background: '#25D366' }}>
                <Send size={15} />{tx(lang, 'Gönder', 'Send')} ({ready.length})
              </button>
            ) : (
              <button onClick={async () => { const fs = await makeFiles(sorted, picked); if (fs.length) setReady(fs) }} disabled={!!bulk || picked.length === 0}
                title={tx(lang, 'Seçilenleri paylaş', 'Share selected')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white disabled:opacity-40" style={{ background: '#25D366' }}>
                {bulk && !ready ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />}{tx(lang, 'Paylaş', 'Share')} ({picked.length})
              </button>
            )}
          </div>
        </div>
        {isMac && (mac.done > 0 || mac.error) && (
          <div className="px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ borderBottom: `1px solid ${C.border}`, background: mac.error ? 'rgba(248,113,113,0.12)' : 'rgba(37,211,102,0.10)', color: C.text }}>
            <span className="flex-1 min-w-[220px]">{mac.error
              ? tx(lang, 'Resim kopyalanamadı. Tekrar dene ya da İndir düğmesini kullan.', 'The image could not be copied. Try again or use Download.')
              : <>{picked.length > 1 && <b>{mac.done}/{picked.length} · </b>}{tx(lang, 'Resim kopyalandı. Sohbeti aç, Cmd+V yap ve gönder.', 'Image copied. Open the chat, press Cmd+V and send.')}{mac.done < picked.length && ' ' + tx(lang, 'Sonra buraya dönüp Sıradaki düğmesine bas.', 'Then come back and press Next.')}</>}</span>
            {!mac.error && <a href="https://web.whatsapp.com/" target="whatsapp-web" className="inline-flex items-center gap-1 font-bold hover:underline"><Globe size={14} />WhatsApp Web</a>}
            {mac.file && navigator.canShare?.({ files: [mac.file] }) && (
              <button onClick={() => { navigator.share({ files: [mac.file!] }).catch(() => { /* kapatıldı */ }) }} className="inline-flex items-center gap-1 font-bold hover:underline"><Share2 size={14} />{tx(lang, 'Diğer uygulamalar', 'Other apps')}</button>
            )}
          </div>
        )}
        <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr style={{ background: 'rgba(120,220,175,0.10)', color: '#9FD8BC', borderBottom: `1px solid ${C.border}` }}>
              <th className="pl-3 pr-0 py-3 w-6"><input type="checkbox" className="bx-check" checked={sorted.length > 0 && picked.length === sorted.length} onChange={e => setPicked(e.target.checked ? sorted.map(q => q.id) : [])} /></th>
              {th('left', tx(lang, 'Kalan', 'Time Left'))}
              {th('start', tx(lang, 'Başlangıç', 'Start'), 'hidden sm:table-cell')}
              {th('employer', tx(lang, 'İşveren', 'Employer'))}
              {th('location', tx(lang, 'Konum', 'Location'))}
              {th('order', tx(lang, 'Talep', 'Order'))}
              {th('salary', tx(lang, 'Maaş', 'Salary'))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((q, i) => {
              const d = daysUntil(q.desired_start)
              const u = urgency(d)
              const on = i === current
              return (
                <tr key={q.id} onClick={() => { setCurrent(i); if (window.innerWidth < 1280) document.getElementById('offer-view')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="cursor-pointer"
                  style={{ borderTop: `1px solid ${C.border}`, background: on ? 'rgba(253,241,236,0.13)' : undefined, boxShadow: on ? `inset 3px 0 0 ${C.brand}` : undefined }}>
                  <td className="pl-3 pr-0 py-2 w-6" onClick={e => e.stopPropagation()}><input type="checkbox" className="bx-check" checked={picked.includes(q.id)} onChange={e => setPicked(p => e.target.checked ? [...p, q.id] : p.filter(x => x !== q.id))} /></td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold" style={{ background: u.bg, color: u.fg }}>{u.label}</span>
                    {q.desired_start && <p className="sm:hidden text-[10px] mt-1" style={{ color: 'var(--muted2)' }}>{fmtDate(q.desired_start)}</p>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-xs hidden sm:table-cell" style={{ color: C.text }}>{fmtDate(q.desired_start) || '—'}</td>
                  <td className="px-3 py-2">
                    <Link href={`/dashboard/employers/${q.employer_id}`} onClick={e => e.stopPropagation()} className="font-medium hover:underline" style={{ color: C.text }}>
                      {q.employers?.full_name ?? '—'}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <p className="text-xs font-semibold" style={{ color: C.text }}>{cityOf(q) || '—'}</p>
                    {areaOf(q) && <p className="text-[11px]" style={{ color: 'var(--muted2)' }}>{areaOf(q)}</p>}
                  </td>
                  <td className="px-3 py-2">
                    <p className="text-xs font-semibold" style={{ color: C.text }}>{showName(q.service, lookups.services, lang)}</p>
                    <p className="text-[11px] font-semibold" style={{ color: /yat|live.?in/i.test(q.work_type || '') ? '#F6A27A' : /gündüz|live.?out|day/i.test(q.work_type || '') ? '#7DD3FC' : 'var(--muted2)' }}>
                      {q.work_type ? showName(q.work_type, lookups.workTypes, lang) : ''}
                    </p>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {q.max_salary
                      ? <span className="text-xs font-bold" style={{ color: C.text }}>{fmtMoney(q.max_salary, q.salary_currency)}</span>
                      : <span className="px-2 py-0.5 rounded-full text-[11px] font-bold" style={{ background: 'rgba(254,226,226,0.13)', color: '#F87171' }}>{tx(lang, 'Fiyat yok', 'No price')}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </div>
        <p className="px-4 py-2 text-[11px]" style={{ color: C.muted, borderTop: `1px solid ${C.border}` }}>
          <Tip label={tx(lang, "Başlangıç tarihi talep kartındaki 'İstenen başlangıç' kutusundan değişir", "Change the start date in the order card's 'Wanted start' box")}>
            <span>{tx(lang, 'Renk: kırmızı = geçti / bugün · turuncu ≤ 7 gün · sarı ≤ 30 gün · yeşil daha uzak', 'Colour: red = overdue / today · orange ≤ 7 days · yellow ≤ 30 days · green later')}</span>
          </Tip>
        </p>
      </div>

      {/* ---------- Sağ: seçili iş ilanı ---------- */}
    <div id="offer-view" className="w-full rounded-2xl scroll-mt-3" style={{
      background: 'var(--preview-bg)', minHeight: '85vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'flex-start', padding: '12px 5px'
    }}>


      {/* Navigasyon */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
        <button onClick={() => setCurrent(c => Math.max(0, c - 1))} disabled={current === 0}
          style={{
            background: current === 0 ? 'rgba(255,255,255,0.1)' : 'var(--brand)',
            color: '#fff', border: 'none', borderRadius: '12px',
            padding: '10px 20px', fontSize: '12px', fontWeight: '600',
            cursor: current === 0 ? 'not-allowed' : 'pointer',
            opacity: current === 0 ? 0.4 : 1,
          }}>← </button>

        <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '13px' }}>
          {current + 1} / {sorted.length}
        </span>

        <button onClick={() => setCurrent(c => Math.min(sorted.length - 1, c + 1))} disabled={current === sorted.length - 1}
          style={{
            background: current === sorted.length - 1 ? 'rgba(255,255,255,0.1)' : 'var(--brand)',
            color: '#fff', border: 'none', borderRadius: '12px',
            padding: '10px 20px', fontSize: '12px', fontWeight: '600',
            cursor: current === sorted.length - 1 ? 'not-allowed' : 'pointer',
            opacity: current === sorted.length - 1 ? 0.4 : 1,
          }}> →</button>


        <button onClick={downloadImage}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px',
            background: 'var(--card)',
            color: 'var(--brand)',
            border: '1px solid var(--brand)',
            borderRadius: '12px',
            padding: '10px 16px',
            fontSize: '12px',
            fontWeight: '700',
            cursor: 'pointer',
          }}>
          <Download size={15} />JPG
        </button>

        {/* TR/EN Toggle */}
        <div style={{ display: 'flex', borderRadius: '12px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.2)' }}>
          {(['tr', 'en'] as const).map(l => (
            <button key={l} onClick={() => setReportLang(l)}
              style={{
                padding: '10px 16px',
                fontSize: '12px', fontWeight: '700',
                border: 'none', cursor: 'pointer',
                background: reportLang === l ? 'var(--brand)' : 'rgba(255,255,255,0.1)',
                color: reportLang === l ? '#fff' : 'rgba(255,255,255,0.5)',
                transition: 'all 0.15s',
                letterSpacing: '0.5px',
              }}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>



      {/* Story Kartı */}

      {/* Dar ekranda kartı küçült (JPG yine tam boyut) */}
      <div style={{ width: 390 * cardScale, height: 693 * cardScale }}>
      <div style={{ transform: `scale(${cardScale})`, transformOrigin: 'top left', width: 390 }}>
      <div id="story-card" style={{
        width: '390px',
        height: '693px',
        borderRadius: '24px',
        overflow: 'hidden',
        position: 'relative',
        fontFamily: poppins.style.fontFamily,
        background: 'repeating-linear-gradient(90deg, rgba(255,255,255,0) 0 10px, rgba(200,225,240,0.025) 22px, rgba(255,255,255,0) 34px 44px, rgba(220,235,245,0.015) 54px, rgba(255,255,255,0) 64px 76px), radial-gradient(260px 300px at 100% 30%, rgba(70,110,140,0.45), transparent 70%), linear-gradient(180deg, #1B2A36 0%, #142029 55%, #0E171E 100%)',
        boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: 'column',
      }}>

        {/* Üst turuncu bölüm */}
        <div style={{
          background: 'radial-gradient(180px 140px at 85% 10%, rgba(255,214,170,0.55), transparent 70%), radial-gradient(200px 160px at 0% 100%, rgba(190,60,30,0.45), transparent 70%), linear-gradient(140deg, #F08452 0%, #E8673A 45%, #D4522A 100%)',
          padding: '10px 14px 12px',
          flexShrink: 0,
          borderRadius: '0 0 26px 26px',
          boxShadow: '0 8px 20px rgba(212,82,42,0.25)',
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
        }}>
          {/* Dekoratif daireler */}
          <div style={{ position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
          <div style={{ position: 'absolute', top: 20, right: 20, width: 60, height: 60, borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
          <div style={{ position: 'absolute', top: -25, left: -15, width: 97, height: 97, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.16)' }} />
          {r.employers?.full_name && (
            <div style={{ position: 'absolute', top: 16, right: 16, textAlign: 'right' }}>
              <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '11px', fontWeight: '500' }}>
                - {r.employers.full_name.split(' ')[0]} ..
              </span>
            </div>
          )}

          {/* Logo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '4px' }}>
            <img src="/bondlio-icon.png" alt="Bondlio" style={{ height: '34px', width: 'auto', filter: 'brightness(0) invert(1)', display: 'block' }} />

          </div>

          {/* İş ilanı etiketi */}
          <div style={{
            display: 'inline-block',
            background: 'rgba(255,255,255,0.18)',
            border: '1px solid rgba(255,255,255,0.45)',
            borderRadius: '14px',
            padding: '1px 12px',
            marginBottom: '6px',
          }}>
            <span style={{ color: '#fff', fontSize: '11px', fontWeight: '700', letterSpacing: '2px', textTransform: 'uppercase' }}>
              <span>✦ {L.searching} ✦</span>
            </span>
          </div>

          {/* Hizmet */}
          <div style={{
            width: '100%',
            marginBottom: '6px',
          }}>
            <div style={{
              padding: '2px 4px',
              width: '100%',
            }}>
              <h1 style={{ color: '#fff', fontSize: '26px', fontWeight: '800', lineHeight: '1.1', textTransform: 'uppercase', letterSpacing: '-0.3px', margin: 0, textShadow: '0 2px 10px rgba(120,30,0,0.25)' }}>
                 {reportLang === 'tr' ? r.service?.split('/')[0].trim() : toEn(r.service || '', svcLookup).toUpperCase()}
              </h1>
            </div>
          </div>

          {/* Çalışma şekli */}
          {r.work_type && (
            <div style={{
              display: 'inline-block',
              background: r.work_type === 'Gündüzlü' ? '#DBEAFE' : '#fff',
              borderRadius: '12px',
              padding: '1px 12px',
              boxShadow: '0 2px 8px rgba(120,30,0,0.18)',
              marginTop: '2px',
            }}>
              <span style={{ color: r.work_type === 'Gündüzlü' ? '#1D4ED8' : '#ca4705', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase' }}>
                {reportLang === 'en' ? toEn(r.work_type || '', workLookup).toLocaleUpperCase('en-US') : r.work_type}
                {r.work_type.includes('Gündüzlü') && r.work_start && r.work_end && ` · ${r.work_start.slice(0, 5)}–${r.work_end.slice(0, 5)}`}
              </span>
            </div>
          )}
        </div>

        {/* İçerik */}
        <div style={{ padding: '4px 0', margin: '8px 10px 0', flex: 1, display: 'flex', flexDirection: 'column', background: 'linear-gradient(160deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.12) 100%)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', borderRadius: '18px', border: '1px solid rgba(255,255,255,0.22)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.25), 0 8px 24px rgba(0,0,0,0.25)' }}>

          {/* Lokasyon */}
          {location && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 20px', borderBottom: '1px solid rgba(255,255,255,0.14)' }}>
              <MapPin size={14} color="#F6A27A" />
              <span style={{ fontSize: '15px', fontWeight: '700', color: '#F1F4F7' }}>{location}</span>
            </div>
          )}

          {/* Bilgiler — tablo satırları (hep görünür, boşsa 0 / —) */}
          <Row>
            <Users size={14} color="#F6A27A" />
            <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
              {r.num_kids ?? 0} {L.person}{r.kids_ages ? ` (${L.kids}: ${r.kids_ages})` : ''}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
              <BadgeInfo size={14} color="#F6A27A" />
              <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
                {`${L.age}: `}{r.min_age && r.max_age ? `${r.min_age} - ${r.max_age}` : r.min_age ? `Min ${r.min_age}` : r.max_age ? `Max ${r.max_age}` : '—'}
              </span>
            </span>
          </Row>

          <Row>
            <Globe size={14} color="#F6A27A" />
            <span style={{ fontSize: '12px', color: '#F6A27A', fontWeight: '600' }}>
              {r.desired_nationality?.length ? r.desired_nationality.map(n => reportLang === 'tr' ? n : toEn(n, natLookup)).join(', ') : L.anyNationality}
            </span>
          </Row>

          <Row>
            <Languages size={14} color="#F6A27A" />
            <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
              {r.language_pref?.length ? r.language_pref.map(l => toEn(l, langLookup)).join(', ') : '—'}
            </span>
          </Row>

          <Row>
            <Calendar size={14} color="#F6A27A" />
            <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
              {`${L.start}: `}{r.desired_start ? fmtDate(r.desired_start) : (reportLang === 'tr' ? 'Hemen' : 'ASAP')}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
              <BookOpen size={14} color="#F6A27A" />
              <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
                {r.religion_pref ? (reportLang === 'tr' ? r.religion_pref : toEn(r.religion_pref, relLookup)) : L.religionPreference}
              </span>
            </span>
          </Row>

          <Row>
            <BedDouble size={14} color="#F6A27A" />
            <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
              {r.private_room ? L.privateRoom : (reportLang === 'tr' ? 'Özel Oda Yok' : 'No Private Room')}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
              <PawPrint size={14} color="#F6A27A" />
              <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
                {r.has_pet ? L.petsHome : (reportLang === 'tr' ? 'Evcil Hayvan Yok' : 'No Pets')}
              </span>
            </span>
          </Row>

          <Row>
            <Home size={14} color="#F6A27A" />
            <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
              {r.home_type ? (reportLang === 'en' ? r.home_type.replace('kat)', r.home_type.includes('(1') ? 'floor)' : 'floors)') : r.home_type) : '—'}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
              <UserPlus size={14} color="#F6A27A" />
              <span style={{ fontSize: '12px', color: '#F1F4F7' }}>
                {r.other_help == null ? '—' : r.other_help ? L.otherHelpYes : L.otherHelpNo}
              </span>
            </span>
          </Row>

          {/* Sorumluluklar */}
          {r.responsibilities?.length > 0 && (
            <div style={{ padding: '7px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                <ClipboardList size={14} color="#F6A27A" />
                <span style={{ fontSize: '11px', color: '#B8C4CE', fontWeight: '600', letterSpacing: '0.5px' }}>{L.responsibilities}</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {[...r.responsibilities].sort((a, b) => {
                  const priority = ['Çocuk Bakımı', 'Yaşlı Bakımı', 'Yeni Doğan Bakımı']
                  const ai = priority.findIndex(p => a.includes(p))
                  const bi = priority.findIndex(p => b.includes(p))
                  if (ai === -1 && bi === -1) return 0
                  if (ai === -1) return 1
                  if (bi === -1) return -1
                  return ai - bi
                }).map((resp: string) => {
                  const respItem = respLookup.find(l => l.name === resp)
                  const respLabel = reportLang === 'en' && respItem?.name_en ? respItem.name_en : resp
                  return (
                    <span key={resp} style={{ border: '1px solid rgba(246,162,122,0.75)', background: 'rgba(246,162,122,0.10)', borderRadius: '20px', padding: '2px 10px', fontSize: '11px', color: '#F1F4F7', fontWeight: '500' }}>
                      {respLabel}
                    </span>
                  )
                })}
              </div>
            </div>
          )}

          <div style={{ flex: 1 }} />

          {/* Koşullar */}
          {(!r.smoking_ok || !r.drinking_ok || r.legal_required) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', padding: '7px 20px' }}>
              {!r.smoking_ok && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#FCA5A5', fontSize: '11px', fontWeight: '600', padding: '3px 10px', borderRadius: '20px', border: '1px solid rgba(252,165,165,0.6)', background: 'rgba(255,255,255,0.06)' }}><CigaretteOff size={12} />{L.noSmoking}</span>}
              {!r.drinking_ok && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#FCA5A5', fontSize: '11px', fontWeight: '600', padding: '3px 10px', borderRadius: '20px', border: '1px solid rgba(252,165,165,0.6)', background: 'rgba(255,255,255,0.06)' }}><WineOff size={12} />{L.noAlcohol}</span>}
              {r.legal_required && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#F6A27A', fontSize: '11px', fontWeight: '600', padding: '3px 10px', borderRadius: '20px', border: '1px solid rgba(246,162,122,0.7)', background: 'rgba(255,255,255,0.06)' }}><ShieldCheck size={12} />{L.legal}</span>}
            </div>
          )}

          {/* Maaş */}
          <div style={{ background: 'linear-gradient(135deg, #E8673A 0%, #d4522a 100%)', borderRadius: '16px', margin: '0 10px 8px', padding: '10px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span style={{ color: 'rgba(255, 255, 255, 0.94)', fontSize: '20px', fontWeight: '800' }}>{L.salary}</span>
              <span style={{ color: '#fff', fontSize: '24px', fontWeight: '800', fontFamily: poppins.style.fontFamily }}>
                {r.max_salary ? `${r.max_salary.toLocaleString('tr-TR')} ${r.salary_currency}` : '—'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.2)' }}>
              <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: '14px', fontWeight: '600' }}>{L.allowance}</span>
              <span style={{ color: '#fff', fontSize: '16px', fontWeight: '700', fontFamily: poppins.style.fontFamily }}>
                {r.allowance ? `${r.allowance.toLocaleString('tr-TR')} ${r.allowance_currency || 'TRY'}` : '—'}
              </span>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div style={{
          background: 'transparent',
          padding: '4px 24px 6px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span style={{ color: 'rgba(235,242,247,0.92)', fontSize: '11px', fontWeight: 600 }}><span style={{ color: '#FFC9A8' }}>bondlio</span>.com</span>
          <span style={{ color: 'rgba(235,242,247,0.92)', fontSize: '11px', fontWeight: 600 }}>People <span style={{ color: '#FFC9A8' }}>·</span> Trust <span style={{ color: '#FFC9A8' }}>·</span> Connect</span>
        </div>

      </div>
      </div>
      </div>



    </div>
    </div>
  )
}

function InfoItem({ icon: Icon, value, highlight }: {
  icon: React.ComponentType<{ size?: number; color?: string }>
  value: string
  highlight?: boolean
}) {
  return (
    <div style={{
      background: highlight ? '#FFF3EE' : '#F7F6FB',
      borderRadius: '12px',
      padding: '10px 12px',
      border: highlight ? '1px solid #E8673A' : '1px solid transparent',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <Icon size={14} color={highlight ? '#E8673A' : '#9CA3AF'} />
        <p style={{ fontSize: '13px', fontWeight: '700', color: highlight ? '#E8673A' : '#4A4A4A', margin: 0 }}>{value}</p>
      </div>
    </div>
  )
}
/** One line of the job offer card (always shown, so cards have the same rows). */
function Row({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '7px 20px' }}>
      {children}
    </div>
  )
}
