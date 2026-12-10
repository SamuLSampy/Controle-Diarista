import mongoose from 'mongoose';
import type { HealthResponse } from '../shared/types.js';
import { CaminhaoModel } from './models/Caminhao.js';
import { ConfiguracaoModel } from './models/Configuracao.js';
import { ExpedienteModel } from './models/Expediente.js';

const DEFAULT_DB_NAME = 'controle_diarista';

let lastError: string | null = null;
let connectPromise: Promise<typeof mongoose> | null = null;
let migrationPromise: Promise<void> | null = null;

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

async function safeDropIndex(
  model: mongoose.Model<any>,
  indexName: string
): Promise<void> {
  try {
    await model.collection.dropIndex(indexName);
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'codeName' in err
        ? (err as { codeName?: string }).codeName
        : '';
    if (code !== 'IndexNotFound' && code !== 'NamespaceNotFound') {
      console.warn(`[MongoDB] Aviso ao remover índice ${indexName}:`, err);
    }
  }
}

async function migrateLegacyIndexesOnce(): Promise<void> {
  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    try {
      await Promise.all([
        ConfiguracaoModel.updateMany(
          { userId: { $exists: false } },
          { $set: { userId: 'local' } }
        ),
        ExpedienteModel.updateMany(
          { userId: { $exists: false } },
          { $set: { userId: 'local' } }
        ),
        CaminhaoModel.updateMany(
          { userId: { $exists: false } },
          { $set: { userId: 'local' } }
        ),
      ]);

      await Promise.all([
        safeDropIndex(ConfiguracaoModel, 'key_1'),
        safeDropIndex(ExpedienteModel, 'data_1'),
      ]);

      await Promise.all([
        ConfiguracaoModel.syncIndexes(),
        ExpedienteModel.syncIndexes(),
        CaminhaoModel.syncIndexes(),
      ]);
    } catch (err) {
      console.warn('[MongoDB] Aviso durante migração de índices:', err);
    }
  })();

  return migrationPromise;
}

export async function connectDatabase(): Promise<boolean> {
  if (Number(mongoose.connection.readyState) === 1) {
    await migrateLegacyIndexesOnce();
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
        serverSelectionTimeoutMS: 8000,
      })
      .then(async (conn) => {
        lastError = null;
        await migrateLegacyIndexesOnce();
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
