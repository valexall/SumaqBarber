import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CheckCircle2, CreditCard, RefreshCw } from 'lucide-react'
import { fetchAppointmentPayments, startOnlinePayment, refreshOnlinePayment, cancelOnlinePayment } from '../../services/paymentApi'
import { ErrorPage } from '../ErrorPage'
import './PaymentPage.css'

const labels = {
  CREATING: 'Preparando pago', PENDING: 'Pendiente de pago', APPROVED: 'Pago acreditado',
  FAILED: 'Pago rechazado', CANCELED: 'Intento cancelado', REFUND_REVIEW: 'Reembolso en revisión',
  REFUND_PENDING: 'Reembolso en proceso', REFUNDED: 'Reembolsado', REVIEW: 'Pago en revisión',
}
const active = ['CREATING','PENDING','APPROVED','REFUND_REVIEW','REFUND_PENDING','REVIEW']
const money = new Intl.NumberFormat('es-PE', { style:'currency', currency:'PEN' })

export default function PaymentPage() {
  const [params] = useSearchParams()
  const appointmentId = params.get('cita')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const returning = useRef(false)
  const load = useCallback(async () => {
    try { setData(await fetchAppointmentPayments(appointmentId)); setError(null); setNow(Date.now()) }
    catch (requestError) { setError(requestError) }
  }, [appointmentId])
  useEffect(() => {
    if (!appointmentId) return
    const timer = setTimeout(load, 0)
    return () => clearTimeout(timer)
  }, [appointmentId, load])
  const payment = data?.payments.find((item) => active.includes(item.status)) || data?.payments[0]
  const pending = payment && ['CREATING','PENDING','REFUND_PENDING'].includes(payment.status)

  useEffect(() => {
    if (!pending) return
    const interval = setInterval(() => { if (!document.hidden) load() }, 10000)
    return () => clearInterval(interval)
  }, [pending, load])

  useEffect(() => {
    if (returning.current || !payment || !(params.has('order_id') || params.has('status'))) return
    returning.current = true
    const reconcile = async () => {
      try { await refreshOnlinePayment(payment.id); await load() }
      catch (requestError) { setError(requestError) }
    }
    reconcile()
  }, [payment, params, load])

  const checkout = async () => {
    if (busy) return
    setBusy(true); setError(null)
    try {
      const result = await startOnlinePayment(appointmentId)
      if (result.checkoutUrl) {
        const url = new URL(result.checkoutUrl)
        if (url.protocol !== 'https:' || !(url.hostname === 'mercadopago.com.pe' || url.hostname.endsWith('.mercadopago.com.pe'))) throw new Error('La dirección del checkout no es válida.')
        window.location.assign(url.href)
        return
      }
      await load()
    } catch (requestError) { await load(); setError(requestError) }
    finally { setBusy(false) }
  }
  const refresh = async () => {
    setBusy(true); setError(null)
    try { if (payment) await refreshOnlinePayment(payment.id); await load() }
    catch (requestError) { setError(requestError) }
    finally { setBusy(false) }
  }
  const cancel = async () => {
    setBusy(true); setError(null)
    try { await cancelOnlinePayment(payment.id); await load() }
    catch (requestError) { setError(requestError) }
    finally { setBusy(false) }
  }

  if (!appointmentId) return <ErrorPage code={404} home="/cuenta" />
  if (!data) return error ? <ErrorPage code={[401,403,404,503].includes(error.status) ? error.status : 500} home="/cuenta" retry={load} /> : <div className="route-loading" role="status">Consultando el pago…</div>
  const appointment = data.appointment
  const canPay = data.onlineEnabled && ['PENDING','CONFIRMED'].includes(appointment.status) && new Date(appointment.date).getTime() > now + 900000 && (!payment || ['FAILED','CANCELED','REFUNDED','CREATING','PENDING'].includes(payment.status))
  const canPayOnsite = !payment || ['FAILED','CANCELED','REFUNDED'].includes(payment.status)
  return <section className="payment-page">
    <Link to="/cuenta" className="payment-back"><ArrowLeft size={18} /> Mis citas</Link>
    <h1>Pago de tu cita.</h1>
    <div className="payment-card">
      <div className="payment-top"><div><p>Código SB-{appointment.id.slice(0,6).toUpperCase()}</p><strong>{money.format(appointment.priceAtBooking)}</strong></div><CreditCard size={28} /></div>
      <div className="payment-status"><strong>{payment ? labels[payment.status] : 'Pago presencial disponible'}</strong>{payment?.status === 'APPROVED' && <CheckCircle2 size={22} />}</div>
      <p className="payment-description">{payment?.status === 'APPROVED' ? 'Tu pago ha sido verificado y registrado.' : payment?.status === 'REFUND_REVIEW' || payment?.status === 'REFUND_PENDING' ? 'El equipo de Sumaq revisará la devolución.' : payment?.status === 'PENDING' ? 'La confirmación depende de la verificación del proveedor.' : !data.onlineEnabled ? 'Puedes pagar presencialmente. El checkout en línea aún no está habilitado.' : 'Elige pagar en línea o completar el pago en la barbería.'}</p>
      {error && <p className="payment-error" role="alert">{error.message}</p>}
      {data.onlineEnabled && <span className="payment-sandbox">Entorno de pruebas · Mercado Pago</span>}
      {canPay && <p className="payment-description payment-sandbox-help">
        Para realizar una prueba, abre Sumaq Barber en una ventana de incógnito, inicia sesión en tu cuenta de Sumaq y continúa esta cita. En Mercado Pago, paga como invitado con una tarjeta de prueba. <a href="https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-orders/integration-test/test-purchase-with-card?scope=prod" target="_blank" rel="noopener noreferrer">Ver tarjetas de prueba</a>.
      </p>}
      <div className="payment-actions">
        {canPay && <button className="error-primary" disabled={busy} onClick={checkout}>{payment?.status === 'PENDING' || payment?.status === 'CREATING' ? 'Continuar pago' : 'Pagar en línea'} <ArrowRight size={17} /></button>}
        {payment && <button className="error-secondary" disabled={busy} onClick={refresh}><RefreshCw size={16} /> Actualizar estado</button>}
        {payment?.status === 'PENDING' && <button className="error-secondary" disabled={busy} onClick={cancel}>Cancelar intento de pago</button>}
        {canPayOnsite && ['PENDING','CONFIRMED'].includes(appointment.status) && <Link className="error-secondary" to="/cuenta">Pagar presencialmente</Link>}
        {appointment.status === 'CANCELED' && <Link className="error-secondary" to="/cuenta">Volver a mis citas</Link>}
      </div>
    </div>
    {data.payments.length > 1 && <div className="payment-card"><h2>Historial de intentos</h2>{data.payments.map((item) => <div className="payment-history" key={item.id}><span>{labels[item.status]}</span><strong>{money.format(item.amount)}</strong></div>)}</div>}
  </section>
}

