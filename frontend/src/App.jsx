import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { SiteHeader } from './components/layout/SiteHeader'
import { ScrollExperience } from './components/landing/ScrollExperience'
import { fetchMyProfile, logoutUser } from './services/api'
import { AppErrorBoundary, ErrorPage, OfflineGate } from './components/ErrorPage'
import './App.css'
import './components/ErrorPage.css'

const loadBooking = () => import('./components/booking/BookingModal').then((module) => ({ default: module.BookingModal }))
const BookingPage = lazy(loadBooking)
const AccountPage = lazy(() => import('./components/account/UserAccountModal').then((module) => ({ default: module.UserAccountModal })))
const BarberAccess = lazy(() => import('./components/barber/BarberAccess'))
const PaymentPage = lazy(() => import('./components/booking/PaymentPage'))

const loading = <div className="route-loading" role="status">Cargando…</div>

function CustomerSite() {
  const navigate = useNavigate()
  const location = useLocation()
  const [currentUser, setCurrentUser] = useState(null)
  const [checking, setChecking] = useState(true)
  const [sessionError, setSessionError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const revision = useRef(0)

  useEffect(() => {
    let active = true
    const initialRevision = revision.current
    const current = () => active && initialRevision === revision.current
    fetchMyProfile('customer')
      .then((user) => { if (current()) setCurrentUser(user?.role === 'CUSTOMER' ? user : null) })
      .catch((error) => { if (current() && error.status !== 401) setSessionError(error) })
      .finally(() => { if (active) setChecking(false) })
    const expired = () => { revision.current += 1; setCurrentUser(null) }
    window.addEventListener('sumaq:customer-session-expired', expired)
    return () => { active = false; window.removeEventListener('sumaq:customer-session-expired', expired) }
  }, [attempt])

  useEffect(() => { if (!location.hash) window.scrollTo({ top: 0, behavior: 'instant' }) }, [location.pathname, location.hash])

  const handleLogin = useCallback((user) => {
    revision.current += 1
    if (user?.role === 'CUSTOMER') setCurrentUser(user)
  }, [])
  const handleLogout = useCallback(async () => {
    await logoutUser('customer')
    revision.current += 1
    setCurrentUser(null)
  }, [])
  const goHome = useCallback(() => navigate('/'), [navigate])
  const openBooking = useCallback((serviceId) => {
    navigate(typeof serviceId === 'string' ? `/reservar?servicio=${encodeURIComponent(serviceId)}` : '/reservar')
  }, [navigate])
  const openAccount = useCallback(() => navigate('/cuenta'), [navigate])
  const retrySession = () => { setChecking(true); setSessionError(null); setAttempt((value) => value + 1) }
  const protectedContent = (component) => checking ? loading : sessionError ? <ErrorPage code={sessionError.status || 503} retry={retrySession} /> : component
  const shell = (content) => <div className="app-shell">
    <a className="skip-link" href="#main-content">Saltar al contenido</a>
    <SiteHeader onOpenBooking={openBooking} onOpenAccount={openAccount} currentUser={currentUser} onPreloadBooking={loadBooking} />
    <main id="main-content"><Suspense fallback={loading}>{content}</Suspense></main>
  </div>

  const legacyRoute = ['#reserva', '#reservar'].includes(location.hash) ? '/reservar'
    : ['#cuenta', '#mi-cuenta'].includes(location.hash) ? '/cuenta'
      : ['#barbero', '#panel-barbero'].includes(location.hash) ? '/barbero' : null

  return <Routes>
    <Route path="/" element={legacyRoute ? <Navigate to={legacyRoute} replace /> : shell(<ScrollExperience onOpenBooking={openBooking} />)} />
    <Route path="/reservar" element={shell(protectedContent(<BookingPage isOpen onClose={goHome} currentUser={currentUser} onLogin={handleLogin} initialServiceId={new URLSearchParams(location.search).get('servicio') || ''} />))} />
    <Route path="/cuenta" element={shell(protectedContent(<AccountPage key={currentUser?.id || 'guest'} isOpen page onClose={goHome} currentUser={currentUser} onLogin={handleLogin} onLogout={handleLogout} onUpdateUser={handleLogin} onOpenBooking={openBooking} />))} />
    <Route path="/pago/resultado" element={shell(protectedContent(currentUser ? <PaymentPage /> : <ErrorPage code={401} home="/cuenta" />))} />
    <Route path="*" element={shell(<ErrorPage code={404} />)} />
  </Routes>
}

export default function App() {
  const { pathname } = useLocation()
  return <OfflineGate><AppErrorBoundary key={pathname}><Suspense fallback={loading}>
    <Routes>
      <Route path="/barbero" element={<BarberAccess />} />
      <Route path="/barbero/login" element={<BarberAccess />} />
      <Route path="*" element={<CustomerSite />} />
    </Routes>
  </Suspense></AppErrorBoundary></OfflineGate>
}
