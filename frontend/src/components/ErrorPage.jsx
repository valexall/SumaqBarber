import { Component, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

const messages = {
  403: ['Acceso restringido', 'Esta cuenta no tiene permiso para entrar a esta sección.'],
  404: ['Página no encontrada', 'La dirección que buscas no está disponible.'],
  500: ['Algo salió mal', 'Ocurrió un problema inesperado. Intenta nuevamente.'],
  503: ['Conexión interrumpida', 'No pudimos conectar con el servicio. Revisa tu conexión e intenta nuevamente.'],
  401: ['Sesión expirada', 'Inicia sesión para continuar.'],
}

export function ErrorPage({ code = 500, retry, home = '/', compact = false }) {
  const [title, description] = messages[code] || messages[500]
  return <section className={`error-page ${compact ? 'error-page--compact' : ''}`} role="alert">
    <img className="error-brand" src="/brand.svg" width="56" height="56" alt="Sumaq Barber" />
    <strong className="error-code">{code}</strong>
    <h1>{title}</h1><p>{description}</p>
    <div className="error-actions">
      {retry ? <button className="error-primary" type="button" onClick={retry}>Reintentar</button> : null}
      <Link className="error-secondary" to={home}>{home === '/cuenta' ? 'Ir a mi cuenta' : home.includes('login') ? 'Iniciar sesión' : 'Volver al inicio'}</Link>
    </div>
  </section>
}

export class AppErrorBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) return <ErrorPage code={500} retry={() => window.location.reload()} />
    return this.props.children
  }
}

export function OfflineGate({ children }) {
  const [offline, setOffline] = useState(() => !navigator.onLine)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  return <>
    <div inert={offline || undefined}>{children}</div>
    {offline && <div className="offline-layer"><ErrorPage code={503} retry={() => setOffline(!navigator.onLine)} /></div>}
  </>
}

