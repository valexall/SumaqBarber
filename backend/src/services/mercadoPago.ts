import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../utils/httpError';

export interface ProviderOrder {
  id: string;
  external_reference: string;
  status: string;
  status_detail?: string;
  currency?: string;
  total_amount: string;
  total_paid_amount?: string;
  checkout_url?: string;
  last_updated_date?: string;
}

function sandboxConfig() {
  const token = process.env.MERCADO_PAGO_TEST_ACCESS_TOKEN?.trim();
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim();
  const email = process.env.MERCADO_PAGO_TEST_PAYER_EMAIL?.trim();
  let returnUrl: URL | undefined;
  try { returnUrl = new URL(process.env.PAYMENTS_RETURN_URL || ''); } catch { /* Configuration is optional. */ }
  if (process.env.PAYMENTS_MODE !== 'sandbox' || !token || !/^(TEST|APP_USR)-/.test(token) || !secret || !email?.endsWith('@testuser.com') || returnUrl?.protocol !== 'https:') return null;
  return { token, secret, email, returnUrl };
}

export const onlinePaymentsEnabled = () => Boolean(sandboxConfig());

function configured() {
  const config = sandboxConfig();
  if (!config) throw new HttpError(503, 'Los pagos en línea aún no están habilitados en el entorno de pruebas.');
  return config;
}

export class ProviderError extends HttpError {
  constructor(public providerStatus: number, public definitiveRejection = false) {
    super(503, 'Mercado Pago no pudo completar la solicitud. Consulta el estado antes de volver a intentarlo.');
  }
}

let sellerVerification: { token: string; promise: Promise<void> } | undefined;

async function verifySandboxSeller(token: string): Promise<void> {
  if (token.startsWith('TEST-')) return;
  // Modern Orders sandbox credentials share their prefix with production credentials.
  // Verify the seller's test-account tag before using an APP_USR token for any order.
  if (sellerVerification?.token !== token) {
    const promise = (async () => {
      let response: Response;
      try {
        response = await fetch('https://api.mercadopago.com/users/me', {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        throw new HttpError(503, 'No se pudo verificar la cuenta sandbox de Mercado Pago.');
      }
      const account = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(account?.tags) || !account.tags.includes('test_user')) {
        throw new HttpError(503, 'La credencial de Mercado Pago debe pertenecer a una cuenta de prueba.');
      }
    })();
    sellerVerification = { token, promise };
  }
  const verification = sellerVerification;
  try {
    await verification.promise;
  } catch (error) {
    if (sellerVerification === verification) sellerVerification = undefined;
    throw error;
  }
}

async function providerRequest(path: string, method = 'GET', body?: object, idempotencyKey?: string): Promise<ProviderOrder> {
  const { token } = configured();
  await verifySandboxSeller(token);
  let response: Response;
  try {
    response = await fetch('https://api.mercadopago.com/v1/orders' + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new HttpError(503, 'La conexión con Mercado Pago se interrumpió. Reintenta la consulta.');
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const codes = Array.isArray(payload?.errors) ? payload.errors.map((entry: { code?: string }) => entry.code) : [];
    const definitive = response.status === 400 && codes.some((code: string) => ['invalid_email_for_sandbox','required_properties','minimum_properties','property_value','property_type','invalid_total_amount','order_items_total_amount_mismatch','unsupported_properties'].includes(code));
    throw new ProviderError(response.status, definitive);
  }
  return await response.json() as ProviderOrder;
}

export function makeOrderBody(reference: string, amount: string, appointmentId: string, returnUrl: URL, payerEmail: string) {
  const resultUrl = new URL('/pago/resultado', returnUrl);
  resultUrl.searchParams.set('cita', appointmentId);
  return {
    type: 'online', processing_mode: 'manual', capture_mode: 'automatic_async',
    total_amount: amount, external_reference: reference, expiration_time: 'PT15M',
    payer: { email: payerEmail },
    items: [{ title: 'Reserva Sumaq Barber', quantity: 1, unit_price: amount }],
    config: { online: { success_url: resultUrl.href, failure_url: resultUrl.href, pending_url: resultUrl.href, auto_return: 'all', retries: { allowed: false } },
      payment_method: { max_installments: 1, not_allowed_types: ['ticket', 'atm'] } },
  };
}

export function orderBody(reference: string, amount: string, appointmentId: string) {
  const { email, returnUrl } = configured();
  return makeOrderBody(reference, amount, appointmentId, returnUrl, email);
}

export const createOrder = (body: object, key: string) => providerRequest('', 'POST', body, key);
export const getOrder = (id: string) => providerRequest('/' + encodeURIComponent(id));
export const cancelOrder = (id: string, key: string) => providerRequest('/' + encodeURIComponent(id) + '/cancel', 'POST', {}, key);
export const refundOrder = (id: string, key: string) => providerRequest('/' + encodeURIComponent(id) + '/refund', 'POST', {}, key);

export function isTestOrder(id: unknown): id is string {
  return typeof id === 'string' && /^ORDTST[A-Z0-9]+$/i.test(id);
}

export function safeCheckoutUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'mercadopago.com.pe' || url.hostname.endsWith('.mercadopago.com.pe')) ? url.href : null;
  } catch { return null; }
}

export function verifyWebhookSignature(dataId: string, requestId: string, signature: string, secret: string): boolean {
  const fields = new Map(signature.split(',').map((pair) => {
    const separator = pair.indexOf('=');
    return [pair.slice(0, separator).trim(), pair.slice(separator + 1).trim()];
  }));
  const ts = fields.get('ts');
  const hash = fields.get('v1');
  if (!dataId || !requestId || !ts || !/^\d+$/.test(ts) || !hash || !/^[a-f0-9]{64}$/i.test(hash)) return false;
  const expected = createHmac('sha256', secret).update(`id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`).digest();
  return timingSafeEqual(expected, Buffer.from(hash, 'hex'));
}

export function validNotification(dataId: string, requestId: string, signature: string) {
  return verifyWebhookSignature(dataId, requestId, signature, configured().secret) && isTestOrder(dataId);
}

