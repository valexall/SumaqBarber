import {
  CheckCircle2,
  ShieldCheck,
  MessageCircle,
  ExternalLink,
  ArrowRight
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchPaymentConfig } from '../../services/paymentApi'

export function BookingSuccessView({
  successData,
  customerName,
  customerEmail,
  selectedService,
  time,
  onRequestClose
}) {
  const [onlineEnabled, setOnlineEnabled] = useState(false)
  useEffect(() => {
    let active = true
    fetchPaymentConfig().then((config) => { if (active) setOnlineEnabled(Boolean(config?.onlineEnabled)) }).catch(() => {})
    return () => { active = false }
  }, [])
  return (
    <div className="booking-success-view">
      <div className="booking-success-icon-wrap">
        <CheckCircle2 size={54} className="booking-success-icon" />
        <div className="success-pulse" />
      </div>

      {onlineEnabled && successData.appointment?.id && <div className="booking-fraud-alert"><div className="fraud-alert-header"><ShieldCheck size={18} /><strong>Pago opcional en línea</strong></div><p>Confirma tu cita pagando con Mercado Pago o paga presencialmente en la barbería.</p><Link className="booking-submit-btn" to={`/pago/resultado?cita=${encodeURIComponent(successData.appointment.id)}`}>Pagar en línea <ArrowRight size={16} /></Link></div>}

      <div className="booking-success-message">
        <span className="booking-code-pill">
          CÓDIGO: {successData.bookingCode || 'SB-CONFIRM'}
        </span>
        <h3>¡Casi listo, {successData.user?.firstName || customerName}!</h3>
        <p>Tu cita ha sido pre-registrada con éxito en el sistema.</p>
      </div>

      {/* Anti-Fraud WhatsApp Callout */}
      <div className="booking-fraud-alert">
        <div className="fraud-alert-header">
          <ShieldCheck size={18} className="shield-icon" />
          <strong>{onlineEnabled ? 'Pago presencial: confirma por WhatsApp' : 'Confirma por WhatsApp'}</strong>
        </div>
        <p>
          {onlineEnabled ? 'Si prefieres pagar en la barbería, confirma tu reserva con nuestro equipo.' : 'Tu cita está pendiente de confirmación. Contacta con nuestro equipo mediante WhatsApp.'}
        </p>
        {successData.whatsappUrl && (
          <a
            href={successData.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="booking-whatsapp-btn"
          >
            <MessageCircle size={18} />
            <span>Confirmar por WhatsApp (1 clic)</span>
            <ExternalLink size={15} />
          </a>
        )}
      </div>

      {/* Summary Box */}
      <div className="booking-summary-box">
        <div className="booking-summary-row">
          <span className="summary-label">Servicio</span>
          <span className="summary-value">
            {successData.appointment?.service?.name || selectedService?.name}
          </span>
        </div>
        <div className="booking-summary-row">
          <span className="summary-label">Precio</span>
          <span className="summary-value summary-price">
            S/ {successData.appointment?.priceAtBooking ?? selectedService?.price}
          </span>
        </div>
        <div className="booking-summary-row">
          <span className="summary-label">Fecha y Hora</span>
          <span className="summary-value highlight-date">
            {new Date(successData.appointment?.date).toLocaleDateString('es-PE', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              timeZone: 'America/Lima',
            })}{' '}
            - {time} hrs
          </span>
        </div>
        <div className="booking-summary-row">
          <span className="summary-label">Especialista</span>
          <span className="summary-value">
            {successData.appointment?.barber
              ? `${successData.appointment.barber.firstName} ${successData.appointment.barber.lastName}`
              : 'Barbero asignado'}
          </span>
        </div>
        <div className="booking-summary-row">
          <span className="summary-label">Cuenta creada</span>
          <span className="summary-value">
            {successData.user?.email || customerEmail}
          </span>
        </div>
      </div>

      <button
        type="button"
        className="booking-secondary-btn"
        onClick={onRequestClose}
      >
        Volver al inicio <ArrowRight size={15} />
      </button>
    </div>
  )
}
