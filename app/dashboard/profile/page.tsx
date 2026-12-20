'use client'

import { useEffect, useState } from 'react'
import { UserRound, KeyRound, Languages } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { notify } from '@/components/Dialogs'
import { C, tx, Card } from '@/components/ui'

const ROLE: Record<string, [string, string]> = { admin: ['Admin', 'Admin'], staff: ['Personel', 'Staff'], agent: ['Aracı', 'Agent'] }

export default function ProfilePage() {
  const supabase = createClient()
  const { lang, toggleLang, userName, userRole } = useLang()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changePassword = async () => {
    if (pw.length < 8) return notify(tx(lang, 'Şifre en az 8 karakter olmalı.', 'Password must be at least 8 characters.'))
    if (pw !== pw2) return notify(tx(lang, 'Şifreler aynı değil.', 'Passwords do not match.'))
    setSaving(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setSaving(false)
    if (error) return notify(error.message)
    setPw(''); setPw2('')
    notify(tx(lang, 'Şifreniz değiştirildi.', 'Your password has been changed.'))
  }

  const role = ROLE[userRole]
  const input = 'w-full rounded-lg px-3 py-2 text-sm outline-none mt-1'
  const inputStyle = { border: `1px solid ${C.border}`, color: C.text }
  const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex justify-between gap-3 px-4 py-2.5 text-sm">
      <span style={{ color: C.muted }}>{label}</span>
      <span className="font-medium text-right" style={{ color: C.text }}>{value || '—'}</span>
    </div>
  )

  return (
    <div className="space-y-4 max-w-xl">
      <h1 className="text-xl font-bold" style={{ color: C.text }}>{tx(lang, 'Profilim', 'My profile')}</h1>

      <Card title={tx(lang, 'Hesap bilgileri', 'Account details')} icon={<UserRound size={16} color={C.brand} />}>
        <div className="divide-y divide-[var(--line)]" style={{ borderColor: C.border }}>
          {Row({ label: tx(lang, 'Ad soyad', 'Full name'), value: userName })}
          {Row({ label: tx(lang, 'E-posta', 'Email'), value: email })}
          {Row({ label: tx(lang, 'Rol', 'Role'), value: role ? tx(lang, role[0], role[1]) : '' })}
        </div>
        <p className="px-4 pb-3 text-[11px]" style={{ color: C.muted }}>
          {tx(lang, 'Ad ve rol değişikliği için admin ile görüşün.', 'Ask an admin to change your name or role.')}
        </p>
      </Card>

      <Card title={tx(lang, 'Dil', 'Language')} icon={<Languages size={16} color={C.brand} />}>
        <div className="p-4 flex gap-2">
          {(['tr', 'en'] as const).map(l => (
            <button key={l} onClick={() => lang !== l && toggleLang()}
              className="px-4 py-2 rounded-xl text-sm font-semibold"
              style={lang === l ? { background: C.brand, color: '#fff' } : { border: `1px solid ${C.border}`, color: C.text }}>
              {l === 'tr' ? 'Türkçe' : 'English'}
            </button>
          ))}
        </div>
      </Card>

      <Card title={tx(lang, 'Şifre değiştir', 'Change password')} icon={<KeyRound size={16} color={C.brand} />}>
        <div className="p-4 space-y-3">
          <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Yeni şifre', 'New password')}
            <input type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} className={input} style={inputStyle} />
          </label>
          <label className="block text-xs font-semibold" style={{ color: C.text }}>{tx(lang, 'Yeni şifre (tekrar)', 'New password (again)')}
            <input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} className={input} style={inputStyle} />
          </label>
          <button onClick={changePassword} disabled={saving || !pw}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50" style={{ background: C.brand }}>
            {saving ? '…' : tx(lang, 'Şifreyi değiştir', 'Change password')}
          </button>
        </div>
      </Card>
    </div>
  )
}
