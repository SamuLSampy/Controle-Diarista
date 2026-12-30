import { Router } from 'express';
import mongoose from 'mongoose';
import {
  computeTruckRecordedAt,
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getOperationalShiftInfo,
  getOperationalWeekStart,
  isValidDateStr,
  isValidHHmm,
} from '../../shared/dates.js';
import { calcularComissaoPorCaixas } from '../../shared/finance.js';
import type { CorBotao } from '../../shared/types.js';
import { getReadUserIds } from '../auth.js';
import { ensureDatabaseConnected } from '../db.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { ExpedienteModel } from '../models/Expediente.js';
import { TurnoExtraModel } from '../models/TurnoExtra.js';
import {
  carregarDetalheDia,
  getOrCreateConfiguracao,
  mapCaminhaoDoc,
  recalcularPresenteismoSemana,
} from '../services/financeiroService.js';

export const caminhoesRouter = Router();

const VALID_COLORS = new Set<CorBotao>([
  'sky',
  'amber',
  'emerald',
  'violet',
  'rose',
  'cyan',
]);

function resolveHoje(raw: unknown): string {
  return typeof raw === 'string' && isValidDateStr(raw) ? raw : getBrazilTodayStr();
}

function resolveHora(raw: unknown): string {
  return typeof raw === 'string' && isValidHHmm(raw) ? raw : getBrazilTimeHHmm();
}

caminhoesRouter.post('/', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const userId = req.userId;
    await ensureDatabaseConnected();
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

    const data =
      typeof body.data === 'string' && body.data
        ? body.data
        : turno.operationalDate;

    if (!isValidDateStr(data)) {
      res.status(400).json({ error: 'Data inválida para o caminhão.' });
      return;
    }

    let quantidadeCaixas: number | null = null;
    if (
      body.quantidadeCaixas !== undefined &&
      body.quantidadeCaixas !== null &&
      body.quantidadeCaixas !== ''
    ) {
      const parsed = Math.trunc(Number(body.quantidadeCaixas));
      if (!Number.isFinite(parsed) || parsed < 0) {
        res.status(400).json({ error: 'Quantidade de caixas inválida.' });
        return;
      }
      quantidadeCaixas = parsed;
    }

    let valorComissao: number;
    let botaoLabel = typeof body.botaoLabel === 'string' ? body.botaoLabel.trim().slice(0, 40) : '';
    let botaoCor: CorBotao | '' = VALID_COLORS.has(body.botaoCor)
      ? (body.botaoCor as CorBotao)
      : '';

    if (quantidadeCaixas !== null) {
      const auto = calcularComissaoPorCaixas(
        quantidadeCaixas,
        config.botoesComissao
      );
      valorComissao = auto.valor;
      if (!botaoLabel && auto.botao) botaoLabel = auto.botao.label;
      if (!botaoCor && auto.botao) botaoCor = auto.botao.cor;
    } else if (
      body.valorComissao !== undefined &&
      Number.isFinite(Number(body.valorComissao)) &&
      Number(body.valorComissao) > 0
    ) {
      valorComissao = Math.round(Number(body.valorComissao) * 100) / 100;
    } else {
      res.status(400).json({
        error: 'Informe um valor de comissão válido (> 0) ou a quantidade de caixas.',
      });
      return;
    }

    const horario = isValidHHmm(body.horario) ? body.horario : horaLocal;
    const identificacao =
      typeof body.identificacao === 'string' ? body.identificacao.trim() : '';

    const rawExtraId =
      typeof body.extraId === 'string' && body.extraId.trim()
        ? body.extraId.trim()
        : null;

    if (rawExtraId) {
      if (!mongoose.isValidObjectId(rawExtraId)) {
        res.status(400).json({ error: 'ID de turno extra inválido.' });
        return;
      }
      const extraDoc = await TurnoExtraModel.findOne({
        _id: rawExtraId,
        userId,
      }).lean();
      if (!extraDoc) {
        res.status(404).json({ error: 'Turno extra não encontrado.' });
        return;
      }
      const isLiveExtra =
        extraDoc.data === dataLocal && (!body.horario || body.horario === horaLocal);
      const registradoEmExtra = isLiveExtra
        ? new Date()
        : computeTruckRecordedAt(
            extraDoc.data,
            horario,
            extraDoc.horarioInicio,
            extraDoc.horarioFim
          );
      const created = await CaminhaoModel.create({
        userId,
        extraId: extraDoc._id,
        data: extraDoc.data,
        horario,
        registradoEm: registradoEmExtra,
        quantidadeCaixas,
        valorComissao,
        identificacao,
        botaoLabel,
        botaoCor,
      });
      const dia = await carregarDetalheDia(
        userId,
        extraDoc.data,
        dataLocal,
        horaLocal,
        String(extraDoc._id)
      );
      res.status(201).json({
        caminhao: mapCaminhaoDoc(created),
        dia,
      });
      return;
    }

    const semanaInicio = getOperationalWeekStart(data, config);

    // Garante expediente marcado como trabalhado se ainda não existir
    let expediente = await ExpedienteModel.findOne({ userId, data });
    if (!expediente) {
      expediente = await ExpedienteModel.create({
        userId,
        data,
        semanaInicio,
        status: 'trabalhado',
        diariaBase: config.valorDiaria,
        observacoes: '',
      });
      await recalcularPresenteismoSemana(
        userId,
        semanaInicio,
        config,
        turno.operationalDate
      );
    }

    // Para lançamentos ao vivo no turno atual sem horário customizado, preserva precisão em ms;
    // caso contrário usa a data/hora operacional do turno (suportando 22:00 -> 06:00).
    const isLiveLaunch =
      data === turno.operationalDate && (!body.horario || body.horario === horaLocal);
    const registradoEm = isLiveLaunch
      ? new Date()
      : computeTruckRecordedAt(
          data,
          horario,
          config.horarioInicioExpediente,
          config.horarioFimExpediente
        );

    const created = await CaminhaoModel.create({
      userId,
      expedienteId: expediente._id,
      data,
      horario,
      registradoEm,
      quantidadeCaixas,
      valorComissao,
      identificacao,
      botaoLabel,
      botaoCor,
    });

    const dia = await carregarDetalheDia(
      userId,
      data,
      dataLocal,
      horaLocal
    );
    res.status(201).json({
      caminhao: mapCaminhaoDoc(created),
      dia,
    });
  } catch (err) {
    next(err);
  }
});

caminhoesRouter.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      res.status(400).json({ error: 'ID de caminhão inválido.' });
      return;
    }

    await ensureDatabaseConnected();
    const userId = req.userId;
    const readIds = getReadUserIds(userId);
    const existing = await CaminhaoModel.findOne({
      _id: id,
      userId: readIds.length > 1 ? { $in: readIds } : userId,
    });
    if (!existing) {
      res.status(404).json({ error: 'Caminhão não encontrado.' });
      return;
    }

    const config = await getOrCreateConfiguracao(userId);
    const body = req.body ?? {};
    const dataLocal = resolveHoje(
      req.query.dataLocal ?? req.query.hoje ?? body.dataLocal ?? body.hoje
    );
    const horaLocal = resolveHora(req.query.horaLocal ?? body.horaLocal);

    let quantidadeCaixas = existing.quantidadeCaixas;
    if (body.quantidadeCaixas !== undefined) {
      if (body.quantidadeCaixas === null || body.quantidadeCaixas === '') {
        quantidadeCaixas = null;
      } else {
        const parsed = Math.trunc(Number(body.quantidadeCaixas));
        if (!Number.isFinite(parsed) || parsed < 0) {
          res.status(400).json({ error: 'Quantidade de caixas inválida.' });
          return;
        }
        quantidadeCaixas = parsed;
      }
    }

    let valorComissao: number = existing.valorComissao;
    if (quantidadeCaixas !== null && body.quantidadeCaixas !== undefined) {
      const auto = calcularComissaoPorCaixas(
        quantidadeCaixas,
        config.botoesComissao
      );
      valorComissao = auto.valor;
      if (auto.botao) {
        existing.botaoLabel = auto.botao.label;
        existing.botaoCor = auto.botao.cor;
      }
    } else if (body.valorComissao !== undefined) {
      const parsedVal = Number(body.valorComissao);
      if (!Number.isFinite(parsedVal) || parsedVal <= 0) {
        res.status(400).json({ error: 'Valor de comissão deve ser maior que zero.' });
        return;
      }
      valorComissao = Math.round(parsedVal * 100) / 100;
      if (typeof body.botaoLabel === 'string') {
        existing.botaoLabel = body.botaoLabel.trim().slice(0, 40);
      }
      if (VALID_COLORS.has(body.botaoCor)) {
        existing.botaoCor = body.botaoCor as CorBotao;
      }
    }

    if (body.horario !== undefined) {
      if (!isValidHHmm(body.horario)) {
        res.status(400).json({ error: 'Horário inválido. Use HH:mm.' });
        return;
      }
      if (body.horario !== existing.horario) {
        existing.horario = body.horario;
        existing.registradoEm = computeTruckRecordedAt(
          existing.data,
          body.horario,
          config.horarioInicioExpediente,
          config.horarioFimExpediente
        );
      }
    }

    if (body.identificacao !== undefined) {
      existing.identificacao =
        typeof body.identificacao === 'string' ? body.identificacao.trim() : '';
    }

    // Se estava no legado 'local', ao ser editado por este dispositivo passa a pertencer apenas a ele
    if (existing.userId !== userId) {
      existing.userId = userId;
    }

    existing.quantidadeCaixas = quantidadeCaixas;
    existing.valorComissao = valorComissao;
    await existing.save();

    const dia = await carregarDetalheDia(
      userId,
      existing.data,
      dataLocal,
      horaLocal,
      existing.extraId ? String(existing.extraId) : null
    );
    res.json({
      caminhao: mapCaminhaoDoc(existing),
      dia,
    });
  } catch (err) {
    next(err);
  }
});

caminhoesRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      res.status(400).json({ error: 'ID de caminhão inválido.' });
      return;
    }

    await ensureDatabaseConnected();
    const userId = req.userId;
    const readIds = getReadUserIds(userId);
    const deleted = await CaminhaoModel.findOneAndDelete({
      _id: id,
      userId: readIds.length > 1 ? { $in: readIds } : userId,
    }).lean();
    if (!deleted) {
      res.status(404).json({ error: 'Caminhão não encontrado.' });
      return;
    }

    const dataLocal = resolveHoje(req.query.dataLocal ?? req.query.hoje);
    const horaLocal = resolveHora(req.query.horaLocal);
    const dia = await carregarDetalheDia(
      userId,
      deleted.data,
      dataLocal,
      horaLocal,
      deleted.extraId ? String(deleted.extraId) : null
    );
    res.json({
      deletedId: String(deleted._id),
      dia,
    });
  } catch (err) {
    next(err);
  }
});
