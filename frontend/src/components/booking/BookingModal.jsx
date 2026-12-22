import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, CalendarDays, Clock3, MapPin, Scissors, User } from 'lucide-react'
import { fetchServices, fetchBarbers, fetchAvailability, createAppointment, loginUser } from '../../services/api'
import { BookingSuccessView } from './BookingSuccessView'
import { BookingLoginForm } from './BookingLoginForm'
import { BookingFormFields } from './BookingFormFields'
import { getServiceImage } from '../landing/serviceImages'
import './BookingModal.css'

const limaDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const nextBookingDate = () => {
  const today = limaDate()
  const date = new Date(`${today}T12:00:00Z`)
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function BookingModal({ onClose, currentUser, onLogin, initialServiceId = '' }) {
  const [authMode, setAuthMode] = useState('booking')
  const [step, setStep] = useState(1)
  const [loginCredential, setLoginCredential] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [services, setServices] = useState([])
  const [barbers, setBarbers] = useState([])
  const [selectedServiceId, setSelectedServiceId] = useState(initialServiceId)
  const [selectedBarberId, setSelectedBarberId] = useState('any')
  const [customerName, setCustomerName] = useState(() => currentUser ? `${currentUser.firstName} ${currentUser.lastName || ''}`.trim() : '')
  const [customerPhone, setCustomerPhone] = useState(currentUser?.phone || '')
  const [customerEmail, setCustomerEmail] = useState(currentUser?.email || '')
  const [customerPassword, setCustomerPassword] = useState('')
  const [date, setDate] = useState(nextBookingDate)
  const [time, setTime] = useState('')
  const [notes, setNotes] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successData, setSuccessData] = useState(null)
  const [loadingInitial, setLoadingInitial] = useState(true)
  const [catalogRetry, setCatalogRetry] = useState(0)
  const [availability, setAvailability] = useState({ slots: [] })
  const [loadingAvailability, setLoadingAvailability] = useState(false)
  const [availabilityError, setAvailabilityError] = useState('')
  const [availabilityRetry, setAvailabilityRetry] = useState(0)
  const stepHeading = useRef(null)
  const submitting = useRef(false)

  useEffect(() => {
    let active = true
    Promise.all([fetchServices(catalogRetry > 0), fetchBarbers()])
      .then(([catalog, team]) => {
        if (!active) return
        setServices(catalog)
        setBarbers(team)
        setSelectedServiceId((previous) => catalog.some((service) => service.id === previous) ? previous : '')
      })
      .catch((error) => { if (active) setErrorMsg(error.message || 'No pudimos cargar los servicios.') })
      .finally(() => { if (active) setLoadingInitial(false) })
    return () => { active = false }
  }, [catalogRetry])

  useEffect(() => {
    if (step !== 2 || !selectedServiceId || !date) return
    const controller = new AbortController()
    fetchAvailability({ date, serviceId: selectedServiceId, barberId: selectedBarberId }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setAvailability(data)
        setTime((previous) => data.slots.some((slot) => slot.available && slot.time === previous) ? previous : '')
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        setAvailability({ slots: [] })
        setTime('')
        setAvailabilityError(error.message || 'No pudimos consultar la disponibilidad.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingAvailability(false) })
    return () => controller.abort()
  }, [date, selectedBarberId, selectedServiceId, step, availabilityRetry])

  useEffect(() => { stepHeading.current?.focus({ preventScroll: true }) }, [step, authMode, successData])

  const resetAvailability = () => {
    setTime('')
    setAvailability({ slots: [] })
    setAvailabilityError('')
    setLoadingAvailability(true)
  }

  const chooseService = (id) => { setSelectedServiceId(id); resetAvailability() }
  const chooseBarber = (id) => { if (id !== selectedBarberId) { setSelectedBarberId(id); resetAvailability() } }
  const chooseDate = (value) => { if (value !== date) { setDate(value); resetAvailability() } }
  const changeStep = (next) => {
    setErrorMsg('')
    if (next === 2) { setLoadingAvailability(true); setAvailabilityError('') }
    setStep(next)
  }
  const retryAvailability = () => { resetAvailability(); setAvailabilityRetry((value) => value + 1) }
  const retryCatalog = () => { setErrorMsg(''); setLoadingInitial(true); setCatalogRetry((value) => value + 1) }

  const handleLoginSubmit = async (event) => {
    event.preventDefault()
    if (submitting.current) return
    setErrorMsg('')
    if (!loginCredential.trim() || !loginPassword) { setErrorMsg('Ingresa tu correo o teléfono y contraseña.'); return }
    submitting.current = true
    setIsLoading(true)
    try {
      const result = await loginUser({ identifier: loginCredential.trim(), password: loginPassword })
      if (!result.user) throw new Error('Respuesta incompleta del servidor.')
      onLogin(result.user)
      setCustomerName(`${result.user.firstName} ${result.user.lastName || ''}`.trim())
      setCustomerPhone(result.user.phone || '')
      setCustomerEmail(result.user.email || '')
      setLoginPassword('')
      setShowPassword(false)
      setAuthMode('booking')
    } catch (error) { setErrorMsg(error.message || 'Credenciales inválidas.') }
    finally { submitting.current = false; setIsLoading(false) }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (step !== 3 || submitting.current) return
    setErrorMsg('')
    if (!customerName.trim()) { setErrorMsg('Ingresa tu nombre.'); return }
    if (!/^[+\d][\d\s()-]{6,23}$/.test(customerPhone.trim())) { setErrorMsg('Ingresa un teléfono válido.'); return }
    if (!time) { changeStep(2); return }
    if (!currentUser && (!/^\S+@\S+\.\S+$/.test(customerEmail.trim()) || customerPassword.length < 8)) {
      setErrorMsg('Ingresa un correo válido y una contraseña de al menos 8 caracteres.'); return
    }
    submitting.current = true
    setIsLoading(true)
    try {
      const result = await createAppointment({
        serviceId: selectedServiceId,
        expectedPrice: Number(selectedService.price),
        expectedDuration: selectedService.duration,
        date: new Date(`${date}T${time}:00-05:00`).toISOString(),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        notes: notes.trim() || undefined,
        ...(selectedBarberId !== 'any' ? { barberId: selectedBarberId } : {}),
        ...(!currentUser ? { customerEmail: customerEmail.trim(), password: customerPassword } : {}),
      })
      setSuccessData(result)
      setCustomerPassword('')
      if (!currentUser && result.user) onLogin(result.user)
    } catch (error) {
      if (error.status === 409 && /servicio cambió/i.test(error.message)) {
        setLoadingInitial(true); setCatalogRetry((value) => value + 1); setStep(1); resetAvailability()
      } else if (error.status === 409 && /horario|disponibilidad|cita reservada/i.test(error.message)) {
        resetAvailability()
        setStep(2)
      }
      setErrorMsg(error.message || 'No se pudo registrar la cita. Intenta nuevamente.')
    } finally { submitting.current = false; setIsLoading(false) }
  }

  const selectedService = services.find((service) => service.id === selectedServiceId)
  const selectedBarber = barbers.find((barber) => barber.id === selectedBarberId)
  const displayedDate = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))

  return (
    <section className="booking-page" aria-labelledby="booking-modal-title">
      <button className="booking-return" type="button" onClick={onClose}><ArrowLeft size={17} /> Volver al inicio</button>
      <div className="booking-page-heading">
        <h1 id="booking-modal-title" ref={stepHeading} tabIndex={-1}>{successData ? 'Tu reserva está registrada' : authMode === 'login' ? 'Inicia sesión' : 'Reserva tu cita.'}</h1>
        {!successData && <p>Elige el servicio y el momento que mejor van contigo.</p>}
      </div>
      <div className="booking-layout">
        <div className="booking-card">
          {successData ? (
            <BookingSuccessView successData={successData} customerName={customerName} customerEmail={customerEmail} selectedService={selectedService} time={time} onRequestClose={onClose} />
          ) : authMode === 'login' ? (
            <BookingLoginForm {...{ loginCredential, setLoginCredential, loginPassword, setLoginPassword, showPassword, setShowPassword, isLoading, errorMsg }} onSubmit={handleLoginSubmit} onSwitchToBooking={() => { setAuthMode('booking'); setErrorMsg('') }} />
          ) : (
            <BookingFormFields {...{
              services, selectedServiceId, loadingInitial, step, availability, loadingAvailability, availabilityError,
              customerName, setCustomerName, customerPhone, setCustomerPhone, customerEmail, setCustomerEmail,
              customerPassword, setCustomerPassword, showPassword, setShowPassword, currentUser,
              date, barbers, time, setTime, notes, setNotes, isLoading, errorMsg
            }} setSelectedServiceId={chooseService} setStep={changeStep} minDate={nextBookingDate()} setDate={chooseDate}
              selectedBarberId={selectedBarberId} setSelectedBarberId={chooseBarber} onSubmit={handleSubmit}
              onSwitchToLogin={() => { setAuthMode('login'); setErrorMsg('') }} onRetryCatalog={retryCatalog} onRetryAvailability={retryAvailability} />
          )}
        </div>
        {!successData && <aside className="booking-aside" aria-label="Resumen de tu reserva">
          <h2>Tu cita</h2>
          {selectedService ? <div className="booking-aside-service"><img src={getServiceImage(selectedService.name)} alt="" width="84" height="84" /><div><strong>{selectedService.name}</strong><span>{selectedService.duration} minutos</span></div></div> : <div className="booking-aside-placeholder"><Scissors size={24} /><span>Elige un servicio para empezar</span></div>}
          <dl className="booking-aside-details">
            <div><dt><CalendarDays size={16} /> Fecha</dt><dd>{step > 1 ? displayedDate : 'Por elegir'}</dd></div>
            <div><dt><Clock3 size={16} /> Hora</dt><dd>{time || 'Por elegir'}</dd></div>
            <div><dt><User size={16} /> Especialista</dt><dd>{selectedBarber ? `${selectedBarber.firstName} ${selectedBarber.lastName}` : 'Cualquiera'}</dd></div>
          </dl>
          <div className="booking-aside-total"><span>Total estimado</span><strong>{selectedService ? `S/ ${Number(selectedService.price).toFixed(2)}` : '—'}</strong></div>
          <p className="booking-aside-location"><MapPin size={15} /> Centro Histórico, Lima</p>
        </aside>}
      </div>
    </section>
  )
}
