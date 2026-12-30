import 'dotenv/config';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachUserContext, requireAdmin } from './auth.js';
import { connectDatabase, getDatabaseHealth } from './db.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { caminhoesRouter } from './routes/caminhoes.js';
import { configuracoesRouter } from './routes/configuracoes.js';
import { expedientesRouter } from './routes/expedientes.js';
import { extrasRouter } from './routes/extras.js';
import { resumoRouter } from './routes/resumo.js';

const LOCAL_DEV_ORIGIN_REGEX =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;

const DEFAULT_ALLOWED_ORIGINS = new Set<string>([
  'https://controle-diarista-eta.vercel.app',
]);

export function isAllowedOrigin(
  origin: string | undefined,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (!normalized) return true;

  if (DEFAULT_ALLOWED_ORIGINS.has(normalized)) return true;
  if (LOCAL_DEV_ORIGIN_REGEX.test(normalized)) return true;

  if (env.VERCEL_URL) {
    const vercelOrigin = `https://${env.VERCEL_URL.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
    if (normalized === vercelOrigin) return true;
  }

  if (env.ALLOWED_ORIGINS) {
    const extras = env.ALLOWED_ORIGINS.split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    if (extras.includes(normalized)) return true;
  }

  return false;
}

const app = express();

app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
        return;
      }
      const err = new Error('Origem não autorizada pelo CORS.') as Error & {
        statusCode?: number;
      };
      err.statusCode = 403;
      callback(err);
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json());
app.use(attachUserContext);

app.get('/api/health', async (_req, res) => {
  await connectDatabase();
  const health = getDatabaseHealth();
  res.status(health.ok ? 200 : 503).json(health);
});

app.use('/api/auth', authRouter);
app.use('/api/admin', requireAdmin, adminRouter);
app.use('/api/configuracoes', configuracoesRouter);
app.use('/api/expedientes', expedientesRouter);
app.use('/api/extras', extrasRouter);
app.use('/api/caminhoes', caminhoesRouter);
app.use('/api', resumoRouter);

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Rota da API não encontrada.' });
});

// Servir build estático do frontend localmente (fora do CDN da Vercel)
if (!process.env.VERCEL) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const distCandidates = [
    path.resolve(__dirname, '..', 'dist'),
    path.resolve(__dirname, '..', '..', 'dist'),
  ];
  const distDir = distCandidates.find((dir) =>
    fs.existsSync(path.join(dir, 'index.html'))
  );

  if (distDir) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status =
    typeof err === 'object' &&
    err !== null &&
    'statusCode' in err &&
    typeof (err as { statusCode?: unknown }).statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : 500;
  const message =
    err instanceof Error ? err.message : 'Erro interno do servidor.';
  console.error('[API Error]', err);
  res.status(status).json({ error: message });
});

export default app;
