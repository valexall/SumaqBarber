import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react'
import {
  fetchBarberAppointments,
  fetchBarberStats,
  updateAppointmentStatus
} from '../../services/api'
import { BarberHeader } from './BarberHeader'
import { BarberToolbar } from './BarberToolbar'
import { BarberKpiGrid } from './BarberKpiGrid'
import { BarberAppointmentsFeed } from './BarberAppointmentsFeed'
import { BarberCancelModal } from './BarberCancelModal'
const BarbersManagementTab = lazy(() => import('../admin/BarbersManagementTab').then((module) => ({ default: module.BarbersManagementTab })))
const CustomersManagementTab = lazy(() => import('../admin/CustomersManagementTab').then((module) => ({ default: module.CustomersManagementTab })))
import './BarberDashboard.css'

const toLocalDateString = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

const getTodayStr = () => toLocalDateString(new Date())
const getTomorrowStr = () => {
  const d = new Date(Date.now() + 86400000)
  return toLocalDateString(d)
}

export function BarberDashboard({ currentUser, onLogout, onBackToSite, adminPortalUrl }) {
  const [activeSection, setActiveSection] = useState('AGENDA')
  const [todayStr] = useState(getTodayStr)
  const [tomorrowStr] = useState(getTomorrowStr)
  const [selectedDate, setSelectedDate] = useState(getTodayStr)
  const [currentTimeMs, setCurrentTimeMs] = useState(() => Date.now())

  const [activeTab, setActiveTab] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [isShiftActive, setIsShiftActive] = useState(true)

  const [appointments, setAppointments] = useState([])
  const [stats, setStats] = useState({
    todayTotal: 0,
    pendingCount: 0,
    confirmedCount: 0,
    completedCount: 0,
    canceledCount: 0,
    todayRevenue: 0,
    projectedRevenue: 0,
    weekCompletedCount: 0,
    weekRevenue: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)

  const [toast, setToast] = useState(null)
  const [cancelModalItem, setCancelModalItem] = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  const [isCanceling, setIsCanceling] = useState(false)
  const requestVersion = useRef(0)
  const inFlight = useRef(null)
  const toastTimer = useRef(null)
  const currentDate = useRef(selectedDate)
  const canManageHere = ['OWNER', 'ADMIN'].includes(currentUser?.role) && !adminPortalUrl

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => {
      setToast(null)
    }, 3500)
  }, [])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTimeMs(Date.now())
    }, 60000)
    return () => clearInterval(timer)
  }, [])

  const loadData = useCallback(
    async (dateParam, isSilent = false, afterMutation = false) => {
      if (!afterMutation && inFlight.current?.date === dateParam) return
      const version = ++requestVersion.current
      inFlight.current = { date: dateParam, version }
      if (!isSilent) setIsLoading(true)
      setIsRefreshing(true)

      try {
        const [appData, statsData] = await Promise.all([
          fetchBarberAppointments({ date: dateParam }),
          fetchBarberStats(dateParam),
        ])
        if (version !== requestVersion.current || currentDate.current !== dateParam) return
        setAppointments(appData || [])
        if (statsData) setStats(statsData)
      } catch (err) {
        if (version === requestVersion.current) showToast(err.message || 'Error al sincronizar citas', 'error')
      } finally {
        if (version === requestVersion.current) {
          inFlight.current = null
          setIsLoading(false)
          setIsRefreshing(false)
        }
      }
    },
    [showToast]
  )

  useEffect(() => {
    if (activeSection !== 'AGENDA') return
    const timer = setTimeout(() => {
      loadData(selectedDate)
    }, 0)
    const refresh = () => { if (!document.hidden) loadData(selectedDate, true) }
    const interval = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearTimeout(timer); clearInterval(interval); document.removeEventListener('visibilitychange', refresh); requestVersion.current += 1; inFlight.current = null }
  }, [loadData, selectedDate, activeSection])

  const handleRefresh = () => {
    loadData(selectedDate, true)
  }

  const handleSelectDate = (dateVal) => {
    if (dateVal === selectedDate) return
    currentDate.current = dateVal
    setAppointments([])
    setIsLoading(true)
    setSelectedDate(dateVal)
  }

  const handleStatusChange = async (appointmentId, newStatus) => {
    setUpdatingId(appointmentId)
    try {
      await updateAppointmentStatus(appointmentId, newStatus)
      setAppointments((prev) =>
        prev.map((a) => (a.id === appointmentId ? { ...a, status: newStatus } : a))
      )
      loadData(currentDate.current, true, true)
      const label =
        newStatus === 'CONFIRMED'
          ? 'Cita confirmada'
          : newStatus === 'COMPLETED'
          ? 'Cita completada con éxito'
          : 'Estado actualizado'
      showToast(label, 'success')
    } catch (err) {
      showToast(err.message || 'No se pudo actualizar el estado', 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  const handleConfirmCancel = async () => {
    if (!cancelModalItem) return
    setIsCanceling(true)
    try {
      await updateAppointmentStatus(
        cancelModalItem.id,
        'CANCELED',
        cancelReason.trim() || undefined
      )
      setAppointments((prev) =>
        prev.map((a) =>
          a.id === cancelModalItem.id ? { ...a, status: 'CANCELED' } : a
        )
      )
      loadData(currentDate.current, true, true)
      showToast('Cita cancelada correctamente', 'info')
      setCancelModalItem(null)
      setCancelReason('')
    } catch (err) {
      showToast(err.message || 'Error al cancelar la cita', 'error')
    } finally {
      setIsCanceling(false)
    }
  }

  const countsByStatus = useMemo(() => {
    return {
      ALL: appointments.length,
      PENDING: appointments.filter((a) => a.status === 'PENDING').length,
      CONFIRMED: appointments.filter((a) => a.status === 'CONFIRMED').length,
      COMPLETED: appointments.filter((a) => a.status === 'COMPLETED').length,
      CANCELED: appointments.filter((a) => a.status === 'CANCELED').length,
    }
  }, [appointments])

  const filteredAppointments = useMemo(() => {
    return appointments.filter((app) => {
      if (activeTab !== 'ALL' && app.status !== activeTab) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const customerName = `${app.customer?.firstName || ''} ${app.customer?.lastName || ''}`.toLowerCase()
        const phone = (app.customer?.phone || '').toLowerCase()
        const serviceName = (app.service?.name || '').toLowerCase()
        return customerName.includes(q) || phone.includes(q) || serviceName.includes(q)
      }
      return true
    })
  }, [appointments, activeTab, searchQuery])

  const barberInitials = currentUser
    ? `${currentUser.firstName?.[0] || 'B'}${currentUser.lastName?.[0] || 'B'}`.toUpperCase()
    : 'SB'

  const getWhatsAppLink = (app) => {
    if (!app.customer?.phone) return null
    const cleanPhone = app.customer.phone.replace(/\D/g, '')
    const targetPhone = cleanPhone.startsWith('51') ? cleanPhone : `51${cleanPhone}`
    const timeFormatted = new Date(app.date).toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Lima',
    })
    const dateFormatted = new Date(app.date).toLocaleDateString('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' })
    const text = `¡Hola ${app.customer.firstName}! Te saluda tu barbero de Sumaq Barber. Te confirmo tu cita de ${app.service?.name} para el ${dateFormatted} a las ${timeFormatted}.`
    return `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`
  }

  const nextAppointment = appointments.find((appointment) => ['PENDING', 'CONFIRMED'].includes(appointment.status) && new Date(appointment.date).getTime() >= currentTimeMs)

  return (
    <div className="barber-os-root">
      {toast && (
        <div className={`barber-toast barber-toast--${toast.type}`} role="alert">
          <span>{toast.message}</span>
        </div>
      )}

      <BarberHeader
        barberInitials={barberInitials}
        currentUser={currentUser}
        isShiftActive={isShiftActive}
        setIsShiftActive={setIsShiftActive}
        isRefreshing={isRefreshing}
        onRefresh={handleRefresh}
        onLogout={onLogout}
        onBackToSite={onBackToSite}
        activeSection={activeSection}
        setActiveSection={setActiveSection}
        adminPortalUrl={adminPortalUrl}
        canManageHere={canManageHere}
      />

      <main className="barber-os-content">
        {canManageHere && activeSection === 'BARBERS' && (
          <Suspense fallback={<p>Cargando equipo…</p>}><BarbersManagementTab showToast={showToast} currentUser={currentUser} /></Suspense>
        )}

        {canManageHere && activeSection === 'CUSTOMERS' && (
          <Suspense fallback={<p>Cargando clientes…</p>}><CustomersManagementTab showToast={showToast} /></Suspense>
        )}

        {activeSection === 'AGENDA' && (
          <>
            <div className="barber-page-heading"><h1>Mi agenda.</h1><p>Organiza tu jornada y atiende tus próximas citas.</p></div>
            {nextAppointment && <div className="barber-next"><div><span>Próxima cita</span><strong>{nextAppointment.customer?.firstName} {nextAppointment.customer?.lastName}</strong><small>{nextAppointment.service?.name}</small></div><b>{new Date(nextAppointment.date).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' })}</b></div>}
            <BarberToolbar
              selectedDate={selectedDate}
              todayStr={todayStr}
              tomorrowStr={tomorrowStr}
              onSelectDate={handleSelectDate}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              countsByStatus={countsByStatus}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
            />

            <BarberKpiGrid stats={stats} countsByStatus={countsByStatus} />

            <BarberAppointmentsFeed
              isLoading={isLoading}
              filteredAppointments={filteredAppointments}
              activeTab={activeTab}
              searchQuery={searchQuery}
              selectedDate={selectedDate}
              setActiveTab={setActiveTab}
              currentTimeMs={currentTimeMs}
              getWhatsAppLink={getWhatsAppLink}
              updatingId={updatingId}
              onStatusChange={handleStatusChange}
              onOpenCancel={setCancelModalItem}
            />
          </>
        )}
      </main>

      <BarberCancelModal
        cancelModalItem={cancelModalItem}
        cancelReason={cancelReason}
        setCancelReason={setCancelReason}
        isCanceling={isCanceling}
        onClose={() => setCancelModalItem(null)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  )
}
