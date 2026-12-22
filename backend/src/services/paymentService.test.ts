import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { matchesAmount, normalizeOrderStatus, reconcileOrder } from './paymentService';
import { makeOrderBody, verifyWebhookSignature, safeCheckoutUrl, isTestOrder, createOrder, onlinePaymentsEnabled } from './mercadoPago';

const id = '5e96fda3-23ce-4067-9f51-f7c7aa25af04';
const approved = { id: 'ORDTST01TEST', external_reference: id, currency: 'PEN', total_amount: '55.00', total_paid_amount: '55.00', status: 'processed', status_detail: 'accredited', last_updated_date: '2027-01-01T12:00:00.000Z' };

test('order references, amount and sandbox return URL are created by the server', () => {
  const order = makeOrderBody(id, '55.00', 'appointment', new URL('https://test.sumaqbarber.pe'), 'buyer@testuser.com');
  assert.equal(order.external_reference, id);
  assert.equal(order.total_amount, '55.00');
  assert.match(order.config.online.success_url, /\/pago\/resultado\?cita=appointment/);
  assert.equal(order.payer.email, 'buyer@testuser.com');
  assert.equal(safeCheckoutUrl('https://www.mercadopago.com.pe/checkout/test'), 'https://www.mercadopago.com.pe/checkout/test');
  assert.equal(safeCheckoutUrl('https://mercadopago.com.pe.evil.example/'), null);
  assert.equal(isTestOrder('ORD01PROD'), false);
});

test('webhook signature verifies the signed order id and request id', () => {
  const secret = 'test-secret';
  const ts = '1734512345678';
  const requestId = 'test-request';
  const signature = createHmac('sha256', secret).update(`id:ordtst01test;request-id:${requestId};ts:${ts};`).digest('hex');
  assert.equal(verifyWebhookSignature(approved.id, requestId, `ts=${ts},v1=${signature}`, secret), true);
  assert.equal(verifyWebhookSignature('ORDTSTOTHER', requestId, `ts=${ts},v1=${signature}`, secret), false);
  assert.equal(verifyWebhookSignature(approved.id, requestId, 'ts=1,v1=bad', secret), false);
});

test('APP_USR credentials must belong to a test seller before any order request', async (t) => {
  const variables = {
    PAYMENTS_MODE: 'sandbox',
    MERCADO_PAGO_TEST_ACCESS_TOKEN: 'APP_USR-test-seller',
    MERCADO_PAGO_TEST_PAYER_EMAIL: 'buyer@testuser.com',
    MERCADO_PAGO_WEBHOOK_SECRET: 'test-secret',
    PAYMENTS_RETURN_URL: 'https://test.sumaqbarber.pe',
  };
  const original = Object.fromEntries(Object.keys(variables).map((key) => [key, process.env[key]]));
  Object.assign(process.env, variables);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  let testAccount = false;
  let accountChecks = 0;
  let orderRequests = 0;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    if (String(input).endsWith('/users/me')) {
      accountChecks++;
      return Response.json({ tags: testAccount ? ['test_user'] : [] });
    }
    orderRequests++;
    return Response.json(approved);
  });

  assert.equal(onlinePaymentsEnabled(), true);
  await assert.rejects(createOrder({}, id), /cuenta de prueba/);
  assert.equal(orderRequests, 0);
  testAccount = true;
  await createOrder({}, id);
  await createOrder({}, id);
  assert.equal(accountChecks, 2);
  assert.equal(orderRequests, 2);
});

function fixture(appointmentStatus = 'PENDING', paymentStatus = 'PENDING') {
  const appointment = { id: 'appointment', status: appointmentStatus, date: new Date('2099-01-01'), priceAtBooking: new Prisma.Decimal('55.00') };
  const payment: any = { id, method: 'ONLINE', appointmentId: appointment.id, appointment, providerOrderId: approved.id, amount: appointment.priceAtBooking, status: paymentStatus, providerUpdatedAt: null, paidAt: null };
  let confirmations = 0;
  const tx = {
    payment: { findUnique: async () => payment, findFirst: async () => null, update: async ({ data }: any) => Object.assign(payment, data) },
    appointment: { updateMany: async () => { confirmations++; appointment.status = 'CONFIRMED'; return { count: 1 }; } },
  };
  const client = { $transaction: async (callback: Function) => callback(tx) } as unknown as NonNullable<Parameters<typeof reconcileOrder>[1]>;
  return { appointment, payment, client, confirmations: () => confirmations };
}

test('a verified approved payment confirms its reservation exactly once', async () => {
  const f = fixture();
  assert.equal((await reconcileOrder(approved, f.client))?.status, 'APPROVED');
  assert.equal(f.appointment.status, 'CONFIRMED');
  await reconcileOrder(approved, f.client);
  assert.equal(f.confirmations(), 1);
});

test('wrong amount or currency never confirms a reservation', async () => {
  assert.equal(matchesAmount({ ...approved, currency: 'USD' }, new Prisma.Decimal('55'), true), false);
  const f = fixture();
  assert.equal((await reconcileOrder({ ...approved, total_paid_amount: '1.00' }, f.client))?.status, 'REVIEW');
  assert.equal(f.appointment.status, 'PENDING');
  assert.equal(f.confirmations(), 0);
});

test('late payment after cancellation goes to refund review without reopening the reservation', async () => {
  const f = fixture('CANCELED');
  assert.equal((await reconcileOrder(approved, f.client))?.status, 'REFUND_REVIEW');
  assert.equal(f.appointment.status, 'CANCELED');
  assert.equal(f.confirmations(), 0);
});

test('provider rejection, cancellation and refunds remain separate payment states', async () => {
  assert.equal(normalizeOrderStatus({ ...approved, status: 'failed' }), 'FAILED');
  assert.equal(normalizeOrderStatus({ ...approved, status: 'canceled' }), 'CANCELED');
  assert.equal(normalizeOrderStatus({ ...approved, status: 'expired' }), 'CANCELED');
  const f = fixture('CANCELED', 'REFUND_PENDING');
  const refunded = { ...approved, status: 'refunded', status_detail: 'refunded' };
  assert.equal((await reconcileOrder(refunded, f.client))?.status, 'REFUNDED');
  await reconcileOrder(approved, f.client);
  assert.equal(f.payment.status, 'REFUNDED');
});
