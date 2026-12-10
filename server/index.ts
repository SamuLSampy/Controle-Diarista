import 'dotenv/config';
import app from './app.js';
import { connectDatabase, getDatabaseHealth } from './db.js';

const port = Number(process.env.PORT) || 3001;

async function bootstrap() {
  const connected = await connectDatabase();
  if (connected) {
    console.log('[MongoDB] Conectado ao cluster Atlas com sucesso.');
  } else {
    console.warn(
      '[MongoDB] Falha inicial na conexão:',
      getDatabaseHealth().lastError
    );
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[Server] Rodando em http://localhost:${port}`);
  });
}

bootstrap();
