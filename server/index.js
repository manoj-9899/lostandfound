import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { env } from './config/env.js';
import { initializeDatabase } from './config/db.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import itemRoutes from './routes/itemRoutes.js';
import claimRoutes from './routes/claimRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import blockchainRoutes from './routes/blockchainRoutes.js';
import verifyRoutes from './routes/verifyRoutes.js';

const SAFE_UPLOAD_FILENAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
const EXT_TO_CONTENT_TYPE = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export function createApp() {
  initializeDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Basic security headers for all responses (iframe-compatible)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self)');
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Serve validated uploaded images safely with strict path confinement
  app.get('/uploads/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!SAFE_UPLOAD_FILENAME.test(filename)) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const baseDir = path.resolve(env.uploadsDir);
    const resolvedPath = path.resolve(baseDir, filename);

    if (!resolvedPath.startsWith(baseDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const ext = path.extname(filename).toLowerCase();
    res.setHeader('Content-Type', EXT_TO_CONTENT_TYPE[ext] || 'application/octet-stream');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(resolvedPath);
  });

  // Apply general rate limiting across all API routes
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    return res.json({
      status: 'ok',
      service: 'CampusLedger Campus API',
      phase: 7,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/items', itemRoutes);
  app.use('/api/claims', claimRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/blockchain', blockchainRoutes);
  app.use('/api/verify', verifyRoutes);

  // Return clean JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(errorHandler);
  return app;
}

async function startServer() {
  const app = createApp();

  if (!env.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`CampusLedger server running on http://0.0.0.0:${env.port}`);
  });
}

const isDirectRun =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start CampusLedger server:', err);
    process.exit(1);
  });
}
