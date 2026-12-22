import prisma from '../config/prisma';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { HttpError } from '../utils/httpError';
import { issueSession } from '../services/sessionService';

const limaDayRange = (date: string) => ({
  start: new Date(`${date}T00:00:00.000-05:00`),
  end: new Date(`${date}T23:59:59.999-05:00`),
});

const currentLimaDate = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export type CreateAppointmentDTO = {
  barberId: string;
  serviceId: string;
  date: Date;
  durationMinutes: number;
  priceAtBooking: Prisma.Decimal | number | string;
  notes?: string;
} & ({ customerId: string; newCustomer?: never } | { customerId?: never; newCustomer: Prisma.UserCreateInput });

export const findAppointmentsByCustomer = async (customerId: string) => {
  return prisma.appointment.findMany({
    where: { customerId },
    orderBy: { date: 'desc' },
    include: {
      payments: { orderBy: { createdAt: 'desc' }, select: { id: true, method: true, status: true, amount: true } },
      service: true,
      barber: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
    },
  });
};

export const createAppointmentWithTransaction = async (data: CreateAppointmentDTO, client: Pick<typeof prisma, '$transaction'> = prisma) => {
  const slotEnd = new Date(data.date.getTime() + data.durationMinutes * 60 * 1000);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await client.$transaction(async (tx) => {
        const conflict = await tx.appointment.findFirst({
          where: {
            barberId: data.barberId,
            status: { not: 'CANCELED' },
            date: { lt: slotEnd },
            endAt: { gt: data.date },
          },
          select: { id: true },
        });
        if (conflict) throw new HttpError(409, 'El barbero seleccionado ya tiene una cita reservada en ese horario. Por favor elige otro horario.');

        const [barber, service, existingCustomer] = await Promise.all([
          tx.user.findFirst({ where: { id: data.barberId, role: 'BARBER', isActive: true }, select: { id: true } }),
          tx.service.findFirst({ where: { id: data.serviceId, isActive: true }, select: { price: true, duration: true } }),
          data.customerId ? tx.user.findFirst({ where: { id: data.customerId, role: 'CUSTOMER', isActive: true }, select: { id: true } }) : Promise.resolve(null),
        ]);
        if (!barber || (data.customerId && !existingCustomer) || !service) throw new HttpError(409, 'El servicio o las cuentas seleccionadas no están disponibles.');
        if (service.duration !== data.durationMinutes || Number(service.price) !== Number(data.priceAtBooking)) throw new HttpError(409, 'El servicio cambió. Actualiza el catálogo para revisar el precio y duración.');

        const customer = data.newCustomer ? await tx.user.create({ data: data.newCustomer }) : null;
        const customerId = customer?.id ?? data.customerId;
        if (!customerId) throw new HttpError(400, 'La reserva requiere un cliente.');
        const appointment = await tx.appointment.create({
          data: {
            customerId,
            barberId: data.barberId,
            serviceId: data.serviceId,
            date: data.date,
            endAt: slotEnd,
            durationMinutes: data.durationMinutes,
            priceAtBooking: data.priceAtBooking,
            notes: data.notes,
          },
          include: {
            service: true,
            barber: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            customer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                email: true,
              },
            },
          },
        });
        const sessionToken = customer ? await issueSession(customer.id, 'CUSTOMER', tx) : undefined;
        return { appointment, customer, sessionToken };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error: any) {
      if (error.code === 'P2034' && attempt === 0) continue;
      if (error.code === 'P2002' && /email|phone/i.test(String(error.meta?.target))) {
        throw new HttpError(409, 'Ya existe una cuenta con ese correo o teléfono. Inicia sesión para reservar.');
      }
      if (error.code === 'P2034' || error.code === 'P2002' || error.code === 'P2004' || error.message?.includes('constraint')) {
        throw new HttpError(409, 'El barbero seleccionado ya tiene una cita reservada en ese horario. Por favor elige otro horario.');
      }
      throw error;
    }
  }
  throw new Error('No se pudo completar la reserva. Intenta nuevamente.');
};

export const cancelAppointment = async (appointmentId: string, customerId?: string) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.appointment.findUnique({ where: { id: appointmentId } });
    if (!existing) throw new HttpError(404, 'La cita no existe.');
    if (customerId && existing.customerId !== customerId) throw new HttpError(403, 'No tienes permiso para cancelar esta cita.');
    if (existing.status === 'COMPLETED') throw new HttpError(409, 'Una cita completada ya no puede cancelarse.');
    if (existing.status !== 'CANCELED') {
      const result = await tx.appointment.updateMany({ where: { id: appointmentId, status: { in: ['PENDING','CONFIRMED'] } }, data: { status: 'CANCELED' } });
      if (result.count !== 1) throw new HttpError(409, 'La cita cambió. Actualiza la información.');
    }
    await tx.payment.updateMany({ where: { appointmentId, method: 'ONLINE', status: 'APPROVED' }, data: { status: 'REFUND_REVIEW' } });
    return { id: appointmentId, status: 'CANCELED' };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
};

export const findConflictingAppointment = async (
  barberId: string,
  slotStart: Date,
  durationMinutes: number
) => {
  const slotEnd = new Date(slotStart.getTime() + durationMinutes * 60 * 1000);
  return prisma.appointment.findFirst({
    where: {
      barberId,
      status: { not: 'CANCELED' },
      date: { lt: slotEnd },
      endAt: { gt: slotStart },
    },
    select: { id: true },
  });
};

export const findOccupiedBarberIds = async (barberIds: string[], slotStart: Date, durationMinutes: number) => {
  const slotEnd = new Date(slotStart.getTime() + durationMinutes * 60 * 1000);
  const occupied = await prisma.appointment.findMany({
    where: { barberId: { in: barberIds }, status: { not: 'CANCELED' }, date: { lt: slotEnd }, endAt: { gt: slotStart } },
    select: { barberId: true },
  });
  return new Set(occupied.map((appointment) => appointment.barberId));
};

export const findAppointmentsForAvailability = async (
  date: Date,
  barberIds: string[],
  excludeAppointmentId?: string
) => {
  const dayEnd = new Date(date.getTime() + 24 * 60 * 60 * 1000);
  return prisma.appointment.findMany({
    where: {
      barberId: { in: barberIds },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      status: { not: 'CANCELED' },
      date: { lt: dayEnd },
      endAt: { gt: date },
    },
    select: {
      barberId: true,
      date: true,
      endAt: true,
    },
  });
};

export const findAppointmentStatus = (appointmentId: string, barberId?: string) =>
  prisma.appointment.findFirst({ where: { id: appointmentId, ...(barberId ? { barberId } : {}) }, select: { status: true } });

export interface FindAppointmentsFilter {
  startDate?: string | Date;
  endDate?: string | Date;
  limit?: number | string;
  page?: number | string;
  barberId?: string;
  customerId?: string;
  order?: 'asc' | 'desc';
  status?: string;
}

export const findAppointments = async (filters: FindAppointmentsFilter = {}) => {
  const take = Math.min(Math.max(1, Number(filters.limit) || 50), 50);
  const page = Math.max(1, Number(filters.page) || 1);
  const skip = (page - 1) * take;

  const where: any = {};

  if (filters.startDate || filters.endDate) {
    where.date = {};
    if (filters.startDate) {
      const start = new Date(filters.startDate);
      if (typeof filters.startDate === 'string' && !filters.startDate.includes('T')) {
        where.date.gte = limaDayRange(filters.startDate).start;
      } else {
        where.date.gte = start;
      }
    }
    if (filters.endDate) {
      const end = new Date(filters.endDate);
      if (typeof filters.endDate === 'string' && !filters.endDate.includes('T')) {
        where.date.lte = limaDayRange(filters.endDate).end;
      } else {
        where.date.lte = end;
      }
    }
  }

  if (filters.barberId) {
    where.barberId = filters.barberId;
  }
  if (filters.customerId) where.customerId = filters.customerId;

  if (filters.status) {
    where.status = filters.status;
  }

  return prisma.appointment.findMany({
    where,
    take,
    skip,
    orderBy: [{ date: filters.order || 'desc' }, { id: 'asc' }],
    include: {
      payments: { orderBy: { createdAt: 'desc' }, select: { id: true, method: true, status: true, amount: true } },
      service: true,
      barber: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
        },
      },
    },
  });
};

export interface FindBarberAppointmentsFilter {
  barberId?: string;
  date?: string; // YYYY-MM-DD
  startDate?: string | Date;
  endDate?: string | Date;
  status?: string;
}

export const findBarberAppointments = async (filters: FindBarberAppointmentsFilter) => {
  const where: any = {};

  if (filters.barberId) {
    where.barberId = filters.barberId;
  }

  if (filters.date) {
    const { start: startOfDay, end: endOfDay } = limaDayRange(filters.date);
    where.date = {
      gte: startOfDay,
      lte: endOfDay,
    };
  } else if (filters.startDate || filters.endDate) {
    where.date = {};
    if (filters.startDate) {
      const start = new Date(filters.startDate);
      if (typeof filters.startDate === 'string' && !filters.startDate.includes('T')) {
        where.date.gte = limaDayRange(filters.startDate).start;
      } else {
        where.date.gte = start;
      }
    }
    if (filters.endDate) {
      const end = new Date(filters.endDate);
      if (typeof filters.endDate === 'string' && !filters.endDate.includes('T')) {
        where.date.lte = limaDayRange(filters.endDate).end;
      } else {
        where.date.lte = end;
      }
    }
  }

  if (filters.status && filters.status !== 'ALL') {
    where.status = filters.status as AppointmentStatus;
  }

  return prisma.appointment.findMany({
    where,
    orderBy: { date: 'asc' }, // Chronological for barber's agenda
    include: {
      service: true,
      barber: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
        },
      },
    },
  });
};

export const getBarberDailyStats = async (barberId?: string, dateStr?: string) => {
  const targetDateString = dateStr || currentLimaDate();
  const { start: startOfDay, end: endOfDay } = limaDayRange(targetDateString);
  const targetDate = new Date(`${targetDateString}T12:00:00-05:00`);

  // Start & End of week (Monday to Sunday)
  const dayOfWeek = targetDate.getUTCDay();
  const distanceToMonday = (dayOfWeek + 6) % 7;
  const startOfWeekDate = new Date(targetDate);
  startOfWeekDate.setUTCDate(targetDate.getUTCDate() - distanceToMonday);
  const weekStartString = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(startOfWeekDate);
  const startOfWeek = limaDayRange(weekStartString).start;

  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setUTCDate(startOfWeek.getUTCDate() + 7);
  endOfWeek.setUTCMilliseconds(endOfWeek.getUTCMilliseconds() - 1);

  const [dayAppointments, weekAppointments] = await Promise.all([
    prisma.appointment.groupBy({
      by: ['status'],
      where: {
        ...(barberId ? { barberId } : {}),
        date: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      _count: { _all: true },
      _sum: { priceAtBooking: true },
    }),
    prisma.appointment.aggregate({
      where: {
        ...(barberId ? { barberId } : {}),
        status: 'COMPLETED',
        date: {
          gte: startOfWeek,
          lte: endOfWeek,
        },
      },
      _count: { _all: true },
      _sum: { priceAtBooking: true },
    }),
  ]);

  const todayTotal = dayAppointments.reduce((sum, item) => sum + item._count._all, 0);
  let pendingCount = 0;
  let confirmedCount = 0;
  let completedCount = 0;
  let canceledCount = 0;
  let todayRevenue = 0;
  let projectedRevenue = 0;

  for (const app of dayAppointments) {
    if (app.status === 'PENDING') pendingCount = app._count._all;
    else if (app.status === 'CONFIRMED') {
      confirmedCount = app._count._all;
      projectedRevenue += Number(app._sum.priceAtBooking || 0);
    } else if (app.status === 'COMPLETED') {
      completedCount = app._count._all;
      todayRevenue += Number(app._sum.priceAtBooking || 0);
      projectedRevenue += Number(app._sum.priceAtBooking || 0);
    } else if (app.status === 'CANCELED') {
      canceledCount = app._count._all;
    }
  }

  const weekCompletedCount = weekAppointments._count._all;
  const weekRevenue = Number(weekAppointments._sum.priceAtBooking || 0);

  return {
    todayTotal,
    pendingCount,
    confirmedCount,
    completedCount,
    canceledCount,
    todayRevenue,
    projectedRevenue,
    weekCompletedCount,
    weekRevenue,
  };
};

export const updateAppointmentStatus = async (
  appointmentId: string,
  barberId: string,
  newStatus: AppointmentStatus,
  userRole: string,
  notes?: string,
  expectedStatus?: AppointmentStatus
) => {
  const existing = await prisma.appointment.findUnique({
    where: { id: appointmentId, ...(expectedStatus ? { status: expectedStatus } : {}), ...(userRole === 'BARBER' ? { barberId } : {}) },
    include: {
      service: true,
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
        },
      },
    },
  });

  if (!existing) {
    throw new HttpError(409, 'La cita cambió. Actualiza la agenda.');
  }

  if (userRole !== 'OWNER' && userRole !== 'ADMIN' && existing.barberId !== barberId) {
    throw new HttpError(403, 'No tienes permisos para modificar el estado de esta cita.');
  }

  return prisma.appointment.update({
    where: { id: appointmentId, ...(expectedStatus ? { status: expectedStatus } : {}), ...(userRole === 'BARBER' ? { barberId } : {}) },
    data: {
      status: newStatus,
      ...(notes !== undefined ? { notes } : {}),
      ...(newStatus === 'CANCELED' ? { payments: { updateMany: { where: { method: 'ONLINE', status: 'APPROVED' }, data: { status: 'REFUND_REVIEW' } } } } : {}),
    },
    include: {
      service: true,
      barber: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
        },
      },
    },
  }).catch((error: any) => {
    if (error.code === 'P2025') throw new HttpError(409, 'La cita cambió. Actualiza la agenda.');
    throw error;
  });
};
