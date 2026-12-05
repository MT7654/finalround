import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { attachLiveWebSocketServer } from './live/liveBridge.js';
import { store } from './persistence/store.js';
import { createApiRouter } from './routes/api.js';
import { createCareerRouter } from './routes/career.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.disable('x-powered-by');
app.use(
  cors({
    origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Session-Token'],
  })
);
app.use(express.json({ limit: '1mb' }));

// API & health routes
app.use('/api/career', createCareerRouter());
app.use(createApiRouter());

// Serve static built frontend from apps/web/dist when present (SPA fallback)
const webDistCandidates = [
  path.resolve(__dirname, '../../web/dist'),
  path.resolve(process.cwd(), 'apps/web/dist'),
  path.resolve(process.cwd(), '../web/dist'),
];
const webDistDir = webDistCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (webDistDir) {
  app.use(express.static(webDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/healthz' || req.path === '/readyz') {
      next();
      return;
    }
    res.sendFile(path.join(webDistDir, 'index.html'));
  });
}

// 404 fallback for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

const httpServer = http.createServer(app);
const wss = attachLiveWebSocketServer(httpServer);

httpServer.listen(config.port, () => {
  console.log(
    `[final-round-server] Listening on port ${config.port} | API configured=${config.hasGeminiApiKey} | persistence=${store.getPersistenceMode()}` +
      (webDistDir ? ` | static=${webDistDir}` : '')
  );
});

let shuttingDown = false;
function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[final-round-server] Received ${signal}, shutting down gracefully...`);

  for (const client of wss.clients) {
    try {
      client.close(1001, 'Server shutting down');
    } catch {
      // ignore
    }
  }
  wss.close();
  store.close();

  httpServer.close(() => {
    process.exit(0);
  });

  // Force exit if connections hang > 5s
  setTimeout(() => {
    process.exit(0);
  }, 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
