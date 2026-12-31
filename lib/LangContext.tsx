'use client'

import { createContext, useContext, useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

type Lang = 'tr' | 'en'

type LangContextType = {
  lang: Lang
  toggleLang: () => void
  t: (item: { name: string; name_en?: string }) => string
  userRole: string
  userName: string
  /** admin only: delete, Admin page */
  isAdmin: boolean
  /** admin + staff: income, expenses, fees, commissions */
  canSeeMoney: boolean
  /** aracı girişinin bağlı olduğu aracı kaydı */
  agentId: number | null
}

// Context default:
const LangContext = createContext<LangContextType>({
  lang: 'tr',
  toggleLang: () => { },
  t: (item) => item.name,
  userRole: '',  // ← 'agent' değil ''
  userName: '',
  isAdmin: false,
  canSeeMoney: false,
  agentId: null,
})


export function LangProvider({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const [lang, setLang] = useState<Lang>('tr')

  const [userRole, setUserRole] = useState<string>('')
  const [userName, setUserName] = useState<string>('')
  const [agentId, setAgentId] = useState<number | null>(null)

  useEffect(() => {
    const saved = localStorage.getItem('bondlio_lang') as Lang
    if (saved) setLang(saved)

    const fetchRole = async () => {
      // getSession: çerezden okur, sunucuya gitmez (proxy zaten doğruladı)
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('user_role, full_name, agent_id')
          .eq('id', user.id)
          .single()
        if (profile) { setUserRole(profile.user_role); setUserName(profile.full_name ?? ''); setAgentId(profile.user_role === 'agent' && profile.agent_id != null ? Number(profile.agent_id) : null) }
      }
    }
    fetchRole()
  }, [])

  const toggleLang = () => {
    const next = lang === 'tr' ? 'en' : 'tr'
    setLang(next)
    localStorage.setItem('bondlio_lang', next)
  }

  const t = (item: { name: string; name_en?: string }) => {
    if (lang === 'en' && item.name_en) return item.name_en
    return item.name
  }

  return (
    <LangContext.Provider value={{ lang, toggleLang, t, userRole, userName, isAdmin: userRole === 'admin', canSeeMoney: userRole === 'admin' || userRole === 'staff', agentId }}>
      {children}
    </LangContext.Provider>
  )
}

export function useLang() {
  return useContext(LangContext)
}