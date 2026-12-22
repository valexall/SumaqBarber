import { ArrowLeft, LogOut, RotateCw } from 'lucide-react'

export function BarberHeader({ barberInitials, currentUser, isShiftActive, setIsShiftActive, isRefreshing, onRefresh, onLogout, onBackToSite }) {
  return <header className="barber-os-header">
    <div className="barber-os-header-left">
      <button type="button" className="barber-back-to-site-btn" onClick={onBackToSite} aria-label="Volver al sitio"><ArrowLeft size={18} /></button>
      <img className="brand-image" src="/brand.svg" alt="Sumaq Barber" width="42" height="42" />
      <div className="barber-profile-pill"><span className="barber-avatar-halo">{barberInitials}</span><div className="barber-profile-meta"><strong>{currentUser?.firstName} {currentUser?.lastName}</strong><small>Barbero</small></div></div>
    </div>
    <div className="barber-os-header-right">
      <button type="button" className={`barber-shift-toggle ${isShiftActive ? 'is-active' : 'is-paused'}`} aria-pressed={isShiftActive} onClick={() => setIsShiftActive(!isShiftActive)}><span className="shift-indicator" />{isShiftActive ? 'En turno' : 'En pausa'}</button>
      <button type="button" className="barber-action-icon-btn" disabled={isRefreshing} onClick={onRefresh} aria-label="Actualizar agenda"><RotateCw size={17} className={isRefreshing ? 'is-spinning' : ''} /></button>
      <button type="button" className="barber-logout-btn" onClick={onLogout}><LogOut size={17} /><span>Salir</span></button>
    </div>
  </header>
}
