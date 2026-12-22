'use client'

import { useEffect, useSyncExternalStore } from 'react'

// Açık kartın adı (işveren / aday / aracı): sekme başlığında bölüm adından önce yazılır
let current: string | null = null
const listeners = new Set<() => void>()
const set = (v: string | null) => { current = v; listeners.forEach(l => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Kart sayfaları kendi adını bildirir; sayfadan çıkınca silinir. */
export function usePageName(name: string | null | undefined) {
  useEffect(() => {
    set(name || null)
    return () => set(null)
  }, [name])
}

/** Sekme başlığı: "Emre Tunalı · İşverenler · Bondlio Management" */
export function PageTitle({ section }: { section?: string }) {
  const name = useSyncExternalStore(subscribe, () => current, () => null)
  return <title>{[name, section, 'Bondlio Management'].filter(Boolean).join(' · ')}</title>
}
