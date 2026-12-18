import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, CircleDollarSign, Clock3, RefreshCw, Search, UserPlus, Users, X } from 'lucide-react'
import { getSummary, getAppointments, getBarbers, getCustomers, getServices, updateAppointmentStatus, saveBarber, deactivateBarber } from './services/api'

const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const dayFormatter = new Intl.DateTimeFormat('es-PE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const timeFormatter = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' })
const dateFormatter = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' })
const fullName = (person) => person ? `${person.firstName || ''} ${person.lastName || ''}`.trim() : '—'
const statusLabels = { PENDING: 'Pendiente', CONFIRMED: 'Confirmada', COMPLETED: 'Completada', CANCELED: 'Cancelada' }

function useRemote(loader, pollMs = 0) {
  const [record, setRecord] = useState(null)
  const [error, setError] = useState('')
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
        if (active) { setRecord({ loader, result }); setError('') }
      } catch (requestError) { if (active) setError(requestError.message) }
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

  return { data: record?.loader === loader ? record.result : null, error, refreshing, refresh: () => refreshRef.current?.(true) }
}

function Page({ title, children, action, remote }) {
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
  const team = useRemote(getBarbers)
  const load = useCallback((force) => getAppointments({ limit: 50, page, status, barberId, ...(date ? { startDate: date, endDate: date, order: 'asc' } : {}) }, force), [date,status,barberId,page])
  const remote = useRemote(load, 20000)
  const appointments = remote.data || []
  const changeStatus = async (appointment, nextStatus) => {
    setBusy(appointment.id)
    setError('')
    try { await updateAppointmentStatus(appointment.id, nextStatus); setCancel(null); remote.refresh() }
    catch (requestError) { setError(requestError.message) }
    finally { setBusy(null) }
  }
  return (
    <Page title="Agenda" remote={remote}>
      <div className="toolbar">
        <label>Fecha<input type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1) }} /></label>
        <button className="secondary-button" onClick={() => { setDate(today()); setPage(1) }}>Hoy</button>
        <button className="secondary-button" onClick={() => { setDate(''); setPage(1) }}>Todas las fechas</button>
        <label>Barbero<select value={barberId} onChange={(event) => { setBarberId(event.target.value); setPage(1) }}><option value="">Todos</option>{(team.data || []).map((barber) => <option value={barber.id} key={barber.id}>{fullName(barber)}</option>)}</select></label>
        <label>Estado<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">Todos</option>{Object.entries(statusLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      </div>
      {error && <Notice message={error} />}
      <section className="panel table-panel">
        {remote.refreshing && !remote.data ? <Loading /> : !appointments.length ? <Empty>No hay citas para estos filtros.</Empty> : <div className="table-scroll"><table><thead><tr><th>Fecha y hora</th><th>Cliente</th><th>Servicio</th><th>Barbero</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{[...appointments].sort((a,b) => date ? new Date(a.date) - new Date(b.date) : new Date(b.date) - new Date(a.date)).map((appointment) => <tr key={appointment.id}><td><strong>{dateFormatter.format(new Date(appointment.date))}</strong></td><td>{fullName(appointment.customer)}</td><td>{appointment.service?.name}</td><td>{fullName(appointment.barber)}</td><td><Status value={appointment.status} /></td><td><div className="row-actions">{appointment.status === 'PENDING' && <button className="table-action" disabled={busy !== null} onClick={() => changeStatus(appointment, 'CONFIRMED')}><Check size={14} /> Confirmar</button>}{appointment.status === 'CONFIRMED' && <button className="table-action" disabled={busy !== null} onClick={() => changeStatus(appointment, 'COMPLETED')}>Finalizar</button>}{['PENDING','CONFIRMED'].includes(appointment.status) && <button className="table-danger" disabled={busy !== null} onClick={() => setCancel(appointment)}>Cancelar</button>}</div></td></tr>)}</tbody></table></div>}
        <div className="pagination"><button className="icon-button" aria-label="Página anterior" disabled={page === 1 || remote.refreshing} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={19} /></button><span>Página {page}</span><button className="icon-button" aria-label="Página siguiente" disabled={appointments.length < 50 || remote.refreshing} onClick={() => setPage((value) => value + 1)}><ChevronRight size={19} /></button></div>
      </section>
      {cancel && <Confirm title="Cancelar cita" text={`¿Cancelar la cita de ${fullName(cancel.customer)}?`} busy={busy !== null} onClose={() => setCancel(null)} onConfirm={() => changeStatus(cancel,'CANCELED')} error={error} />}
    </Page>
  )
}

function Modal({ title, children, busy, onClose }) {
  const dialog = useRef(null)
  useEffect(() => { const element = dialog.current; element.showModal(); return () => element.close() }, [])
  return <dialog ref={dialog} className="modal" aria-label={title} onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" aria-label="Cerrar" disabled={busy} onClick={onClose}><X size={18} /></button></div>{children}</dialog>
}
function Confirm({ title, text, busy, onClose, onConfirm, error }) {
  return <Modal title={title} busy={busy} onClose={onClose}><p className="muted">{text}</p>{error && <Notice message={error} />}<div className="modal-actions"><button className="secondary-button" disabled={busy} onClick={onClose}>Volver</button><button className="danger-button" disabled={busy} onClick={onConfirm}>{busy ? 'Procesando…' : 'Confirmar'}</button></div></Modal>
}
function TeamForm({ barber, onClose, onSaved }) {
  const [form, setForm] = useState({ firstName: barber?.firstName || '', lastName: barber?.lastName || '', email: barber?.email || '', phone: barber?.phone || '', password: '', bio: barber?.bio || '', experience: barber?.experience || 0 })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const update = (event) => setForm((old) => ({ ...old, [event.target.name]: event.target.value }))
  const submit = async (event) => {
    event.preventDefault()
    setSaving(true); setError('')
    try {
      const { phone,password,...fields } = form
      await saveBarber({ ...fields, experience: Number(fields.experience), ...(barber || phone.trim() ? { phone: phone.trim() } : {}), ...(password ? { password } : {}) },barber?.id)
      onSaved()
    } catch (requestError) { setError(requestError.message) }
    finally { setSaving(false) }
  }
  return <Modal title={barber ? 'Editar barbero' : 'Añadir barbero'} busy={saving} onClose={onClose}><form className="team-form" onSubmit={submit}><div className="form-grid"><label>Nombre<input name="firstName" value={form.firstName} onChange={update} minLength={2} required /></label><label>Apellidos<input name="lastName" value={form.lastName} onChange={update} required /></label><label>Correo<input name="email" type="email" value={form.email} onChange={update} required /></label><label>Teléfono<input name="phone" type="tel" value={form.phone} onChange={update} /></label><label>{barber ? 'Nueva contraseña (opcional)' : 'Contraseña'}<input name="password" type="password" value={form.password} onChange={update} minLength={12} maxLength={72} required={!barber} autoComplete="new-password" /></label><label>Experiencia (años)<input name="experience" type="number" min="0" max="80" value={form.experience} onChange={update} /></label></div><label>Especialidad<textarea name="bio" value={form.bio} onChange={update} maxLength={500} rows={3} /></label>{error && <Notice message={error} />}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancelar</button><button className="primary-button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button></div></form></Modal>
}
function DirectoryPage({ type }) {
  const isTeam = type === 'team'
  const remote = useRemote(isTeam ? getBarbers : getCustomers)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(null)
  const [history, setHistory] = useState(null)
  const [deactivate, setDeactivate] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const items = (remote.data || []).filter((item) => `${fullName(item)} ${item.email || ''} ${item.phone || ''}`.toLowerCase().includes(search.toLowerCase().trim()))
  const remove = async () => {
    setBusy(true); setError('')
    try { await deactivateBarber(deactivate.id); setDeactivate(null); remote.refresh() }
    catch (requestError) { setError(requestError.message) }
    finally { setBusy(false) }
  }
  return (
    <Page title={isTeam ? 'Equipo' : 'Clientes'} remote={remote} action={isTeam && <button className="primary-button" onClick={() => setForm({})}><UserPlus size={18} /> Añadir barbero</button>}>
      <div className="toolbar">
        <label className="search-field"><Search size={17} /><input type="search" aria-label="Buscar por nombre o contacto" placeholder="Buscar nombre o contacto" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <span className="muted">{items.length} resultados</span>
      </div>
      {remote.data === null && !remote.error ? <Loading /> : !items.length ? <Empty>No se encontraron resultados.</Empty> : (
        <section className="panel table-panel"><div className="table-scroll"><table>
          <thead><tr><th>Nombre</th><th>Contacto</th><th>{isTeam ? 'Citas' : 'Visitas'}</th><th>{isTeam ? 'Experiencia' : 'Gasto acumulado'}</th><th>Acciones</th></tr></thead>
          <tbody>{items.map((item) => (
            <tr key={item.id}>
              <td><div className="person-cell"><span className="avatar">{item.firstName?.[0]}{item.lastName?.[0]}</span><strong>{fullName(item)}</strong></div></td>
              <td><div>{item.email || '—'}</div><small>{item.phone || ''}</small></td>
              <td>{isTeam ? item.totalAppointments : item.completedAppointments}</td>
              <td>{isTeam ? `${item.experience || 0} años` : money.format(item.totalSpent || 0)}</td>
              <td>{isTeam ? (
                <div className="row-actions"><button className="table-action" onClick={() => setForm(item)}>Editar</button><button className="table-danger" onClick={() => { setError(''); setDeactivate(item) }}>Desactivar</button></div>
              ) : <button className="table-action" onClick={() => setHistory(item)}>Ver historial</button>}</td>
            </tr>
          ))}</tbody>
        </table></div></section>
      )}
      {form && <TeamForm barber={form.id ? form : null} onClose={() => setForm(null)} onSaved={() => { setForm(null); remote.refresh() }} />}
      {deactivate && <Confirm title="Desactivar barbero" text={`Se revocará el acceso de ${fullName(deactivate)} y se conservará su historial.`} busy={busy} error={error} onClose={() => setDeactivate(null)} onConfirm={remove} />}
      {history && <CustomerHistory customer={history} onClose={() => setHistory(null)} />}
    </Page>
  )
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
function ServicesPage() {
  const remote = useRemote(getServices)
  return <Page title="Servicios" remote={remote}>{remote.data === null && !remote.error ? <Loading /> : !(remote.data || []).length ? <Empty>No hay servicios activos.</Empty> : <div className="service-grid">{remote.data.map((service) => <article className="panel service-card" key={service.id}><h2>{service.name}</h2><p>{service.description || 'Servicio profesional Sumaq.'}</p><footer><strong>{money.format(Number(service.price))}</strong><span><Clock3 size={15} /> {service.duration} min</span></footer></article>)}</div>}</Page>
}
export default function AdminPages({ route }) {
  if (route === '/appointments') return <AppointmentsPage />
  if (route === '/team') return <DirectoryPage key="team" type="team" />
  if (route === '/customers') return <DirectoryPage key="customers" type="customers" />
  if (route === '/services') return <ServicesPage />
  return <DashboardPage />
}
