import { Router } from 'express';
import {
  clearSessionCookie,
  getGoogleClientId,
  getReadUserIds,
  isGuestUserId,
  isUserAdmin,
  setSessionCookie,
  verifyGoogleIdToken,
} from '../auth.js';
import { ensureDatabaseConnected } from '../db.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { ConfiguracaoModel } from '../models/Configuracao.js';
import { ExpedienteModel } from '../models/Expediente.js';
import { TurnoExtraModel } from '../models/TurnoExtra.js';
import { UsuarioModel } from '../models/Usuario.js';
import { invalidateConfigCache } from '../services/financeiroService.js';

export const authRouter = Router();

async function checkHasLocalData(currentUserId: string): Promise<boolean> {
  const readIds = getReadUserIds(currentUserId);
  const userFilter = readIds.length > 1 ? { $in: readIds } : currentUserId;
  const [expCount, camCount] = await Promise.all([
    ExpedienteModel.countDocuments({ userId: userFilter }),
    CaminhaoModel.countDocuments({ userId: userFilter }),
  ]);
  return expCount > 0 || camCount > 0;
}

authRouter.get('/me', async (req, res, next) => {
  try {
    const clientId = getGoogleClientId();

    // Usuário autenticado via token assinado: renova sessão e valida role no banco (nunca confia no cliente)
    if (req.authUser) {
      await ensureDatabaseConnected();
      const isAdmin = await isUserAdmin(req.userId);
      const sessionToken = setSessionCookie(req, res, req.authUser);
      res.json({
        authenticated: true,
        googleEnabled: Boolean(clientId),
        googleClientId: clientId,
        user: req.authUser,
        hasLocalData: false,
        isAdmin,
        sessionToken,
      });
      return;
    }

    await ensureDatabaseConnected();
    const hasLocalData = await checkHasLocalData(req.userId);

    res.json({
      authenticated: false,
      googleEnabled: Boolean(clientId),
      googleClientId: clientId,
      user: null,
      hasLocalData,
      isAdmin: false,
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
          role: 'user',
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
    const sourceGuestId = isGuestUserId(req.userId) ? req.userId : null;
    if (importLocalData) {
      const [userExpCount, userCamCount, userCfg] = await Promise.all([
        ExpedienteModel.countDocuments({ userId }),
        CaminhaoModel.countDocuments({ userId }),
        ConfiguracaoModel.findOne({ userId }).lean(),
      ]);

      if (userExpCount === 0 && userCamCount === 0) {
        // 1. Move os dados exclusivos deste dispositivo (guest:<uuid>) para a conta Google
        if (sourceGuestId) {
          await Promise.all([
            ExpedienteModel.updateMany({ userId: sourceGuestId }, { $set: { userId } }),
            CaminhaoModel.updateMany({ userId: sourceGuestId }, { $set: { userId } }),
            TurnoExtraModel.updateMany({ userId: sourceGuestId }, { $set: { userId } }),
          ]);
        }

        // 2. Copia o legado 'local' sem removê-lo/movê-lo, evitando apagar dados de outros colegas sem login
        const [importedExps, legacyExps, legacyCams] = await Promise.all([
          ExpedienteModel.find({ userId }).select('data').lean(),
          ExpedienteModel.find({ userId: 'local' }).lean(),
          CaminhaoModel.find({ userId: 'local' }).lean(),
        ]);

        const existingDates = new Set(importedExps.map((e) => e.data));
        const expsToClone = legacyExps.filter((e) => !existingDates.has(e.data));

        if (expsToClone.length > 0) {
          await ExpedienteModel.insertMany(
            expsToClone.map((e) => ({
              userId,
              data: e.data,
              semanaInicio: e.semanaInicio,
              status: e.status,
              diariaBase: e.diariaBase,
              statusPresenteismoSemana: e.statusPresenteismoSemana,
              valorPresenteismoAplicado: e.valorPresenteismoAplicado,
              observacoes: e.observacoes ?? '',
            })),
            { ordered: false }
          ).catch(() => undefined);
        }

        if (legacyCams.length > 0) {
          await CaminhaoModel.insertMany(
            legacyCams.map((c) => ({
              userId,
              data: c.data,
              horario: c.horario,
              registradoEm: c.registradoEm,
              quantidadeCaixas: c.quantidadeCaixas ?? null,
              valorComissao: c.valorComissao,
              identificacao: c.identificacao ?? '',
              botaoLabel: c.botaoLabel ?? '',
              botaoCor: c.botaoCor ?? '',
            }))
          );
        }
      }

      if (!userCfg) {
        const guestCfg = sourceGuestId
          ? await ConfiguracaoModel.findOne({ userId: sourceGuestId }).lean()
          : null;
        const sourceCfg =
          guestCfg ?? (await ConfiguracaoModel.findOne({ userId: 'local' }).lean());
        if (sourceCfg) {
          await ConfiguracaoModel.findOneAndUpdate(
            { userId },
            {
              $setOnInsert: {
                userId,
                key: 'default',
                nomeTurno: sourceCfg.nomeTurno,
                configuracaoInicialConcluida: sourceCfg.configuracaoInicialConcluida,
                valorDiaria: sourceCfg.valorDiaria,
                presenteismoAtivo: sourceCfg.presenteismoAtivo,
                valorPresenteismo: sourceCfg.valorPresenteismo,
                metaDiasSemana: sourceCfg.metaDiasSemana,
                diasFolgaSemana: sourceCfg.diasFolgaSemana,
                tipoFechamentoFolha: sourceCfg.tipoFechamentoFolha,
                diaFechamentoFolha: sourceCfg.diaFechamentoFolha,
                diaSemanaFechamento: sourceCfg.diaSemanaFechamento,
                horarioInicioExpediente: sourceCfg.horarioInicioExpediente,
                horarioFimExpediente: sourceCfg.horarioFimExpediente,
                botoesComissao: sourceCfg.botoesComissao,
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
      isAdmin: userDoc.role === 'admin',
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

authRouter.delete('/dados', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    if (body.confirmar !== true) {
      res.status(400).json({
        error: 'Confirmação explícita obrigatória para deletar todos os dados.',
      });
      return;
    }

    const userId = req.userId;
    if (!userId || userId === 'local') {
      res.status(400).json({
        error: 'Não é permitido deletar registros compartilhados legados.',
      });
      return;
    }

    await ensureDatabaseConnected();

    const [camRes, expRes, cfgRes] = await Promise.all([
      CaminhaoModel.deleteMany({ userId }),
      ExpedienteModel.deleteMany({ userId }),
      ConfiguracaoModel.deleteMany({ userId }),
      TurnoExtraModel.deleteMany({ userId }),
    ]);

    let usuarioDeleted = 0;
    if (req.authUser) {
      const userRes = await UsuarioModel.deleteOne({ _id: userId });
      usuarioDeleted = userRes.deletedCount ?? 0;
      clearSessionCookie(res);
    }

    invalidateConfigCache(userId);

    res.json({
      ok: true,
      deleted: {
        expedientes: expRes.deletedCount ?? 0,
        caminhoes: camRes.deletedCount ?? 0,
        configuracoes: cfgRes.deletedCount ?? 0,
        usuario: usuarioDeleted,
      },
    });
  } catch (err) {
    next(err);
  }
});
