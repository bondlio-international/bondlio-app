import { currentAdmin, supabaseAdmin } from '@/lib/supabase/admin'

// Login management for the Users & Roles screen. Admins only.
//   GET   → e-mail and sign-in info for every login (last sign-in, blocked or not)
//   POST  → create a login with a starting password, role and linked agent
//   PATCH → set a new password, or block / unblock a login

const ROLES = ['admin', 'staff', 'agent']
const noKey = () => Response.json({ error: 'missing_key' }, { status: 501 })
const forbidden = () => Response.json({ error: 'forbidden' }, { status: 403 })

export async function GET() {
  if (!(await currentAdmin())) return forbidden()
  const admin = supabaseAdmin()
  if (!admin) return noKey()
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (error) return Response.json({ error: error.message }, { status: 500 })
  return Response.json(data.users.map(u => ({
    id: u.id,
    email: u.email ?? null,
    last_sign_in_at: u.last_sign_in_at ?? null,
    blocked: !!u.banned_until && new Date(u.banned_until) > new Date(),
  })))
}

export async function POST(req: Request) {
  if (!(await currentAdmin())) return forbidden()
  const admin = supabaseAdmin()
  if (!admin) return noKey()
  const { email, password, full_name, role, agent_id } = await req.json()
  if (!email || !password || String(password).length < 8) {
    return Response.json({ error: 'E-posta ve en az 8 karakterlik şifre gerekli / E-mail and an 8+ character password are required' }, { status: 400 })
  }
  const userRole = ROLES.includes(role) ? role : 'agent'
  const { data, error } = await admin.auth.admin.createUser({
    email: String(email).trim().toLowerCase(), password, email_confirm: true,
    user_metadata: { full_name },
  })
  if (error) return Response.json({ error: error.message }, { status: 400 })
  // The database trigger made a profile with the 'agent' role; set the chosen role, name and agent.
  const { error: e2 } = await admin.from('profiles')
    .update({ user_role: userRole, full_name: full_name ?? null, agent_id: userRole === 'agent' ? (agent_id ?? null) : null, active: true })
    .eq('id', data.user.id)
  if (e2) return Response.json({ error: e2.message }, { status: 500 })
  return Response.json({ id: data.user.id })
}

export async function PATCH(req: Request) {
  const me = await currentAdmin()
  if (!me) return forbidden()
  const admin = supabaseAdmin()
  if (!admin) return noKey()
  const { id, password, blocked } = await req.json()
  if (!id) return Response.json({ error: 'id gerekli / id required' }, { status: 400 })
  if (id === me.user.id && blocked) return Response.json({ error: 'Kendi erişiminizi kapatamazsınız / You cannot block yourself' }, { status: 400 })
  if (password !== undefined && String(password).length < 8) {
    return Response.json({ error: 'Şifre en az 8 karakter olmalı / Password must be at least 8 characters' }, { status: 400 })
  }
  const attrs: { password?: string; ban_duration?: string } = {}
  if (password !== undefined) attrs.password = password
  if (blocked !== undefined) attrs.ban_duration = blocked ? '876000h' : 'none'
  const { error } = await admin.auth.admin.updateUserById(id, attrs)
  if (error) return Response.json({ error: error.message }, { status: 400 })
  // A blocked login also loses its role in the database (get_my_role ignores inactive profiles).
  if (blocked !== undefined) {
    const { error: e2 } = await admin.from('profiles').update({ active: !blocked }).eq('id', id)
    if (e2) return Response.json({ error: e2.message }, { status: 500 })
  }
  return Response.json({ ok: true })
}
