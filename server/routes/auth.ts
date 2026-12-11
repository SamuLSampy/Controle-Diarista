import { Router } from 'express';
import {
  clearSessionCookie,
  getGoogleClientId,
  setSessionCookie,
  verifyGoogleIdToken,
} from '../auth.js';
import { ensureDatabaseConnected } from '../db.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { ConfiguracaoModel } from '../models/Configuracao.js';
import { ExpedienteModel } from '../models/Expediente.js';
import { UsuarioModel } from '../models/Usuario.js';
import { invalidateConfigCache } from '../services/financeiroService.js';

export const authRouter = Router();

async function checkHasLocalData(): Promise<boolean> {
  const [expCount, camCount] = await Promise.all([
    ExpedienteModel.countDocuments({ userId: 'local' }),
    CaminhaoModel.countDocuments({ userId: 'local' }),
  ]);
  return expCount > 0 || camCount > 0;
}

authRouter.get('/me', async (req, res, next) => {
  try {
    const clientId = getGoogleClientId();

    // Usuário já autenticado via token assinado: resposta instantânea (0 queries ao Mongo)
    if (req.authUser) {
      res.json({
        authenticated: true,
        googleEnabled: Boolean(clientId),
        googleClientId: clientId,
        user: req.authUser,
        hasLocalData: false,
      });
      return;
    }

    await ensureDatabaseConnected();
    const hasLocalData = await checkHasLocalData();

    res.json({
      authenticated: false,
      googleEnabled: Boolean(clientId),
      googleClientId: clientId,
      user: null,
      hasLocalData,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/google', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const credential = typeof body.credential === 'string' ? body.credential.trim() : '';
    if (!credential) {
      res.status(400).json({ error: 'Credencial do Google não enviada.' });
      return;
    }

    await ensureDatabaseConnected();
    const googleInfo = await verifyGoogleIdToken(credential);

    const userDoc = await UsuarioModel.findOneAndUpdate(
      { googleId: googleInfo.googleId },
      {
        $set: {
          email: googleInfo.email,
          nome: googleInfo.nome,
          foto: googleInfo.foto,
          ultimoLoginEm: new Date(),
        },
        $setOnInsert: {
          googleId: googleInfo.googleId,
        },
      },
      { upsert: true, new: true, lean: true }
    );

    if (!userDoc) {
      res.status(500).json({ error: 'Erro ao registrar usuário.' });
      return;
    }

    const userId = String(userDoc._id);

    const importLocalData = body.importLocalData !== false;
    if (importLocalData) {
      const [userExpCount, userCamCount, userCfg] = await Promise.all([
        ExpedienteModel.countDocuments({ userId }),
        CaminhaoModel.countDocuments({ userId }),
        ConfiguracaoModel.findOne({ userId }).lean(),
      ]);

      if (userExpCount === 0 && userCamCount === 0) {
        await Promise.all([
          ExpedienteModel.updateMany({ userId: 'local' }, { $set: { userId } }),
          CaminhaoModel.updateMany({ userId: 'local' }, { $set: { userId } }),
        ]);
      }

      if (!userCfg) {
        const localCfg = await ConfiguracaoModel.findOne({ userId: 'local' }).lean();
        if (localCfg) {
          await ConfiguracaoModel.findOneAndUpdate(
            { userId },
            {
              $setOnInsert: {
                userId,
                key: 'default',
                nomeTurno: localCfg.nomeTurno,
                configuracaoInicialConcluida: localCfg.configuracaoInicialConcluida,
                valorDiaria: localCfg.valorDiaria,
                presenteismoAtivo: localCfg.presenteismoAtivo,
                valorPresenteismo: localCfg.valorPresenteismo,
                metaDiasSemana: localCfg.metaDiasSemana,
                diasFolgaSemana: localCfg.diasFolgaSemana,
                tipoFechamentoFolha: localCfg.tipoFechamentoFolha,
                diaFechamentoFolha: localCfg.diaFechamentoFolha,
                diaSemanaFechamento: localCfg.diaSemanaFechamento,
                horarioInicioExpediente: localCfg.horarioInicioExpediente,
                horarioFimExpediente: localCfg.horarioFimExpediente,
                botoesComissao: localCfg.botoesComissao,
              },
            },
            { upsert: true }
          );
          invalidateConfigCache(userId);
        }
      }
    }

    const userObj = {
      id: userId,
      email: userDoc.email,
      nome: userDoc.nome,
      foto: userDoc.foto ?? '',
    };

    const sessionToken = setSessionCookie(req, res, userObj);

    res.json({
      authenticated: true,
      user: userObj,
      sessionToken,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao autenticar com o Google.';
    if (msg.includes('Token') || msg.includes('GOOGLE_CLIENT_ID')) {
      res.status(401).json({ error: msg });
      return;
    }
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});
