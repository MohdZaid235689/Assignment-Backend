import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { databaseReady } from './middleware/database.js';
import authRoutes from './modules/auth/auth.routes.js';
import eventRoutes from './modules/events/events.routes.js';
import publicRoutes from './modules/publicEvents/public.routes.js';
import uploadRoutes from './modules/uploads/uploads.routes.js';
import participantRoutes from './modules/participants/participants.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import {
  requestContext,
  csrfGuard,
  inputEnvelope,
  securityLogger,
} from './security/request.js';

const rateLimitHandler = (_req, res) => {
  return res.status(429).json({
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please try again shortly.',
    },
  });
};
const authLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: rateLimitHandler,
});
export function createApp({ connect = connectDatabase } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Vercel supplies the client IP through its managed reverse proxy.
  if (process.env.VERCEL === '1') {
    app.set('trust proxy', 1);
  }
  app.set('etag', 'strong');
  app.use(requestContext, securityLogger);
  app.use(
    helmet({
      strictTransportSecurity:
        env.NODE_ENV === 'production'
          ? { maxAge: 31536000, includeSubDomains: true }
          : false,
    }),
  );
  app.use(cors({ origin: new URL(env.CLIENT_URL).origin, credentials: true }));
  app.use(compression());
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 300,
      standardHeaders: true,
      legacyHeaders: false,
      handler: rateLimitHandler,
    }),
    csrfGuard,
  );
  app.use(
    express.json({ limit: '1mb' }),
    express.urlencoded({ extended: false, limit: '1mb', parameterLimit: 100 }),
    cookieParser(),
    inputEnvelope,
  );
  app.get('/health', (_req, res) => {
    return res.json({ status: 'ok' });
  });
  app.use(['/api/auth/login', '/api/auth/register'], authLimit);
  // Vercel can invoke app.js directly, without executing server.js.
  app.get('/ready', databaseReady(connect), (_req, res) => {
    return res.json({ status: 'ready' });
  });
  app.use('/api', databaseReady(connect));
  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/events/:eventId/participants', participantRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/admin', adminRoutes);
  app.use(notFound, errorHandler);

  return app;
}

export default createApp();
