import { Request, Response, NextFunction } from 'express';
import { SessionPortal } from '@prisma/client';
import { clearSessionCookie, getSessionToken } from '../utils/sessionCookie';
import { resolveSession } from '../services/sessionService';
import { HttpError } from '../utils/httpError';

export interface AuthPayload {
  userId: string;
  sessionId: string;
  role: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  createdAt: Date;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

export function authenticate(portal: SessionPortal, optional = false) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    res.setHeader('Cache-Control', 'private, no-store');
    const token = getSessionToken(req, portal);
    if (!token) {
      if (optional) { next(); return; }
      res.status(401).json({ success: false, message: 'Inicia sesión para continuar.' });
      return;
    }
    try {
      (req as AuthenticatedRequest).user = await resolveSession(token, portal);
      next();
    } catch (error) {
      if (error instanceof HttpError && [401, 403].includes(error.statusCode) && !req.headers.authorization?.startsWith('Bearer ')) {
        clearSessionCookie(res, portal);
      }
      next(error);
    }
  };
}

export const requireRole = (roles: string[]) => (req: Request, res: Response, next: NextFunction): void => {
  const user = (req as AuthenticatedRequest).user;
  if (!user || !roles.includes(user.role)) {
    res.status(403).json({ success: false, message: 'No tienes permiso para acceder a esta sección.' });
    return;
  }
  next();
};
