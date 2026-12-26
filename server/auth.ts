import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import mongoose from 'mongoose';
import type { UsuarioDTO } from '../shared/types.js';
import { ensureDatabaseConnected } from './db.js';
import { UsuarioModel } from './models/Usuario.js';

export const SESSION_COOKIE_NAME = 'diarias_session';
export const GUEST_COOKIE_NAME = 'diarias_guest_id';
export const GUEST_HEADER_NAME = 'x-guest-id';
const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const GUEST_ID_REGEX = /^guest:[a-zA-Z0-9_-]{8,64}$/;

export function isValidGuestUserId(val: unknown): val is string {
  return typeof val === 'string' && GUEST_ID_REGEX.test(val);
}

export function isGuestUserId(userId: string): boolean {
  return userId.startsWith('guest:');
}

/**
 * Usuários logados com Google leem apenas seu próprio userId.
 * Usuários sem login (guest:<uuid>) leem seu próprio ID + o legado 'local'
 * (somente leitura do legado; toda gravação vai para guest:<uuid>).
 */
export function getReadUserIds(userId: string): string[] {
  return isGuestUserId(userId) ? [userId, 'local'] : [userId];
}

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

export async function isUserAdmin(userId: string): Promise<boolean> {
  if (!userId || userId === 'local' || isGuestUserId(userId)) {
    return false;
  }
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return false;
  }
  try {
    const doc = await UsuarioModel.findById(userId).select('role').lean();
    return doc?.role === 'admin';
  } catch {
    return false;
  }
}

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ error: 'Autenticação necessária.' });
    return;
  }
  try {
    await ensureDatabaseConnected();
    const admin = await isUserAdmin(req.userId);
    if (!admin) {
      res.status(403).json({ error: 'Acesso restrito a administradores.' });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export async function attachUserContext(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  req.userId = 'local';
  req.authUser = null;

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  const rawToken =
    typeof cookieToken === 'string' && cookieToken
      ? cookieToken
      : extractBearerToken(req);

  if (rawToken) {
    const parsed = verifySessionToken(rawToken);
    if (parsed) {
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
          next();
          return;
        }
      } catch {
        // Mantém fallback seguro se o banco falhar
      }
    }
  }

  // Sem login Google: identifica o dispositivo por X-Guest-Id (header ou cookie), nunca escrevendo em 'local'
  const headerGuest = req.headers[GUEST_HEADER_NAME];
  const rawHeaderGuest = Array.isArray(headerGuest) ? headerGuest[0] : headerGuest;
  const cookieGuest = req.cookies?.[GUEST_COOKIE_NAME];
  const validGuest = isValidGuestUserId(rawHeaderGuest?.trim())
    ? rawHeaderGuest.trim()
    : isValidGuestUserId(cookieGuest)
      ? cookieGuest
      : null;

  if (validGuest) {
    req.userId = validGuest;
    if (cookieGuest !== validGuest) {
      const isHttps =
        Boolean(req.secure) || req.headers['x-forwarded-proto'] === 'https';
      res.cookie(GUEST_COOKIE_NAME, validGuest, {
        httpOnly: false,
        sameSite: 'lax',
        secure: isHttps,
        maxAge: SESSION_TTL_MS,
        expires: new Date(Date.now() + SESSION_TTL_MS),
        path: '/',
      });
    }
  } else {
    const generated = `guest:${crypto.randomUUID()}`;
    req.userId = generated;
    const isHttps =
      Boolean(req.secure) || req.headers['x-forwarded-proto'] === 'https';
    res.cookie(GUEST_COOKIE_NAME, generated, {
      httpOnly: false,
      sameSite: 'lax',
      secure: isHttps,
      maxAge: SESSION_TTL_MS,
      expires: new Date(Date.now() + SESSION_TTL_MS),
      path: '/',
    });
  }

  next();
}
