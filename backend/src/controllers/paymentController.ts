import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import * as payments from '../services/paymentService';
import * as mp from '../services/mercadoPago';
import { HttpError } from '../utils/httpError';

const customer = (req: Request) => (req as AuthenticatedRequest).user!.userId;
const id = (req: Request) => String(req.params.id);

const handle = (work: (req: Request) => Promise<unknown> | unknown, status = 200) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try { res.setHeader('Cache-Control', 'private, no-store'); res.status(status).json({ success: true, data: await work(req) }); }
    catch (error) { next(error); }
  };

export const config = handle(() => ({ onlineEnabled: mp.onlinePaymentsEnabled(), mode: 'sandbox' }));
export const checkout = handle((req) => payments.startCheckout(customer(req), req.body.appointmentId), 201);
export const customerPayments = handle((req) => payments.getCustomerPayments(customer(req), id(req)));
export const customerRefresh = handle((req) => payments.refreshPayment(id(req), customer(req)));
export const customerCancel = handle((req) => payments.cancelPendingPayment(id(req), customer(req)));
export const adminList = handle((req) => payments.listPayments(Math.min(10000, Math.max(1, Math.trunc(Number(req.query.page) || 1)))));
export const adminRefresh = handle((req) => payments.refreshPayment(id(req)));
export const adminCancel = handle((req) => payments.cancelPendingPayment(id(req)));
export const adminRefund = handle((req) => payments.refundPayment(id(req)));
export const onsite = handle((req) => payments.recordOnsitePayment(req.body.appointmentId), 201);

export async function webhook(req: Request, res: Response, next: NextFunction) {
  try {
    const orderId = req.query['data.id'];
    const requestId = req.get('x-request-id') || '';
    const signature = req.get('x-signature') || '';
    if (typeof orderId !== 'string' || !mp.validNotification(orderId, requestId, signature) || req.body?.live_mode !== false || req.body?.type !== 'order' || String(req.body?.data?.id).toLowerCase() !== orderId.toLowerCase()) {
      throw new HttpError(401, 'Notificación no válida.');
    }
    await payments.reconcileOrder(await mp.getOrder(orderId));
    res.status(200).send('OK');
  } catch (error) { next(error); }
}

