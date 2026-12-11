import mongoose from 'mongoose';
import type { HealthResponse } from '../shared/types.js';

const DEFAULT_DB_NAME = 'controle_diarista';

let lastError: string | null = null;
let connectPromise: Promise<typeof mongoose> | null = null;

function mapReadyState(state: number): HealthResponse['dbState'] {
  switch (state) {
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    case 3:
      return 'disconnecting';
    default:
      return 'disconnected';
  }
}

export async function connectDatabase(): Promise<boolean> {
  if (Number(mongoose.connection.readyState) === 1) {
    return true;
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    lastError = 'Variável de ambiente MONGODB_URI não configurada.';
    return false;
  }

  const dbName = process.env.MONGODB_DB?.trim() || DEFAULT_DB_NAME;

  if (!connectPromise) {
    connectPromise = mongoose
      .connect(uri, {
        dbName,
        serverSelectionTimeoutMS: 6000,
        maxPoolSize: 5,
        minPoolSize: 0,
        socketTimeoutMS: 20000,
      })
      .then((conn) => {
        lastError = null;
        return conn;
      })
      .catch((err: unknown) => {
        lastError =
          err instanceof Error
            ? err.message
            : 'Erro desconhecido ao conectar ao MongoDB.';
        throw err;
      })
      .finally(() => {
        connectPromise = null;
      });
  }

  try {
    await connectPromise;
    return true;
  } catch {
    return false;
  }
}

export async function ensureDatabaseConnected(): Promise<void> {
  if (Number(mongoose.connection.readyState) === 1) return;
  const ok = await connectDatabase();
  if (!ok || Number(mongoose.connection.readyState) !== 1) {
    const err = new Error(
      lastError || 'Não foi possível conectar ao MongoDB Atlas.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
}

export function getDatabaseHealth(): HealthResponse {
  const dbState = mapReadyState(mongoose.connection.readyState);
  return {
    ok: dbState === 'connected',
    dbState,
    dbName:
      mongoose.connection.name ||
      process.env.MONGODB_DB?.trim() ||
      DEFAULT_DB_NAME,
    lastError: dbState === 'connected' ? null : lastError,
  };
}
