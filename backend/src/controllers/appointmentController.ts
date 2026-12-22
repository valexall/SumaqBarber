import { Request, Response, NextFunction } from 'express';
import * as appointmentService from '../services/appointmentService';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { setSessionCookie } from '../utils/sessionCookie';

export const createAppointment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user?.userId;
    const appointment = await appointmentService.createPublicAppointment(req.body, userId);
    if (appointment.sessionToken) setSessionCookie(res, appointment.sessionToken);
    const { sessionToken: _sessionToken, ...safeAppointment } = appointment;
    res.status(201).json({
      success: true,
      message: '¡Cita reservada con éxito!',
      data: safeAppointment,
    });
  } catch (error) { next(error); }
};

export const getAvailability = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const availability = await appointmentService.getAvailability(res.locals.validatedQuery as {
      date: string;
      serviceId: string;
      barberId?: string;
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).json({ success: true, data: availability });
  } catch (error) { next(error); }
};

export const getAppointments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { startDate, endDate, limit, page, barberId, customerId, status, order } = req.query;

    const appointments = await appointmentService.getAppointments({
      startDate: startDate ? String(startDate) : undefined,
      endDate: endDate ? String(endDate) : undefined,
      limit: limit ? Number(limit) : 50,
      page: page ? Number(page) : 1,
      barberId: barberId ? String(barberId) : undefined,
      customerId: customerId ? String(customerId) : undefined,
      order: order === 'asc' ? 'asc' : 'desc',
      status: status ? String(status) : undefined,
    });

    res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (error) { next(error); }
};

export const getMyAppointments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = (req as any).user?.userId;
    const appointments = await appointmentService.getMyAppointments(userId);
    res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (error) { next(error); }
};

export const cancelAppointment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = (req as any).user?.userId;
    const id = String(req.params.id);
    const appointment = await appointmentService.cancelAppointment(id, userId);
    res.status(200).json({
      success: true,
      message: 'Cita cancelada con éxito',
      data: appointment,
    });
  } catch (error) { next(error); }
};

export const getBarberAppointments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = (req as any).user;
    const { barberId, date, startDate, endDate, status } = req.query;

    const appointments = await appointmentService.getBarberAppointments(
      user.userId,
      user.role,
      {
        barberId: barberId ? String(barberId) : undefined,
        date: date ? String(date) : undefined,
        startDate: startDate ? String(startDate) : undefined,
        endDate: endDate ? String(endDate) : undefined,
        status: status ? String(status) : undefined,
      }
    );

    res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (error) { next(error); }
};

export const getBarberStats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = (req as any).user;
    const { barberId, date } = req.query;

    const stats = await appointmentService.getBarberDailyStats(
      user.userId,
      user.role,
      {
        barberId: barberId ? String(barberId) : undefined,
        date: date ? String(date) : undefined,
      }
    );

    res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (error) { next(error); }
};

export const updateAppointmentStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    const { status, notes } = req.body;

    const updated = await appointmentService.updateAppointmentStatus(
      id,
      user.userId,
      user.role,
      status,
      notes
    );

    res.status(200).json({
      success: true,
      message: `Cita actualizada a ${status}`,
      data: updated,
    });
  } catch (error) { next(error); }
};

