import { useState, useEffect, useRef } from 'react'
import {
  LogOut,
  PlusCircle,
  AlertCircle,
  CheckCircle2,
  CalendarDays,
  User
} from 'lucide-react'
import {
  fetchMyAppointments,
  cancelUserAppointment,
  updateMyProfile
} from '../../services/api'
import { AccountHeader } from './AccountHeader'
import { AccountGuestLogin } from './AccountGuestLogin'
import { AccountAppointmentsTab } from './AccountAppointmentsTab'
import { AccountProfileTab } from './AccountProfileTab'
import { useDialogFocus } from '../../hooks/useDialogFocus'
import './UserAccountModal.css'

export function UserAccountModal({
  isOpen,
  onClose,
  currentUser,
  onLogin,
  onLogout,
  onUpdateUser,
  onOpenBooking,
  onOpenBarber
}) {
  const [activeTab, setActiveTab] = useState('appointments')

  const [appointments, setAppointments] = useState([])
  const [isLoadingAppointments, setIsLoadingAppointments] = useState(() => Boolean(currentUser))
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const [editFirstName, setEditFirstName] = useState(currentUser?.firstName || '')
  const [editLastName, setEditLastName] = useState(currentUser?.lastName || '')
  const [editPhone, setEditPhone] = useState(currentUser?.phone || '')
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [cancelingId, setCancelingId] = useState(null)
  const [pendingCancellationId, setPendingCancellationId] = useState(null)
  const confirmationRef = useRef(null)
  useDialogFocus(confirmationRef, Boolean(pendingCancellationId))

  const handleRequestClose = onClose

  useEffect(() => {
    if (!isOpen || !currentUser) return
    let isMounted = true
    fetchMyAppointments()
      .then((data) => {
        if (isMounted) setAppointments(data || [])
      })
      .catch((err) => {
        if (isMounted) setErrorMsg(err.message || 'Error al cargar tus reservas')
      })
      .finally(() => {
        if (isMounted) setIsLoadingAppointments(false)
      })

    return () => {
      isMounted = false
    }
  }, [isOpen, currentUser])

  const handleCancelAppointment = async (appointmentId) => {
    setPendingCancellationId(null)
    setCancelingId(appointmentId)
    try {
      await cancelUserAppointment(appointmentId)
      setAppointments((prev) =>
        prev.map((app) =>
          app.id === appointmentId ? { ...app, status: 'CANCELED' } : app
        )
      )
      setSuccessMsg('Cita cancelada correctamente.')
      setTimeout(() => setSuccessMsg(''), 4000)
    } catch (err) {
      setErrorMsg(err.message || 'Error al cancelar la cita.')
    } finally {
      setCancelingId(null)
    }
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')
    setIsSavingProfile(true)
    try {
      const updated = await updateMyProfile(
        {
          firstName: editFirstName,
          lastName: editLastName,
          phone: editPhone,
        }
      )
      onUpdateUser?.(updated)
      setSuccessMsg('¡Datos actualizados con éxito!')
      setTimeout(() => setSuccessMsg(''), 4000)
    } catch (err) {
      setErrorMsg(err.message || 'Error al actualizar tus datos.')
    } finally {
      setIsSavingProfile(false)
    }
  }

  const handleLogoutClick = () => {
    setAppointments([])
    setEditFirstName('')
    setEditLastName('')
    setEditPhone('')
    setErrorMsg('')
    setSuccessMsg('')
    setActiveTab('appointments')
    onLogout?.()
    handleRequestClose()
  }

  const initials = currentUser
    ? `${currentUser.firstName?.[0] || 'U'}${currentUser.lastName?.[0] || ''}`.toUpperCase()
    : 'U'

  const roleBadgeLabel = currentUser
    ? currentUser.role === 'BARBER'
      ? 'MASTER BARBER / SUMAQ STAFF'
      : currentUser.role === 'OWNER' || currentUser.role === 'ADMIN'
      ? 'ADMINISTRADOR / OWNER'
      : 'CLIENTE / SUMAQ'
    : 'PORTAL CLIENTES SUMAQ'

  return (
    <section className="account-page" aria-labelledby="account-modal-title">
      <div className="account-card">

        <AccountHeader
          currentUser={currentUser}
          roleBadgeLabel={roleBadgeLabel}
          initials={initials}
          onRequestClose={handleRequestClose}
          onOpenBarber={onOpenBarber}
        />

        {!currentUser ? (
          <AccountGuestLogin
            onLogin={onLogin}
            onOpenBooking={onOpenBooking}
          />
        ) : (
          <>
            <div className="account-tabs">
              <button
                type="button"
                className={`account-tab ${activeTab === 'appointments' ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab('appointments')
                  setErrorMsg('')
                }}
              >
                <CalendarDays size={15} />
                <span>Mis Citas</span>
                {appointments.length > 0 && (
                  <span className="account-tab-count">{appointments.length}</span>
                )}
              </button>
              <button
                type="button"
                className={`account-tab ${activeTab === 'profile' ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab('profile')
                  setErrorMsg('')
                }}
              >
                <User size={15} />
                <span>Mis Datos</span>
              </button>
            </div>

            {errorMsg && (
              <div className="account-alert account-alert--error" role="alert">
                <AlertCircle size={15} />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <div className="account-alert account-alert--success" role="alert">
                <CheckCircle2 size={15} />
                <span>{successMsg}</span>
              </div>
            )}

            {activeTab === 'appointments' && (
              <AccountAppointmentsTab
                appointments={appointments}
                isLoading={isLoadingAppointments}
                cancelingId={cancelingId}
                onCancel={setPendingCancellationId}
                onOpenBooking={onOpenBooking}
              />
            )}

            {activeTab === 'profile' && (
              <AccountProfileTab
                currentUser={currentUser}
                editFirstName={editFirstName}
                setEditFirstName={setEditFirstName}
                editLastName={editLastName}
                setEditLastName={setEditLastName}
                editPhone={editPhone}
                setEditPhone={setEditPhone}
                isSaving={isSavingProfile}
                onSubmit={handleSaveProfile}
              />
            )}

            <div className="account-footer">
              <button
                type="button"
                className="account-book-btn"
                onClick={() => {
                  onOpenBooking?.()
                }}
              >
                <PlusCircle size={15} />
                <span>Nueva Reserva</span>
              </button>

              <button
                type="button"
                className="account-logout-btn"
                onClick={handleLogoutClick}
              >
                <LogOut size={15} />
                <span>Cerrar sesión</span>
              </button>
            </div>

            {pendingCancellationId && (
              <div className="account-confirm">
                <div className="account-confirm__card" role="alertdialog" aria-modal="true" aria-labelledby="cancel-booking-title" ref={confirmationRef} tabIndex={-1} onKeyDown={(event) => { if (event.key === 'Escape') setPendingCancellationId(null) }}>
                  <span className="account-confirm__icon"><AlertCircle size={20} /></span>
                  <div>
                    <h3 id="cancel-booking-title">¿Cancelar esta reserva?</h3>
                    <p>El horario volverá a quedar disponible para otros clientes. Esta acción no se puede deshacer.</p>
                  </div>
                  <div className="account-confirm__actions">
                    <button type="button" onClick={() => setPendingCancellationId(null)}>Conservar cita</button>
                    <button type="button" className="is-danger" onClick={() => handleCancelAppointment(pendingCancellationId)}>Sí, cancelar</button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
