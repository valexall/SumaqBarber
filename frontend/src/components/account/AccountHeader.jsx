import { X, User } from 'lucide-react'
export function AccountHeader({ currentUser, roleBadgeLabel, initials, onRequestClose }) {
  return <div className="account-header">
    <div className="account-profile-summary"><div className="account-avatar">{currentUser ? initials : <User size={20} />}</div>
      <div className="account-info"><span className="account-badge">{roleBadgeLabel}</span><h2 id="account-modal-title">{currentUser ? `${currentUser.firstName} ${currentUser.lastName || ''}`.trim() : 'Mi cuenta'}</h2><p className="account-meta">{currentUser ? <><span>{currentUser.email}</span>{currentUser.phone && <span>· {currentUser.phone}</span>}</> : 'Consulta tus citas y tus datos.'}</p></div>
    </div><button type="button" className="account-close-btn" onClick={onRequestClose} aria-label="Volver al inicio"><X size={18} /></button>
  </div>
}
