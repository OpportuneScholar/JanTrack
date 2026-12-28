import fs from 'fs';
import path from 'path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error';
import { demoLoginScope, demoRequestScope } from './middleware/demoRequest';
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
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
          scriptSrc: ["'self'", 'https://accounts.google.com'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          fontSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'", 'https://accounts.google.com', 'https://oauth2.googleapis.com', 'https://nominatim.openstreetmap.org'],
          frameSrc: ["'self'", 'https://accounts.google.com'],
        },
      },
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

  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), payment=()');
    next();
  });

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

  const apiLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    message: 'Too many requests. Please wait a few minutes and try again.',
  });
  app.use('/api', apiLimiter);

  // Reject browser-originated cross-site state changes. SameSite=Lax cookies
  // are useful defense-in-depth, but Origin validation also protects against
  // hostile sibling subdomains that are considered same-site by browsers.
  const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  app.use('/api', (req, res, next) => {
    if (!unsafeMethods.has(req.method)) return next();
    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    if ((origin && !allowedOrigins.includes(origin)) || fetchSite === 'cross-site') {
      res.status(403).json({
        error: { message: 'This request origin is not allowed.', code: 'ORIGIN_NOT_ALLOWED' },
      });
      return;
    }
    next();
  });

  // Do not pass Brotli-compressed request bodies into Node's decompressor.
  // Gzip/deflate remain supported; this is defense-in-depth for Node runtimes
  // that may not yet include the patched Brotli decoder.
  app.use('/api', (req, res, next) => {
    const encoding = (req.get('content-encoding') || 'identity').trim().toLowerCase();
    if (!['identity', 'gzip', 'deflate'].includes(encoding)) {
      res.status(415).json({
        error: { message: 'Unsupported request content encoding.', code: 'UNSUPPORTED_CONTENT_ENCODING' },
      });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  const authLimiter = buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 20,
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

  // Prevent browsers and intermediary caches from storing authenticated API data.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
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
    // Keep the platform health check useful without exposing infrastructure state.
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok', service: 'JanTrack API', time: new Date().toISOString() });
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
