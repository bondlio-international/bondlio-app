'use client'

// In-app confirm / alert dialogs.
// Browser confirm()/alert() are silently dismissed in some embedded browsers (confirm returns false at once),
// which made deletes "do nothing". These render inside the page instead and work everywhere.

import { useEffect, useState } from 'react'
import { AlertTriangle, Info } from 'lucide-react'

type Req = { kind: 'confirm' | 'alert'; message: string; resolve: (ok: boolean) => void }
let push: ((r: Req) => void) | null = null
const queue: Req[] = []

/** Ask the user to confirm. Resolves true on "Evet / OK". */
export function askConfirm(message: string): Promise<boolean> {
  return new Promise(resolve => {
    const r: Req = { kind: 'confirm', message, resolve }
    if (push) push(r); else queue.push(r)
  })
}

/** Show a message (errors etc.). */
export function notify(message: string): Promise<void> {
  return new Promise(resolve => {
    const r: Req = { kind: 'alert', message, resolve: () => resolve() }
    if (push) push(r); else queue.push(r)
  })
}

/** Mount once (dashboard layout). */
export function DialogHost({ lang }: { lang: string }) {
  // Mount öncesi sıraya girenler ilk durumla alınır
  const [items, setItems] = useState<Req[]>(() => queue.splice(0))
  useEffect(() => {
    push = r => setItems(list => [...list, r])
    return () => { push = null }
  }, [])
  const cur = items[0]

  useEffect(() => {
    if (!cur) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false)
      if (e.key === 'Enter') close(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!cur) return null
  function close(ok: boolean) {
    cur.resolve(ok)
    setItems(list => list.slice(1))
  }
  const isConfirm = cur.kind === 'confirm'
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.35)' }} onMouseDown={() => close(false)}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5" onMouseDown={e => e.stopPropagation()}>
        <div className="flex gap-3">
          {isConfirm ? <AlertTriangle size={20} color="#F59E0B" className="flex-shrink-0 mt-0.5" /> : <Info size={20} color="#9dc1fb" className="flex-shrink-0 mt-0.5" />}
          <p className="text-sm whitespace-pre-wrap" style={{ color: 'var(--tx)' }}>{cur.message}</p>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          {isConfirm && (
            <button onClick={() => close(false)} className="px-4 py-1.5 rounded-xl text-sm font-medium"
              style={{ background: 'var(--bg2)', color: 'var(--tx)', border: '1px solid var(--line)' }}>
              {lang === 'en' ? 'Cancel' : 'Vazgeç'}
            </button>
          )}
          <button autoFocus onClick={() => close(true)} className="px-4 py-1.5 rounded-xl text-sm font-semibold text-white" style={{ background: 'var(--brand)' }}>
            {isConfirm ? (lang === 'en' ? 'Yes' : 'Evet') : 'OK'}
          </button>
        </div>
      </div>
    </div>
  )
}
