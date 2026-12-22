import { useEffect, useState } from 'react'
import { ArrowDown, ArrowRight, Clock3, MapPin } from 'lucide-react'
import { fetchServices } from '../../services/api'
import { getServiceImage } from './serviceImages'
import './ScrollExperience.css'

const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })
const exampleServices = [
  { name: 'Corte Sumaq', description: 'Corte personalizado y acabado.' },
  { name: 'Corte & Barba', description: 'Diseño del cabello y perfilado de barba.' },
  { name: 'Barba Clásica', description: 'Perfilado y cuidado de barba.' },
  { name: 'Tratamiento Capilar', description: 'Cuidado del cuero cabelludo y cabello.' },
]

export function ScrollExperience({ onOpenBooking }) {
  const [services, setServices] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    fetchServices()
      .then((data) => { if (active) { setServices(data); setError('') } })
      .catch(() => { if (active) setError('No pudimos cargar los servicios.') })
    return () => { active = false }
  }, [attempt])

  return (
    <div className="landing" id="inicio">
      <section className="landing-hero" aria-labelledby="hero-title">
        <div className="hero-media">
          <picture>
            <source media="(max-width: 640px)" srcSet="/images/studio-mobile.webp" />
            <img src="/images/studio.webp" alt="Concepto de estudio Sumaq con sillón de acero e iluminación azul" fetchPriority="high" width="1440" height="810" />
          </picture>
        </div>
        <div className="hero-content">
          <p className="landing-kicker"><span /> Barbería contemporánea · Lima</p>
          <h1 id="hero-title">El arte de<br />verte <em>bien.</em></h1>
          <p className="landing-lead">Precisión, carácter y cuidado. Un estilo hecho a tu medida.</p>
          <div className="landing-actions">
            <button type="button" className="landing-primary" onClick={() => onOpenBooking()}>Reservar cita <ArrowRight size={18} /></button>
            <a className="landing-secondary" href="#servicios">Explorar servicios <ArrowDown size={16} /></a>
          </div>
        </div>
        <div className="hero-location"><MapPin size={15} /> Centro Histórico, Lima</div>
      </section>
      <section className="landing-services landing-section" id="servicios" aria-labelledby="services-title">
        <header className="section-heading">
          <div><p className="landing-kicker">Elige tu próximo estilo</p><h2 id="services-title">Servicios.</h2></div>
          <p>Una experiencia cuidada de principio a fin.</p>
        </header>
        {error && <div className="catalog-notice" role="status"><span>{error} Consulta el catálogo actualizado al reservar.</span><button className="landing-secondary" onClick={() => { setError(''); setAttempt((value) => value + 1) }}>Reintentar <ArrowRight size={16} /></button></div>}
        {services === null && !error ? (
          <div className="service-grid" role="status" aria-label="Cargando servicios">{[0, 1, 2, 3].map((index) => <div className="service-skeleton" key={index} />)}</div>
        ) : !error && services.length === 0 ? <p className="catalog-state">Actualmente no hay servicios disponibles.</p> : (
          <div className="service-grid">
            {(error ? exampleServices : services).map((service) => (
              <article className="service-card" key={service.id || service.name}>
                <div className="service-card__media"><img src={getServiceImage(service.name)} alt="" loading="lazy" decoding="async" width="420" height="420" /></div>
                <div className="service-card__body">
                  <div className="service-card__heading"><h3>{service.name}</h3>{service.id && <strong>{money.format(Number(service.price))}</strong>}</div>
                  <p>{service.description || 'Servicio profesional Sumaq'}</p>
                  <div className="service-card__footer">{service.id && <span><Clock3 size={14} /> {service.duration} min</span>}<button type="button" onClick={() => onOpenBooking(service.id)} aria-label={`Reservar ${service.name}`}>Reservar <ArrowRight size={15} /></button></div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="landing-method landing-section" id="experiencia" aria-labelledby="method-title">
        <div><p className="landing-kicker">La experiencia Sumaq</p><h2 id="method-title">Tu estilo.<br />Nuestro oficio.</h2></div>
        <div className="method-details">
          <p>Escuchamos lo que buscas, diseñamos un corte acorde a tu rostro y cuidamos cada acabado.</p>
          <div className="method-steps"><span>Asesoría</span><span>Precisión</span><span>Cuidado</span></div>
          <button type="button" className="landing-secondary" onClick={() => onOpenBooking()}>Encuentra tu horario <ArrowRight size={17} /></button>
        </div>
      </section>
      <section className="landing-visit landing-section" id="visitanos" aria-labelledby="visit-title">
        <div><h2 id="visit-title">Nos vemos en Lima.</h2><p>Centro Histórico · Lun–Sáb, 9:00–20:00</p></div>
        <button type="button" className="landing-primary" onClick={() => onOpenBooking()}>Elegir fecha y hora <ArrowRight size={18} /></button>
      </section>
      <footer className="site-footer"><a href="#inicio" className="footer-brand"><img src="/brand.svg" width="26" height="26" alt="" /> SUMAQ BARBER</a><span>© {new Date().getFullYear()} Sumaq Barber</span><a href="#visitanos">Visítanos</a></footer>
    </div>
  )
}
