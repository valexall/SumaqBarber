import assert from 'node:assert/strict';
import test from 'node:test';
import { Request } from 'express';
import { getSessionToken } from '../utils/sessionCookie';
import { hashSessionToken, resolveSession, roleAllowed } from './sessionService';

test('each portal accepts only its designated roles', () => {
  for (const role of ['CUSTOMER', 'BARBER', 'OWNER', 'ADMIN'] as const) {
    assert.equal(roleAllowed('CUSTOMER', role), role === 'CUSTOMER');
    assert.equal(roleAllowed('BARBER', role), role === 'BARBER');
    assert.equal(roleAllowed('ADMIN', role), role === 'OWNER' || role === 'ADMIN');
  }
});

test('customer cookies are never used by barber or administrative endpoints', () => {
  const req = { headers: { cookie: 'sumaq_customer_session=customer; sumaq_session=legacy' } } as Request;
  assert.equal(getSessionToken(req, 'CUSTOMER'), 'customer');
  assert.equal(getSessionToken(req, 'BARBER'), undefined);
  assert.equal(getSessionToken(req, 'ADMIN'), undefined);
});

test('simultaneous sessions select only the cookie for the requested portal', () => {
  const req = { headers: { cookie: 'sumaq_customer_session=c; sumaq_barber_session=b; sumaq_admin_session=a' } } as Request;
  assert.equal(getSessionToken(req, 'CUSTOMER'), 'c');
  assert.equal(getSessionToken(req, 'BARBER'), 'b');
  assert.equal(getSessionToken(req, 'ADMIN'), 'a');
});

test('session authorization uses the current database role, expiry and active account', async () => {
  type Client = NonNullable<Parameters<typeof resolveSession>[2]>;
  const client = { session: { findFirst: async (query: any) => {
    assert.equal(query.where.tokenHash, hashSessionToken('token'));
    assert.equal(query.where.portal, 'ADMIN');
    assert.equal(query.where.revokedAt, null);
    assert.equal(query.where.user.isActive, true);
    assert.ok(query.where.expiresAt.gt instanceof Date);
    return { id: 'session', user: { id: 'customer', role: 'CUSTOMER' } };
  } } } as unknown as Client;
  await assert.rejects(resolveSession('token', 'ADMIN', client), { statusCode: 403 });
  const missing = { session: { findFirst: async () => null } } as unknown as Client;
  await assert.rejects(resolveSession('token', 'ADMIN', missing), { statusCode: 401 });
});
