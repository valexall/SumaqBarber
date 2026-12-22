import { AppointmentStatus, Prisma, Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import prisma from '../config/prisma';
import * as appointmentRepository from '../repositories/appointmentRepository';
import { HttpError } from '../utils/httpError';
import type { BookingInput } from '../validation/schemas';
import * as serviceService from './serviceService';
import { invalidateDashboardCache } from './adminService';
import { normalizePhone } from '../utils/normalize';
import { markCancellationPayments } from './paymentService';

export type PublicBookingInput = BookingInput;

const getLimaSchedule = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value || '';
  return { weekday: value('weekday'), minutes: Number(value('hour')) * 60 + Number(value('minute')) };
};

const getLimaDateRange = (date: string) => ({
  start: new Date(`${date}T00:00:00.000-05:00`),
  end: new Date(`${date}T23:59:59.999-05:00`),
});

const getLimaSlot = (date: string, minutes: number) => {
  const hours = Math.floor(minutes / 60).toString().padStart(2, '0');
  const mins = (minutes % 60).toString().padStart(2, '0');
  return new Date(`${date}T${hours}:${mins}:00-05:00`);
};

export const validateBookingTime = (appointmentDate: Date, duration: number) => {
  if (Number.isNaN(appointmentDate.getTime()) || appointmentDate.getTime() < Date.now() + 15 * 60 * 1000) {
    throw new HttpError(400, 'Selecciona un horario futuro con al menos 15 minutos de anticipación.');
  }
  const schedule = getLimaSchedule(appointmentDate);
  if (schedule.weekday === 'Sun' || schedule.minutes < 9 * 60 || schedule.minutes + duration > 20 * 60) {
    throw new HttpError(400, 'El horario debe estar entre lunes y sábado, de 9:00 a 20:00.');
  }
};

export const createPublicAppointment = async (input: PublicBookingInput, authenticatedUserId?: string) => {
  const { customerName, customerPhone, customerEmail, password, serviceId, date, notes } = input;
  const appointmentDate = new Date(date);
  const service = await prisma.service.findFirst({ where: { id: serviceId, isActive: true } });
  if (!service) throw new HttpError(404, 'El servicio seleccionado no existe o no está disponible.');
  validateBookingTime(appointmentDate, service.duration);
  if ((input.expectedPrice !== undefined && input.expectedPrice !== Number(service.price)) || (input.expectedDuration !== undefined && input.expectedDuration !== service.duration)) {
    throw new HttpError(409, 'El servicio cambió. Actualiza el catálogo para revisar el precio y duración.');
  }

  const barbers = await serviceService.getBarbers();
  if (barbers.length === 0) throw new HttpError(409, 'No hay barberos disponibles en el sistema.');

  let targetBarberId: string | undefined;
  if (input.barberId) {
    if (!barbers.some((barber) => barber.id === input.barberId)) {
      throw new HttpError(400, 'El barbero seleccionado no está disponible.');
    }
    const conflict = await appointmentRepository.findConflictingAppointment(input.barberId, appointmentDate, service.duration);
    if (!conflict) targetBarberId = input.barberId;
  } else {
    const occupied = await appointmentRepository.findOccupiedBarberIds(barbers.map((barber) => barber.id), appointmentDate, service.duration);
    targetBarberId = barbers.find((barber) => !occupied.has(barber.id))?.id;
  }
  if (!targetBarberId) throw new HttpError(409, 'No hay disponibilidad para ese horario. Elige otra hora.');

  const cleanPhone = normalizePhone(customerPhone);
  const cleanEmail = customerEmail?.trim().toLowerCase();
  let customer = authenticatedUserId ? await prisma.user.findUnique({ where: { id: authenticatedUserId } }) : null;
  let newCustomer: Prisma.UserCreateInput | undefined;

  if (authenticatedUserId) {
    if (!customer || !customer.isActive || customer.role !== Role.CUSTOMER) throw new HttpError(403, 'La reserva requiere una cuenta de cliente activa.');
  } else {
    if (!cleanEmail || !password) {
      throw new HttpError(400, 'El correo y la contraseña son obligatorios para tu primera reserva.');
    }
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: cleanEmail }, { phone: cleanPhone }] }, select: { id: true },
    });
    if (existing) throw new HttpError(409, 'Ya existe una cuenta con ese correo o teléfono. Inicia sesión para reservar.');

    const nameParts = customerName.trim().split(/\s+/);
    newCustomer = {
      firstName: nameParts[0],
      lastName: nameParts.slice(1).join(' ') || 'Cliente',
      phone: cleanPhone,
      email: cleanEmail,
      password: await bcrypt.hash(password, 12),
      role: Role.CUSTOMER,
    };
  }

  const bookingCustomer = customer ? { customerId: customer.id } : { newCustomer: newCustomer! };
  const result = await appointmentRepository.createAppointmentWithTransaction({
    ...bookingCustomer,
    barberId: targetBarberId,
    serviceId,
    date: appointmentDate,
    durationMinutes: service.duration,
    priceAtBooking: service.price,
    notes: notes?.trim() || undefined,
  });
  customer = customer ?? result.customer;
  if (!customer) throw new HttpError(500, 'No se pudo obtener el cliente de la reserva.');
  const appointment = result.appointment;
  const sessionToken = result.sessionToken;
  invalidateDashboardCache();

  const bookingCode = `SB-${appointment.id.slice(0, 6).toUpperCase()}`;
  const barberShopPhone = process.env.WHATSAPP_PHONE || '51987111222';
  const appointmentLabel = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short',
  }).format(appointmentDate);
  const whatsappMsg = `¡Hola Sumaq Barber! Confirmo mi reserva ${bookingCode} a nombre de ${customer.firstName} ${customer.lastName}.\nServicio: ${service.name} (S/ ${service.price})\nFecha: ${appointmentLabel}.`;
  const whatsappUrl = `https://wa.me/${barberShopPhone}?text=${encodeURIComponent(whatsappMsg)}`;
  const { password: _password, ...customerSafe } = customer;

  return { appointment, user: customerSafe, sessionToken, bookingCode, whatsappUrl };
};

export const getAvailability = async (query: {
  date: string;
  serviceId: string;
  barberId?: string;
}, existing?: { id: string; serviceId: string; durationMinutes: number }) => {
  const service = await prisma.service.findFirst({
    where: { id: query.serviceId, isActive: true },
    select: { id: true, duration: true },
  });
  if (!service) throw new HttpError(404, 'El servicio seleccionado no existe o no está disponible.');

  const { start } = getLimaDateRange(query.date);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    weekday: 'short',
  }).format(start);

  const requestedBarbers = await prisma.user.findMany({
    where: {
      role: Role.BARBER,
      isActive: true,
      ...(query.barberId ? { id: query.barberId } : {}),
    },
    select: { id: true },
  });

  if (weekday === 'Sun' || requestedBarbers.length === 0) {
    return { date: query.date, serviceId: service.id, slots: [] };
  }

  const barberIds = requestedBarbers.map((barber) => barber.id);
  const appointments = await appointmentRepository.findAppointmentsForAvailability(start, barberIds, existing?.id);
  const duration = existing?.serviceId === service.id ? existing.durationMinutes : service.duration;
  const appointmentsByBarber = new Map<string, typeof appointments>();
  for (const appointment of appointments) {
    const existing = appointmentsByBarber.get(appointment.barberId);
    if (existing) existing.push(appointment);
    else appointmentsByBarber.set(appointment.barberId, [appointment]);
  }
  const now = Date.now();
  const slots = [];

  for (let minutes = 9 * 60; minutes + duration <= 20 * 60; minutes += 30) {
    const slotStart = getLimaSlot(query.date, minutes);
    const slotEnd = new Date(slotStart.getTime() + duration * 60 * 1000);
    const availableBarberIds = barberIds.filter((barberId) =>
      !appointmentsByBarber.get(barberId)?.some((appointment) =>
        appointment.date < slotEnd &&
        appointment.endAt > slotStart
      )
    );

    slots.push({
      time: `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`,
      available: slotStart.getTime() >= now + 15 * 60 * 1000 && availableBarberIds.length > 0,
      availableBarberIds,
    });
  }

  return { date: query.date, serviceId: service.id, slots, generatedAt: new Date().toISOString() };
};

export const getAppointments = async (filters?: appointmentRepository.FindAppointmentsFilter) =>
  appointmentRepository.findAppointments(filters);

export const getMyAppointments = async (customerId: string) =>
  appointmentRepository.findAppointmentsByCustomer(customerId);

export const cancelAppointment = async (appointmentId: string, customerId?: string) => {
  const appointment = await appointmentRepository.cancelAppointment(appointmentId, customerId);
  await markCancellationPayments(appointmentId);
  invalidateDashboardCache();
  return appointment;
};

export const getBarberAppointments = async (
  userId: string,
  userRole: string,
  query: { barberId?: string; date?: string; startDate?: string; endDate?: string; status?: string }
) => {
  const effectiveBarberId = userRole === 'OWNER' || userRole === 'ADMIN' ? query.barberId : userId;
  return appointmentRepository.findBarberAppointments({ ...query, barberId: effectiveBarberId });
};

export const getBarberDailyStats = async (
  userId: string,
  userRole: string,
  query: { barberId?: string; date?: string }
) => {
  const effectiveBarberId = userRole === 'OWNER' || userRole === 'ADMIN' ? query.barberId : userId;
  return appointmentRepository.getBarberDailyStats(effectiveBarberId, query.date);
};

const allowedTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELED'],
  CONFIRMED: ['COMPLETED', 'CANCELED'],
  COMPLETED: [],
  CANCELED: [],
};

export const updateAppointmentStatus = async (
  appointmentId: string,
  userId: string,
  userRole: string,
  status: AppointmentStatus,
  notes?: string
) => {
  const current = await appointmentRepository.findAppointmentStatus(appointmentId, userRole === 'BARBER' ? userId : undefined);
  if (!current) throw new HttpError(404, 'La cita no existe.');
  if (current.status !== status && !allowedTransitions[current.status].includes(status)) {
    throw new HttpError(409, `No se puede cambiar una cita ${current.status} a ${status}.`);
  }
  const updated = await appointmentRepository.updateAppointmentStatus(appointmentId, userId, status, userRole, notes, current.status);
  if (status === 'CANCELED') await markCancellationPayments(appointmentId);
  invalidateDashboardCache();
  return updated;
};
