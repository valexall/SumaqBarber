import { createHash, randomBytes } from 'node:crypto';
import { Role, SessionPortal } from '@prisma/client';
import prisma from '../config/prisma';
import { HttpError } from '../utils/httpError';

export const portalRoles: Record<SessionPortal, readonly Role[]> = {
  CUSTOMER: [Role.CUSTOMER],
  BARBER: [Role.BARBER],
  ADMIN: [Role.OWNER, Role.ADMIN],
};

export const roleAllowed = (portal: SessionPortal, role: Role): boolean => portalRoles[portal].includes(role);
export const sessionLifetime = (portal: SessionPortal) => portal === 'CUSTOMER' ? 14 * 86400000 : 12 * 3600000;
export const hashSessionToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function issueSession(userId: string, portal: SessionPortal, client: Pick<typeof prisma, 'session'> = prisma): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await client.session.create({ data: {
    userId, portal, tokenHash: hashSessionToken(token),
    expiresAt: new Date(Date.now() + sessionLifetime(portal)),
  } });
  return token;
}

export async function resolveSession(token: string, portal: SessionPortal, client: Pick<typeof prisma, 'session'> = prisma) {
  const session = await client.session.findFirst({
    where: { tokenHash: hashSessionToken(token), portal, revokedAt: null, expiresAt: { gt: new Date() }, user: { isActive: true } },
    select: { id: true, user: { select: { id: true, role: true, email: true, firstName: true, lastName: true, phone: true, createdAt: true } } },
  });
  if (!session) throw new HttpError(401, 'La sesión no es válida o ha expirado.');
  if (!roleAllowed(portal, session.user.role)) throw new HttpError(403, 'Esta cuenta no tiene acceso a este portal.');
  const { id, ...user } = session.user;
  return { userId: id, sessionId: session.id, ...user };
}

export async function revokeSession(token: string, portal: SessionPortal) {
  await prisma.session.updateMany({ where: { tokenHash: hashSessionToken(token), portal, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeUserSessions(userId: string) {
  await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}
