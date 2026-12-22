import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, CircleDollarSign, Clock3, RefreshCw, Search, UserPlus, Users, X } from 'lucide-react'
import { getSummary, getAppointments, getBarbers, getCustomers, getServices, updateAppointmentStatus, saveRecord, setRecordActive, saveAppointment, getAdminAvailability, getPayments, paymentAction, recordOnsitePayment } from './services/api'
import { ErrorPage } from './ErrorPage'

const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const dayFormatter = new Intl.DateTimeFormat('es-PE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const timeFormatter = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' })
const dateFormatter = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' })
const fullName = (person) => person ? `${person.firstName || ''} ${person.lastName || ''}`.trim() : '—'
const statusLabels = { PENDING: 'Pendiente', CONFIRMED: 'Confirmada', COMPLETED: 'Completada', CANCELED: 'Cancelada' }
const paymentLabels = { CREATING:'Preparando', PENDING:'Pendiente', APPROVED:'Acreditado', FAILED:'Rechazado', CANCELED:'Cancelado', REFUND_REVIEW:'Revisión de reembolso', REFUND_PENDING:'Reembolso en proceso', REFUNDED:'Reembolsado', REVIEW:'En revisión' }
const openPaymentStates = ['CREATING','PENDING','APPROVED','REFUND_REVIEW','REFUND_PENDING','REVIEW']

function useRemote(loader, pollMs = 0) {
  const [record, setRecord] = useState(null)
  const [error, setError] = useState('')
  const [errorStatus, setErrorStatus] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const refreshRef = useRef(null)

  useEffect(() => {
    let active = true
    let running = false
    let queued = false
    const load = async (force = false) => {
      if (!active) return
      if (running) { if (force) queued = true; return }
      running = true
      setRefreshing(true)
      try {
        const result = await loader(force)
        if (active) { setRecord({ loader, result }); setError(''); setErrorStatus(0) }
      } catch (requestError) { if (active) { setError(requestError.message); setErrorStatus(requestError.status || 500) } }
      finally {
        running = false
        if (active) {
          setRefreshing(false)
          if (queued) { queued = false; load(true) }
        }
      }
    }
    refreshRef.current = load
    load()
    const refreshVisible = () => { if (!document.hidden) load(true) }
    const interval = pollMs ? setInterval(refreshVisible, pollMs) : undefined
    if (pollMs) document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshVisible)
      refreshRef.current = null
    }
  }, [loader, pollMs])

  return { data: record?.loader === loader ? record.result : null, error, errorStatus, refreshing, refresh: () => refreshRef.current?.(true) }
}

function Page({ title, children, action, remote }) {
  if (remote?.error && remote.data === null) return <ErrorPage compact code={[403,404,503].includes(remote.errorStatus) ? remote.errorStatus : 500} retry={remote.refresh} />
  return <section className="page"><header className="page-heading"><h1>{title}</h1><div className="page-actions">{remote && <button className="icon-button" type="button" onClick={remote.refresh} disabled={remote.refreshing} aria-label="Actualizar" title="Actualizar"><RefreshCw size={18} className={remote.refreshing ? 'spin' : ''} /></button>}{action}</div></header>{remote?.error && <Notice message={remote.error} />}{children}</section>
}
function Notice({ message }) { return <p className="notice" role="alert">{message}</p> }
function Loading() { return <p className="loading-line" role="status">Cargando datos…</p> }
function Empty({ children }) { return <div className="empty-state">{children}</div> }
function Status({ value }) { return <span className={`status status--${value?.toLowerCase()}`}><span />{statusLabels[value] || value}</span> }
function Kpi({ label, value, icon: Icon }) { return <div className="kpi"><span className="kpi-label">{label}<Icon size={18} /></span><strong>{value}</strong></div> }

function DashboardPage() {
  const remote = useRemote(getSummary, 30000)
  const data = remote.data
  if (!data) return <Page title="Resumen" remote={remote}>{!remote.error && <Loading />}</Page>
  const maxRevenue = Math.max(1, ...data.dailyRevenue.map((day) => day.revenue))
  return (
    <Page title="Resumen" remote={remote} action={<Link className="primary-button" to="/appointments">Ver agenda <ArrowRight size={17} /></Link>}>
      <div className="kpi-grid">
        <Kpi label="Citas registradas" value={data.appointments} icon={CalendarDays} />
        <Kpi label="Por confirmar" value={data.pending} icon={Clock3} />
        <Kpi label="Ingresos realizados" value={money.format(data.revenue)} icon={CircleDollarSign} />
        <Kpi label="Clientes activos" value={data.customers} icon={Users} />
      </div>
      <div className="dashboard-layout">
        <section className="panel revenue-panel">
          <div className="panel-heading"><div><h2>Ingresos de los últimos 7 días</h2><p>Servicios completados</p></div><ArrowDownLeft size={19} /></div>
          <strong className="chart-total">{money.format(data.dailyRevenue.reduce((sum, day) => sum + day.revenue, 0))}</strong>
          <div className="chart" aria-label="Ingresos diarios">
            {data.dailyRevenue.map(({ day, revenue }) => <div className="chart-column" key={day}><span className="chart-value">{money.format(revenue)}</span><div className="chart-track"><div className="chart-bar" style={{ height: `${Math.max(2, revenue / maxRevenue * 100)}%` }} aria-label={`${dayFormatter.format(new Date(day + 'T12:00:00Z'))}: ${money.format(revenue)}`} /></div><span>{dayFormatter.format(new Date(day + 'T12:00:00Z')).split(',')[0]}</span></div>)}
          </div>
        </section>
        <section className="panel team-panel"><div className="panel-heading"><h2>Equipo activo</h2><Link to="/team" className="text-link">Gestionar <ChevronRight size={16} /></Link></div>{data.team.length ? data.team.map((barber) => <div className="team-row" key={barber.id}><span className="avatar">{barber.firstName[0]}{barber.lastName[0]}</span><div><strong>{fullName(barber)}</strong><small>{barber.totalAppointments} citas</small></div></div>) : <Empty>No hay barberos activos.</Empty>}</section>
      </div>
      <section className="panel"><div className="panel-heading"><h2>Próximas citas</h2><Link to="/appointments" className="text-link">Ver todas <ChevronRight size={16} /></Link></div>{data.upcoming.length ? data.upcoming.map((appointment) => <div className="upcoming-row" key={appointment.id}><div className="appointment-time"><strong>{timeFormatter.format(new Date(appointment.date))}</strong><small>{new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'America/Lima' }).format(new Date(appointment.date))}</small></div><div><strong>{fullName(appointment.customer)}</strong><small>{appointment.service?.name} · {fullName(appointment.barber)}</small></div><Status value={appointment.status} /></div>) : <Empty>No hay citas próximas.</Empty>}</section>
    </Page>
  )
}

function AppointmentsPage() {
  const [date, setDate] = useState(today)
  const [status, setStatus] = useState('')
  const [barberId, setBarberId] = useState('')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const [cancel, setCancel] = useState(null)
  const [onsite, setOnsite] = useState(null)
  const [form, setForm] = useState(null)
  const team = useRemote(getBarbers)
  const load = useCallback((force) => getAppointments({ limit: 50, page, status, barberId, ...(date ? { startDate: date, endDate: date, order: 'asc' } : {}) }, force), [date,status,barberId,page])
  const remote = useRemote(load, 20000)
  const appointments = remote.data || []
  const changeStatus = async (appointment, nextStatus) => {
    setBusy(appointment.id); setError('')
    try { await updateAppointmentStatus(appointment.id, nextStatus); setCancel(null); remote.refresh() }
    catch (requestError) { setError(requestError.message) }
    finally { setBusy(null) }
  }
  const collectOnsite = async () => {
    setBusy(onsite.id); setError('')
    try { await recordOnsitePayment(onsite.id); setOnsite(null); remote.refresh() }
    catch (requestError) { setError(requestError.message) }
    finally { setBusy(null) }
  }
  return (
    <Page title="Agenda" remote={remote} action={<button className="primary-button" onClick={() => setForm({})}><CalendarDays size={18} /> Nueva cita</button>}>
      <div className="toolbar">
        <label>Fecha<input type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1) }} /></label>
        <button className="secondary-button" onClick={() => { setDate(today()); setPage(1) }}>Hoy</button>
        <button className="secondary-button" onClick={() => { setDate(''); setPage(1) }}>Todas las fechas</button>
        <label>Barbero<select value={barberId} onChange={(event) => { setBarberId(event.target.value); setPage(1) }}><option value="">Todos</option>{(team.data || []).map((barber) => <option value={barber.id} key={barber.id}>{fullName(barber)}</option>)}</select></label>
        <label>Estado<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">Todos</option>{Object.entries(statusLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      </div>
      {error && <Notice message={error} />}
      <section className="panel table-panel">
        {remote.data === null ? <Loading /> : !appointments.length ? <Empty>No hay citas para estos filtros.</Empty> : (
          <div className="table-scroll"><table><thead><tr><th>Fecha y hora</th><th>Cliente</th><th>Servicio</th><th>Barbero</th><th>Estado</th><th>Pago</th><th>Acciones</th></tr></thead>
            <tbody>{appointments.map((appointment) => {
              const active = ['PENDING','CONFIRMED'].includes(appointment.status)
              const payment = appointment.payments?.find((item) => openPaymentStates.includes(item.status)) || appointment.payments?.[0]
              return <tr key={appointment.id}><td><strong>{dateFormatter.format(new Date(appointment.date))}</strong></td><td>{fullName(appointment.customer)}</td><td>{appointment.service?.name}</td><td>{fullName(appointment.barber)}</td><td><Status value={appointment.status} /></td><td>{payment ? paymentLabels[payment.status] : 'Presencial'}</td>
                <td><div className="row-actions">
                  {active && <button className="table-action" disabled={busy !== null} onClick={() => setForm(appointment)}>Editar</button>}
                  {appointment.status === 'PENDING' && <button className="table-action" disabled={busy !== null} onClick={() => changeStatus(appointment, 'CONFIRMED')}><Check size={14} /> Confirmar</button>}
                  {appointment.status === 'CONFIRMED' && <button className="table-action" disabled={busy !== null} onClick={() => changeStatus(appointment, 'COMPLETED')}>Finalizar</button>}
                  {active && <button className="table-danger" disabled={busy !== null} onClick={() => { setError(''); setCancel(appointment) }}>Cancelar</button>}
                  {appointment.status === 'CANCELED' && <button className="table-action" onClick={() => setForm({ ...appointment, id: undefined, date: undefined })}>Recuperar</button>}
                  {appointment.status !== 'CANCELED' && !appointment.payments?.some((item) => openPaymentStates.includes(item.status)) && <button className="table-action" disabled={busy !== null} onClick={() => { setError(''); setOnsite(appointment) }}>Cobro presencial</button>}
                </div></td></tr>
            })}</tbody></table></div>
        )}
        <div className="pagination"><button className="icon-button" aria-label="Página anterior" disabled={page === 1 || remote.refreshing} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={19} /></button><span>Página {page}</span><button className="icon-button" aria-label="Página siguiente" disabled={appointments.length < 50 || remote.refreshing} onClick={() => setPage((value) => value + 1)}><ChevronRight size={19} /></button></div>
      </section>
      {cancel && <Confirm title="Cancelar cita" text={`¿Cancelar la cita de ${fullName(cancel.customer)}?`} busy={busy !== null} onClose={() => setCancel(null)} onConfirm={() => changeStatus(cancel,'CANCELED')} error={error} />}
      {onsite && <Confirm title="Registrar pago presencial" text={`Confirma que recibiste ${money.format(Number(onsite.priceAtBooking))} de ${fullName(onsite.customer)}.`} busy={busy !== null} error={error} onClose={() => setOnsite(null)} onConfirm={collectOnsite} />}
      {form && <AppointmentForm appointment={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); remote.refresh() }} />}
    </Page>
  )
}

function AppointmentForm({ appointment, onClose, onSaved }) {
  const editing = Boolean(appointment.id)
  const [form, setForm] = useState(() => ({
    customerId: appointment.customerId || appointment.customer?.id || '',
    barberId: appointment.barberId || appointment.barber?.id || '',
    serviceId: appointment.serviceId || appointment.service?.id || '',
    date: appointment.date ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(appointment.date)) : today(),
    time: appointment.date ? new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(appointment.date)) : '',
    notes: appointment.notes || '',
  }))
  const customers = useRemote(getCustomers)
  const barbers = useRemote(getBarbers)
  const services = useRemote(getServices)
  const [slots, setSlots] = useState([])
  const [availabilityError, setAvailabilityError] = useState('')
  const [loading, setLoading] = useState(false)
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!form.date || !form.barberId || !form.serviceId) return
    const controller = new AbortController()
    const loadAvailability = async () => {
      setLoading(true); setAvailabilityError('')
      try {
        const result = await getAdminAvailability({ date: form.date, serviceId: form.serviceId, barberId: form.barberId, appointmentId: appointment.id }, controller.signal)
        if (!controller.signal.aborted) setSlots(result?.slots || [])
      } catch (requestError) { if (!controller.signal.aborted) { setSlots([]); setAvailabilityError(requestError.message) } }
      finally { if (!controller.signal.aborted) setLoading(false) }
    }
    loadAvailability()
    return () => controller.abort()
  }, [form.date,form.barberId,form.serviceId,appointment.id,retry])
  const update = (event) => {
    const { name, value } = event.target
    if (['date','barberId','serviceId'].includes(name)) { setSlots([]); setLoading(true); setForm((old) => ({ ...old, [name]: value, time: '' })) }
    else setForm((old) => ({ ...old, [name]: value }))
  }
  const choices = (list, current) => current && !list.some((item) => item.id === current.id) && editing ? [...list,current] : list
  const submit = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError('')
    try {
      const { time, date, ...rest } = form
      const nextDate = new Date(`${date}T${time}:00-05:00`).toISOString()
      await saveAppointment({ ...rest, date: nextDate }, appointment.id)
      onSaved()
    } catch (requestError) { setError(requestError.message) }
    finally { setSaving(false) }
  }
  const directoryError = customers.error || barbers.error || services.error
  const service = (services.data || []).find((item) => item.id === form.serviceId)
  const amount = editing && form.serviceId === appointment.service?.id ? appointment.priceAtBooking : service?.price
  return <Modal title={editing ? 'Editar cita' : 'Nueva cita'} busy={saving} onClose={onClose}>
    <form className="team-form" onSubmit={submit}>
      {directoryError && <Notice message={directoryError} />}
      <div className="form-grid">
        <label>Cliente<select name="customerId" required value={form.customerId} onChange={update}><option value="">Elegir cliente</option>{choices(customers.data || [], appointment.customer).map((item) => <option key={item.id} value={item.id}>{fullName(item)}</option>)}</select></label>
        <label>Barbero<select name="barberId" required value={form.barberId} onChange={update}><option value="">Elegir barbero</option>{choices(barbers.data || [], appointment.barber).map((item) => <option key={item.id} value={item.id}>{fullName(item)}</option>)}</select></label>
        <label>Servicio<select name="serviceId" required value={form.serviceId} onChange={update}><option value="">Elegir servicio</option>{choices(services.data || [], appointment.service).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Fecha<input name="date" type="date" value={form.date} onChange={update} required /></label>
      </div>
      <label>Horario<select name="time" required value={form.time} onChange={update} disabled={loading}><option value="">{loading ? 'Consultando horarios…' : 'Elegir horario'}</option>{form.time && !slots.some((slot) => slot.available && slot.time === form.time) && <option value={form.time}>{form.time}</option>}{slots.filter((slot) => slot.available).map((slot) => <option key={slot.time} value={slot.time}>{slot.time}</option>)}</select></label>
      {availabilityError && <div><Notice message={availabilityError} /><button type="button" className="secondary-button" onClick={() => setRetry((value) => value + 1)}>Reintentar horarios</button></div>}
      {amount !== undefined && <p className="muted">Precio de la cita: <strong>{money.format(Number(amount))}</strong></p>}
      <label>Observaciones<textarea name="notes" value={form.notes} onChange={update} maxLength={500} rows={3} /></label>
      {error && <Notice message={error} />}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancelar</button><button className="primary-button" disabled={saving || Boolean(directoryError) || !form.time}>{saving ? 'Guardando…' : 'Guardar cita'}</button></div>
    </form>
  </Modal>
}

function Modal({ title, children, busy, onClose }) {
  const dialog = useRef(null)
  useEffect(() => { const element = dialog.current; element.showModal(); return () => element.close() }, [])
  return <dialog ref={dialog} className="modal" aria-label={title} onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" aria-label="Cerrar" disabled={busy} onClick={onClose}><X size={18} /></button></div>{children}</dialog>
}
function Confirm({ title, text, busy, onClose, onConfirm, error }) {
  return <Modal title={title} busy={busy} onClose={onClose}><p className="muted">{text}</p>{error && <Notice message={error} />}<div className="modal-actions"><button className="secondary-button" disabled={busy} onClick={onClose}>Volver</button><button className="danger-button" disabled={busy} onClick={onConfirm}>{busy ? 'Procesando…' : 'Confirmar'}</button></div></Modal>
}
function PersonForm({ person, isTeam, onClose, onSaved }) {
  const editing = Boolean(person?.id)
  const [form, setForm] = useState({ firstName: person?.firstName || '', lastName: person?.lastName || '', email: person?.email || '', phone: person?.phone || '', password: '', bio: person?.bio || '', experience: person?.experience || 0 })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (event) => setForm((old) => ({ ...old, [event.target.name]: event.target.value }))
  const submit = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError('')
    try {
      const { phone,password,bio,experience,...fields } = form
      await saveRecord(isTeam ? 'barbers' : 'customers', {
        ...fields, ...(editing || phone.trim() ? { phone: phone.trim() } : {}),
        ...(password ? { password } : {}), ...(isTeam ? { bio, experience: Number(experience) } : {}),
      },person?.id)
      onSaved()
    } catch (requestError) { setError(requestError.message) }
    finally { setSaving(false) }
  }
  return <Modal title={`${editing ? 'Editar' : 'Añadir'} ${isTeam ? 'barbero' : 'cliente'}`} busy={saving} onClose={onClose}>
    <form className="team-form" onSubmit={submit}>
      <div className="form-grid">
        <label>Nombre<input name="firstName" value={form.firstName} onChange={update} minLength={2} required /></label>
        <label>Apellidos<input name="lastName" value={form.lastName} onChange={update} required /></label>
        <label>Correo<input name="email" type="email" value={form.email} onChange={update} required /></label>
        <label>Teléfono<input name="phone" type="tel" value={form.phone} onChange={update} /></label>
        {(isTeam || !editing) && <label>{editing ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}<input name="password" type="password" value={form.password} onChange={update} minLength={isTeam ? 12 : 8} maxLength={72} required={!editing} autoComplete="new-password" /></label>}
        {isTeam && <label>Experiencia (años)<input name="experience" type="number" min="0" max="80" value={form.experience} onChange={update} /></label>}
      </div>
      {isTeam && <label>Especialidad<textarea name="bio" value={form.bio} onChange={update} maxLength={500} rows={3} /></label>}
      {error && <Notice message={error} />}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancelar</button><button className="primary-button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></div>
    </form>
  </Modal>
}

function DirectoryPage({ type }) {
  const isTeam = type === 'team'
  const [state, setState] = useState('active')
  const loader = useCallback((force) => (isTeam ? getBarbers : getCustomers)(force,state), [isTeam,state])
  const remote = useRemote(loader)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(null)
  const [history, setHistory] = useState(null)
  const [change, setChange] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const items = (remote.data || []).filter((item) => `${fullName(item)} ${item.email || ''} ${item.phone || ''}`.toLowerCase().includes(search.toLowerCase().trim()))
  const changeState = async () => {
    setBusy(true); setError('')
    try { await setRecordActive(isTeam ? 'barbers' : 'customers', change.id, !change.isActive); setChange(null); remote.refresh() }
    catch (requestError) { setError(requestError.message) }
    finally { setBusy(false) }
  }
  return <Page title={isTeam ? 'Equipo' : 'Clientes'} remote={remote} action={<button className="primary-button" onClick={() => setForm({})}><UserPlus size={18} /> Añadir {isTeam ? 'barbero' : 'cliente'}</button>}>
    <div className="toolbar">
      <label className="search-field"><Search size={17} /><input type="search" aria-label="Buscar por nombre o contacto" placeholder="Buscar nombre o contacto" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label>Estado<select value={state} onChange={(event) => setState(event.target.value)}><option value="active">Activos</option><option value="archived">Archivados</option><option value="all">Todos</option></select></label>
      <span className="muted">{items.length} resultados</span>
    </div>
    {remote.data === null ? <Loading /> : !items.length ? <Empty>No se encontraron resultados.</Empty> : (
      <section className="panel table-panel"><div className="table-scroll"><table>
        <thead><tr><th>Nombre</th><th>Contacto</th><th>{isTeam ? 'Citas' : 'Visitas'}</th><th>{isTeam ? 'Experiencia' : 'Gasto acumulado'}</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{items.map((item) => <tr key={item.id}>
          <td><div className="person-cell"><span className="avatar">{item.firstName?.[0]}{item.lastName?.[0]}</span><strong>{fullName(item)}</strong></div></td>
          <td><div>{item.email || '—'}</div><small>{item.phone || ''}</small></td>
          <td>{isTeam ? item.totalAppointments : item.completedAppointments}</td>
          <td>{isTeam ? `${item.experience || 0} años` : money.format(item.totalSpent || 0)}</td>
          <td><span className="status">{item.isActive ? 'Activo' : 'Archivado'}</span></td>
          <td><div className="row-actions"><button className="table-action" onClick={() => setForm(item)}>Editar</button><button className={item.isActive ? 'table-danger' : 'table-action'} onClick={() => { setError(''); setChange(item) }}>{item.isActive ? 'Desactivar' : 'Restaurar'}</button>{!isTeam && <button className="table-action" onClick={() => setHistory(item)}>Historial</button>}</div></td>
        </tr>)}</tbody>
      </table></div></section>
    )}
    {form && <PersonForm person={form.id ? form : null} isTeam={isTeam} onClose={() => setForm(null)} onSaved={() => { setForm(null); remote.refresh() }} />}
    {change && <Confirm title={change.isActive ? 'Desactivar cuenta' : 'Restaurar cuenta'} text={change.isActive ? `Se revocará el acceso de ${fullName(change)} y se conservará su historial.` : `Se restaurará el acceso de ${fullName(change)}.`} busy={busy} error={error} onClose={() => setChange(null)} onConfirm={changeState} />}
    {history && <CustomerHistory customer={history} onClose={() => setHistory(null)} />}
  </Page>
}
function CustomerHistory({ customer, onClose }) {
  const [page, setPage] = useState(1)
  const loader = useCallback((force) => getAppointments({ customerId: customer.id, limit: 20, page }, force), [customer.id, page])
  const remote = useRemote(loader)
  return (
    <Modal title={fullName(customer)} onClose={onClose}>
      <div className="history-stats"><span>{customer.completedAppointments || 0} visitas completadas</span><strong>{money.format(customer.totalSpent || 0)}</strong></div>
      <h3 className="history-heading">Historial de citas</h3>
      {remote.error && <Notice message={remote.error} />}
      {remote.data === null ? <Loading /> : remote.data.length === 0 ? <Empty>Sin citas registradas.</Empty> : remote.data.map((appointment) => (
        <div className="upcoming-row" key={appointment.id}>
          <div><strong>{appointment.service?.name || 'Servicio'}</strong><small>{dateFormatter.format(new Date(appointment.date))}</small></div>
          <div><strong>{money.format(Number(appointment.priceAtBooking ?? 0))}</strong><small>{fullName(appointment.barber)}</small></div>
          <Status value={appointment.status} />
        </div>
      ))}
      <div className="pagination"><button className="icon-button" aria-label="Página anterior" disabled={page === 1 || remote.refreshing} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={19} /></button><span>Página {page}</span><button className="icon-button" aria-label="Página siguiente" disabled={(remote.data?.length || 0) < 20 || remote.refreshing} onClick={() => setPage((value) => value + 1)}><ChevronRight size={19} /></button></div>
    </Modal>
  )
}
function ServiceForm({ service, onClose, onSaved }) {
  const [form, setForm] = useState({ name: service?.name || '', description: service?.description || '', price: service?.price || '', duration: service?.duration || 30 })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (event) => setForm((old) => ({ ...old, [event.target.name]: event.target.value }))
  const submit = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError('')
    try { await saveRecord('services', { ...form, price: Number(form.price), duration: Number(form.duration) }, service?.id); onSaved() }
    catch (requestError) { setError(requestError.message) }
    finally { setSaving(false) }
  }
  return <Modal title={service ? 'Editar servicio' : 'Nuevo servicio'} busy={saving} onClose={onClose}>
    <form className="team-form" onSubmit={submit}>
      <label>Nombre<input name="name" value={form.name} onChange={update} required minLength={2} maxLength={120} /></label>
      <label>Descripción<textarea name="description" value={form.description} onChange={update} maxLength={500} rows={3} /></label>
      <div className="form-grid"><label>Precio (S/)<input name="price" type="number" min=".01" step=".01" value={form.price} onChange={update} required /></label><label>Duración (minutos)<input name="duration" type="number" min="1" max="660" step="1" value={form.duration} onChange={update} required /></label></div>
      {error && <Notice message={error} />}
      <div className="modal-actions"><button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Cancelar</button><button className="primary-button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></div>
    </form></Modal>
}
function ServicesPage() {
  const [state, setState] = useState('active')
  const loader = useCallback((force) => getServices(force,state), [state])
  const remote = useRemote(loader)
  const [form, setForm] = useState(null)
  const [change, setChange] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changeState = async () => {
    setBusy(true); setError('')
    try { await setRecordActive('services', change.id, !change.isActive); setChange(null); remote.refresh() }
    catch (requestError) { setError(requestError.message) }
    finally { setBusy(false) }
  }
  return <Page title="Servicios" remote={remote} action={<button className="primary-button" onClick={() => setForm({})}>Añadir servicio</button>}>
    <div className="toolbar"><label>Estado<select value={state} onChange={(event) => setState(event.target.value)}><option value="active">Activos</option><option value="archived">Archivados</option><option value="all">Todos</option></select></label></div>
    {remote.data === null ? <Loading /> : !remote.data.length ? <Empty>No hay servicios en esta vista.</Empty> : <div className="service-grid">{remote.data.map((service) => (
      <article className="panel service-card" key={service.id}><span className="status">{service.isActive ? 'Activo' : 'Archivado'}</span><h2>{service.name}</h2><p>{service.description || 'Servicio profesional Sumaq.'}</p>
        <footer><strong>{money.format(Number(service.price))}</strong><span><Clock3 size={15} /> {service.duration} min</span></footer>
        <div className="row-actions service-actions"><button className="table-action" onClick={() => setForm(service)}>Editar</button><button className={service.isActive ? 'table-danger' : 'table-action'} onClick={() => { setError(''); setChange(service) }}>{service.isActive ? 'Archivar' : 'Restaurar'}</button></div>
      </article>
    ))}</div>}
    {form && <ServiceForm service={form.id ? form : null} onClose={() => setForm(null)} onSaved={() => { setForm(null); remote.refresh() }} />}
    {change && <Confirm title={change.isActive ? 'Archivar servicio' : 'Restaurar servicio'} text={change.isActive ? 'Se retirará del catálogo público y se conservará el historial.' : 'El servicio volverá a estar disponible para reservas.'} busy={busy} error={error} onClose={() => setChange(null)} onConfirm={changeState} />}
  </Page>
}
function PaymentsPage() {
  const [page, setPage] = useState(1)
  const loader = useCallback(() => getPayments(page), [page])
  const remote = useRemote(loader, 30000)
  const [action, setAction] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (payment, operation) => {
    setBusy(true); setError('')
    try { await paymentAction(payment.id, operation); setAction(null); remote.refresh() }
    catch (requestError) { setError(requestError.message) }
    finally { setBusy(false) }
  }
  return <Page title="Pagos" remote={remote}>
    <p className="muted">Transacciones en línea en entorno de pruebas y cobros presenciales registrados.</p>
    {error && <Notice message={error} />}
    <section className="panel table-panel">
      {remote.data === null ? <Loading /> : !remote.data.length ? <Empty>Aún no hay pagos registrados.</Empty> : <div className="table-scroll"><table>
        <thead><tr><th>Cliente y servicio</th><th>Cita</th><th>Modalidad</th><th>Importe</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{remote.data.map((payment) => <tr key={payment.id}>
          <td><strong>{fullName(payment.appointment?.customer)}</strong><small>{payment.appointment?.service?.name}</small></td><td>{dateFormatter.format(new Date(payment.appointment.date))}</td>
          <td>{payment.method === 'ONLINE' ? 'Mercado Pago · sandbox' : 'Presencial'}</td><td>{money.format(payment.amount)}</td>
          <td><span className={`status ${payment.status === 'APPROVED' ? 'payment-approved' : payment.status.includes('REVIEW') ? 'payment-review' : ''}`}>{paymentLabels[payment.status] || payment.status}</span></td>
          <td><div className="row-actions">
            {payment.method === 'ONLINE' && <button className="table-action" disabled={busy} onClick={() => run(payment,'refresh')}>Actualizar</button>}
            {payment.status === 'PENDING' && <button className="table-danger" disabled={busy} onClick={() => setAction({ payment, operation:'cancel' })}>Cancelar intento</button>}
            {['REFUND_REVIEW','REFUND_PENDING'].includes(payment.status) && <button className="table-danger" disabled={busy} onClick={() => setAction({ payment, operation:'refund' })}>Reembolsar</button>}
          </div></td>
        </tr>)}</tbody>
      </table></div>}
      <div className="pagination"><button className="icon-button" aria-label="Página anterior" disabled={page === 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={19} /></button><span>Página {page}</span><button className="icon-button" aria-label="Página siguiente" disabled={(remote.data?.length || 0) < 50} onClick={() => setPage((value) => value + 1)}><ChevronRight size={19} /></button></div>
    </section>
    {action && <Confirm title={action.operation === 'refund' ? 'Reembolso completo sandbox' : 'Cancelar intento de pago'} text={action.operation === 'refund' ? `Se solicitará la devolución de ${money.format(action.payment.amount)} en el entorno de pruebas.` : 'Se intentará cancelar la orden sin efectuar ningún cobro.'} busy={busy} error={error} onClose={() => setAction(null)} onConfirm={() => run(action.payment,action.operation)} />}
  </Page>
}

export default function AdminPages({ route }) {
  if (route === '/appointments') return <AppointmentsPage />
  if (route === '/team') return <DirectoryPage key="team" type="team" />
  if (route === '/customers') return <DirectoryPage key="customers" type="customers" />
  if (route === '/services') return <ServicesPage />
  if (route === '/payments') return <PaymentsPage />
  return <DashboardPage />
}
