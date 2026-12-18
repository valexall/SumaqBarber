import { ArrowUpRight, Menu, Scissors, User, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

export function SiteHeader({ onOpenBooking, onOpenAccount, onOpenBarber, currentUser, onPreloadBooking }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()
  const isStaff = ['BARBER', 'OWNER', 'ADMIN'].includes(currentUser?.role)
  const closeMobile = () => setMobileOpen(false)
  const openBooking = () => { closeMobile(); onOpenBooking() }
  const openAccount = () => { closeMobile(); onOpenAccount() }
  const openPanel = () => { closeMobile(); onOpenBarber() }

  return (
    <header className="site-header">
      <Link className="brand" to="/" aria-label="Sumaq Barber, inicio" onClick={closeMobile}>
        <span className="brand-mark"><Scissors size={19} strokeWidth={1.8} /></span>
        <span>SUMAQ<small>BARBER</small></span>
      </Link>
      <nav id="main-navigation" className={`desktop-nav ${mobileOpen ? 'is-open' : ''}`} aria-label="Navegación principal">
        <Link to="/" onClick={closeMobile} aria-current={pathname === '/' ? 'page' : undefined}>Inicio</Link>
        <a href="/#servicios" onClick={closeMobile}>Servicios</a>
        <a href="/#experiencia" onClick={closeMobile}>Experiencia</a>
        <a href="/#visitanos" onClick={closeMobile}>Visítanos</a>
        <button type="button" className="mobile-nav-account" onClick={openAccount}><User size={17} /> Mi cuenta</button>
        <button type="button" className="mobile-nav-booking" onClick={isStaff ? openPanel : openBooking}>{isStaff ? 'Mi panel' : 'Reservar cita'}</button>
      </nav>
      <div className="header-actions">
        <button type="button" className="header-account-btn" onClick={openAccount} aria-label={currentUser ? `Cuenta de ${currentUser.firstName}` : 'Mi cuenta'}>
          <User size={17} /><span>{currentUser?.firstName || 'Mi cuenta'}</span>
        </button>
        <button type="button" className="header-cta" onClick={isStaff ? openPanel : openBooking} onPointerEnter={isStaff ? undefined : onPreloadBooking} onFocus={isStaff ? undefined : onPreloadBooking}>
          {isStaff ? 'Mi panel' : 'Reservar'} <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
      <button className="mobile-menu" type="button" aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={mobileOpen} aria-controls="main-navigation" onClick={() => setMobileOpen((open) => !open)}>{mobileOpen ? <X size={22} /> : <Menu size={22} />}</button>
    </header>
  )
}
