'use client'

import { useState, useSyncExternalStore } from 'react'
import Image from 'next/image'
import { Manrope } from 'next/font/google'
import { ArrowRight, ArrowUpRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import './login.css'

const manrope = Manrope({ subsets: ['latin', 'latin-ext'] })

const copy = {
  tr: { title: 'Giriş yap', panel: 'Operasyon paneli', email: 'E-posta', password: 'Şifre', show: 'Şifreyi göster', hide: 'Şifreyi gizle', pending: 'Giriş yapılıyor…', error: 'E-posta veya şifre hatalı.', language: 'Dil' },
  en: { title: 'Sign in', panel: 'Operations dashboard', email: 'Email', password: 'Password', show: 'Show password', hide: 'Hide password', pending: 'Signing in…', error: 'Incorrect email or password.', language: 'Language' },
}

function subscribeLanguage(update: () => void) {
  window.addEventListener('bondlio-language', update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener('bondlio-language', update)
    window.removeEventListener('storage', update)
  }
}

function readLanguage(): keyof typeof copy {
  return localStorage.getItem('bondlio_lang') === 'en' ? 'en' : 'tr'
}

function changeLanguage(lang: keyof typeof copy) {
  localStorage.setItem('bondlio_lang', lang)
  window.dispatchEvent(new Event('bondlio-language'))
}

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)
  const lang = useSyncExternalStore(subscribeLanguage, readLanguage, (): keyof typeof copy => 'tr')
  const text = copy[lang]
  const router = useRouter()
  const supabase = createClient()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(false)

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError(true)
      setLoading(false)
      return
    }

    router.push('/dashboard')
    router.refresh()
  }

  return (
    <main className={`login-screen ${manrope.className}`} lang={lang}>
      <title>{`${text.title} · Bondlio Management`}</title>
      <div className="login-shell">
        <section className="login-brand" aria-label={text.panel}>
          <div className="login-art" aria-hidden="true">
            <div className="login-ring" />
            <div className="login-orbit" />
            <div className="login-mark" />
          </div>
          <p className="login-brandCaption">{text.panel}</p>
        </section>

        <section className="login-access" aria-labelledby="login-title">
          <p className="login-motto" lang="en">Human resources &amp; talent matching</p>
          <div className="login-top">
              <Image className="login-logo" src="/bondlio-logo-light.png" alt="Bondlio" width={160} height={40} preload />
              <div className="login-language" role="group" aria-label={text.language}>
                <button type="button" lang="tr" aria-pressed={lang === 'tr'} onClick={() => changeLanguage('tr')}>TR</button>
                <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => changeLanguage('en')}>EN</button>
              </div>
          </div>
          <div className="login-formWrap">
            <h1 id="login-title">{text.title}</h1>
            <form onSubmit={handleLogin} className="login-form" aria-busy={loading}>
              <div>
                <label htmlFor="login-email">{text.email}</label>
                <div className="login-field">
                  <Mail size={18} aria-hidden="true" />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder={lang === 'tr' ? 'ornek@bondlio.com' : 'example@bondlio.com'}
                    required
                  />
                </div>
              </div>
              <div>
                <label htmlFor="login-password">{text.password}</label>
                <div className="login-field">
                  <LockKeyhole size={18} aria-hidden="true" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                  />
                  <button type="button" className="login-reveal" onClick={() => setShowPassword(value => !value)}
                    aria-label={showPassword ? text.hide : text.show} aria-controls="login-password">
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              {error && <p className="login-error" role="alert">{text.error}</p>}
              <button type="submit" disabled={loading} className="login-submit">
                {loading ? text.pending : text.title}
                <ArrowRight size={19} aria-hidden="true" />
              </button>
            </form>
          </div>
          <footer className="login-footer">
            <a href="https://bondlio.com">bondlio.com <ArrowUpRight size={14} aria-hidden="true" /></a>
            <span lang="en">people <b>·</b> trust <b>·</b> connect</span>
          </footer>
        </section>
      </div>
    </main>
  )
}
