import { Request, Response, NextFunction } from 'express';
import * as serviceService from '../services/serviceService';

export const getServices = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const services = await serviceService.getServices();
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.status(200).json({ success: true, data: services });
  } catch (error) { next(error); }
};

export const getBarbers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const barbers = await serviceService.getBarbers();
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.status(200).json({ success: true, data: barbers });
  } catch (error) { next(error); }
};
