import { Router } from 'express';
import * as controller from '../controllers/paymentController';
import { authenticate } from '../middlewares/authMiddleware';
import { validateBody } from '../middlewares/validate';
import { paymentAppointmentSchema } from '../validation/schemas';
import { createRateLimiter } from '../middlewares/security';

const router = Router();
const limit = createRateLimiter(60_000, 15);
router.get('/config', controller.config);
router.post('/webhook/mercadopago', controller.webhook);
router.use(authenticate('CUSTOMER'));
router.post('/checkout', limit, validateBody(paymentAppointmentSchema), controller.checkout);
router.get('/appointment/:id', controller.customerPayments);
router.post('/:id/refresh', limit, controller.customerRefresh);
router.post('/:id/cancel', limit, controller.customerCancel);
export default router;

