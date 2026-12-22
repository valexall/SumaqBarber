import { Router } from 'express';
import * as appointmentController from '../controllers/appointmentController';
import { authenticate } from '../middlewares/authMiddleware';
import { validateBody, validateQuery } from '../middlewares/validate';
import { createRateLimiter } from '../middlewares/security';
import { appointmentStatusSchema, availabilityQuerySchema, bookingSchema } from '../validation/schemas';

const router = Router();

router.post('/', createRateLimiter(60 * 60 * 1000, 12), authenticate('CUSTOMER', true), validateBody(bookingSchema), appointmentController.createAppointment);
router.get('/availability', validateQuery(availabilityQuerySchema), appointmentController.getAvailability);
router.get('/', authenticate('ADMIN'), appointmentController.getAppointments);
router.get('/my-appointments', authenticate('CUSTOMER'), appointmentController.getMyAppointments);
router.get('/barber', authenticate('BARBER'), appointmentController.getBarberAppointments);
router.get('/barber/stats', authenticate('BARBER'), appointmentController.getBarberStats);
router.patch('/:id/status', authenticate('BARBER'), validateBody(appointmentStatusSchema), appointmentController.updateAppointmentStatus);
router.patch('/:id/cancel', authenticate('CUSTOMER'), appointmentController.cancelAppointment);

export default router;
