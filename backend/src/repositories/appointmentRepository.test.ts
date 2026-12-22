import assert from 'node:assert/strict';
import test from 'node:test';
import { createAppointmentWithTransaction } from './appointmentRepository';
type TransactionClient = NonNullable<Parameters<typeof createAppointmentWithTransaction>[1]>;

const booking = {
  barberId: 'barber', serviceId: 'service', date: new Date('2027-01-15T15:00:00-05:00'),
  durationMinutes: 45, priceAtBooking: 55,
};
const newCustomer = { firstName: 'Ana', lastName: 'Quispe', email: 'ana@example.com', password: 'hashed' };

test('guest account, appointment and session are created inside the same serializable transaction', async () => {
  const events: string[] = [];
  const customer = { ...newCustomer, id: 'customer' };
  const client = { $transaction: async (callback: Function, options: { isolationLevel: string }) => {
    assert.equal(options.isolationLevel, 'Serializable');
    events.push('transaction');
    return callback({
      appointment: {
        findFirst: async () => null,
        create: async ({ data }: { data: { customerId: string; endAt: Date } }) => {
          events.push('appointment');
          assert.equal(data.customerId, customer.id);
          assert.equal(data.endAt.toISOString(), '2027-01-15T20:45:00.000Z');
          return { id: 'appointment' };
        },
      },
      user: { findFirst: async () => ({ id: 'barber' }), create: async () => { events.push('customer'); return customer; } },
      service: { findFirst: async () => ({ price: 55, duration: 45 }) },
      session: { create: async ({ data }: any) => { events.push('session'); assert.equal(data.userId, customer.id); assert.equal(data.portal, 'CUSTOMER'); } },
    });
  } } as unknown as TransactionClient;
  const result = await createAppointmentWithTransaction({ ...booking, newCustomer }, client);
  assert.deepEqual(events, ['transaction', 'customer', 'appointment', 'session']);
  assert.equal(result.customer?.id, customer.id);
  assert.equal(result.appointment.id, 'appointment');
  assert.ok(result.sessionToken);
});

test('a conflicting slot rejects the booking before creating a guest account', async (t) => {
  const createCustomer = t.mock.fn(async () => { throw new Error('Unexpected guest creation'); });
  const client = { $transaction: async (callback: Function) => callback({
    appointment: { findFirst: async () => ({ id: 'occupied' }) },
    user: { create: createCustomer },
  }) } as unknown as TransactionClient;
  await assert.rejects(createAppointmentWithTransaction({ ...booking, newCustomer }, client), { statusCode: 409 });
  assert.equal(createCustomer.mock.callCount(), 0);
});
