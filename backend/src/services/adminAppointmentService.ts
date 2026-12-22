import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { HttpError } from '../utils/httpError';
import { createAppointmentWithTransaction } from '../repositories/appointmentRepository';
import { getAvailability, validateBookingTime } from './appointmentService';
import { invalidateDashboardCache } from './adminService';

type AppointmentInput = { customerId: string; barberId: string; serviceId: string; date: string; notes?: string };

export async function createAdminAppointment(input: AppointmentInput) {
  const service = await prisma.service.findFirst({ where: { id: input.serviceId, isActive: true } });
  if (!service) throw new HttpError(404, 'Servicio no disponible.');
  const date = new Date(input.date);
  validateBookingTime(date, service.duration);
  const result = await createAppointmentWithTransaction({
    customerId: input.customerId, barberId: input.barberId, serviceId: input.serviceId,
    date, durationMinutes: service.duration, priceAtBooking: service.price, notes: input.notes,
  });
  invalidateDashboardCache();
  return result.appointment;
}

export async function updateAdminAppointment(id: string, input: Partial<AppointmentInput>) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findUnique({ where: { id } });
      if (!existing) throw new HttpError(404, 'La cita no existe.');
      if (!['PENDING', 'CONFIRMED'].includes(existing.status)) throw new HttpError(409, 'Solo puedes editar una cita vigente. Puedes recuperar una cancelada como una nueva reserva.');
      const customerId = input.customerId ?? existing.customerId;
      const barberId = input.barberId ?? existing.barberId;
      const serviceId = input.serviceId ?? existing.serviceId;
      const date = input.date ? new Date(input.date) : existing.date;
      const scheduleChanged = date.getTime() !== existing.date.getTime() || barberId !== existing.barberId || serviceId !== existing.serviceId;
      const [customer, barber, service] = await Promise.all([
        tx.user.findFirst({ where: { id: customerId, role: 'CUSTOMER', isActive: true }, select: { id: true } }),
        tx.user.findFirst({ where: { id: barberId, role: 'BARBER', isActive: true }, select: { id: true } }),
        tx.service.findUnique({ where: { id: serviceId } }),
      ]);
      if (!customer || !barber || !service || (scheduleChanged && !service.isActive)) throw new HttpError(409, 'El cliente, barbero o servicio no está disponible.');
      const changedService = serviceId !== existing.serviceId;
      if (changedService || customerId !== existing.customerId) {
        const payment = await tx.payment.findFirst({ where: { appointmentId: id, status: { in: ['CREATING', 'PENDING', 'APPROVED', 'REFUND_REVIEW', 'REFUND_PENDING', 'REVIEW'] } }, select: { id: true } });
        if (payment) throw new HttpError(409, 'Resuelve el pago registrado antes de cambiar el cliente o servicio. Puedes reprogramar la fecha y el barbero.');
      }
      const durationMinutes = changedService ? service.duration : existing.durationMinutes;
      const priceAtBooking = changedService ? service.price : existing.priceAtBooking;
      const endAt = new Date(date.getTime() + durationMinutes * 60 * 1000);
      if (scheduleChanged) {
        validateBookingTime(date, durationMinutes);
        const conflict = await tx.appointment.findFirst({ where: {
          id: { not: id }, barberId, status: { not: 'CANCELED' }, date: { lt: endAt }, endAt: { gt: date },
        }, select: { id: true } });
        if (conflict) throw new HttpError(409, 'El horario ya está ocupado. Elige otro.');
      }
      return tx.appointment.update({
        where: { id, status: existing.status }, data: { customerId, barberId, serviceId, date, endAt, durationMinutes, priceAtBooking, ...(input.notes !== undefined ? { notes: input.notes } : {}) },
        include: { service: true, customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } }, barber: { select: { id: true, firstName: true, lastName: true } } },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    invalidateDashboardCache();
    return result;
  } catch (error: any) {
    if (['P2034', 'P2004', 'P2025'].includes(error.code)) throw new HttpError(409, 'La cita o disponibilidad cambió. Actualiza la agenda.');
    throw error;
  }
}

export async function getAdminAvailability(query: { date: string; serviceId: string; barberId?: string; appointmentId?: string }) {
  if (!query.appointmentId) return getAvailability(query);
  const existing = await prisma.appointment.findUnique({ where: { id: query.appointmentId }, select: { id: true, serviceId: true, durationMinutes: true, status: true } });
  if (!existing || !['PENDING', 'CONFIRMED'].includes(existing.status)) throw new HttpError(404, 'La cita vigente no existe.');
  return getAvailability(query, existing);
}

