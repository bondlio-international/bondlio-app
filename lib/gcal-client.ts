'use client'

/** Browser → /api/gcal. Senkron arka planda çalışır; Google'daki bir sorun kaydetmeyi asla engellemez. */
export async function gcal<T = Record<string, unknown>>(payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch('/api/gcal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as T }
}

const lang = () => (typeof localStorage !== 'undefined' && localStorage.getItem('bondlio_lang') === 'en' ? 'en' : 'tr')

export const gcalSyncNow = () => gcal({ action: 'syncAll', lang: lang() })

let timer: ReturnType<typeof setTimeout> | null = null
/** Tarih değiştiren her kayıttan sonra çağrılır; art arda değişiklikleri 4 sn'de bir senkrona toplar. */
export function gcalSyncSoon() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    gcalSyncNow().then(r => {
      // 501 = henüz kurulmadı, 403 = agent (senkronu admin / personel yapar): sessizce geç
      if (!r.ok && r.status !== 501 && r.status !== 403) console.warn('Google Calendar sync failed', r.data)
    }).catch(() => {})
  }, 4000)
}
