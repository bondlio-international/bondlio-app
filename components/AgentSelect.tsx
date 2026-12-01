'use client'

import { useEffect, useState } from 'react'
import { Handshake } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { tx } from '@/components/ui'

type A = { id: number; full_name: string; active: boolean | null }

/** "Getiren aracı" seçimi: aktif aracılar üstte, pasifler işaretli. */
export function AgentSelect({ value, onChange, lang }: { value: number | string | null | undefined; onChange: (id: number | null) => void; lang: string }) {
  const [agents, setAgents] = useState<A[]>([])
  useEffect(() => {
    let alive = true
    createClient().from('agents').select('id, full_name, active').order('active', { ascending: false }).order('full_name')
      .then(({ data }) => { if (alive) setAgents((data ?? []) as A[]) })
    return () => { alive = false }
  }, [])
  return (
    <div>
      <label className="flex items-center gap-1 text-xs font-medium text-gray-500 mb-1">
        <Handshake size={12} /> {tx(lang, 'Getiren aracı', 'Referring agent')}
      </label>
      <select value={value ?? ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
        className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ border: '1px solid #ede9e3', color: '#4A4A4A' }}>
        <option value="">{tx(lang, '— Aracı yok (doğrudan)', '— No agent (direct)')}</option>
        {agents.map(a => (
          <option key={a.id} value={a.id}>{a.full_name}{a.active === false ? tx(lang, ' (pasif)', ' (inactive)') : ''}</option>
        ))}
      </select>
    </div>
  )
}
