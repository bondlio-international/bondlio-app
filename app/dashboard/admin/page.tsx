'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Plus, Trash2, Check, X, Palette, Pencil } from 'lucide-react'
import { useLang } from '@/lib/LangContext'
import { getLabels } from '@/lib/i18n'
import { useLookups } from '@/lib/useLookups'
import { ExchangeRates } from '@/components/ExchangeRates'
import { GoogleCalendarAdmin } from '@/components/GoogleCalendarAdmin'
import { askConfirm, notify } from '@/components/Dialogs'

type LookupRow = {
    id: number
    name: string
    name_en?: string
    color?: string
    code?: string
    symbol?: string
    active?: boolean
    sort_order?: number
    parent_id?: number | null
}

type TableConfig = {
    key: string
    label: string
    labelEn: string
    /** lookups.type */
    type: string
    /** rows belong to a parent of this type (cities → countries) */
    parentType?: string
    hasColor?: boolean
    hasCode?: boolean
    hasSymbol?: boolean
    hasNameEn?: boolean
}

const TABLES: TableConfig[] = [
    { key: 'countries', label: 'Ülkeler', labelEn: 'Countries', type: 'countries', hasNameEn: true },
    { key: 'cities', label: 'Şehirler', labelEn: 'Cities', type: 'cities', hasNameEn: true, parentType: 'countries' },
    { key: 'nationalities', label: 'Uyruklar', labelEn: 'Nationalities', type: 'nationalities', hasNameEn: true },
    { key: 'sources', label: 'Kaynaklar', labelEn: 'Sources', type: 'sources', hasNameEn: true },
    { key: 'services', label: 'Hizmetler', labelEn: 'Services', type: 'services', hasNameEn: true },
    { key: 'categories', label: 'Kategoriler', labelEn: 'Categories', type: 'categories', hasNameEn: true },
    { key: 'currencies', label: 'Para Birimleri', labelEn: 'Currencies', type: 'currencies', hasCode: true, hasSymbol: true },
    { key: 'availability', label: 'Müsaitlik', labelEn: 'Availability', type: 'availability', hasColor: true, hasNameEn: true },
    { key: 'legal_status', label: 'Yasal Durum', labelEn: 'Legal Status', type: 'legal_status', hasColor: true, hasNameEn: true },
    { key: 'work_types', label: 'Çalışma Şekli', labelEn: 'Work Types', type: 'work_types', hasNameEn: true },
    { key: 'religions', label: 'Dinler', labelEn: 'Religions', type: 'religions', hasNameEn: true },
    { key: 'languages', label: 'Diller', labelEn: 'Languages', type: 'languages', hasNameEn: true },
    { key: 'accounts', label: 'Hesaplar', labelEn: 'Accounts', type: 'accounts', hasNameEn: true },
    { key: 'request_stages', label: 'Talep Aşamaları', labelEn: 'Request Stages', type: 'request_stages', hasColor: true, hasNameEn: true },
    { key: 'match_status', label: 'Eşleşme Durumu', labelEn: 'Match Status', type: 'match_status', hasColor: true, hasNameEn: true },
    { key: 'departure_reasons', label: 'Ayrılma Sebepleri', labelEn: 'Departure Reasons', type: 'departure_reasons', hasNameEn: true },
]

// Sol menüdeki gruplar ('rates' = Kurlar sekmesi)
const GROUPS: { tr: string; en: string; keys: string[] }[] = [
    { tr: 'Kişi & Konum', en: 'People & Place', keys: ['countries', 'cities', 'nationalities', 'languages', 'religions', 'legal_status'] },
    { tr: 'İş & Eşleşme', en: 'Jobs & Matching', keys: ['services', 'work_types', 'availability', 'request_stages', 'match_status', 'departure_reasons', 'sources'] },
    { tr: 'Para', en: 'Money', keys: ['currencies', 'rates', 'categories', 'accounts'] },
    { tr: 'Entegrasyon', en: 'Integrations', keys: ['gcal'] },
]

export default function AdminPage() {
    const supabase = createClient()
    const { lang } = useLang()
    const { reload: reloadLookups } = useLookups()
    const labels = getLabels(lang)
    const L = { ...labels, ...labels.admin }
    const [activeTab, setActiveTab] = useState(TABLES[0].key)
    const [data, setData] = useState<Record<string, LookupRow[]>>({})
    const [loading, setLoading] = useState<Record<string, boolean>>({})
    const [editingId, setEditingId] = useState<number | null>(null)
    const [editForm, setEditForm] = useState<Partial<LookupRow>>({})
    const [newForm, setNewForm] = useState<Partial<LookupRow>>({})
    const [showNew, setShowNew] = useState(false)
    const [parents, setParents] = useState<LookupRow[]>([])
    const [counts, setCounts] = useState<Record<string, number>>({})

    const loadCounts = async () => {
        const { data: all } = await supabase.from('lookups').select('type')
        const c: Record<string, number> = {}
        for (const x of all ?? []) c[x.type] = (c[x.type] ?? 0) + 1
        setCounts(c)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
    useEffect(() => { loadCounts() }, [])

    const activeConfig = TABLES.find(t => t.key === activeTab)!

    useEffect(() => {
        if (activeTab !== 'rates' && activeTab !== 'gcal' && !data[activeTab]) fetchTable(activeTab)
    }, [activeTab])

    const fetchTable = async (key: string) => {
        const config = TABLES.find(t => t.key === key)!
        setLoading(l => ({ ...l, [key]: true }))
        const { data: rows } = await supabase
            .from('lookups')
            .select('id, name, name_en, color, code, symbol, active, sort_order, parent_id')
            .eq('type', config.type)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true })
        if (rows) setData(d => ({ ...d, [key]: rows }))
        if (config.parentType) {
            const { data: p } = await supabase.from('lookups').select('id, name, name_en, sort_order')
                .eq('type', config.parentType).eq('active', true).order('sort_order').order('name')
            if (p) setParents(p)
        }
        setLoading(l => ({ ...l, [key]: false }))
    }

    const handleSaveEdit = async (row: LookupRow) => {
        const { name, name_en, color, code, symbol, sort_order, parent_id, active } = editForm
        const { error } = await supabase.from('lookups').update({ name, name_en, color, code, symbol, sort_order, parent_id: parent_id ?? null, active: active ?? true }).eq('id', row.id)
        if (error) return notify(error.message)
        setEditingId(null)
        fetchTable(activeTab)

        reloadLookups()
        loadCounts()
    }

    const handleDelete = async (id: number) => {
        if (!await askConfirm(L.deleteConfirm)) return
        await supabase.from('lookups').delete().eq('id', id)
        fetchTable(activeTab)

        reloadLookups()
        loadCounts()
    }

    const handleAdd = async () => {
        if (!newForm.name) return notify(L.nameRequired)
        const maxOrder = Math.max(0, ...(data[activeTab] ?? []).map(r => r.sort_order ?? 0))
        await supabase.from('lookups').insert({ ...newForm, type: activeConfig.type, sort_order: newForm.sort_order ?? maxOrder + 1, active: true })
        setNewForm({})
        setShowNew(false)
        fetchTable(activeTab)

        reloadLookups()
        loadCounts()
    }


    const rows = data[activeTab] ?? []

    return (
        <div>
            <div className="bg-white rounded-2xl px-4 py-3 mb-3 flex items-center gap-3" style={{ border: '1px solid var(--line)' }}>
                <h2 className="text-lg font-bold" style={{ color: 'var(--tx)' }}>{L.title}</h2>
                <span className="text-sm text-gray-400">{L.subtitle}</span>
            </div>

            <div className="flex flex-col md:flex-row gap-3 md:items-start">
            {/* Telefonda: liste seçimi açılır menü */}
            <select value={activeTab} onChange={e => { setActiveTab(e.target.value); setShowNew(false); setEditingId(null) }}
                className="md:hidden w-full px-3 py-2.5 rounded-xl text-sm font-semibold outline-none bg-white"
                style={{ border: '1px solid var(--line)', color: 'var(--brand)' }}>
                {GROUPS.map(g => (
                    <optgroup key={g.tr} label={lang === 'en' ? g.en : g.tr}>
                        {g.keys.map(k => {
                            const t = TABLES.find(x => x.key === k)
                            const label = k === 'rates' ? (lang === 'en' ? 'Exchange Rates' : 'Kurlar') : k === 'gcal' ? 'Google Calendar' : (lang === 'en' ? t!.labelEn : t!.label)
                            return <option key={k} value={k}>{label}{k !== 'rates' && k !== 'gcal' && counts[t!.type] ? ` (${counts[t!.type]})` : ''}</option>
                        })}
                    </optgroup>
                ))}
            </select>
            {/* Sol: tablo listesi (SMT gibi) */}
            <nav className="hidden md:block bg-white rounded-2xl p-2 w-56 flex-shrink-0 sticky top-0" style={{ border: '1px solid var(--line)' }}>
                {GROUPS.map(g => (
                    <div key={g.tr} className="mb-2 last:mb-0">
                        <p className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>{lang === 'en' ? g.en : g.tr}</p>
                        {g.keys.map(k => {
                            const t = TABLES.find(x => x.key === k)
                            const label = k === 'rates' ? (lang === 'en' ? 'Exchange Rates' : 'Kurlar') : k === 'gcal' ? 'Google Calendar' : (lang === 'en' ? t!.labelEn : t!.label)
                            const on = activeTab === k
                            return (
                                <button key={k} onClick={() => { setActiveTab(k); setShowNew(false); setEditingId(null) }}
                                    className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-sm transition-colors"
                                    style={on ? { background: 'rgba(253,241,236,0.13)', color: 'var(--brand)', fontWeight: 600 } : { color: 'var(--muted2)' }}>
                                    <span className="truncate">{label}</span>
                                    {k !== 'rates' && k !== 'gcal' && <span className="text-xs" style={{ color: 'var(--muted)' }}>{counts[t!.type] ?? ''}</span>}
                                </button>
                            )
                        })}
                    </div>
                ))}
            </nav>

            <div className="flex-1 min-w-0">
            {activeTab === 'gcal' ? <GoogleCalendarAdmin lang={lang} /> : activeTab === 'rates' ? <ExchangeRates lang={lang} /> : (
            <div className="bg-white rounded-2xl overflow-hidden" style={{ border: '1px solid var(--line)' }}>
                <div className="overflow-x-auto">

                    {/* Başlık */}
                    <div className="flex items-center justify-between px-4 py-3"
                        style={{ borderBottom: '1px solid var(--line)', background: 'var(--bg2)' }}>
                        <span className="text-sm font-semibold" style={{ color: 'var(--tx)' }}>
                            {lang === 'en' ? activeConfig.labelEn : activeConfig.label}
                            <span className="ml-2 text-xs font-normal text-gray-400">({rows.length} {L.records})</span>
                        </span>
                        <button
                            onClick={() => { setShowNew(true); setNewForm({}) }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white"
                            style={{ background: 'var(--brand)' }}>
                            <Plus size={13} /> {L.newRecord}
                        </button>
                    </div>

                    {/* Yeni satır formu */}
                    {showNew && (
                        <div className="flex items-center gap-2 px-4 py-3"
                            style={{ borderBottom: '1px solid var(--line)', background: 'rgba(255,250,248,0.13)' }}>
                            <input
                                value={newForm.name ?? ''}
                                onChange={e => setNewForm(f => ({ ...f, name: e.target.value }))}
                                placeholder={L.namePlaceholder}
                                className="flex-1 px-3 py-1.5 rounded-lg text-sm outline-none"
                                style={{ border: '1px solid var(--brand)', color: 'var(--tx)', minWidth: 0 }}
                                onKeyDown={e => e.key === 'Enter' && handleAdd()}
                                autoFocus
                            />
                            {activeConfig.hasNameEn && (
                                <input
                                    value={newForm.name_en ?? ''}
                                    onChange={e => setNewForm(f => ({ ...f, name_en: e.target.value }))}
                                    placeholder="English name"
                                    className="flex-1 px-3 py-1.5 rounded-lg text-sm outline-none"
                                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                                />
                            )}
                            {activeConfig.parentType && (
                                <select
                                    value={newForm.parent_id ?? ''}
                                    onChange={e => setNewForm(f => ({ ...f, parent_id: e.target.value ? Number(e.target.value) : null }))}
                                    className="w-40 px-3 py-1.5 rounded-lg text-sm outline-none"
                                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                                    <option value="">{lang === 'en' ? 'All countries' : 'Tüm ülkeler'}</option>
                                    {parents.map(pr => <option key={pr.id} value={pr.id}>{lang === 'en' ? (pr.name_en || pr.name) : pr.name}</option>)}
                                </select>
                            )}
                            {activeConfig.hasCode && (
                                <input
                                    value={newForm.code ?? ''}
                                    onChange={e => setNewForm(f => ({ ...f, code: e.target.value }))}
                                    placeholder={L.codePlaceholder}
                                    className="w-20 px-3 py-1.5 rounded-lg text-sm outline-none"
                                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                                />
                            )}
                            {activeConfig.hasSymbol && (
                                <input
                                    value={newForm.symbol ?? ''}
                                    onChange={e => setNewForm(f => ({ ...f, symbol: e.target.value }))}
                                    placeholder={L.symbolPlaceholder}
                                    className="w-16 px-3 py-1.5 rounded-lg text-sm outline-none"
                                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                                />
                            )}
                            <input
                                type="number"
                                value={newForm.sort_order ?? ''}
                                onChange={e => setNewForm(f => ({ ...f, sort_order: Number(e.target.value) }))}
                                placeholder={L.order}
                                className="w-28 px-3 py-1.5 rounded-lg text-sm outline-none"
                                style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                            />
                            {activeConfig.hasColor && (
                                <div className="flex items-center gap-1.5">
                                    <Palette size={14} color="var(--muted)" />
                                    <input
                                        type="color"
                                        value={newForm.color ?? 'var(--muted2)'}
                                        onChange={e => setNewForm(f => ({ ...f, color: e.target.value }))}
                                        className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                                    />
                                </div>
                            )}
                            <button onClick={handleAdd}
                                className="p-1.5 rounded-lg hover:bg-green-50 transition-colors">
                                <Check size={16} color="#10B981" />
                            </button>
                            <button onClick={() => setShowNew(false)}
                                className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                <X size={16} color="var(--muted)" />
                            </button>
                        </div>
                    )}

                    {/* Tablo */}
                    {loading[activeTab] ? (
                        <div className="p-12 text-center text-gray-400"> {L.loading} </div>
                    ) : (
                        <table className="w-full">
                            <thead>
                                <tr style={{ borderBottom: '1px solid #f5a2a2', background: 'rgba(255,242,242,0.13)', color: '#89a2cd' }}>
                                    <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide">ID</th>
                                    <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide"> {L.name} </th>
                                    {activeConfig.hasCode && <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide"> {L.code} </th>}
                                    {activeConfig.hasSymbol && <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide"> {L.symbol} </th>}
                                    {activeConfig.hasNameEn && (<th className="text-left px-4 py-2 text-xs font-semibold tracking-wide"> {L.english} </th>)}
                                    {activeConfig.parentType && <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide">{lang === 'en' ? 'Country' : 'Ülke'}</th>}
                                    {activeConfig.hasColor && <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide"> {L.color} </th>}
                                    <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide"> {L.active} </th>
                                    <th className="text-left px-4 py-2 text-xs font-semibold tracking-wide"> {L.order} </th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-gray-400">Kayıt yok.</td>
                                    </tr>
                                ) : rows.map(row => (
                                    <tr key={row.id}
                                        style={{ borderBottom: '1px solid var(--line2)' }}
                                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,250,248,0.13)'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                        <td className="px-4 py-2.5">
                                            <span className="text-xs font-mono" style={{ color: 'var(--muted)' }}>#{row.id}</span>
                                        </td>
                                        <td className="px-4 py-2.5">
                                            {editingId === row.id ? (
                                                <input
                                                    value={editForm.name ?? ''}
                                                    onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                                                    className="px-2 py-1 rounded text-sm outline-none w-full"
                                                    style={{ border: '1px solid var(--brand)', color: 'var(--tx)' }}
                                                    autoFocus
                                                />
                                            ) : (
                                                <span className="text-sm" style={{ color: 'var(--tx)' }}>{row.name}</span>
                                            )}
                                        </td>

                                        {activeConfig.hasNameEn && (
                                            <td className="px-4 py-2.5">
                                                {editingId === row.id ? (
                                                    <input
                                                        value={editForm.name_en ?? ''}
                                                        onChange={e => setEditForm(f => ({ ...f, name_en: e.target.value }))}
                                                        placeholder="English name"
                                                        className="px-2 py-1 rounded text-sm outline-none w-32"
                                                        style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                                                    />
                                                ) : (
                                                    <span className="text-xs" style={{ color: 'var(--muted)' }}>{row.name_en ?? '—'}</span>
                                                )}
                                            </td>
                                        )}
                                        {activeConfig.parentType && (
                                            <td className="px-4 py-2.5">
                                                {editingId === row.id ? (
                                                                                    <select
                                    value={editForm.parent_id ?? ''}
                                    onChange={e => setEditForm(f => ({ ...f, parent_id: e.target.value ? Number(e.target.value) : null }))}
                                    className="px-2 py-1 rounded-lg text-sm outline-none"
                                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
                                    <option value="">{lang === 'en' ? 'All countries' : 'Tüm ülkeler'}</option>
                                    {parents.map(pr => <option key={pr.id} value={pr.id}>{lang === 'en' ? (pr.name_en || pr.name) : pr.name}</option>)}
                                </select>
                                                ) : (
                                                    <span className="text-xs" style={{ color: 'var(--muted2)' }}>
                                                        {(() => { const pr = parents.find(x => x.id === row.parent_id); return pr ? (lang === 'en' ? (pr.name_en || pr.name) : pr.name) : (lang === 'en' ? 'All countries' : 'Tüm ülkeler') })()}
                                                    </span>
                                                )}
                                            </td>
                                        )}
                                        {activeConfig.hasCode && (
                                            <td className="px-4 py-2.5">
                                                {editingId === row.id ? (
                                                    <input
                                                        value={editForm.code ?? ''}
                                                        onChange={e => setEditForm(f => ({ ...f, code: e.target.value }))}
                                                        className="px-2 py-1 rounded text-sm outline-none w-20"
                                                        style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                                                    />
                                                ) : (
                                                    <span className="text-xs" style={{ color: 'var(--muted)' }}>{row.code}</span>
                                                )}
                                            </td>
                                        )}
                                        {activeConfig.hasSymbol && (
                                            <td className="px-4 py-2.5">
                                                {editingId === row.id ? (
                                                    <input
                                                        value={editForm.symbol ?? ''}
                                                        onChange={e => setEditForm(f => ({ ...f, symbol: e.target.value }))}
                                                        className="px-2 py-1 rounded text-sm outline-none w-16"
                                                        style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                                                    />
                                                ) : (
                                                    <span className="text-xs" style={{ color: 'var(--muted)' }}>{row.symbol}</span>
                                                )}
                                            </td>
                                        )}
                                        {activeConfig.hasColor && (
                                            <td className="px-4 py-2.5">
                                                {editingId === row.id ? (
                                                    <input
                                                        type="color"
                                                        value={editForm.color ?? 'var(--muted2)'}
                                                        onChange={e => setEditForm(f => ({ ...f, color: e.target.value }))}
                                                        className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                                                    />
                                                ) : (
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-4 h-4 rounded-full" style={{ background: row.color ?? 'var(--muted2)' }} />
                                                        <span className="text-xs" style={{ color: 'var(--muted)' }}>{row.color}</span>
                                                    </div>
                                                )}
                                            </td>
                                        )}
                                        <td className="px-4 py-2.5">
                                            {/* Aktif/Pasif sadece düzenleme modunda değişir (yanlış tıklamaya karşı) */}
                                            {editingId === row.id ? (
                                                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: 'var(--tx)' }}>
                                                    <input type="checkbox" checked={editForm.active ?? true}
                                                        onChange={e => setEditForm(f => ({ ...f, active: e.target.checked }))} />
                                                    {(editForm.active ?? true) ? L.active : L.passive}
                                                </label>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full text-xs"
                                                    style={{
                                                        background: row.active ? 'rgba(220,252,231,0.13)' : 'color-mix(in srgb, #ee9a9a 18%, transparent)',
                                                        color: row.active ? '#8bd1a5' : 'var(--ink-late)'
                                                    }}>
                                                    {row.active ? L.active : L.passive}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5">
                                            {editingId === row.id ? (
                                                <input
                                                    type="number"
                                                    value={editForm.sort_order ?? 0}
                                                    onChange={e => setEditForm(f => ({ ...f, sort_order: Number(e.target.value) }))}
                                                    className="px-2 py-1 rounded text-sm outline-none w-16"
                                                    style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}
                                                />
                                            ) : (
                                                <span className="text-xs" style={{ color: 'var(--muted)' }}>{row.sort_order}</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <div className="flex gap-1 justify-end">
                                                {editingId === row.id ? (
                                                    <>
                                                        <button onClick={() => handleSaveEdit(row)}
                                                            className="p-1.5 rounded-lg hover:bg-green-50 transition-colors">
                                                            <Check size={14} color="#10B981" />
                                                        </button>
                                                        <button onClick={() => setEditingId(null)}
                                                            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                                            <X size={14} color="var(--muted)" />
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <button
                                                            onClick={() => { setEditingId(row.id); setEditForm(row) }}
                                                            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                                                            <Pencil size={14} color="var(--muted2)" />
                                                        </button>
                                                        <button onClick={() => handleDelete(row.id)}
                                                            className="p-1.5 rounded-lg hover:bg-red-50 transition-colors">
                                                            <Trash2 size={14} color="#f7a2a2" />
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
            )}
            </div>
            </div>
        </div>
    )
}
