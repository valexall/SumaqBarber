import { requestJson } from './api'

export const fetchPaymentConfig = async () => (await requestJson('/payments/config'))?.data
export const fetchAppointmentPayments = async (appointmentId) => (await requestJson(`/payments/appointment/${encodeURIComponent(appointmentId)}`))?.data
export const startOnlinePayment = async (appointmentId) => (await requestJson('/payments/checkout', { method: 'POST', body: JSON.stringify({ appointmentId }), timeout: 18000 }))?.data
export const refreshOnlinePayment = async (id) => (await requestJson(`/payments/${encodeURIComponent(id)}/refresh`, { method: 'POST', timeout: 15000 }))?.data
export const cancelOnlinePayment = async (id) => (await requestJson(`/payments/${encodeURIComponent(id)}/cancel`, { method: 'POST', timeout: 25000 }))?.data
