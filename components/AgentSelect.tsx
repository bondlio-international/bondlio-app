'use client'

import { useEffect, useState } from 'react'
import { Handshake } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { tx } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'

type A = { id: number; full_name: string; active: boolean | null }

/** Pasif aracılar yeni seçimlere kapalıdır. */
export function AgentSelect({ value, onChange, lang }: { value: number | string | null | undefined; onChange: (id: number | null) => void; lang: string }) {
  const { userRole, agentId } = useLang()
  const isAgent = userRole === 'agent'
  const [initial] = useState(value)
  const [agents, setAgents] = useState<A[]>([])
  useEffect(() => {
    let alive = true
    createClient().from('agents').select('id, full_name, active').order('full_name')
      .then(({ data }) => { if (alive) setAgents((data ?? []) as A[]) })
    return () => { alive = false }
  }, [])
  const inactiveSelection = agents.find(a => a.active === false && String(a.id) === String(value))
  return (
    <div>
      <label className="flex items-center gap-1 text-xs font-medium text-gray-500 mb-1">
        <Handshake size={12} /> {tx(lang, 'Getiren aracı', 'Referring agent')}
      </label>
      {isAgent && initial ? (
        // Komisyon bu alandan doğar: aracısı belli kaydı aracı değiştiremez; aracısız kayıtta (web başvurusu) kendi adını seçebilir
        <p className="w-full px-3 py-2 rounded-lg text-sm truncate" style={{ border: '1px solid var(--line)', color: 'var(--muted2)', background: 'var(--bg2)' }}>
          {agents.find(a => String(a.id) === String(value))?.full_name ?? tx(lang, 'Aracı yok (doğrudan)', 'No agent (direct)')}
        </p>
      ) : <SearchSelect value={value ?? ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
        className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ border: '1px solid var(--line)', color: 'var(--tx)' }}>
        <option value="">{tx(lang, '— Aracı yok (doğrudan)', '— No agent (direct)')}</option>
        {inactiveSelection && (
          <option value={inactiveSelection.id} hidden disabled>
            {inactiveSelection.full_name}{tx(lang, ' (pasif)', ' (inactive)')}
          </option>
        )}
        {agents.filter(a => a.active !== false && (!isAgent || a.id === agentId)).map(a => (
          <option key={a.id} value={a.id}>{a.full_name}</option>
        ))}
      </SearchSelect>}
    </div>
  )
}
