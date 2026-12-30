import { Router } from 'express';
import mongoose from 'mongoose';
import {
  TURNOS_EXTRA_PRESETS,
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getOperationalWeekStart,
  isValidDateStr,
  isValidHHmm,
} from '../../shared/dates.js';
import type { CodigoTurnoExtra } from '../../shared/types.js';
import { ensureDatabaseConnected } from '../db.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { TurnoExtraModel } from '../models/TurnoExtra.js';
import {
  carregarDetalheDia,
  getOrCreateConfiguracao,
  mapTurnoExtraDoc,
  recalcularPresenteismoSemana,
} from '../services/financeiroService.js';

export const extrasRouter = Router();

const VALID_CODIGOS = new Set<CodigoTurnoExtra>(['T1', 'T2', 'T3']);

function resolveHoje(raw: unknown): string {
  return typeof raw === 'string' && isValidDateStr(raw) ? raw : getBrazilTodayStr();
}

function resolveHora(raw: unknown): string {
  return typeof raw === 'string' && isValidHHmm(raw) ? raw : getBrazilTimeHHmm();
}

extrasRouter.post('/', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const userId = req.userId;
    await ensureDatabaseConnected();
    const config = await getOrCreateConfiguracao(userId);

    const dataLocal = resolveHoje(
      req.query.dataLocal ?? req.query.hoje ?? body.dataLocal ?? body.hoje
    );
    const horaLocal = resolveHora(req.query.horaLocal ?? body.horaLocal);

    const data = typeof body.data === 'string' ? body.data.trim() : dataLocal;
    if (!isValidDateStr(data)) {
      res.status(400).json({ error: 'Data inválida para o turno extra.' });
      return;
    }

    const turnoCodigo = body.turnoCodigo as CodigoTurnoExtra;
    if (!VALID_CODIGOS.has(turnoCodigo)) {
      res.status(400).json({ error: 'Selecione um turno válido (T1, T2 ou T3).' });
      return;
    }

    const preset = TURNOS_EXTRA_PRESETS[turnoCodigo];
    const horarioInicio = isValidHHmm(body.horarioInicio)
      ? body.horarioInicio
      : preset.horarioInicio;
    const horarioFim = isValidHHmm(body.horarioFim)
      ? body.horarioFim
      : preset.horarioFim;

    let diariaBase = config.valorDiaria;
    if (body.diariaBase !== undefined && body.diariaBase !== null && body.diariaBase !== '') {
      const parsed = Number(body.diariaBase);
      if (!Number.isFinite(parsed) || parsed < 0) {
        res.status(400).json({ error: 'Valor da diária do extra inválido.' });
        return;
      }
      diariaBase = Math.round(parsed * 100) / 100;
    }

    const observacoes =
      typeof body.observacoes === 'string'
        ? body.observacoes.trim().slice(0, 160)
        : '';

    const existing = await TurnoExtraModel.findOne({
      userId,
      data,
      turnoCodigo,
    }).lean();
    if (existing) {
      res.status(409).json({
        error: `Já existe um Extra ${turnoCodigo} registrado neste dia.`,
      });
      return;
    }

    const created = await TurnoExtraModel.create({
      userId,
      data,
      turnoCodigo,
      horarioInicio,
      horarioFim,
      diariaBase,
      observacoes,
    });

    const semanaInicio = getOperationalWeekStart(data, config);
    await recalcularPresenteismoSemana(userId, semanaInicio, config, dataLocal);
    const dia = await carregarDetalheDia(
      userId,
      data,
      dataLocal,
      horaLocal,
      String(created._id)
    );

    res.status(201).json({
      extra: mapTurnoExtraDoc(created),
      dia,
    });
  } catch (err) {
    next(err);
  }
});

extrasRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'ID de turno extra inválido.' });
      return;
    }

    await ensureDatabaseConnected();
    const userId = req.userId;
    const config = await getOrCreateConfiguracao(userId);

    const deleted = await TurnoExtraModel.findOneAndDelete({
      _id: id,
      userId,
    }).lean();
    if (!deleted) {
      res.status(404).json({ error: 'Turno extra não encontrado.' });
      return;
    }

    await CaminhaoModel.deleteMany({ userId, extraId: deleted._id });

    const dataLocal = resolveHoje(req.query.dataLocal ?? req.query.hoje);
    const horaLocal = resolveHora(req.query.horaLocal);
    const semanaInicio = getOperationalWeekStart(deleted.data, config);
    await recalcularPresenteismoSemana(userId, semanaInicio, config, dataLocal);
    const dia = await carregarDetalheDia(userId, deleted.data, dataLocal, horaLocal, null);

    res.json({
      deletedId: String(deleted._id),
      dia,
    });
  } catch (err) {
    next(err);
  }
});
