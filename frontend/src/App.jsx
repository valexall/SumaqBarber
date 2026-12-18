import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { SiteHeader } from './components/layout/SiteHeader'
import { ScrollExperience } from './components/landing/ScrollExperience'
import { fetchMyProfile, logoutUser } from './services/api'
import './App.css'

const loadBooking = () => import('./components/booking/BookingModal').then((module) => ({ default: module.BookingModal }))
const BookingPage = lazy(loadBooking)
const UserAccountModal = lazy(() => import('./components/account/UserAccountModal').then((module) => ({ default: module.UserAccountModal })))
const BarberDashboard = lazy(() => import('./components/barber/BarberDashboard').then((module) => ({ default: module.BarberDashboard })))

const readCachedUser = () => {
  try { return JSON.parse(sessionStorage.getItem('sumaq_user') || 'null') } catch { return null }
}

const adminPortalUrl = import.meta.env.VITE_ADMIN_URL || (import.meta.env.DEV ? 'http://localhost:4174' : '')

function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [currentUser, setCurrentUser] = useState(readCachedUser)
  const [isSessionLoading, setIsSessionLoading] = useState(true)
  const revision = useRef(0)

  const storeUser = useCallback((user) => {
    setCurrentUser(user || null)
    try {
      if (user) sessionStorage.setItem('sumaq_user', JSON.stringify(user))
      else sessionStorage.removeItem('sumaq_user')
    } catch { /* Session remains usable without storage. */ }
  }, [])

  useEffect(() => {
    let active = true
    const initialRevision = revision.current
    fetchMyProfile()
      .then((user) => { if (active && revision.current === initialRevision) storeUser(user) })
      .catch(() => { if (active && revision.current === initialRevision) storeUser(null) })
      .finally(() => { if (active) setIsSessionLoading(false) })
    const clearExpiredSession = () => { revision.current += 1; storeUser(null) }
    window.addEventListener('sumaq:session-expired', clearExpiredSession)
    return () => { active = false; window.removeEventListener('sumaq:session-expired', clearExpiredSession) }
  }, [storeUser])

  useEffect(() => {
    if (!location.hash) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname, location.hash])

  const handleLogin = useCallback((user) => { revision.current += 1; storeUser(user) }, [storeUser])
  const handleLogout = useCallback(async () => {
    revision.current += 1
    try { await logoutUser() } catch { /* Clear local state even when the server is unavailable. */ }
    storeUser(null)
  }, [storeUser])

  const openBarber = useCallback(() => navigate('/barbero'), [navigate])
  const openPanel = useCallback(() => {
    if (['OWNER', 'ADMIN'].includes(currentUser?.role) && adminPortalUrl) window.location.assign(adminPortalUrl)
    else openBarber()
  }, [currentUser?.role, openBarber])
  const openBooking = useCallback((serviceId) => {
    if (currentUser?.role === 'BARBER') { openBarber(); return }
    navigate(typeof serviceId === 'string' ? `/reservar?servicio=${encodeURIComponent(serviceId)}` : '/reservar')
  }, [currentUser?.role, navigate, openBarber])
  const openAccount = useCallback(() => navigate('/cuenta'), [navigate])
  const goHome = useCallback(() => navigate('/'), [navigate])
  const isStaff = ['BARBER', 'OWNER', 'ADMIN'].includes(currentUser?.role)
  const loading = <div className="route-loading" role="status">Cargando…</div>

  const shell = (content) => (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Saltar al contenido</a>
      <SiteHeader onOpenBooking={openBooking} onOpenAccount={openAccount} onOpenBarber={openPanel} currentUser={currentUser} onPreloadBooking={loadBooking} />
      <main id="main-content"><Suspense fallback={loading}>{content}</Suspense></main>
    </div>
  )

  const legacyRoute = ['#reserva', '#reservar'].includes(location.hash) ? '/reservar'
    : ['#cuenta', '#mi-cuenta'].includes(location.hash) ? '/cuenta'
      : ['#barbero', '#panel-barbero'].includes(location.hash) ? '/barbero' : null

  return (
    <Routes>
      <Route path="/" element={legacyRoute ? <Navigate to={legacyRoute} replace /> : shell(<ScrollExperience onOpenBooking={openBooking} />)} />
      <Route path="/reservar" element={shell(isSessionLoading ? loading : currentUser?.role === 'BARBER' ? <Navigate to="/barbero" replace /> : (
        <BookingPage isOpen onClose={goHome} currentUser={currentUser} onLogin={handleLogin} initialServiceId={new URLSearchParams(location.search).get('servicio') || ''} />
      ))} />
      <Route path="/cuenta" element={shell(isSessionLoading ? loading : (
        <UserAccountModal key={currentUser?.id || 'guest'} isOpen page onClose={goHome} currentUser={currentUser} onLogin={handleLogin} onLogout={handleLogout} onUpdateUser={storeUser} onOpenBooking={openBooking} onOpenBarber={openPanel} />
      ))} />
      <Route path="/barbero" element={isSessionLoading ? loading : isStaff ? (
        <Suspense fallback={loading}><BarberDashboard currentUser={currentUser} onLogout={async () => { await handleLogout(); goHome() }} onBackToSite={goHome} adminPortalUrl={adminPortalUrl} /></Suspense>
      ) : <Navigate to="/cuenta" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
