import prisma from '../config/prisma';
import { Role, SessionPortal } from '@prisma/client';
import bcrypt from 'bcrypt';
import { normalizePhone } from '../utils/normalize';
import { HttpError } from '../utils/httpError';
import { issueSession, roleAllowed } from './sessionService';

export const createCustomerAccount = async (data: {
  email: string;
  password: string;
  firstName: string;
  lastName?: string;
  phone?: string;
}) => {
  const { email, password, firstName, lastName, phone } = data;
  const normalizedEmail = email.trim().toLowerCase();

  const existingByEmail = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (existingByEmail) {
    throw new HttpError(409, 'Ya existe una cuenta con este correo electrónico. Por favor inicia sesión.');
  }

  const normalizedPhone = phone ? normalizePhone(phone) : undefined;
  if (normalizedPhone) {
    const existingByPhone = await prisma.user.findFirst({
      where: { phone: normalizedPhone },
    });
    if (existingByPhone) {
      throw new HttpError(409, 'Ya existe una cuenta con este teléfono. Por favor inicia sesión.');
    }
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      email: normalizedEmail,
      password: hashedPassword,
      firstName,
      lastName: lastName || 'Cliente',
      phone: normalizedPhone || null,
      role: Role.CUSTOMER,
    },
  });

  const { password: _, ...userWithoutPassword } = user;
  return userWithoutPassword;
};

export const register = async (data: Parameters<typeof createCustomerAccount>[0]) => {
  const user = await createCustomerAccount(data);
  return { user, token: await issueSession(user.id, 'CUSTOMER') };
};

export const login = async (data: { email?: string; credential?: string; password: string }, portal: SessionPortal) => {
  const { password } = data;
  const credential = (data.email || data.credential || '').trim();

  if (!credential || !password) {
    throw new HttpError(400, 'Por favor ingresa tu correo/teléfono y contraseña.');
  }

  // Si hay @ buscar por email unique; si no, por phone indexado (no OR ciego)
  const isEmail = credential.includes('@');
  const user = isEmail
    ? await prisma.user.findUnique({
        where: { email: credential.toLowerCase() },
      })
    : await prisma.user.findFirst({
        where: { phone: normalizePhone(credential) },
      });

  if (!user) throw new HttpError(401, 'Credenciales incorrectas.');

  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) throw new HttpError(401, 'Credenciales incorrectas.');
  if (!user.isActive || !roleAllowed(portal, user.role)) {
    throw new HttpError(403, 'Esta cuenta no tiene acceso a este portal.');
  }

  const token = await issueSession(user.id, portal);
  const { password: _, ...userWithoutPassword } = user;

  return { user: userWithoutPassword, token };
};

export const getProfile = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      role: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw new Error('Usuario no encontrado');
  }

  return user;
};

export const updateProfile = async (
  userId: string,
  data: { firstName?: string; lastName?: string; phone?: string }
) => {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.firstName ? { firstName: data.firstName.trim() } : {}),
      ...(data.lastName !== undefined ? { lastName: data.lastName.trim() } : {}),
      ...(data.phone !== undefined ? { phone: data.phone ? normalizePhone(data.phone) : null } : {}),
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      role: true,
      createdAt: true,
    },
  });

  return user;
};

