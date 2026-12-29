import { useEffect, useRef } from 'react'

type WebList = 'leads' | 'applications'

// Web kayıtlarının kendi sayfası yok: genel arama, seçilen adı listenin arama kutusuna taşır.
// Kişisel bilgi adres çubuğuna yazılmasın diye URL yerine burada tutulur.
let pending: { list: WebList; text: string; takenAt?: number } | null = null
// Sayfa açılırken içerik yeniden kurulabiliyor (dashboard/template.tsx); ad ilk okumadan sonra kısa süre daha geçerli kalır
const KEEP_MS = 2000
const EVENT = 'bondlio-search-handoff'

export function sendToList(list: WebList, text: string) {
  pending = { list, text }
  window.dispatchEvent(new Event(EVENT))
}

export function useSearchHandoff(list: WebList, onText: (text: string) => void) {
  const handler = useRef(onText)
  useEffect(() => { handler.current = onText })
  useEffect(() => {
    const take = () => {
      if (pending?.list !== list) return
      pending.takenAt ??= Date.now()
      if (Date.now() - pending.takenAt > KEEP_MS) { pending = null; return }
      handler.current(pending.text)
    }
    take()
    window.addEventListener(EVENT, take)
    return () => window.removeEventListener(EVENT, take)
  }, [list])
}
