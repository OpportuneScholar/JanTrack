import fs from 'fs';
import path from 'path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { env, geminiEnabled } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error';
import { demoLoginScope, demoRequestScope } from './middleware/demoRequest';
import { storageMode } from './services/storage';
import authRoutes from './routes/auth';
import aiRoutes from './routes/ai';
import locationRoutes from './routes/location';
import metaRoutes from './routes/meta';
import publicRoutes from './routes/public';
import complaintRoutes from './routes/complaints';
import officerRoutes from './routes/officer';
import frontlineRoutes from './routes/frontline';
import adminRoutes from './routes/admin';
import notificationRoutes from './routes/notifications';

function buildRateLimiter(options: { windowMs: number; limit: number; message: string }) {
  if (env.isTest) {
    return (_req: express.Request, _res: express.Response, next: express.NextFunction) => next();
  }
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { message: options.message, code: 'RATE_LIMITED' } },
  });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.trustProxy) app.set('trust proxy', env.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      // The application is never intended to be embedded by another site.
      frameguard: { action: 'deny' },
      hsts: { maxAge: 31536000, includeSubDomains: false, preload: false },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // Google Identity Services opens a popup and returns the credential to
      // this page with postMessage. The default "same-origin" policy removes
      // window.opener for the popup and blocks that callback after consent.
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );

  const allowedOrigins = env.clientUrl
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!env.isProd) {
    allowedOrigins.push(
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4173',
      'http://127.0.0.1:4173'
    );
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  const apiLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    message: 'Too many requests. Please wait a few minutes and try again.',
  });
  const authLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    message: 'Too many login or registration attempts. Please wait 15 minutes and try again.',
  });
  const aiLimiter = buildRateLimiter({
    windowMs: 10 * 60 * 1000,
    limit: 25,
    message: 'AI analysis limit reached. Please wait a few minutes and try again.',
  });
  const locationLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 150,
    message: 'Too many location lookups. Please wait a few minutes and try again.',
  });
  const localityRequestLimiter = buildRateLimiter({
    windowMs: 24 * 60 * 60 * 1000,
    limit: 8,
    message: 'Too many locality requests from this connection. Please try again tomorrow.',
  });

  app.use('/api', apiLimiter);
  // API responses can contain personal and complaint data; prevent browser and
  // intermediary caches from retaining authenticated or sensitive responses.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Isolated demo database scoping. Normal production requests are untouched.
  app.use('/api/auth/login', demoLoginScope);
  app.use('/api', demoRequestScope);

  // Uploaded images (local demo storage). Cloudinary URLs are absolute and do not pass through here.
  fs.mkdirSync(env.uploadDir, { recursive: true });
  app.use(
    '/uploads',
    express.static(env.uploadDir, {
      fallthrough: true,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    // Keep platform health checks useful without exposing internal dependency
    // state, storage implementation, or enabled AI provider to anonymous users.
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/ai', aiLimiter, aiRoutes);
  app.use('/api/location', locationLimiter, locationRoutes);
  app.use('/api/meta/locality-requests', localityRequestLimiter);
  app.use('/api/meta', metaRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/complaints', complaintRoutes);
  app.use('/api/officer', officerRoutes);
  app.use('/api/frontline', frontlineRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/notifications', notificationRoutes);

  // Optional single-service deployment: serve the built frontend from this server.
  if (env.serveClient && fs.existsSync(path.join(env.clientDist, 'index.html'))) {
    app.use(express.static(env.clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      res.sendFile(path.join(env.clientDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
