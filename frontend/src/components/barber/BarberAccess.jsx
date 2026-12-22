import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { fetchMyProfile, loginUser, logoutUser } from '../../services/api'
import { ErrorPage } from '../ErrorPage'
import { BarberDashboard } from './BarberDashboard'
import './BarberAccess.css'

export default function BarberAccess() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState(null)
  const [retry, setRetry] = useState(0)
  const [credential, setCredential] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    let active = true
    const expire = () => { setUser(null); setChecking(false) }
    window.addEventListener('sumaq:barber-session-expired', expire)
    fetchMyProfile('barber')
      .then((profile) => { if (active && profile?.role === 'BARBER') setUser(profile) })
      .catch((requestError) => { if (active && requestError.status !== 401) setError(requestError) })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false; window.removeEventListener('sumaq:barber-session-expired', expire) }
  }, [retry])

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(null)
    try {
      const result = await loginUser({ credential, password }, 'barber')
      if (result.user?.role !== 'BARBER') throw new Error('Esta cuenta no tiene acceso a la agenda.')
      setUser(result.user); setPassword(''); navigate('/barbero', { replace: true })
    } catch (requestError) { setError(requestError) }
    finally { setBusy(false) }
  }

  if (checking) return <div className="route-loading" role="status">Verificando sesión…</div>
  if (user) {
    return <BarberDashboard currentUser={user} onLogout={async () => { try { await logoutUser('barber'); setUser(null); navigate('/barbero/login', { replace: true }) } catch (requestError) { setError(requestError) } }} onBackToSite={() => navigate('/')} />
  }
  if (error?.status >= 500) return <ErrorPage code={503} home="/barbero/login" retry={() => { setError(null); setChecking(true); setRetry((value) => value + 1) }} />
  return <main className="barber-access">
    <section className="barber-access-card">
      <Link to="/" className="brand"><img className="brand-image" src="/brand.svg" alt="" width="44" height="44" /><span>SUMAQ<small>BARBER</small></span></Link>
      <h1>Agenda de barberos.</h1><p>Acceso exclusivo al equipo de Sumaq Barber.</p>
      <form onSubmit={submit}>
        <label>Correo o teléfono<input autoComplete="username" value={credential} onChange={(event) => setCredential(event.target.value)} required /></label>
        <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        {error && <p className="barber-access-error" role="alert">{error.message}</p>}
        <button className="error-primary" disabled={busy}>{busy ? 'Validando…' : 'Ingresar a mi agenda'} <ArrowRight size={17} /></button>
      </form>
      {pathname === '/barbero/login' && <Link className="error-secondary" to="/">Volver al inicio</Link>}
    </section>
  </main>
}

