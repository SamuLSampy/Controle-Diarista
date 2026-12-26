import { Router } from 'express';
import mongoose from 'mongoose';
import { isValidDateStr, isValidHHmm } from '../../shared/dates.js';
import type {
  CorBotao,
  EscopoExcecaoCalendario,
  TipoExcecaoCalendario,
} from '../../shared/types.js';
import { ensureDatabaseConnected } from '../db.js';
import { ExcecaoCalendarioModel } from '../models/ExcecaoCalendario.js';
import {
  invalidateExcecoesCache,
  mapExcecaoDoc,
} from '../services/financeiroService.js';

export const adminRouter = Router();

const VALID_TIPOS = new Set<TipoExcecaoCalendario>([
  'sem_operacao',
  'adiar_pagamento',
]);
const VALID_ESCOPOS = new Set<EscopoExcecaoCalendario>(['todos', 'turno']);
const VALID_COLORS = new Set<CorBotao>([
  'sky',
  'amber',
  'emerald',
  'violet',
  'rose',
  'cyan',
]);

adminRouter.get('/excecoes', async (_req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const docs = await ExcecaoCalendarioModel.find()
      .sort({ data: -1, createdAt: -1 })
      .lean();
    res.json({ excecoes: docs.map(mapExcecaoDoc) });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/excecoes', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const data = typeof body.data === 'string' ? body.data.trim() : '';
    const tipo = body.tipo as TipoExcecaoCalendario;
    const escopoTipo: EscopoExcecaoCalendario = VALID_ESCOPOS.has(body.escopoTipo)
      ? body.escopoTipo
      : 'todos';
    const cor: CorBotao = VALID_COLORS.has(body.cor) ? body.cor : 'violet';
    const motivo =
      typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 120) : '';
    const ativo = body.ativo !== false;

    if (!isValidDateStr(data)) {
      res.status(400).json({ error: 'Informe uma data válida (YYYY-MM-DD).' });
      return;
    }
    if (!VALID_TIPOS.has(tipo)) {
      res.status(400).json({ error: 'Tipo de exceção inválido.' });
      return;
    }

    let horarioInicio = '';
    let horarioFim = '';
    if (escopoTipo === 'turno') {
      horarioInicio =
        typeof body.horarioInicio === 'string' ? body.horarioInicio.trim() : '';
      horarioFim =
        typeof body.horarioFim === 'string' ? body.horarioFim.trim() : '';
      if (!isValidHHmm(horarioInicio) || !isValidHHmm(horarioFim)) {
        res.status(400).json({
          error: 'Informe horários válidos (HH:mm) para o turno específico.',
        });
        return;
      }
    }

    await ensureDatabaseConnected();
    const existing = await ExcecaoCalendarioModel.findOne({
      data,
      tipo,
      escopoTipo,
      horarioInicio,
      horarioFim,
    }).lean();
    if (existing) {
      res.status(409).json({
        error: 'Já existe uma regra igual para esta data, tipo e escopo.',
      });
      return;
    }

    const doc = await ExcecaoCalendarioModel.create({
      data,
      tipo,
      escopoTipo,
      horarioInicio,
      horarioFim,
      cor,
      motivo,
      ativo,
      criadoPor: req.userId,
    });

    invalidateExcecoesCache();
    res.status(201).json({ excecao: mapExcecaoDoc(doc.toObject()) });
  } catch (err) {
    next(err);
  }
});

adminRouter.put('/excecoes/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'ID de exceção inválido.' });
      return;
    }

    await ensureDatabaseConnected();
    const current = await ExcecaoCalendarioModel.findById(id).lean();
    if (!current) {
      res.status(404).json({ error: 'Exceção não encontrada.' });
      return;
    }

    const body = req.body ?? {};
    const nextData =
      typeof body.data === 'string' ? body.data.trim() : current.data;
    const nextTipo = VALID_TIPOS.has(body.tipo)
      ? (body.tipo as TipoExcecaoCalendario)
      : current.tipo;
    const nextEscopo = VALID_ESCOPOS.has(body.escopoTipo)
      ? (body.escopoTipo as EscopoExcecaoCalendario)
      : current.escopoTipo;
    const nextCor = VALID_COLORS.has(body.cor)
      ? (body.cor as CorBotao)
      : current.cor;
    const nextMotivo =
      typeof body.motivo === 'string'
        ? body.motivo.trim().slice(0, 120)
        : current.motivo;
    const nextAtivo =
      typeof body.ativo === 'boolean' ? body.ativo : current.ativo;

    if (!isValidDateStr(nextData)) {
      res.status(400).json({ error: 'Informe uma data válida (YYYY-MM-DD).' });
      return;
    }

    let nextInicio = '';
    let nextFim = '';
    if (nextEscopo === 'turno') {
      nextInicio =
        typeof body.horarioInicio === 'string'
          ? body.horarioInicio.trim()
          : current.horarioInicio;
      nextFim =
        typeof body.horarioFim === 'string'
          ? body.horarioFim.trim()
          : current.horarioFim;
      if (!isValidHHmm(nextInicio) || !isValidHHmm(nextFim)) {
        res.status(400).json({
          error: 'Informe horários válidos (HH:mm) para o turno específico.',
        });
        return;
      }
    }

    const updated = await ExcecaoCalendarioModel.findByIdAndUpdate(
      id,
      {
        $set: {
          data: nextData,
          tipo: nextTipo,
          escopoTipo: nextEscopo,
          horarioInicio: nextInicio,
          horarioFim: nextFim,
          cor: nextCor,
          motivo: nextMotivo,
          ativo: nextAtivo,
        },
      },
      { new: true, lean: true }
    );

    invalidateExcecoesCache();
    res.json({ excecao: updated ? mapExcecaoDoc(updated) : null });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/excecoes/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'ID de exceção inválido.' });
      return;
    }

    await ensureDatabaseConnected();
    const deleted = await ExcecaoCalendarioModel.findByIdAndDelete(id).lean();
    if (!deleted) {
      res.status(404).json({ error: 'Exceção não encontrada.' });
      return;
    }

    invalidateExcecoesCache();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
