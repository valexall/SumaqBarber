import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';

test('HTTP role isolation rejects cross-portal access without replacing existing session cookies', async () => {
  const password = await bcrypt.hash('test-password', 4);
  const users = ['CUSTOMER', 'BARBER', 'ADMIN', 'OWNER'].map((role) => ({ id: role, role, isActive: true, email: `${role.toLowerCase()}@example.com`, firstName: role, lastName: 'Test', phone: null, password, createdAt: new Date() }));
  const sessions = new Map<string, any>();
  const fakePrisma = {
    user: { findUnique: async ({ where }: any) => users.find((user) => user.email === where.email || user.id === where.id) },
    session: {
      create: async ({ data }: any) => { const value = { ...data, id: data.tokenHash, revokedAt: null }; sessions.set(data.tokenHash, value); return value; },
      findFirst: async ({ where }: any) => {
        const session = sessions.get(where.tokenHash);
        const user = users.find((item) => item.id === session?.userId);
        return session && user?.isActive && !session.revokedAt && session.portal === where.portal && session.expiresAt > where.expiresAt.gt ? { id: session.id, user } : null;
      },
      updateMany: async ({ where, data }: any) => { const session = sessions.get(where.tokenHash); if (session?.portal === where.portal) session.revokedAt = data.revokedAt; return { count: session ? 1 : 0 }; },
    },
  };
  (globalThis as any).prisma = fakePrisma;
  const { default: app } = await import('../app');
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const login = (portal: string, role: string, cookie?: string) => fetch(`${base}/auth/${portal}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ credential: `${role}@example.com`, password: 'test-password' }),
  });
  const cookie = (response: Response, name: string) => response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`))!.split(';')[0];
  try {
    const customerResponse = await login('customer', 'customer');
    assert.equal(customerResponse.status, 200);
    const customerCookie = cookie(customerResponse, 'sumaq_customer_session');
    const rejected = await login('admin', 'customer', customerCookie);
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers.getSetCookie().length, 0);
    assert.equal((await fetch(`${base}/admin/dashboard/summary`, { headers: { Cookie: customerCookie } })).status, 401);
    assert.equal((await fetch(`${base}/appointments/barber`, { headers: { Cookie: customerCookie } })).status, 401);
    assert.equal((await fetch(`${base}/auth/customer/me`, { headers: { Cookie: customerCookie } })).status, 200);
    const adminResponse = await login('admin', 'admin', customerCookie);
    assert.equal(adminResponse.status, 200);
    const adminCookie = cookie(adminResponse, 'sumaq_admin_session');
    const combined = `${customerCookie}; ${adminCookie}`;
    assert.equal((await fetch(`${base}/auth/admin/me`, { headers: { Cookie: combined } })).status, 200);
    assert.equal((await fetch(`${base}/auth/admin/me`, { headers: { Cookie: combined, Origin: 'http://localhost:5173' } })).status, 403);
    assert.equal((await fetch(`${base}/auth/barber/me`, { headers: { Cookie: combined } })).status, 401);
    assert.equal((await fetch(`${base}/auth/admin/logout`, { method: 'POST', headers: { Cookie: combined } })).status, 204);
    const revoked = await fetch(`${base}/auth/admin/me`, { headers: { Cookie: combined } });
    assert.equal(revoked.status, 401);
    assert.ok(revoked.headers.getSetCookie().some((value) => value.startsWith('sumaq_admin_session=;')));
    assert.ok(!revoked.headers.getSetCookie().some((value) => value.startsWith('sumaq_customer_session=')));
    assert.equal((await fetch(`${base}/auth/customer/me`, { headers: { Cookie: combined } })).status, 200);
    assert.ok(sessions.has(createHash('sha256').update(customerCookie.split('=')[1]).digest('hex')));
    const barberResponse = await login('barber', 'barber');
    const barberCookie = cookie(barberResponse, 'sumaq_barber_session');
    assert.equal((await fetch(`${base}/admin/customers`, { headers: { Cookie: barberCookie } })).status, 401);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    delete (globalThis as any).prisma;
  }
});
