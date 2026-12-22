import { Request, Response, NextFunction } from 'express';
import * as adminService from '../services/adminService';
import * as appointments from '../services/adminAppointmentService';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { HttpError } from '../utils/httpError';

const state = (req: Request): adminService.DirectoryState => {
  const value = req.query.state || 'active';
  if (value !== 'active' && value !== 'archived' && value !== 'all') throw new HttpError(400, 'Estado de directorio inválido.');
  return value;
};
const id = (req: Request) => String(req.params.id);
const handle = (work: (req: Request, res: Response) => Promise<unknown>, status = 200) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try { res.status(status).json({ success: true, data: await work(req, res) }); }
    catch (error) { next(error); }
  };

export const getDashboard = handle(() => adminService.getDashboardData());
export const getSummary = handle(() => adminService.getDashboardSummary());
export const getBootstrap = handle(async (req) => {
  const { userId, sessionId: _sessionId, ...profile } = (req as AuthenticatedRequest).user!;
  return { user: { id: userId, ...profile }, dashboard: await adminService.getDashboardData() };
});
export const getBarbers = handle((req) => adminService.listBarbers(state(req)));
export const createBarber = handle((req) => adminService.createBarber(req.body), 201);
export const updateBarber = handle((req) => adminService.updateBarber(id(req), req.body));
export const deleteBarber = handle((req) => adminService.setAccountActive(id(req), 'BARBER', false));
export const restoreBarber = handle((req) => adminService.setAccountActive(id(req), 'BARBER', true));
export const getCustomers = handle((req) => adminService.listCustomers(state(req)));
export const createCustomer = handle((req) => adminService.createCustomer(req.body), 201);
export const updateCustomer = handle((req) => adminService.updateCustomer(id(req), req.body));
export const deleteCustomer = handle((req) => adminService.setAccountActive(id(req), 'CUSTOMER', false));
export const restoreCustomer = handle((req) => adminService.setAccountActive(id(req), 'CUSTOMER', true));
export const getServices = handle((req) => adminService.listServices(state(req)));
export const createService = handle((req) => adminService.createService(req.body), 201);
export const updateService = handle((req) => adminService.updateService(id(req), req.body));
export const deleteService = handle((req) => adminService.updateService(id(req), { isActive: false }));
export const restoreService = handle((req) => adminService.updateService(id(req), { isActive: true }));
export const createAppointment = handle((req) => appointments.createAdminAppointment(req.body), 201);
export const updateAppointment = handle((req) => appointments.updateAdminAppointment(id(req), req.body));
export const getAvailability = handle((_req, res) => appointments.getAdminAvailability(res.locals.validatedQuery));
