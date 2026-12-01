import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import {
  CalendarDays, ChevronRight, CircleDollarSign, LayoutDashboard, LogOut,
  Menu, RefreshCw, Scissors, Settings2, ShieldCheck, Users, X,
} from 'lucide-react'
import {
  getAdminBootstrap, getAppointments, getBarbers, getCustomers, getDashboard, getServices, login, logout,
  updateAppointmentStatus,
} from './services/api'

const staffRoles = ['OWNER', 'ADMIN']
const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })

function LoginPage({ onLogin }) {
  const [credential, setCredential] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const user = await login(credential, password)
      if (!staffRoles.includes(user?.role)) throw new Error('Esta cuenta no tiene acceso administrativo.')
      onLogin(user)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="brand-lockup"><span className="brand-mark">SB</span><span>SUMAQ / CONTROL ROOM</span></div>
        <p className="eyebrow">Acceso privado</p>
        <h1>Dirige el ritmo<br /><em>de la barbería.</em></h1>
        <p className="login-copy">Una vista clara para las decisiones que mantienen cada silla en movimiento.</p>
        <form onSubmit={submit} className="login-form">
          <label>Correo o teléfono<input value={credential} onChange={(event) => setCredential(event.target.value)} required autoComplete="username" /></label>
          <label>Contraseña<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" disabled={loading}>{loading ? 'Validando…' : 'Entrar al panel'} <ChevronRight size={18} /></button>
        </form>
      </section>
      <aside className="login-aside"><span>01</span><p>El detalle crea<br /><em>la experiencia.</em></p></aside>
    </main>
  )
}

function Shell({ user, onLogout, children }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const handleLogout = async () => {
    await onLogout()
    navigate('/login')
  }
  const navItems = [
    { to: '/', label: 'Resumen', icon: LayoutDashboard },
    { to: '/appointments', label: 'Citas', icon: CalendarDays },
    { to: '/team', label: 'Equipo', icon: Users },
    { to: '/customers', label: 'Clientes', icon: ShieldCheck },
    { to: '/services', label: 'Servicios', icon: Scissors },
  ]
  return (
    <div className="admin-shell">
      <button className="mobile-menu" onClick={() => setOpen(!open)} aria-label="Abrir navegación">{open ? <X /> : <Menu />}</button>
      <aside className={`sidebar ${open ? 'sidebar--open' : ''}`}>
        <div className="brand-lockup"><span className="brand-mark">SB</span><span>SUMAQ<br /><small>CONTROL ROOM</small></span></div>
        <p className="nav-label">Operación</p>
        <nav>{navItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}><Icon size={18} />{label}</NavLink>)}</nav>
        <div className="sidebar-bottom">
          <div className="user-chip"><span>{user.firstName?.[0]}{user.lastName?.[0]}</span><div><strong>{user.firstName} {user.lastName}</strong><small>{user.role}</small></div></div>
          <button className="logout-button" onClick={handleLogout}><LogOut size={16} />Cerrar sesión</button>
        </div>
      </aside>
      <main className="admin-main">
        <header className="topbar"><div><p className="eyebrow">Sumaq Barber / Administración</p><p className="topbar-date">{new Intl.DateTimeFormat('es-PE', { dateStyle: 'full' }).format(new Date())}</p></div><div className="topbar-actions"><Settings2 size={18} /><span className="status-dot" /> Sistema operativo</div></header>
        {children}
      </main>
    </div>
  )
}

function DashboardPage() {
  const [data, setData] = useState({ appointments: [], barbers: [], customers: [], services: [] })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errors, setErrors] = useState([])

  const load = useCallback((force = false) => {
    let active = true
    if (force) setRefreshing(true)
    getDashboard(force)
      .then((dashboard) => { if (active) setData(dashboard) })
      .catch((requestError) => { if (active) setErrors([requestError.message]) })
      .finally(() => { if (active) { setLoading(false); setRefreshing(false) } })
    return () => { active = false }
  }, [])

  useEffect(() => load(), [load])

  // Auto-refresh cada 30 segundos
  useEffect(() => {
    const interval = setInterval(() => load(true), 30000)
    return () => clearInterval(interval)
  }, [load])
  const stats = useMemo(() => {
    const completed = data.appointments.filter((appointment) => appointment.status === 'COMPLETED')
    return {
      appointments: data.appointments.length,
      pending: data.appointments.filter((appointment) => appointment.status === 'PENDING').length,
      revenue: completed.reduce((total, appointment) => total + Number(appointment.priceAtBooking || 0), 0),
      customers: data.customers.length,
    }
  }, [data])
  return <Page title="Resumen" subtitle="Una lectura rápida de la operación." onRefresh={() => load(true)} isRefreshing={refreshing}>
    {errors.map((error) => <Notice key={error} message={error} />)}
    <div className="kpi-grid">
      <Kpi label="Citas registradas" value={stats.appointments} icon={CalendarDays} />
      <Kpi label="Pendientes" value={stats.pending} icon={ShieldCheck} tone="bronze" />
      <Kpi label="Ingresos confirmados" value={money.format(stats.revenue)} icon={CircleDollarSign} />
      <Kpi label="Clientes activos" value={stats.customers} icon={Users} />
    </div>
    <section className="content-grid">
      <div className="panel"><div className="panel-heading"><div><p className="eyebrow">Pulso operativo</p><h2>Próximas citas</h2></div><NavLink to="/appointments" className="text-link">Ver agenda <ChevronRight size={15} /></NavLink></div>{loading ? <LoadingLine /> : <AppointmentList appointments={data.appointments.slice(0, 6)} />}</div>
      <div className="panel"><div className="panel-heading"><div><p className="eyebrow">Equipo activo</p><h2>Barberos</h2></div><NavLink to="/team" className="text-link">Gestionar <ChevronRight size={15} /></NavLink></div>{loading ? <LoadingLine /> : <div className="team-list">{data.barbers.slice(0, 5).map((barber) => <div className="team-row" key={barber.id}><span className="avatar">{barber.firstName?.[0]}{barber.lastName?.[0]}</span><div><strong>{barber.firstName} {barber.lastName}</strong><small>{barber.totalAppointments || 0} citas históricas</small></div><span className="online-dot" /></div>)}</div>}</div>
    </section>
  </Page>
}

function AppointmentsPage() {
  const [appointments, setAppointments] = useState([])
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback((force = false) => {
    if (force) setRefreshing(true)
    getAppointments({ limit: 50, status }, force)
      .then(setAppointments)
      .catch((requestError) => setError(requestError.message))
      .finally(() => setRefreshing(false))
  }, [status])

  useEffect(() => { load() }, [load])

  // Auto-refresh cada 20 segundos
  useEffect(() => {
    const interval = setInterval(() => load(true), 20000)
    return () => clearInterval(interval)
  }, [load])

  const changeStatus = async (appointment, nextStatus) => {
    try { await updateAppointmentStatus(appointment.id, nextStatus); load(true) } catch (requestError) { setError(requestError.message) }
  }
  return <Page title="Citas" subtitle="La agenda completa del negocio." onRefresh={() => load(true)} isRefreshing={refreshing}><div className="toolbar"><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Todos los estados</option><option value="PENDING">Pendientes</option><option value="CONFIRMED">Confirmadas</option><option value="COMPLETED">Completadas</option><option value="CANCELED">Canceladas</option></select></div>{error && <Notice message={error} />}<div className="panel table-panel"><AppointmentTable appointments={appointments} onStatusChange={changeStatus} /></div></Page>
}

function DirectoryPage({ type }) {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadedType, setLoadedType] = useState(null)
  useEffect(() => {
    let active = true
    const request = type === 'team' ? getBarbers() : getCustomers()

    request
      .then((nextItems) => {
        if (active) {
          setItems(nextItems)
          setLoadedType(type)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [type])
  const isTeam = type === 'team'
  const isCurrentDataReady = !loading && loadedType === type
  return <Page title={isTeam ? 'Equipo' : 'Clientes'} subtitle={isTeam ? 'Las personas detrás de cada silla.' : 'Relaciones que vuelven.'}>{error && <Notice message={error} />}<div className="panel table-panel">{!isCurrentDataReady ? <LoadingLine /> : <table><thead><tr><th>Nombre</th><th>Contacto</th><th>{isTeam ? 'Citas' : 'Visitas'}</th><th>{isTeam ? 'Experiencia' : 'Gasto acumulado'}</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><strong>{item.firstName} {item.lastName}</strong></td><td>{item.email || item.phone || '—'}</td><td>{isTeam ? item.totalAppointments || 0 : item.completedAppointments || 0}</td><td>{isTeam ? `${item.experience || 0} años` : money.format(item.totalSpent || 0)}</td></tr>)}</tbody></table>}</div></Page>
}

function ServicesPage() {
  const [services, setServices] = useState([])
  useEffect(() => { getServices().then(setServices).catch(() => setServices([])) }, [])
  return <Page title="Servicios" subtitle="Catálogo activo de Sumaq Barber."><div className="notice"><Scissors size={18} /><span>El catálogo está en modo lectura. La edición de precios y duración se habilitará en la siguiente fase administrativa.</span></div><div className="service-grid">{services.map((service) => <article className="service-card" key={service.id}><span className="service-index">0{services.indexOf(service) + 1}</span><h2>{service.name}</h2><p>{service.description || 'Servicio profesional Sumaq Barber.'}</p><footer><strong>{money.format(Number(service.price))}</strong><span>{service.duration} min</span></footer></article>)}</div></Page>
}

function Page({ title, subtitle, children, onRefresh, isRefreshing }) { return <div className="page"><div className="page-heading"><div><p className="eyebrow">Control room</p><h1>{title}</h1><p>{subtitle}</p></div>{onRefresh && <button className="refresh-button" onClick={onRefresh} disabled={isRefreshing} aria-label="Actualizar datos" title="Actualizar"><RefreshCw size={16} className={isRefreshing ? 'spin' : ''} /></button>}</div>{children}</div> }
function Kpi({ label, value, icon: Icon, tone }) { return <article className={`kpi ${tone ? `kpi--${tone}` : ''}`}><span className="kpi-icon"><Icon size={19} /></span><p>{label}</p><strong>{value}</strong><small>Actualizado ahora</small></article> }
function Notice({ message }) { return <div className="notice notice--error" role="alert">{message}</div> }
function LoadingLine() { return <p className="loading-line" role="status">Cargando datos…</p> }
function AppointmentList({ appointments }) { return <div className="appointment-list">{appointments.map((appointment) => <div className="appointment-row" key={appointment.id}><span className="time">{new Date(appointment.date).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</span><div><strong>{appointment.customer?.firstName} {appointment.customer?.lastName}</strong><small>{appointment.service?.name || 'Servicio'} · {appointment.barber?.firstName || 'Barbero'}</small></div><Status value={appointment.status} /></div>)}</div> }
function AppointmentTable({ appointments, onStatusChange }) { return <table><thead><tr><th>Cliente</th><th>Servicio</th><th>Fecha</th><th>Barbero</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{appointments.map((appointment) => <tr key={appointment.id}><td><strong>{appointment.customer?.firstName} {appointment.customer?.lastName}</strong></td><td>{appointment.service?.name || '—'}</td><td>{new Date(appointment.date).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td><td>{appointment.barber?.firstName || '—'}</td><td><Status value={appointment.status} /></td><td>{appointment.status === 'PENDING' && <button className="table-action" onClick={() => onStatusChange(appointment, 'CONFIRMED')}>Confirmar</button>}{appointment.status === 'CONFIRMED' && <button className="table-action" onClick={() => onStatusChange(appointment, 'COMPLETED')}>Completar</button>}</td></tr>)}</tbody></table> }
function Status({ value }) { return <span className={`status status--${value?.toLowerCase()}`}>{value === 'PENDING' ? 'Pendiente' : value === 'CONFIRMED' ? 'Confirmada' : value === 'COMPLETED' ? 'Completada' : 'Cancelada'}</span> }

function App() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(true)
  useEffect(() => {
    getAdminBootstrap()
      .then((data) => { if (staffRoles.includes(data?.user?.role)) setUser(data.user) })
      .catch(() => {})
      .finally(() => setChecking(false))
  }, [])
  const handleLogout = async () => { try { await logout() } finally { setUser(null) } }
  if (checking) return <div className="loading-screen">Verificando acceso…</div>
  if (!user) return <Routes><Route path="*" element={<LoginPage onLogin={setUser} />} /></Routes>
  return <Shell user={user} onLogout={handleLogout}><Routes><Route path="/" element={<DashboardPage />} /><Route path="/appointments" element={<AppointmentsPage />} /><Route path="/team" element={<DirectoryPage type="team" />} /><Route path="/customers" element={<DirectoryPage type="customers" />} /><Route path="/services" element={<ServicesPage />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></Shell>
}

export default App
