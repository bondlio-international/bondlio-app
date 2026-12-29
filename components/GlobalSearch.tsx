'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Building2, Globe, Handshake, Inbox, Search, Users, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { norm } from '@/components/FilterCombo'
import { sendToList } from '@/lib/search-handoff'

type Kind = 'employer' | 'candidate' | 'agent' | 'lead' | 'application'
type Entry = { kind: Kind; id: number; name: string; info: string; hay: string; phones: string[] }

const KIND: Record<Kind, { icon: typeof Users; tr: string; en: string; href: string }> = {
  employer: { icon: Building2, tr: 'İşveren', en: 'Employer', href: '/dashboard/employers' },
  candidate: { icon: Users, tr: 'Aday', en: 'Applicant', href: '/dashboard/candidates' },
  agent: { icon: Handshake, tr: 'Aracı', en: 'Agent', href: '/dashboard/agents' },
  lead: { icon: Globe, tr: 'Web · İşveren', en: 'Web · Employer', href: '/dashboard/leads' },
  application: { icon: Inbox, tr: 'Web · Aday', en: 'Web · Applicant', href: '/dashboard/applications' },
}
const MAX_HITS = 12
const FRESH_MS = 60_000

const digits = (s: string) => s.replace(/\D/g, '')
/** 0532…, 90532… ve +90 532… aynı numara sayılır */
const localPhone = (s: string) => digits(s).replace(/^(00)?90(?=\d)/, '').replace(/^0+/, '')

function entry(kind: Kind, id: number, name: string | null, phones: (string | null)[], email: string | null, info: (string | null)[]): Entry {
  const parts = info.filter(Boolean) as string[]
  const numbers = phones.filter(Boolean) as string[]
  return {
    kind, id, name: name || '—',
    info: [...parts, numbers[0]].filter(Boolean).join(' · '),
    hay: norm([name, email, ...parts].filter(Boolean).join(' ')),
    phones: numbers.map(digits),
  }
}

function find(entries: Entry[], query: string): Entry[] {
  const term = query.trim()
  const words = norm(term.replace(/^#/, '')).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const numeric = /^#?[\d\s()+-]+$/.test(term)
  const id = numeric ? Number(term.replace(/^#/, '')) : NaN
  const phone = numeric && !term.startsWith('#') ? localPhone(term) : ''
  const scored: { e: Entry; score: number }[] = []
  for (const e of entries) {
    const name = norm(e.name)
    let score = -1
    if (numeric) {
      if (e.id === id) score = 0
      else if (phone.length >= 3 && e.phones.some(p => p.includes(phone))) score = 1
    } else if (words.every(w => e.hay.includes(w))) {
      score = name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2
    }
    if (score >= 0) scored.push({ e, score })
  }
  return scored.sort((a, b) => a.score - b.score || a.e.name.localeCompare(b.e.name, 'tr')).slice(0, MAX_HITS).map(s => s.e)
}

/** Üst bardaki genel arama: işveren, aday, aracı ve web kayıtları (ad, telefon, e-posta, şehir, #no). Ctrl+K ile açılır. */
export function GlobalSearch() {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const { lang, userRole } = useLang()
  const en = lang === 'en'
  const [query, setQuery] = useState('')
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false) // mobilde büyüteçle açılır
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const loadedAt = useRef(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setExpanded(true); input.current?.focus(); input.current?.select() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => { if (expanded) input.current?.focus() }, [expanded])
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [active])

  const load = async () => {
    if (!userRole || Date.now() - loadedAt.current < FRESH_MS) return
    loadedAt.current = Date.now()
    const latest = { ascending: false }
    const [emp, cand, ag, lead, app] = await Promise.all([
      supabase.from('employers').select('id, full_name, phone, whatsapp_phone, email, city, district').order('id', latest),
      supabase.from('candidates').select('id, full_name, phone, whatsapp_phone, email, nationality, current_city').order('id', latest),
      // Aracılar birbirlerini görmesin
      userRole === 'agent' ? null : supabase.from('agents').select('id, full_name, phone, email, city').order('id', latest),
      // Listeye eklenmiş web kayıtları zaten işveren / aday olarak çıkar
      supabase.from('web_leads').select('id, name, phone, email, city, district').neq('status', 'converted').order('id', latest),
      supabase.from('web_applications').select('id, full_name, phone, email, nationality, current_city').neq('status', 'converted').order('id', latest),
    ])
    if (emp.error || cand.error || ag?.error || lead.error || app.error) { loadedAt.current = 0; setFailed(true); return }
    setFailed(false)
    setEntries([
      ...emp.data.map(r => entry('employer', r.id, r.full_name, [r.phone, r.whatsapp_phone], r.email, [r.city, r.district])),
      ...cand.data.map(r => entry('candidate', r.id, r.full_name, [r.phone, r.whatsapp_phone], r.email, [r.nationality, r.current_city])),
      ...(ag?.data ?? []).map(r => entry('agent', r.id, r.full_name, [r.phone], r.email, [r.city])),
      ...lead.data.map(r => entry('lead', r.id, r.name, [r.phone], r.email, [r.city, r.district])),
      ...app.data.map(r => entry('application', r.id, r.full_name, [r.phone], r.email, [r.nationality, r.current_city])),
    ])
  }

  const term = query.trim()
  const searching = term.length >= 2 || /^#?\d+$/.test(term)
  const hits = useMemo(() => (entries && searching ? find(entries, query) : []), [entries, searching, query])

  const close = () => { setOpen(false); setExpanded(false); setQuery(''); setActive(0); input.current?.blur() }
  const go = (h: Entry | undefined) => {
    if (!h) return
    close()
    if (h.kind === 'lead') sendToList('leads', h.name)
    if (h.kind === 'application') sendToList('applications', h.name)
    const base = KIND[h.kind].href
    router.push(h.kind === 'lead' || h.kind === 'application' ? base : `${base}/${h.id}`)
  }

  const label = en ? 'Search' : 'Genel arama'
  return (
    <>
      <button type="button" aria-label={label} onClick={() => setExpanded(true)}
        className="sm:hidden ml-auto p-1.5 rounded-lg flex-shrink-0" style={{ color: 'var(--tx)' }}>
        <Search size={20} />
      </button>
      <div className={expanded
        ? 'absolute inset-0 z-50 flex items-center px-3 rounded-2xl max-sm:bg-[var(--menu-bg)] sm:static sm:z-auto sm:p-0 sm:flex-1 sm:min-w-0'
        : 'hidden sm:block sm:flex-1 sm:min-w-0'}>
        <div className="relative w-full sm:max-w-md">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
          <input ref={input} type="text" autoComplete="off" value={query} aria-label={label}
            role="combobox" aria-expanded={open && searching} aria-controls="global-search-list"
            placeholder={en ? 'Search name, phone, city or #no…' : 'Ad, telefon, şehir veya #no ara…'}
            className="w-full rounded-xl py-2 pl-9 pr-10 sm:pr-16 text-base sm:text-sm outline-none focus:!border-[var(--brand)]"
            style={{ background: 'var(--bg2)', border: '1px solid var(--line)', color: 'var(--tx)' }}
            onFocus={() => { setOpen(true); load() }}
            onBlur={() => { setOpen(false); if (!query) setExpanded(false) }}
            onChange={e => { setQuery(e.target.value); setOpen(true); setActive(0); load() }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.max(0, Math.min(hits.length - 1, i + 1))) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(0, i - 1)) }
              else if (e.key === 'Enter') { e.preventDefault(); go(hits[active]) }
              else if (e.key === 'Escape') close()
            }} />
          {query || expanded
            ? <button type="button" aria-label={en ? 'Clear' : 'Temizle'} onMouseDown={e => e.preventDefault()} onClick={close}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full" style={{ color: 'var(--muted)' }}><X size={16} /></button>
            : <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded px-1.5 text-[10px] sm:block"
                style={{ border: '1px solid var(--line)', color: 'var(--muted)' }}>Ctrl K</kbd>}
          {open && searching && (
            <ul ref={list} id="global-search-list" role="listbox" onMouseDown={e => e.preventDefault()}
              className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[60vh] overflow-y-auto rounded-xl p-1 shadow-lg"
              style={{ background: 'var(--menu-bg)', border: '1px solid var(--line)' }}>
              {hits.length === 0 && (
                <li className="px-3 py-2 text-sm" style={{ color: 'var(--muted)' }}>
                  {failed ? (en ? 'Could not load, try again' : 'Yüklenemedi, tekrar deneyin')
                    : !entries ? (en ? 'Searching…' : 'Aranıyor…') : (en ? 'No results' : 'Sonuç yok')}
                </li>
              )}
              {hits.map((h, i) => {
                const Icon = KIND[h.kind].icon
                return (
                  <li key={h.kind + h.id} role="option" aria-selected={i === active} onClick={() => go(h)} onMouseEnter={() => setActive(i)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2"
                    style={{ background: i === active ? 'rgba(240,150,110,0.22)' : undefined }}>
                    <Icon size={16} className="shrink-0" color="var(--brand)" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold" style={{ color: 'var(--tx)' }}>{h.name}</span>
                      <span className="block truncate text-xs" style={{ color: 'var(--muted)' }}>{[`#${h.id}`, h.info].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold" style={{ color: 'var(--muted2)' }}>{en ? KIND[h.kind].en : KIND[h.kind].tr}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}
