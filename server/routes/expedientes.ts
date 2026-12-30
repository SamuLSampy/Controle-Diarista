import { Router } from 'express';
import {
  addDays,
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getOperationalShiftInfo,
  getOperationalWeekStart,
  isValidDateStr,
  isValidHHmm,
  resolveActiveShiftSelection,
} from '../../shared/dates.js';
import { getReadUserIds } from '../auth.js';
import { ensureDatabaseConnected } from '../db.js';
import { ExpedienteModel } from '../models/Expediente.js';
import { TurnoExtraModel } from '../models/TurnoExtra.js';
import {
  carregarDetalheDia,
  getOrCreateConfiguracao,
  mapTurnoExtraDoc,
  recalcularPresenteismoSemana,
} from '../services/financeiroService.js';

export const expedientesRouter = Router();

function resolveHoje(raw: unknown): string {
  return typeof raw === 'string' && isValidDateStr(raw) ? raw : getBrazilTodayStr();
}

function resolveHora(raw: unknown): string {
  return typeof raw === 'string' && isValidHHmm(raw) ? raw : getBrazilTimeHHmm();
}

// IMPORTANTE: registrado antes de '/:data' para resolver o turno operacional ativo (ex.: 22:00 -> 06:00)
expedientesRouter.get('/atual', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const userId = req.userId;
    const config = await getOrCreateConfiguracao(userId);
    const dataLocal = resolveHoje(req.query.dataLocal ?? req.query.hoje);
    const horaLocal = resolveHora(req.query.horaLocal);

    const readIds = getReadUserIds(userId);
    const extraDocs = await TurnoExtraModel.find({
      userId: readIds.length > 1 ? { $in: readIds } : userId,
      data: { $gte: addDays(dataLocal, -1), $lte: addDays(dataLocal, 1) },
    }).lean();
    const recentExtras = extraDocs.map(mapTurnoExtraDoc);

    const active = resolveActiveShiftSelection(
      dataLocal,
      horaLocal,
      config,
      recentExtras
    );

    const detalhe = await carregarDetalheDia(
      userId,
      active.data,
      dataLocal,
      horaLocal,
      active.extraId
    );
    detalhe.turnoAutoResolvido = active;
    res.json(detalhe);
  } catch (err) {
    next(err);
  }
});

expedientesRouter.get('/:data', async (req, res, next) => {
  try {
    const { data } = req.params;
    if (!isValidDateStr(data)) {
      res.status(400).json({ error: 'Data inválida. Use o formato YYYY-MM-DD.' });
      return;
    }

    await ensureDatabaseConnected();
    const dataLocal = resolveHoje(req.query.dataLocal ?? req.query.hoje);
    const horaLocal = resolveHora(req.query.horaLocal);
    const extraId =
      typeof req.query.extraId === 'string' && req.query.extraId.trim()
        ? req.query.extraId.trim()
        : null;
    const detalhe = await carregarDetalheDia(
      req.userId,
      data,
      dataLocal,
      horaLocal,
      extraId
    );
    res.json(detalhe);
  } catch (err) {
    next(err);
  }
});

expedientesRouter.put('/:data', async (req, res, next) => {
  try {
    const { data } = req.params;
    if (!isValidDateStr(data)) {
      res.status(400).json({ error: 'Data inválida. Use o formato YYYY-MM-DD.' });
      return;
    }

    const body = req.body ?? {};
    const status = body.status;
    if (status !== 'trabalhado' && status !== 'falta' && status !== 'folga') {
      res
        .status(400)
        .json({ error: 'Status deve ser "trabalhado", "falta" ou "folga".' });
      return;
    }

    await ensureDatabaseConnected();
    const userId = req.userId;
    const config = await getOrCreateConfiguracao(userId);
    const dataLocal = resolveHoje(
      req.query.dataLocal ?? req.query.hoje ?? body.dataLocal ?? body.hoje
    );
    const horaLocal = resolveHora(req.query.horaLocal ?? body.horaLocal);
    const turno = getOperationalShiftInfo(
      dataLocal,
      horaLocal,
      config.horarioInicioExpediente,
      config.horarioFimExpediente
    );
    const semanaInicio = getOperationalWeekStart(data, config);

    const existing = await ExpedienteModel.findOne({ userId, data }).lean();
    let diariaBase = existing ? Number(existing.diariaBase) : config.valorDiaria;
    if (body.diariaBase !== undefined && body.diariaBase !== null) {
      const parsed = Number(body.diariaBase);
      if (!Number.isFinite(parsed) || parsed < 0) {
        res.status(400).json({ error: 'Valor de diária inválido.' });
        return;
      }
      diariaBase = parsed;
    } else if (status === 'trabalhado' && (!existing || existing.status !== 'trabalhado')) {
      diariaBase = config.valorDiaria;
    } else if (status === 'falta' || status === 'folga') {
      diariaBase = 0;
    }

    const observacoes =
      typeof body.observacoes === 'string'
        ? body.observacoes.trim()
        : existing?.observacoes ?? '';

    await ExpedienteModel.findOneAndUpdate(
      { userId, data },
      {
        $set: {
          userId,
          data,
          semanaInicio,
          status,
          diariaBase,
          observacoes,
        },
      },
      { upsert: true, new: true }
    );

    await recalcularPresenteismoSemana(userId, semanaInicio, config, turno.operationalDate);
    const detalhe = await carregarDetalheDia(userId, data, dataLocal, horaLocal);
    res.json(detalhe);
  } catch (err) {
    next(err);
  }
});

expedientesRouter.delete('/:data', async (req, res, next) => {
  try {
    const { data } = req.params;
    if (!isValidDateStr(data)) {
      res.status(400).json({ error: 'Data inválida. Use o formato YYYY-MM-DD.' });
      return;
    }

    await ensureDatabaseConnected();
    const userId = req.userId;
    const config = await getOrCreateConfiguracao(userId);
    const dataLocal = resolveHoje(req.query.dataLocal ?? req.query.hoje);
    const horaLocal = resolveHora(req.query.horaLocal);
    const turno = getOperationalShiftInfo(
      dataLocal,
      horaLocal,
      config.horarioInicioExpediente,
      config.horarioFimExpediente
    );
    const semanaInicio = getOperationalWeekStart(data, config);

    await ExpedienteModel.deleteOne({ userId, data });
    await recalcularPresenteismoSemana(userId, semanaInicio, config, turno.operationalDate);
    const detalhe = await carregarDetalheDia(userId, data, dataLocal, horaLocal);
    res.json(detalhe);
  } catch (err) {
    next(err);
  }
});
