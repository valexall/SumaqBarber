import { ArrowLeft, ArrowUpRight, LogOut, RotateCw, Scissors, Calendar, Users } from 'lucide-react'

export function BarberHeader({
  barberInitials, currentUser, isShiftActive, setIsShiftActive, isRefreshing,
  onRefresh, onLogout, onBackToSite, activeSection, setActiveSection, adminPortalUrl, canManageHere
}) {
  const isAdmin = ['OWNER', 'ADMIN'].includes(currentUser?.role)
  return (
    <header className="barber-os-header">
      <div className="barber-os-header-left">
        <button type="button" className="barber-back-to-site-btn" onClick={onBackToSite} aria-label="Volver al sitio"><ArrowLeft size={18} /></button>
        <div className="barber-profile-pill"><span className="barber-avatar-halo">{barberInitials}</span><div className="barber-profile-meta"><strong>{currentUser?.firstName} {currentUser?.lastName}</strong><small>{isAdmin ? 'Administración' : 'Barbero'}</small></div></div>
      </div>
      {canManageHere && <nav className="barber-os-nav-tabs" aria-label="Gestión"><button type="button" className={`barber-nav-tab ${activeSection === 'AGENDA' ? 'is-active' : ''}`} onClick={() => setActiveSection('AGENDA')}><Calendar size={16} /> Agenda</button><button type="button" className={`barber-nav-tab ${activeSection === 'BARBERS' ? 'is-active' : ''}`} onClick={() => setActiveSection('BARBERS')}><Scissors size={16} /> Equipo</button><button type="button" className={`barber-nav-tab ${activeSection === 'CUSTOMERS' ? 'is-active' : ''}`} onClick={() => setActiveSection('CUSTOMERS')}><Users size={16} /> Clientes</button></nav>}
      <div className="barber-os-header-right">
        {isAdmin && adminPortalUrl && <a href={adminPortalUrl} className="barber-nav-tab">Administración <ArrowUpRight size={15} /></a>}
        <button type="button" className={`barber-shift-toggle ${isShiftActive ? 'is-active' : 'is-paused'}`} aria-pressed={isShiftActive} onClick={() => setIsShiftActive(!isShiftActive)}><span className="shift-indicator" />{isShiftActive ? 'En turno' : 'En pausa'}</button>
        <button type="button" className="barber-action-icon-btn" disabled={isRefreshing} onClick={onRefresh} aria-label="Actualizar agenda"><RotateCw size={17} className={isRefreshing ? 'is-spinning' : ''} /></button>
        <button type="button" className="barber-logout-btn" onClick={onLogout}><LogOut size={17} /><span>Salir</span></button>
      </div>
    </header>
  )
}
