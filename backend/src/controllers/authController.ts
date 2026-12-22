import { Request, Response, NextFunction } from 'express';
import { SessionPortal } from '@prisma/client';
import * as authService from '../services/authService';
import { clearSessionCookie, getSessionToken, setSessionCookie } from '../utils/sessionCookie';
import { revokeSession } from '../services/sessionService';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';

export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await authService.register(req.body);
    setSessionCookie(res, result.token, 'CUSTOMER');
    res.status(201).json({ user: result.user });
  } catch (error) { next(error); }
};

export const login = (portal: SessionPortal) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await authService.login(req.body, portal);
    const previous = getSessionToken(req, portal);
    if (previous) await revokeSession(previous, portal);
    setSessionCookie(res, result.token, portal);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ user: result.user });
  } catch (error) { next(error); }
};

export const logout = (portal: SessionPortal) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = getSessionToken(req, portal);
    if (token) await revokeSession(token, portal);
    clearSessionCookie(res, portal);
    res.status(204).send();
  } catch (error) { next(error); }
};

export const getMe = (req: Request, res: Response) => {
  const { userId, sessionId: _sessionId, ...user } = (req as AuthenticatedRequest).user!;
  res.json({ success: true, data: { id: userId, ...user } });
};

export const updateMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await authService.updateProfile((req as AuthenticatedRequest).user!.userId, req.body);
    res.json({ success: true, message: 'Perfil actualizado', data: user });
  } catch (error) { next(error); }
};
