'use client'

import { useEffect, useMemo, useState } from 'react'
import { Plus, UserPlus, KeyRound, Ban, CheckCircle2, Copy, X, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { askConfirm, notify } from '@/components/Dialogs'
import { C, tx, Card, Empty, fmtDate } from '@/components/ui'

type Profile = { id: string; full_name: string | null; user_role: string; active: boolean | null; agent_id: number | null; created_at: string }
type Agent = { id: number; full_name: string; active: boolean | null }
type AuthInfo = { id: string; email: string | null; last_sign_in_at: string | null; blocked: boolean }

const TINT_USERS = 'rgba(236,234,240,0.13)'
const ROLES: { key: string; tr: string; en: string; color: string; descTr: string; descEn: string }[] = [
  { key: 'admin', tr: 'Admin', en: 'Admin', color: 'var(--brand)', descTr: 'Her şeyi görür ve değiştirir, kullanıcıları yönetir.', descEn: 'Sees and changes everything, manages users.' },
  { key: 'staff', tr: 'Personel', en: 'Staff', color: '#0EA5E9', descTr: 'Para ekranları dahil çalışır; Admin ve kullanıcı ayarlarını görmez.', descEn: 'Works incl. money screens; no Admin or user settings.' },
  { key: 'agent', tr: 'Aracı', en: 'Agent', color: '#c5aefb', descTr: 'Para ekranlarını ve Aracılar listesini görmez.', descEn: 'No money screens and no Agents list.' },
]
const roleOf = (k: string) => ROLES.find(r => r.key === k)

/** 12 characters, no look-alikes (0/O, 1/l). */
function newPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, b => chars[b % chars.length]).join('')
}

async function api(method: string, body?: unknown) {
  const res = await fetch('/api/users', { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

const fieldCls = 'w-full rounded-lg px-3 py-2 text-sm outline-none bg-white'
const fieldStyle = { border: `1px solid ${C.border}`, color: C.text }

export default function UsersPage() {
  const { lang, userRole, isAdmin } = useLang()
  const supabase = useMemo(() => createClient(), [])
  const [me, setMe] = useState('')
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [auth, setAuth] = useState<Record<string, AuthInfo>>({})
  const [keyMissing, setKeyMissing] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [pwFor, setPwFor] = useState<Profile | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!isAdmin) return
    supabase.auth.getSession().then(({ data }) => setMe(data.session?.user.id ?? ''))
    supabase.from('profiles').select('id, full_name, user_role, active, agent_id, created_at').order('created_at')
      .then(({ data, error }) => error ? notify(error.message) : setProfiles(data as Profile[]))
    supabase.from('agents').select('id, full_name, active').order('full_name')
      .then(({ data }) => setAgents((data as Agent[]) ?? []))
    api('GET').then(r => {
      if (r.status === 501) setKeyMissing(true)
      else if (r.ok) setAuth(Object.fromEntries((r.data as AuthInfo[]).map(a => [a.id, a])))
    })
  }, [supabase, reload, isAdmin])

  if (!userRole) return <p className="text-sm" style={{ color: C.muted }}>…</p>
  if (!isAdmin) return <p className="text-sm" style={{ color: C.muted }}>{tx(lang, 'Bu sayfayı sadece admin görebilir.', 'Only admins can see this page.')}</p>

  async function update(p: Profile, patch: Partial<Profile>) {
    const { error } = await supabase.from('profiles').update(patch).eq('id', p.id)
    if (error) return notify(error.message)
    setProfiles(list => list.map(x => (x.id === p.id ? { ...x, ...patch } : x)))
    setSavedId(p.id)
    setTimeout(() => setSavedId(id => (id === p.id ? null : id)), 1500)
  }

  async function setBlocked(p: Profile, blocked: boolean) {
    const who = p.full_name || auth[p.id]?.email || ''
    if (blocked && !(await askConfirm(tx(lang, `${who} artık giriş yapamayacak. Kayıtları silinmez. Devam edilsin mi?`, `${who} will no longer be able to sign in. Their records stay. Continue?`)))) return
    const r = await api('PATCH', { id: p.id, blocked })
    if (!r.ok) return notify(r.data.error ?? String(r.status))
    notify(blocked ? tx(lang, `${who} artık giriş yapamaz.`, `${who} can no longer sign in.`)
      : tx(lang, `${who} yeniden giriş yapabilir.`, `${who} can sign in again.`))
    setReload(x => x + 1)
  }

  const sorted = [...profiles].sort((a, b) =>
    ROLES.findIndex(r => r.key === a.user_role) - ROLES.findIndex(r => r.key === b.user_role)
    || (a.full_name ?? '').localeCompare(b.full_name ?? '', 'tr'))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full sm:w-auto sm:flex-1">
          <h1 className="text-xl font-bold" style={{ color: C.text }}>{tx(lang, 'Kullanıcılar & Roller', 'Users & Roles')}</h1>
          <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Giriş hesapları, roller ve şifreler.', 'Logins, roles and passwords.')}</p>
        </div>
        <button onClick={() => setAdding(true)} disabled={keyMissing}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50" style={{ background: C.brand }}>
          <Plus size={15} /> {tx(lang, 'Kullanıcı ekle', 'Add user')}
        </button>
      </div>

      {keyMissing && (
        <div className="rounded-xl p-3 text-xs" style={{ background: 'rgba(255,248,222,0.13)', border: '1px solid rgba(245,225,164,0.13)', color: C.text }}>
          {tx(lang, 'Kullanıcı eklemek, şifre belirlemek ve erişim kapatmak için Supabase gizli anahtarı tanımlı olmalı: ',
            'To add users, set passwords and block sign-in, the Supabase secret key must be set: ')}
          <b>SUPABASE_SECRET_KEY</b>{' '}
          {tx(lang, '(.env.local ve Vercel → Settings → Environment Variables). Ad ve rol değişikliği şimdiden çalışır.',
            '(.env.local and Vercel → Settings → Environment Variables). Name and role changes already work.')}
        </div>
      )}

      <Card title={tx(lang, 'Kullanıcılar', 'Users')} icon={<ShieldCheck size={16} color={C.brand} />} tint={TINT_USERS}>
        {sorted.length === 0 ? <Empty>{tx(lang, 'Henüz kullanıcı yok.', 'No users yet.')}</Empty> : (
          <div className="divide-y divide-[var(--line)]">
            {sorted.map(p => {
              const a = auth[p.id]
              const self = p.id === me
              const blocked = a?.blocked || p.active === false
              const role = roleOf(p.user_role)
              return (
                <div key={p.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${blocked ? 'opacity-60' : ''}`}>
                  <div className="w-full sm:w-auto sm:flex-1 min-w-0">
                    <input defaultValue={p.full_name ?? ''} aria-label={tx(lang, 'Ad soyad', 'Full name')}
                      onBlur={e => e.target.value.trim() !== (p.full_name ?? '') && update(p, { full_name: e.target.value.trim() })}
                      className="font-semibold text-sm px-2 py-1 -ml-2 rounded-lg border border-transparent hover:border-[var(--line)] focus:border-[var(--brand)] outline-none w-full max-w-xs"
                      style={{ color: C.text }} />
                    <p className="text-xs flex flex-wrap items-center gap-1.5" style={{ color: C.muted }}>
                      <span>{a?.email ?? '—'}</span>
                      {self && <span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: 'rgba(253,231,220,0.13)', color: C.brand }}>{tx(lang, 'siz', 'you')}</span>}
                      {blocked && <span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: 'rgba(254,226,226,0.13)', color: C.red }}>{tx(lang, 'erişim kapalı', 'blocked')}</span>}
                    </p>
                  </div>
                  <select value={p.user_role} disabled={self} aria-label={tx(lang, 'Rol', 'Role')}
                    title={self ? tx(lang, 'Kendi rolünüzü değiştiremezsiniz', 'You cannot change your own role') : role ? tx(lang, role.descTr, role.descEn) : undefined}
                    onChange={e => update(p, { user_role: e.target.value, ...(e.target.value !== 'agent' ? { agent_id: null } : {}) })}
                    className="rounded-lg px-2 py-1.5 text-sm font-semibold bg-white disabled:opacity-70"
                    style={{ border: `1px solid ${C.border}`, color: role?.color ?? C.text }}>
                    {ROLES.map(r => <option key={r.key} value={r.key}>{tx(lang, r.tr, r.en)}</option>)}
                  </select>
                  {p.user_role === 'agent' && (
                    <select value={p.agent_id ?? ''} aria-label={tx(lang, 'Bağlı aracı', 'Linked agent')}
                      title={tx(lang, 'Bu girişin hangi aracı kaydı olduğu', 'Which agent record this login is')}
                      onChange={e => update(p, { agent_id: e.target.value ? Number(e.target.value) : null })}
                      className="rounded-lg px-2 py-1.5 text-sm bg-white max-w-44" style={{ border: `1px solid ${C.border}`, color: C.text }}>
                      <option value="">{tx(lang, 'Aracı kaydı —', 'Agent record —')}</option>
                      {agents.map(ag => <option key={ag.id} value={ag.id}>{ag.full_name}{ag.active === false ? tx(lang, ' (pasif)', ' (inactive)') : ''}</option>)}
                    </select>
                  )}
                  <span className="text-[11px] whitespace-nowrap sm:w-28 sm:text-right" style={{ color: C.muted }}>
                    {tx(lang, 'Son giriş: ', 'Last sign-in: ')}{a ? (a.last_sign_in_at ? fmtDate(a.last_sign_in_at) : tx(lang, 'hiç', 'never')) : '—'}
                  </span>
                  <div className="flex items-center gap-1 ml-auto">
                    {savedId === p.id && <span className="text-xs mr-1" style={{ color: C.green }}>{tx(lang, 'Kaydedildi', 'Saved')}</span>}
                    {!keyMissing && (
                      <>
                        <button onClick={() => setPwFor(p)} title={tx(lang, 'Şifre belirle', 'Set password')}
                          className="p-1.5 rounded-lg hover:bg-[rgba(253,231,220,0.13)]" style={{ color: C.muted }}><KeyRound size={16} /></button>
                        {!self && (blocked
                          ? <button onClick={() => setBlocked(p, false)} title={tx(lang, 'Erişimi aç', 'Unblock')} className="p-1.5 rounded-lg hover:bg-green-50" style={{ color: C.green }}><CheckCircle2 size={16} /></button>
                          : <button onClick={() => setBlocked(p, true)} title={tx(lang, 'Erişimi kapat', 'Block sign-in')} className="p-1.5 rounded-lg hover:bg-red-50 hover:text-red-500" style={{ color: C.muted }}><Ban size={16} /></button>)}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Card title={tx(lang, 'Roller ne görür?', 'What does each role see?')} tint={TINT_USERS}>
        <div className="p-4 grid sm:grid-cols-3 gap-3">
          {ROLES.map(r => (
            <div key={r.key} className="rounded-xl p-3" style={{ border: `1px solid ${C.border}` }}>
              <p className="text-sm font-semibold" style={{ color: r.color }}>{tx(lang, r.tr, r.en)}</p>
              <p className="text-xs mt-1" style={{ color: C.text }}>{tx(lang, r.descTr, r.descEn)}</p>
            </div>
          ))}
        </div>
        <p className="px-4 pb-3 text-[11px]" style={{ color: C.muted }}>
          {tx(lang, 'Ayrılan biri için “Erişimi kapat” kullanın; kayıtları silinmez. Herkes kendi şifresini Profilim’den değiştirebilir.',
            'Use “Block sign-in” for someone who leaves; their records stay. Everyone can change their own password in My profile.')}
        </p>
      </Card>

      {adding && <AddUser agents={agents} onClose={() => setAdding(false)}
        onSaved={text => { setAdding(false); notify(text); setReload(x => x + 1) }} />}
      {pwFor && <SetPassword profile={pwFor} email={auth[pwFor.id]?.email ?? ''} onClose={() => setPwFor(null)}
        onSaved={text => { setPwFor(null); notify(text) }} />}
    </div>
  )
}

function Modal({ title, icon, onClose, children, footer }: { title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(0,0,0,.35)' }} onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-5 py-3 rounded-t-2xl" style={{ background: TINT_USERS, borderBottom: `1px solid ${C.border}` }}>
          {icon}
          <p className="font-semibold flex-1 text-sm" style={{ color: C.text }}>{title}</p>
          <button onClick={onClose} aria-label="Close"><X size={18} color={C.muted} /></button>
        </div>
        <div className="p-5 space-y-3">{children}</div>
        <div className="flex justify-end gap-2 px-5 pb-5">{footer}</div>
      </div>
    </div>
  )
}

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { lang } = useLang()
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex gap-1 mt-1">
      <input value={value} onChange={e => onChange(e.target.value)} className={`${fieldCls} flex-1 min-w-0 font-mono`} style={fieldStyle} autoComplete="off" />
      <button type="button" onClick={() => onChange(newPassword())} className="px-3 rounded-lg text-xs font-semibold" style={fieldStyle}>{tx(lang, 'Oluştur', 'Generate')}</button>
      <button type="button" onClick={() => { navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1200) }}
        title={tx(lang, 'Kopyala', 'Copy')} className="px-2.5 rounded-lg" style={fieldStyle}>{copied ? '✓' : <Copy size={14} />}</button>
    </div>
  )
}

const btnGhost = 'px-4 py-2 rounded-xl text-sm font-semibold'
const btnMain = 'px-4 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50'

function AddUser({ agents, onClose, onSaved }: { agents: Agent[]; onClose: () => void; onSaved: (t: string) => void }) {
  const { lang } = useLang()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('agent')
  const [agent, setAgent] = useState<number | null>(null)
  const [password, setPassword] = useState(newPassword)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!name.trim() || !email.trim()) return setError(tx(lang, 'Ad ve e-posta gerekli.', 'Name and e-mail are required.'))
    if (password.length < 8) return setError(tx(lang, 'Şifre en az 8 karakter olmalı.', 'Password must be at least 8 characters.'))
    setSaving(true); setError('')
    const r = await api('POST', { email, password, full_name: name.trim(), role, agent_id: agent })
    setSaving(false)
    if (!r.ok) return setError(r.data.error ?? String(r.status))
    onSaved(tx(lang, `${name.trim()} eklendi. Giriş bilgilerini kendisine iletin: ${email.trim()} — şifreyi Profilim’den değiştirebilir.`,
      `${name.trim()} was added. Send them their sign-in: ${email.trim()} — they can change the password in My profile.`))
  }

  const label = 'text-xs font-semibold block'
  return (
    <Modal title={tx(lang, 'Kullanıcı ekle', 'Add user')} icon={<UserPlus size={16} color={C.brand} />} onClose={onClose}
      footer={<>
        <button onClick={onClose} disabled={saving} className={btnGhost} style={fieldStyle}>{tx(lang, 'Vazgeç', 'Cancel')}</button>
        <button onClick={save} disabled={saving} className={btnMain} style={{ background: C.brand }}>{saving ? tx(lang, 'Ekleniyor…', 'Adding…') : tx(lang, 'Ekle', 'Add')}</button>
      </>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className={label} style={{ color: C.text }}>{tx(lang, 'Ad soyad', 'Full name')} *
          <input value={name} onChange={e => setName(e.target.value)} className={`${fieldCls} mt-1`} style={fieldStyle} autoFocus />
        </label>
        <label className={label} style={{ color: C.text }}>{tx(lang, 'E-posta', 'E-mail')} *
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} className={`${fieldCls} mt-1`} style={fieldStyle} />
        </label>
        <label className={label} style={{ color: C.text }}>{tx(lang, 'Rol', 'Role')}
          <select value={role} onChange={e => setRole(e.target.value)} className={`${fieldCls} mt-1`} style={fieldStyle}>
            {ROLES.map(r => <option key={r.key} value={r.key}>{tx(lang, r.tr, r.en)}</option>)}
          </select>
        </label>
        {role === 'agent' && (
          <label className={label} style={{ color: C.text }}>{tx(lang, 'Aracı kaydı', 'Agent record')}
            <select value={agent ?? ''} onChange={e => setAgent(e.target.value ? Number(e.target.value) : null)} className={`${fieldCls} mt-1`} style={fieldStyle}>
              <option value="">—</option>
              {agents.filter(a => a.active !== false).map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="text-[11px]" style={{ color: C.muted }}>{tx(lang, roleOf(role)!.descTr, roleOf(role)!.descEn)}</p>
      <label className={label} style={{ color: C.text }}>{tx(lang, 'Başlangıç şifresi', 'Starting password')}
        <PasswordField value={password} onChange={setPassword} />
      </label>
      <p className="text-[11px]" style={{ color: C.muted }}>{tx(lang, 'Şifreyi kopyalayıp kişiye güvenli bir yoldan iletin. Kişi girişten sonra Profilim’den değiştirebilir.',
        'Copy the password and send it to the person safely. They can change it in My profile after signing in.')}</p>
      {error && <p className="text-xs rounded-lg p-2" style={{ background: 'rgba(254,226,226,0.13)', color: C.red }}>{error}</p>}
    </Modal>
  )
}

function SetPassword({ profile, email, onClose, onSaved }: { profile: Profile; email: string; onClose: () => void; onSaved: (t: string) => void }) {
  const { lang } = useLang()
  const [password, setPassword] = useState(newPassword)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const who = profile.full_name || email
  async function save() {
    setSaving(true); setError('')
    const r = await api('PATCH', { id: profile.id, password })
    setSaving(false)
    if (!r.ok) return setError(r.data.error ?? String(r.status))
    onSaved(tx(lang, `${who} için yeni şifre kaydedildi. Kendisine iletin.`, `New password saved for ${who}. Send it to them.`))
  }
  return (
    <Modal title={`${tx(lang, 'Şifre belirle', 'Set password')} · ${who}`} icon={<KeyRound size={16} color={C.brand} />} onClose={onClose}
      footer={<>
        <button onClick={onClose} disabled={saving} className={btnGhost} style={fieldStyle}>{tx(lang, 'Vazgeç', 'Cancel')}</button>
        <button onClick={save} disabled={saving || password.length < 8} className={btnMain} style={{ background: C.brand }}>{saving ? '…' : tx(lang, 'Kaydet', 'Save')}</button>
      </>}>
      <p className="text-xs" style={{ color: C.muted }}>{tx(lang, 'Şifresini unutan biri için yeni şifre belirleyin. Eski şifre artık çalışmaz.', 'Set a new password for someone who forgot theirs. The old one stops working.')}</p>
      <PasswordField value={password} onChange={setPassword} />
      {error && <p className="text-xs rounded-lg p-2" style={{ background: 'rgba(254,226,226,0.13)', color: C.red }}>{error}</p>}
    </Modal>
  )
}
