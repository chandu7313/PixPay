import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { config } from './config/env.js';
import { store } from './db/store.js';
import { downloadsRouter } from './routes/downloads.js';
import { eventsRouter } from './routes/events.js';
import { guestsRouter } from './routes/guests.js';
import { paymentsRouter } from './routes/payments.js';
import { photographersRouter } from './routes/photographers.js';
import { webhooksRouter } from './routes/webhooks.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = new Set(
    [
      config.frontendUrl,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : null,
    ].filter(Boolean)
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin) || origin.endsWith('.vercel.app')) {
          callback(null, true);
          return;
        }
        callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  // Preserve raw JSON body for HMAC-SHA256 webhook signature verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Public preview thumbnails ONLY (never exposes private originals)
  app.use('/api/previews', express.static(path.resolve(store.getLocalPreviewPath(''))));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'celebrare-backend',
      storageMode: store.mode,
      supabaseConfigured: config.isSupabaseConfigured,
      paymentExpirySeconds: config.paymentExpirySeconds,
    });
  });

  app.use('/api/photographers', photographersRouter);
  app.use('/api/events', eventsRouter);
  app.use('/api/guests', guestsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/webhooks', webhooksRouter);
  app.use('/api/downloads', downloadsRouter);

  app.use((err, _req, res, _next) => {
    const statusCode = err.statusCode || 500;
    console.error('[Celebrare API Error]', err.message);
    res.status(statusCode).json({
      error: err.message || 'Internal server error',
    });
  });

  return app;
}
