import prisma from '../config/prisma';
import { Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import { normalizePhone } from '../utils/normalize';
import * as appointmentRepository from '../repositories/appointmentRepository';
import * as serviceService from './serviceService';
import { invalidateActiveUserCache } from '../middlewares/authMiddleware';

export interface CreateBarberInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  bio?: string;
  experience?: number;
}

type DashboardData = {
  appointments: any[];
  barbers: any[];
  customers: any[];
  services: any[];
};

const DASHBOARD_CACHE_TTL_MS = 5 * 60 * 1000;
let dashboardCache: { data: DashboardData; expiresAt: number } | null = null;
let dashboardLookup: Promise<DashboardData> | null = null;

export const invalidateDashboardCache = (): void => {
  dashboardCache = null;
  dashboardLookup = null;
};

export const listBarbers = async () => {
  const barbers = await prisma.user.findMany({
    where: { role: Role.BARBER, isActive: true },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
      barberProfile: {
        select: {
          bio: true,
          experience: true,
        },
      },
      _count: {
        select: {
          appointmentsAsBarber: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return barbers.map((b) => ({
    id: b.id,
    firstName: b.firstName,
    lastName: b.lastName,
    email: b.email,
    phone: b.phone,
    role: b.role,
    bio: b.barberProfile?.bio || '',
    experience: b.barberProfile?.experience || 0,
    totalAppointments: b._count.appointmentsAsBarber,
    createdAt: b.createdAt,
  }));
};

export const createBarber = async (input: CreateBarberInput) => {
  const existingEmail = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingEmail) {
    throw new Error('Ya existe un usuario registrado con este correo electrónico.');
  }

  if (input.phone) {
    const existingPhone = await prisma.user.findUnique({ where: { phone: normalizePhone(input.phone) } });
    if (existingPhone) {
      throw new Error('Ya existe un usuario registrado con este número de teléfono.');
    }
  }

  const hashedPassword = await bcrypt.hash(input.password, 12);

  const newUser = await prisma.user.create({
    data: {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone ? normalizePhone(input.phone) : null,
      password: hashedPassword,
      role: Role.BARBER,
      barberProfile: {
        create: {
          bio: input.bio?.trim() || 'Master Barber Sumaq',
          experience: Number(input.experience) || 1,
        },
      },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      role: true,
      barberProfile: true,
      createdAt: true,
    },
  });

  invalidateDashboardCache();
  return newUser;
};

export const updateBarber = async (id: string, input: Partial<CreateBarberInput>) => {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.role !== Role.BARBER) {
    throw new Error('Barbero no encontrado.');
  }

  const normalizedEmail = input.email?.trim().toLowerCase();
  if (normalizedEmail && normalizedEmail !== user.email) {
    const existingEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingEmail) throw new Error('Ya existe un usuario registrado con este correo electrónico.');
  }

  const normalizedPhone = input.phone ? normalizePhone(input.phone) : undefined;
  if (normalizedPhone && normalizedPhone !== user.phone) {
    const existingPhone = await prisma.user.findUnique({ where: { phone: normalizedPhone } });
    if (existingPhone) throw new Error('Ya existe un usuario registrado con este número de teléfono.');
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(input.firstName ? { firstName: input.firstName.trim() } : {}),
      ...(input.lastName ? { lastName: input.lastName.trim() } : {}),
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
      ...(normalizedPhone ? { phone: normalizedPhone } : {}),
      ...(input.password ? { password: await bcrypt.hash(input.password, 12) } : {}),
      ...(input.bio !== undefined || input.experience !== undefined
        ? {
            barberProfile: {
              upsert: {
                create: {
                  bio: input.bio || '',
                  experience: Number(input.experience) || 0,
                },
                update: {
                  ...(input.bio !== undefined ? { bio: input.bio } : {}),
                  ...(input.experience !== undefined ? { experience: Number(input.experience) } : {}),
                },
              },
            },
          }
        : {}),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      barberProfile: true,
    },
  });

  invalidateDashboardCache();
  return updated;
};

export const deleteBarber = async (id: string) => {
  const user = await prisma.user.findUnique({
    where: { id },
    include: { _count: { select: { appointmentsAsBarber: true } } },
  });

  if (!user || user.role !== Role.BARBER) {
    throw new Error('Barbero no encontrado.');
  }

  await prisma.user.update({ where: { id }, data: { isActive: false } });
  invalidateActiveUserCache(id);
  invalidateDashboardCache();
  return { success: true, message: 'Barbero desactivado; su historial se conservó.' };
};

export const listCustomers = async () => {
  const [customers, completed, canceled] = await Promise.all([
    prisma.user.findMany({
      where: { role: Role.CUSTOMER },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        createdAt: true,
        _count: { select: { appointmentsAsCustomer: true } },
        appointmentsAsCustomer: {
          select: { date: true },
          orderBy: { date: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.appointment.groupBy({
      by: ['customerId'],
      where: { status: 'COMPLETED' },
      _count: { _all: true },
      _sum: { priceAtBooking: true },
    }),
    prisma.appointment.groupBy({
      by: ['customerId'],
      where: { status: 'CANCELED' },
      _count: { _all: true },
    }),
  ]);

  const completedByCustomer = new Map(
    completed.map((item) => [
      item.customerId,
      {
        count: item._count._all,
        totalSpent: Number(item._sum.priceAtBooking || 0),
      },
    ])
  );
  const canceledByCustomer = new Map(
    canceled.map((item) => [item.customerId, item._count._all])
  );

  return customers.map((customer) => ({
    id: customer.id,
    firstName: customer.firstName,
    lastName: customer.lastName,
    email: customer.email,
    phone: customer.phone,
    totalAppointments: customer._count.appointmentsAsCustomer,
    completedAppointments: completedByCustomer.get(customer.id)?.count || 0,
    canceledAppointments: canceledByCustomer.get(customer.id) || 0,
    totalSpent: completedByCustomer.get(customer.id)?.totalSpent || 0,
    lastAppointment: customer.appointmentsAsCustomer[0]?.date || null,
    createdAt: customer.createdAt,
  }));
};

export const getDashboardData = async () => {
  if (dashboardCache && dashboardCache.expiresAt > Date.now()) {
    return dashboardCache.data;
  }
  if (dashboardLookup) return dashboardLookup;

  dashboardLookup = Promise.all([
    appointmentRepository.findAppointments({ limit: 50, page: 1 }),
    listBarbers(),
    listCustomers(),
    serviceService.getServices(),
  ]).then(([appointments, barbers, customers, services]) => {
    const data = { appointments, barbers, customers, services };
    dashboardCache = { data, expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS };
    return data;
  }).finally(() => {
    dashboardLookup = null;
  });

  return dashboardLookup;
};
