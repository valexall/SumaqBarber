import { randomUUID } from 'node:crypto';
import { Payment, PaymentStatus, Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { HttpError } from '../utils/httpError';
import * as mp from './mercadoPago';
import { invalidateDashboardCache } from './adminService';

const blockedStates: PaymentStatus[] = ['CREATING', 'PENDING', 'APPROVED', 'REFUND_REVIEW', 'REFUND_PENDING', 'REVIEW'];

export const paymentView = (payment: Payment) => ({
  id: payment.id, appointmentId: payment.appointmentId, method: payment.method, status: payment.status,
  amount: Number(payment.amount), currency: payment.currency, checkoutUrl: payment.status === 'PENDING' ? payment.checkoutUrl : null,
  createdAt: payment.createdAt, paidAt: payment.paidAt, refundedAt: payment.refundedAt,
});

function assertBookingPayable(appointment: { status: string; date: Date; priceAtBooking: Prisma.Decimal }) {
  if (!['PENDING', 'CONFIRMED'].includes(appointment.status) || appointment.date.getTime() < Date.now() + 15 * 60 * 1000) {
    throw new HttpError(409, 'Esta cita no está disponible para pago en línea. Contacta con la barbería.');
  }
  if (appointment.priceAtBooking.lte(0)) throw new HttpError(400, 'El importe debe ser mayor que cero.');
}

export function normalizeOrderStatus(order: mp.ProviderOrder): PaymentStatus {
  if (order.status === 'processed' && order.status_detail === 'accredited') return 'APPROVED';
  if (order.status === 'refunded' && order.status_detail === 'refunded') return 'REFUNDED';
  if (order.status === 'failed') return 'FAILED';
  if (order.status === 'canceled' || order.status === 'cancelled') return 'CANCELED';
  if (['created', 'processing', 'action_required'].includes(order.status)) return 'PENDING';
  return 'REVIEW';
}

export function matchesAmount(order: mp.ProviderOrder, amount: Prisma.Decimal, approved: boolean) {
  try {
    return order.currency === 'PEN' && amount.eq(new Prisma.Decimal(order.total_amount)) &&
      (!approved || (order.total_paid_amount !== undefined && amount.eq(new Prisma.Decimal(order.total_paid_amount))));
  } catch { return false; }
}

export async function reconcileOrder(order: mp.ProviderOrder, client: Pick<typeof prisma, '$transaction'> = prisma) {
  if (!mp.isTestOrder(order.id)) throw new HttpError(409, 'Solo se aceptan órdenes sandbox.');
  const reference = order.external_reference;
  if (typeof reference !== 'string' || !/^[0-9a-f-]{36}$/i.test(reference)) return null;
  const result = await client.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: reference }, include: { appointment: true } });
    if (!payment || payment.method !== 'ONLINE') return null;
    if (payment.providerOrderId && payment.providerOrderId !== order.id) throw new HttpError(409, 'La orden no coincide con el intento registrado.');
    const updatedAt = order.last_updated_date ? new Date(order.last_updated_date) : null;
    if (updatedAt && Number.isNaN(updatedAt.getTime())) throw new HttpError(503, 'Mercado Pago devolvió una fecha inválida.');
    if (updatedAt && payment.providerUpdatedAt && updatedAt < payment.providerUpdatedAt) return payment;
    if (payment.status === 'REFUNDED') return payment;
    let status = normalizeOrderStatus(order);
    const previousPaid = payment.status === 'APPROVED' || payment.status === 'REFUND_REVIEW' || payment.status === 'REFUND_PENDING';
    if (!matchesAmount(order, payment.amount, status === 'APPROVED')) status = 'REVIEW';
    if (status === 'APPROVED') {
      const other = await tx.payment.findFirst({ where: { appointmentId: payment.appointmentId, id: { not: payment.id }, status: { in: ['APPROVED','REFUND_REVIEW','REFUND_PENDING','CREATING','PENDING','REVIEW'] } }, select: { id: true } });
      if (payment.status === 'REFUND_PENDING') status = 'REFUND_PENDING';
      else if (payment.status === 'REFUND_REVIEW' || other || payment.appointment.status === 'CANCELED' || (!previousPaid && (payment.appointment.date.getTime() <= Date.now() || payment.appointment.status === 'COMPLETED'))) status = 'REFUND_REVIEW';
      else if (payment.appointment.status === 'PENDING') {
        await tx.appointment.updateMany({ where: { id: payment.appointmentId, status: 'PENDING' }, data: { status: 'CONFIRMED' } });
      }
    } else if (previousPaid && status !== 'REFUNDED' && status !== 'REVIEW') {
      status = payment.status;
    }
    return tx.payment.update({ where: { id: payment.id }, data: {
      providerOrderId: order.id, status, ...(updatedAt ? { providerUpdatedAt: updatedAt } : {}),
      ...(mp.safeCheckoutUrl(order.checkout_url) ? { checkoutUrl: mp.safeCheckoutUrl(order.checkout_url) } : {}),
      ...(matchesAmount(order, payment.amount, true) && (status === 'APPROVED' || status === 'REFUND_REVIEW' || status === 'REFUND_PENDING') ? { paidAt: payment.paidAt || new Date() } : {}),
      ...(status === 'REFUNDED' ? { refundedAt: payment.refundedAt || new Date() } : {}),
    } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  invalidateDashboardCache();
  return result;
}

export async function startCheckout(customerId: string, appointmentId: string) {
  if (!mp.onlinePaymentsEnabled()) throw new HttpError(503, 'El pago presencial sigue disponible. Los pagos en línea están deshabilitados.');
  let payment: Payment;
  try {
    payment = await prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({ where: { id: appointmentId, customerId }, include: { customer: { select: { isActive: true } } } });
      if (!appointment || !appointment.customer.isActive) throw new HttpError(404, 'La cita no existe.');
      assertBookingPayable(appointment);
      const existing = await tx.payment.findFirst({ where: { appointmentId, status: { in: blockedStates } }, orderBy: { createdAt: 'desc' } });
      if (existing) {
        if (existing.method === 'ONLINE' && ['CREATING','PENDING'].includes(existing.status)) return existing;
        throw new HttpError(409, 'La cita tiene un pago registrado o pendiente de revisión.');
      }
      const id = randomUUID();
      return tx.payment.create({ data: { id, appointmentId, amount: appointment.priceAtBooking, method: 'ONLINE', requestBody: mp.orderBody(id, appointment.priceAtBooking.toFixed(2), appointmentId) } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error: any) {
    if (['P2034','P2002'].includes(error.code)) throw new HttpError(409, 'Ya existe un intento de pago. Consulta el estado de la cita.');
    throw error;
  }
  if (payment.providerOrderId) {
    const result = await reconcileOrder(await mp.getOrder(payment.providerOrderId));
    return paymentView(result || payment);
  }
  // A timeout may have created the provider order. Reuse the persisted id and body on retry.
  let order: mp.ProviderOrder;
  try { order = await mp.createOrder(payment.requestBody as object, payment.id); }
  catch (error) {
    if (error instanceof mp.ProviderError && error.definitiveRejection) {
      await prisma.payment.updateMany({ where: { id: payment.id, status: 'CREATING', providerOrderId: null }, data: { status: 'FAILED' } });
    }
    throw error;
  }
  if (order.external_reference !== payment.id) throw new HttpError(503, 'No se pudo vincular la orden de pago.');
  const result = await reconcileOrder(order);
  if (!result || result.id !== payment.id) throw new HttpError(503, 'No se pudo vincular la orden de pago.');
  return paymentView(result);
}

export async function getCustomerPayments(customerId: string, appointmentId: string) {
  const appointment = await prisma.appointment.findFirst({ where: { id: appointmentId, customerId }, select: { id: true, status: true, date: true, priceAtBooking: true, payments: { orderBy: { createdAt: 'desc' } } } });
  if (!appointment) throw new HttpError(404, 'La cita no existe.');
  return { appointment: { id: appointment.id, status: appointment.status, date: appointment.date, priceAtBooking: Number(appointment.priceAtBooking) }, payments: appointment.payments.map((payment) => ({ ...paymentView(payment), ...(appointment.status === 'CANCELED' ? { checkoutUrl: null } : {}) })), onlineEnabled: mp.onlinePaymentsEnabled() };
}

export async function refreshPayment(id: string, customerId?: string): Promise<ReturnType<typeof paymentView>> {
  const payment = await prisma.payment.findFirst({ where: { id, ...(customerId ? { appointment: { customerId } } : {}) } });
  if (!payment) throw new HttpError(404, 'El pago no existe.');
  if (payment.method !== 'ONLINE') return paymentView(payment);
  if (!payment.providerOrderId) {
    if (payment.status !== 'CREATING' || !payment.requestBody || !mp.onlinePaymentsEnabled()) return paymentView(payment);
    const order = await mp.createOrder(payment.requestBody as object, payment.id);
    if (order.external_reference !== payment.id) throw new HttpError(409, 'La orden no coincide con el intento registrado.');
    const recovered = await reconcileOrder(order);
    if (!recovered) return paymentView(payment);
    const appointment = await prisma.appointment.findUnique({ where: { id: payment.appointmentId }, select: { status: true } });
    if (appointment?.status === 'CANCELED' && recovered.status === 'PENDING') return cancelPendingPayment(recovered.id, customerId);
    return paymentView(recovered);
  }
  return paymentView(await reconcileOrder(await mp.getOrder(payment.providerOrderId)) || payment);
}

export async function cancelPendingPayment(id: string, customerId?: string): Promise<ReturnType<typeof paymentView>> {
  const payment = await prisma.payment.findFirst({ where: { id, ...(customerId ? { appointment: { customerId } } : {}) } });
  if (!payment) throw new HttpError(404, 'El pago no existe.');
  if (payment.status === 'CANCELED' || payment.status === 'FAILED') return paymentView(payment);
  if (payment.status !== 'PENDING' || !payment.providerOrderId) throw new HttpError(409, 'Consulta primero el estado de la orden.');
  try { await mp.cancelOrder(payment.providerOrderId, 'cancel-' + payment.id); }
  catch (error) {
    const refreshed = await reconcileOrder(await mp.getOrder(payment.providerOrderId));
    if (refreshed && ['CANCELED','FAILED'].includes(refreshed.status)) return paymentView(refreshed);
    throw error;
  }
  return refreshPayment(id, customerId);
}

export async function markCancellationPayments(appointmentId: string) {
  await prisma.payment.updateMany({ where: { appointmentId, method: 'ONLINE', status: 'APPROVED' }, data: { status: 'REFUND_REVIEW' } });
  const pending = await prisma.payment.findMany({ where: { appointmentId, method: 'ONLINE', status: 'PENDING', providerOrderId: { not: null } }, select: { id: true } });
  // Appointment cancellation succeeds independently of the provider; late captures go to review.
  if (mp.onlinePaymentsEnabled()) void Promise.allSettled(pending.map((payment) => cancelPendingPayment(payment.id)));
}

export async function refundPayment(id: string) {
  if (!mp.onlinePaymentsEnabled()) throw new HttpError(503, 'El entorno sandbox no está habilitado.');
  let payment = await prisma.payment.findUnique({ where: { id } });
  if (!payment || payment.method !== 'ONLINE' || !payment.providerOrderId) throw new HttpError(404, 'El pago en línea no existe.');
  if (payment.status === 'REFUNDED') return paymentView(payment);
  if (payment.status === 'REFUND_REVIEW') {
    try {
      payment = await prisma.payment.update({ where: { id, status: 'REFUND_REVIEW' }, data: { status: 'REFUND_PENDING', refundKey: 'refund-' + payment.id } });
    } catch (error: any) {
      if (error.code === 'P2025') throw new HttpError(409, 'El reembolso ya está en proceso. Actualiza el estado.');
      throw error;
    }
  }
  if (payment.status !== 'REFUND_PENDING' || !payment.refundKey || !payment.providerOrderId) throw new HttpError(409, 'El pago no está pendiente de reembolso.');
  // Repeated requests always use the same key.
  try { await mp.refundOrder(payment.providerOrderId, payment.refundKey); }
  catch (error) {
    const refreshed = await reconcileOrder(await mp.getOrder(payment.providerOrderId));
    if (refreshed?.status === 'REFUNDED') return paymentView(refreshed);
    throw error;
  }
  return refreshPayment(id);
}

export async function recordOnsitePayment(appointmentId: string) {
  try {
    const payment = await prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findUnique({ where: { id: appointmentId } });
      if (!appointment || appointment.status === 'CANCELED') throw new HttpError(404, 'La cita no está disponible.');
      if (await tx.payment.findFirst({ where: { appointmentId, status: { in: blockedStates } } })) throw new HttpError(409, 'La cita ya tiene un pago activo o pendiente de revisión.');
      return tx.payment.create({ data: { appointmentId, amount: appointment.priceAtBooking, method: 'PRESENCIAL', status: 'APPROVED', paidAt: new Date() } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return paymentView(payment);
  } catch (error: any) {
    if (['P2034','P2002'].includes(error.code)) throw new HttpError(409, 'El pago ya fue registrado. Actualiza la información.');
    throw error;
  }
}

export async function listPayments(page = 1) {
  const payments = await prisma.payment.findMany({
    take: 50, skip: (Math.max(1, page) - 1) * 50, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { appointment: { select: { id: true, date: true, status: true, service: { select: { name: true } }, customer: { select: { firstName: true, lastName: true } } } } },
  });
  return payments.map((payment) => ({ ...paymentView(payment), appointment: payment.appointment }));
}

