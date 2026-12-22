import { Request, Response, NextFunction } from 'express';

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
  const prismaCode = err.code || err.errorCode;
  const statusCode = err.statusCode || (prismaCode === 'P2002' ? 409 : prismaCode === 'P2025' ? 404 : ['P1001', 'P1002', 'P1017', 'P2024'].includes(prismaCode) ? 503 : 500);
  if (statusCode >= 500) console.error(err);
  const message = statusCode >= 500 && process.env.NODE_ENV === 'production'
    ? 'El servicio no está disponible. Intenta nuevamente.'
    : prismaCode === 'P2002' ? 'Ya existe un registro con esos datos.' : prismaCode === 'P2025' ? 'El registro no existe.' : err.message || 'Error interno.';

  res.status(statusCode).json({
    status: 'error',
    statusCode,
    message,
  });
};
