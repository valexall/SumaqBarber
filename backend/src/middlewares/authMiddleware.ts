import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config/env';
import { SESSION_COOKIE } from '../utils/sessionCookie';
import prisma from '../config/prisma';

export interface AuthPayload {
  userId: string;
  role: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  createdAt?: Date;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

const ACTIVE_USER_CACHE_TTL_MS = 5 * 60 * 1000;
const activeUserCache = new Map<string, { user: AuthPayload; expiresAt: number }>();
const activeUserLookups = new Map<string, Promise<AuthPayload>>();

const getCookie = (req: Request, name: string): string | undefined => {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return undefined;
};

const getToken = (req: Request): string | undefined => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice(7).trim();
  return getCookie(req, SESSION_COOKIE);
};

const verifyToken = (token: string): AuthPayload => jwt.verify(token, JWT_SECRET) as AuthPayload;

const cacheActiveUser = (user: {
  id: string;
  role: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  createdAt: Date;
}): AuthPayload => {
  const activeUser = {
    userId: user.id,
    role: user.role,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    createdAt: user.createdAt,
  };
  activeUserCache.set(user.id, {
    user: activeUser,
    expiresAt: Date.now() + ACTIVE_USER_CACHE_TTL_MS,
  });
  return activeUser;
};

export const warmActiveStaffCache = async (): Promise<void> => {
  const staff = await prisma.user.findMany({
    where: { role: { in: ['BARBER', 'OWNER', 'ADMIN'] }, isActive: true },
    select: {
      id: true,
      role: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      createdAt: true,
    },
  });
  staff.forEach(cacheActiveUser);
};

export const invalidateActiveUserCache = (userId: string): void => {
  activeUserCache.delete(userId);
  activeUserLookups.delete(userId);
};

const resolveActiveUser = async (token: string): Promise<AuthPayload> => {
  const payload = verifyToken(token);
  if (!payload.userId) throw new Error('Invalid token payload');

  const cached = activeUserCache.get(payload.userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  const pendingLookup = activeUserLookups.get(payload.userId);
  if (pendingLookup) return pendingLookup;

  const lookup = prisma.user.findFirst({
    where: { id: payload.userId, isActive: true },
    select: {
      id: true,
      role: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      createdAt: true,
    },
  }).then((user) => {
    if (!user) throw new Error('Inactive or missing user');
    return cacheActiveUser(user);
  }).finally(() => {
    activeUserLookups.delete(payload.userId);
  });

  activeUserLookups.set(payload.userId, lookup);
  return lookup;
};

export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const token = getToken(req);
  if (!token) {
    res.status(401).json({ message: 'No token provided' });
    return;
  }

  try {
    (req as AuthenticatedRequest).user = await resolveActiveUser(token);
    next();
  } catch {
    res.status(401).json({ message: 'Invalid token' });
  }
};

export const optionalAuthenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const token = getToken(req);
  if (!token) {
    next();
    return;
  }

  try {
    (req as AuthenticatedRequest).user = await resolveActiveUser(token);
    next();
  } catch {
    res.status(401).json({ success: false, message: 'La sesión no es válida o expiró.' });
  }
};

export const requireRole = (roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as AuthenticatedRequest).user;
    
    if (!user || !roles.includes(user.role)) {
      res.status(403).json({ message: 'Forbidden: Insufficient permissions' });
      return;
    }
    next();
  };
};
