import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import type { UsuarioDTO } from '../shared/types.js';
import { ensureDatabaseConnected } from './db.js';
import { UsuarioModel } from './models/Usuario.js';

export const SESSION_COOKIE_NAME = 'diarias_session';
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;

declare global {
  namespace Express {
    interface Request {
      userId: string;
      authUser: UsuarioDTO | null;
    }
  }
}

export interface SessionPayload {
  userId: string;
  email?: string;
  nome?: string;
  foto?: string;
  exp: number;
}

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.MONGODB_PASSWORD?.trim() ||
    'diarias-log-fallback-secret'
  );
}

export function getGoogleClientId(): string | null {
  const val = process.env.GOOGLE_CLIENT_ID?.trim();
  return val ? val : null;
}

export function signSessionToken(user: UsuarioDTO | string): string {
  const payload: SessionPayload =
    typeof user === 'string'
      ? {
          userId: user,
          exp: Date.now() + SESSION_TTL_MS,
        }
      : {
          userId: user.id,
          email: user.email,
          nome: user.nome,
          foto: user.foto ?? '',
          exp: Date.now() + SESSION_TTL_MS,
        };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (
      typeof parsed.userId !== 'string' ||
      !parsed.userId ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function verifyGoogleIdToken(credential: string) {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('Login com Google não está configurado (GOOGLE_CLIENT_ID ausente).');
  }
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken: credential,
    audience: clientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email) {
    throw new Error('Token do Google inválido ou sem e-mail.');
  }
  return {
    googleId: payload.sub,
    email: payload.email,
    nome: payload.name || payload.email.split('@')[0],
    foto: payload.picture || '',
  };
}

export function setSessionCookie(
  req: Request,
  res: Response,
  user: UsuarioDTO
): string {
  const token = signSessionToken(user);
  const isHttps =
    Boolean(req.secure) || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: SESSION_TTL_MS,
    expires: new Date(Date.now() + SESSION_TTL_MS),
    path: '/',
  });
  return token;
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return null;
}

export async function attachUserContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  req.userId = 'local';
  req.authUser = null;

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  const rawToken =
    typeof cookieToken === 'string' && cookieToken
      ? cookieToken
      : extractBearerToken(req);

  if (!rawToken) {
    next();
    return;
  }

  const parsed = verifySessionToken(rawToken);
  if (!parsed) {
    next();
    return;
  }

  // Caminho rápido (0ms, sem consulta ao MongoDB): dados do usuário assinados no próprio token
  if (typeof parsed.email === 'string' && typeof parsed.nome === 'string') {
    req.userId = parsed.userId;
    req.authUser = {
      id: parsed.userId,
      email: parsed.email,
      nome: parsed.nome,
      foto: typeof parsed.foto === 'string' ? parsed.foto : '',
    };
    next();
    return;
  }

  // Fallback para tokens antigos que continham apenas userId
  try {
    await ensureDatabaseConnected();
    const userDoc = await UsuarioModel.findById(parsed.userId).lean();
    if (userDoc) {
      const id = String(userDoc._id);
      req.userId = id;
      req.authUser = {
        id,
        email: userDoc.email,
        nome: userDoc.nome,
        foto: userDoc.foto ?? '',
      };
    }
  } catch {
    // Mantém fallback seguro se o banco falhar
  }

  next();
}
