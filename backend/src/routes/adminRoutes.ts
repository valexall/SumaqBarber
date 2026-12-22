import { Router } from 'express';
import * as admin from '../controllers/adminController';
import { updateAppointmentStatus } from '../controllers/appointmentController';
import * as payment from '../controllers/paymentController';
import { authenticate } from '../middlewares/authMiddleware';
import { validateBody, validateQuery } from '../middlewares/validate';
import {
  adminAppointmentSchema, adminAvailabilitySchema, adminCustomerSchema, appointmentStatusSchema,
  barberSchema, serviceSchema, updateAdminAppointmentSchema, updateBarberSchema,
  updateCustomerSchema, updateServiceSchema, paymentAppointmentSchema,
} from '../validation/schemas';

const router = Router();
router.use(authenticate('ADMIN'));
router.get('/bootstrap', admin.getBootstrap);
router.get('/dashboard', admin.getDashboard);
router.get('/dashboard/summary', admin.getSummary);
router.get('/barbers', admin.getBarbers);
router.post('/barbers', validateBody(barberSchema), admin.createBarber);
router.put('/barbers/:id', validateBody(updateBarberSchema), admin.updateBarber);
router.delete('/barbers/:id', admin.deleteBarber);
router.patch('/barbers/:id/restore', admin.restoreBarber);
router.get('/customers', admin.getCustomers);
router.post('/customers', validateBody(adminCustomerSchema), admin.createCustomer);
router.put('/customers/:id', validateBody(updateCustomerSchema), admin.updateCustomer);
router.delete('/customers/:id', admin.deleteCustomer);
router.patch('/customers/:id/restore', admin.restoreCustomer);
router.get('/services', admin.getServices);
router.post('/services', validateBody(serviceSchema), admin.createService);
router.put('/services/:id', validateBody(updateServiceSchema), admin.updateService);
router.delete('/services/:id', admin.deleteService);
router.patch('/services/:id/restore', admin.restoreService);
router.get('/appointments/availability', validateQuery(adminAvailabilitySchema), admin.getAvailability);
router.post('/appointments', validateBody(adminAppointmentSchema), admin.createAppointment);
router.patch('/appointments/:id', validateBody(updateAdminAppointmentSchema), admin.updateAppointment);
router.patch('/appointments/:id/status', validateBody(appointmentStatusSchema), updateAppointmentStatus);
router.get('/payments', payment.adminList);
router.post('/payments/presencial', validateBody(paymentAppointmentSchema), payment.onsite);
router.post('/payments/:id/refresh', payment.adminRefresh);
router.post('/payments/:id/cancel', payment.adminCancel);
router.post('/payments/:id/refund', payment.adminRefund);
export default router;
