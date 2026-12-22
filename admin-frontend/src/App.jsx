import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronRight, LayoutDashboard, LogOut, Menu, Scissors, Users, UserRound, X, ArrowUpRight, CreditCard } from 'lucide-react'
import { getProfile, login, logout } from './services/api'
import { AppErrorBoundary, ErrorPage, OfflineGate } from './ErrorPage'
import './ErrorPage.css'

const Pages = lazy(() => import('./AdminPages'))
const staffRoles = ['OWNER', 'ADMIN']
const routes = [
  { to: '/', label: 'Resumen', icon: LayoutDashboard },
  { to: '/appointments', label: 'Agenda', icon: CalendarDays },
  { to: '/team', label: 'Equipo', icon: Users },
  { to: '/customers', label: 'Clientes', icon: UserRound },
  { to: '/services', label: 'Servicios', icon: Scissors },
  { to: '/payments', label: 'Pagos', icon: CreditCard },
]

function Brand() {
  return <div className="brand-lockup"><img src="/brand.svg" width="44" height="44" alt="" /><span>SUMAQ<small>BARBER</small></span></div>
}

function LoginPage({ onLogin }) {
  const [credential, setCredential] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const submit = async (event) => {
    event.preventDefault()
    if (loading) return
    setError('')
    setLoading(true)
    try {
      const user = await login(credential, password)
      if (!staffRoles.includes(user?.role)) {
        throw new Error('Esta cuenta no tiene acceso administrativo.')
      }
      onLogin(user)
      if (pathname === '/login') navigate('/', { replace: true })
    } catch (requestError) { setError(requestError.message) }
    finally { setLoading(false) }
  }

  return (
    <main className="login-shell">
      <section className="login-panel">
        <Brand />
        <div className="login-heading"><h1>Administración.</h1><p>Accede a la operación de Sumaq Barber.</p></div>
        <form onSubmit={submit} className="login-form">
          <label htmlFor="adminCredential">Correo o teléfono<input id="adminCredential" value={credential} onChange={(event) => setCredential(event.target.value)} required autoComplete="username" /></label>
          <label htmlFor="adminPassword">Contraseña<input id="adminPassword" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" disabled={loading}>{loading ? 'Validando…' : 'Entrar al panel'} <ChevronRight size={18} /></button>
        </form>
      </section>
      <aside className="login-aside" aria-hidden="true"><img src="/images/studio.webp" alt="" /><span>SUMAQ<br />BARBER.</span></aside>
    </main>
  )
}

function Shell({ user, onLogout, children }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const title = routes.find((route) => route.to === pathname)?.label || 'Administración'
  const handleLogout = async () => { if (await onLogout()) navigate('/login', { replace: true }) }
  const publicUrl = import.meta.env.VITE_PUBLIC_URL || (import.meta.env.DEV ? 'http://localhost:5173' : '')
  return (
    <div className="admin-shell" onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}>
      {open && <button className="nav-scrim" aria-label="Cerrar navegación" onClick={() => setOpen(false)} />}
      <aside id="admin-sidebar" className={`sidebar ${open ? 'sidebar--open' : ''}`}>
        <Brand />
        <nav aria-label="Administración">{routes.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}><Icon size={19} strokeWidth={1.8} />{label}</NavLink>)}</nav>
        <div className="sidebar-bottom">
          {publicUrl && <a className="site-link" href={publicUrl}>Web de reservas <ArrowUpRight size={15} /></a>}
          <div className="user-chip"><span className="avatar">{user.firstName?.[0]}{user.lastName?.[0]}</span><div><strong>{user.firstName} {user.lastName}</strong><small>{user.role === 'OWNER' ? 'Propietario' : 'Administrador'}</small></div></div>
          <button className="logout-button" onClick={handleLogout}><LogOut size={17} /> Cerrar sesión</button>
        </div>
      </aside>
      <main className="admin-main" id="main-content">
        <header className="topbar">
          <div className="topbar-start"><button className="mobile-menu" onClick={() => setOpen(!open)} aria-label={open ? 'Cerrar navegación' : 'Abrir navegación'} aria-expanded={open} aria-controls="admin-sidebar">{open ? <X /> : <Menu />}</button><span>{title}</span></div>
          <time>{new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' }).format(new Date())}</time>
        </header>
        <Suspense fallback={<p className="loading-line" role="status">Cargando…</p>}>{children}</Suspense>
      </main>
    </div>
  )
}

function AdminAccess() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(true)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => {
    let active = true
    const expire = () => setUser(null)
    window.addEventListener('sumaq:session-expired', expire)
    getProfile()
      .then((profile) => { if (active && staffRoles.includes(profile?.role)) setUser(profile) })
      .catch((requestError) => { if (active && requestError.status !== 401) setError(requestError) })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false; window.removeEventListener('sumaq:session-expired', expire) }
  }, [attempt])
  const handleLogout = async () => {
    try { await logout(); setUser(null); return true }
    catch (requestError) { setError(requestError); return false }
  }
  if (pathname !== '/login' && !routes.some((route) => route.to === pathname)) return <ErrorPage code={404} />
  if (checking) return <div className="loading-screen" role="status">Verificando acceso…</div>
  if (error) return <ErrorPage code={error.status || 503} retry={() => { setError(null); setChecking(true); setAttempt((value) => value + 1) }} />
  if (!user) return <LoginPage onLogin={setUser} />
  return <Shell user={user} onLogout={handleLogout}><Routes>{routes.map(({ to }) => <Route key={to} path={to} element={<Pages route={to} />} />)}<Route path="/login" element={<Navigate to="/" replace />} /><Route path="*" element={<ErrorPage code={404} />} /></Routes></Shell>
}

export default function App() {
  return <OfflineGate><AppErrorBoundary><AdminAccess /></AppErrorBoundary></OfflineGate>
}
