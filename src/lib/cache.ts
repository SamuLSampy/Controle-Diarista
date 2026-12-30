import type {
  AuthMeResponse,
  CalendarioMesResponse,
  ConfiguracaoDTO,
  ExpedienteDetalheResponse,
  ModoPeriodo,
  ResumoCompletoResponse,
} from '../../shared/types';

const SESSION_TOKEN_KEY = 'diarias_session_token';
const GUEST_ID_KEY = 'diarias_guest_id';
const AUTH_CACHE_KEY = 'diarias_cache_auth_v1';
const LEGACY_CACHE_PREFIX = 'diarias_swr_v1:';
const CACHE_PREFIX = 'diarias_swr_v2:';
const GUEST_ID_REGEX = /^guest:[a-zA-Z0-9_-]{8,64}$/;

let cachedGuestId: string | null = null;

const memoryCache = new Map<string, unknown>();

// Limpa chaves antigas v1 (que podiam conter turno calculado com dupla subtração)
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    const stale: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LEGACY_CACHE_PREFIX)) {
        stale.push(k);
      }
    }
    for (const k of stale) {
      window.localStorage.removeItem(k);
    }
  }
} catch {
  // ignore
}

function readStorage<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignora caso localStorage esteja cheio ou bloqueado
  }
}

function removeStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getSessionToken(): string | null {
  try {
    const val = window.localStorage.getItem(SESSION_TOKEN_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

export function getCachedAuth(): AuthMeResponse | null {
  if (memoryCache.has(AUTH_CACHE_KEY)) {
    return memoryCache.get(AUTH_CACHE_KEY) as AuthMeResponse;
  }
  const stored = readStorage<AuthMeResponse>(AUTH_CACHE_KEY);
  if (stored) {
    memoryCache.set(AUTH_CACHE_KEY, stored);
  }
  return stored;
}

export function setCachedAuth(auth: AuthMeResponse): void {
  memoryCache.set(AUTH_CACHE_KEY, auth);
  writeStorage(AUTH_CACHE_KEY, auth);
}

function readGuestCookie(): string | null {
  try {
    if (typeof document === 'undefined' || !document.cookie) return null;
    const prefix = `${GUEST_ID_KEY}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        const val = decodeURIComponent(trimmed.slice(prefix.length)).trim();
        if (GUEST_ID_REGEX.test(val)) return val;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function writeGuestCookie(guestId: string): void {
  try {
    if (typeof document === 'undefined') return;
    const isSecure =
      typeof window !== 'undefined' && window.location.protocol === 'https:';
    document.cookie = `${GUEST_ID_KEY}=${encodeURIComponent(guestId)}; max-age=7776000; path=/; samesite=lax${isSecure ? '; secure' : ''}`;
  } catch {
    // ignore
  }
}

export function getOrCreateGuestId(): string {
  if (cachedGuestId && GUEST_ID_REGEX.test(cachedGuestId)) {
    return cachedGuestId;
  }

  let fromStorage: string | null = null;
  try {
    const existing = window.localStorage.getItem(GUEST_ID_KEY);
    if (existing && GUEST_ID_REGEX.test(existing.trim())) {
      fromStorage = existing.trim();
    }
  } catch {
    // ignore
  }

  const fromCookie = readGuestCookie();
  if (fromStorage) {
    cachedGuestId = fromStorage;
    if (fromCookie !== fromStorage) {
      writeGuestCookie(fromStorage);
    }
    return fromStorage;
  }

  if (fromCookie) {
    cachedGuestId = fromCookie;
    try {
      window.localStorage.setItem(GUEST_ID_KEY, fromCookie);
    } catch {
      // ignore
    }
    return fromCookie;
  }

  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const generated = `guest:${uuid}`;
  cachedGuestId = generated;

  try {
    window.localStorage.setItem(GUEST_ID_KEY, generated);
  } catch {
    // ignore
  }
  writeGuestCookie(generated);
  return generated;
}

export function resolveCacheScope(auth: AuthMeResponse | null): string {
  return auth?.authenticated && auth.user?.id
    ? auth.user.id
    : getOrCreateGuestId();
}

function getScoped<T>(scope: string, subKey: string): T | null {
  const fullKey = `${CACHE_PREFIX}${scope}:${subKey}`;
  if (memoryCache.has(fullKey)) {
    return memoryCache.get(fullKey) as T;
  }
  const stored = readStorage<T>(fullKey);
  if (stored !== null) {
    memoryCache.set(fullKey, stored);
  }
  return stored;
}

function setScoped(scope: string, subKey: string, value: unknown): void {
  const fullKey = `${CACHE_PREFIX}${scope}:${subKey}`;
  memoryCache.set(fullKey, value);
  writeStorage(fullKey, value);
}

export function getCachedExpediente(
  scope: string,
  data: string,
  extraId?: string | null
): ExpedienteDetalheResponse | null {
  return getScoped<ExpedienteDetalheResponse>(
    scope,
    `exp:${data}:${extraId || 'normal'}`
  );
}

export function getLatestCachedExpediente(
  scope: string
): ExpedienteDetalheResponse | null {
  return getScoped<ExpedienteDetalheResponse>(scope, 'exp:latest');
}

export function getLatestCachedConfig(scope: string): ConfiguracaoDTO | null {
  return getLatestCachedExpediente(scope)?.config ?? null;
}

export function setCachedExpediente(
  scope: string,
  detalhe: ExpedienteDetalheResponse,
  isLatest = false
): void {
  const slotKey = detalhe.extraAtivo?._id || 'normal';
  setScoped(scope, `exp:${detalhe.data}:${slotKey}`, detalhe);
  if (isLatest) {
    setScoped(scope, 'exp:latest', detalhe);
  }
}

export function getCachedResumo(
  scope: string,
  modo: ModoPeriodo,
  referencia: string
): ResumoCompletoResponse | null {
  return getScoped<ResumoCompletoResponse>(scope, `resumo:${modo}:${referencia}`);
}

export function setCachedResumo(
  scope: string,
  modo: ModoPeriodo,
  referencia: string,
  resumo: ResumoCompletoResponse
): void {
  setScoped(scope, `resumo:${modo}:${referencia}`, resumo);
}

export function getCachedCalendario(
  scope: string,
  ano: number,
  mes: number
): CalendarioMesResponse | null {
  return getScoped<CalendarioMesResponse>(scope, `cal:${ano}-${mes}`);
}

export function setCachedCalendario(
  scope: string,
  ano: number,
  mes: number,
  cal: CalendarioMesResponse
): void {
  setScoped(scope, `cal:${ano}-${mes}`, cal);
}

export function invalidateFinancialCaches(scope: string): void {
  const prefix = `${CACHE_PREFIX}${scope}:`;
  for (const key of Array.from(memoryCache.keys())) {
    if (
      key.startsWith(`${prefix}resumo:`) ||
      key.startsWith(`${prefix}cal:`)
    ) {
      memoryCache.delete(key);
    }
  }
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.startsWith(`${prefix}resumo:`) || k.startsWith(`${prefix}cal:`))
      ) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

export function clearAllUserCache(): void {
  memoryCache.clear();
  removeStorage(AUTH_CACHE_KEY);
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}
