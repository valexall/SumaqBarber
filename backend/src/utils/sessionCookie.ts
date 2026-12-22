import { Request, Response } from 'express';
import { SessionPortal } from '@prisma/client';
import { sessionLifetime } from '../services/sessionService';

const names: Record<SessionPortal, string> = {
  CUSTOMER: 'sumaq_customer_session',
  BARBER: 'sumaq_barber_session',
  ADMIN: 'sumaq_admin_session',
};

const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' };

export function getSessionToken(req: Request, portal: SessionPortal): string | undefined {
  const bearer = req.headers.authorization;
  if (bearer?.startsWith('Bearer ')) return bearer.slice(7).trim();
  const name = names[portal];
  for (const part of req.headers.cookie?.split(';') || []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      try { return decodeURIComponent(value.join('=')); } catch { return undefined; }
    }
  }
  return undefined;
}

export function setSessionCookie(res: Response, token: string, portal: SessionPortal = 'CUSTOMER') {
  res.cookie(names[portal], token, { ...cookieOptions, maxAge: sessionLifetime(portal) });
  res.clearCookie('sumaq_session', cookieOptions);
}

export function clearSessionCookie(res: Response, portal: SessionPortal = 'CUSTOMER') {
  res.clearCookie(names[portal], cookieOptions);
  res.clearCookie('sumaq_session', cookieOptions);
}
