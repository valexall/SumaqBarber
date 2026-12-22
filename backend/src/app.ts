import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import router from './routes';
import { errorHandler } from './middlewares/errorHandler';
import { securityHeaders } from './middlewares/security';

const app: Application = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// CORS with landing domain allowlist
const rawAllowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.ADMIN_FRONTEND_URL,
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4174',
  'http://127.0.0.1:4174',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://sumaqbarber.pe',
  'https://www.sumaqbarber.pe',
  'https://admin.sumaqbarber.pe',
];

const allowedOrigins = new Set(
  rawAllowedOrigins
    .map((origin) => origin?.trim())
    .filter((origin): origin is string => Boolean(origin && origin.length > 0))
);
const adminOrigins = new Set([
  process.env.ADMIN_FRONTEND_URL?.trim(), 'https://admin.sumaqbarber.pe',
  'http://localhost:4174', 'http://127.0.0.1:4174',
].filter(Boolean));

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (curl, mobile apps, same-origin/server-to-server)
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked: Origin '${origin}' is not allowed`));
    },
    credentials: true,
  })
);
app.use(securityHeaders);
app.use(express.json({ limit: '256kb' }));

// A browser mutation must use an explicitly trusted origin and request header.
app.use('/api/v1', (req, res, next) => {
  // Authentication and customer data must never be cached by a CDN or proxy.
  res.setHeader('Cache-Control', 'private, no-store');
  const origin = req.get('Origin');
  const adminRequest = req.path === '/admin' || req.path.startsWith('/admin/') || req.path.startsWith('/auth/admin/') || (req.path === '/appointments' && req.method === 'GET');
  if (adminRequest && origin && !adminOrigins.has(origin)) {
    res.status(403).json({ success: false, message: 'El acceso administrativo requiere su portal autorizado.' });
    return;
  }
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) { next(); return; }
  if (origin && (!allowedOrigins.has(origin) || req.get('X-Sumaq-Request') !== '1')) {
    res.status(403).json({ success: false, message: 'Origen de solicitud no permitido.' });
    return;
  }
  next();
});

// Main Router (to be configured later)
app.get(['/health', '/api/v1/health'], (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ status: 'ok', message: 'Sumaq Barber API is running' });
});

// We will mount routes here later
app.use('/api/v1', router);
app.use('/api/v1', (_req, res) => { res.status(404).json({ success: false, message: 'La ruta solicitada no existe.' }); });

// Error Handler Middleware (Must be the last middleware)
app.use(errorHandler);

export default app;
