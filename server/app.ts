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
import { resumoRouter } from './routes/resumo.js';

const app = express();

app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

app.use(cors({ origin: true, credentials: true }));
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
