import { Router } from 'express';
import {
  getActivePayrollCycleBounds,
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getOperationalShiftInfo,
  isValidDateStr,
  isValidHHmm,
} from '../../shared/dates.js';
import type {
  BotaoComissaoDTO,
  CorBotao,
  TipoFechamentoFolha,
} from '../../shared/types.js';
import { ensureDatabaseConnected } from '../db.js';
import { ConfiguracaoModel } from '../models/Configuracao.js';
import { ExpedienteModel } from '../models/Expediente.js';
import {
  getOrCreateConfiguracao,
  invalidateConfigCache,
  mapConfigDoc,
  recalcularTodasSemanas,
} from '../services/financeiroService.js';

export const configuracoesRouter = Router();

const VALID_COLORS = new Set<CorBotao>([
  'sky',
  'amber',
  'emerald',
  'violet',
  'rose',
  'cyan',
]);

function validateBotoesComissao(raw: unknown): BotaoComissaoDTO[] | string {
  if (!Array.isArray(raw) || raw.length === 0) {
    return 'É necessário manter pelo menos 1 botão de comissão.';
  }
  if (raw.length > 12) {
    return 'Máximo de 12 botões personalizados.';
  }

  const parsed: BotaoComissaoDTO[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') {
      return 'Formato inválido em botão de comissão.';
    }

    const valor = Number(item.valor);
    if (!Number.isFinite(valor) || valor <= 0) {
      return 'Todos os botões precisam ter um valor de comissão maior que zero.';
    }

    const label =
      typeof item.label === 'string' && item.label.trim()
        ? item.label.trim().slice(0, 40)
        : `Comissão R$ ${valor}`;
    const descricao =
      typeof item.descricao === 'string' ? item.descricao.trim().slice(0, 60) : '';
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 40)
        : `btn-${i + 1}-${Math.round(valor * 100)}`;
    const cor: CorBotao = VALID_COLORS.has(item.cor as CorBotao)
      ? (item.cor as CorBotao)
      : 'sky';

    let caixasMin: number | null = null;
    if (item.caixasMin !== null && item.caixasMin !== undefined && item.caixasMin !== '') {
      const n = Math.trunc(Number(item.caixasMin));
      if (!Number.isFinite(n) || n < 0) {
        return 'Quantidade mínima de caixas inválida.';
      }
      caixasMin = n;
    }

    let caixasMax: number | null = null;
    if (item.caixasMax !== null && item.caixasMax !== undefined && item.caixasMax !== '') {
      const n = Math.trunc(Number(item.caixasMax));
      if (!Number.isFinite(n) || n < 0) {
        return 'Quantidade máxima de caixas inválida.';
      }
      caixasMax = n;
    }

    if (caixasMin !== null && caixasMax !== null && caixasMin > caixasMax) {
      return `No botão "${label}", o mínimo de caixas não pode ser maior que o máximo.`;
    }

    parsed.push({
      id,
      label,
      valor: Math.round(valor * 100) / 100,
      descricao,
      cor,
      caixasMin,
      caixasMax,
    });
  }

  return parsed;
}

configuracoesRouter.get('/', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const config = await getOrCreateConfiguracao(req.userId);
    res.json(config);
  } catch (err) {
    next(err);
  }
});

configuracoesRouter.put('/', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const userId = req.userId;
    const current = await getOrCreateConfiguracao(userId);

    const body = req.body ?? {};
    const nomeTurno =
      body.nomeTurno !== undefined
        ? String(body.nomeTurno).trim().slice(0, 50)
        : current.nomeTurno;
    const configuracaoInicialConcluida =
      body.configuracaoInicialConcluida !== undefined
        ? Boolean(body.configuracaoInicialConcluida)
        : true;
    const valorDiaria =
      body.valorDiaria !== undefined ? Number(body.valorDiaria) : current.valorDiaria;
    const presenteismoAtivo =
      body.presenteismoAtivo !== undefined
        ? Boolean(body.presenteismoAtivo)
        : current.presenteismoAtivo;
    const valorPresenteismo =
      body.valorPresenteismo !== undefined
        ? Number(body.valorPresenteismo)
        : current.valorPresenteismo;
    const metaDiasSemana =
      body.metaDiasSemana !== undefined
        ? Math.trunc(Number(body.metaDiasSemana))
        : current.metaDiasSemana;
    let diasFolgaSemana = current.diasFolgaSemana;
    if (body.diasFolgaSemana !== undefined) {
      if (!Array.isArray(body.diasFolgaSemana)) {
        res.status(400).json({ error: 'diasFolgaSemana deve ser uma lista de dias (1 a 7).' });
        return;
      }
      const normalized: number[] = Array.from(
        new Set<number>(
          (body.diasFolgaSemana as unknown[])
            .map((d) => Math.trunc(Number(d)))
            .filter((d) => Number.isFinite(d) && d >= 1 && d <= 7)
        )
      ).sort((a, b) => a - b);
      diasFolgaSemana = normalized;
    }
    const tipoFechamentoFolha: TipoFechamentoFolha =
      body.tipoFechamentoFolha !== undefined
        ? body.tipoFechamentoFolha
        : current.tipoFechamentoFolha;
    const diaFechamentoFolha =
      body.diaFechamentoFolha !== undefined
        ? Math.trunc(Number(body.diaFechamentoFolha))
        : current.diaFechamentoFolha;
    const diaSemanaFechamento =
      body.diaSemanaFechamento !== undefined
        ? Math.trunc(Number(body.diaSemanaFechamento))
        : current.diaSemanaFechamento;
    const horarioInicioExpediente =
      body.horarioInicioExpediente !== undefined
        ? String(body.horarioInicioExpediente).trim()
        : current.horarioInicioExpediente;
    const horarioFimExpediente =
      body.horarioFimExpediente !== undefined
        ? String(body.horarioFimExpediente).trim()
        : current.horarioFimExpediente;

    if (!Number.isFinite(valorDiaria) || valorDiaria < 0) {
      res.status(400).json({ error: 'Valor da diária inválido.' });
      return;
    }
    if (!Number.isFinite(valorPresenteismo) || valorPresenteismo < 0) {
      res.status(400).json({ error: 'Valor do presenteísmo inválido.' });
      return;
    }
    if (!Number.isFinite(metaDiasSemana) || metaDiasSemana < 1 || metaDiasSemana > 7) {
      res.status(400).json({ error: 'Meta de dias na semana deve ser entre 1 e 7.' });
      return;
    }
    if (
      tipoFechamentoFolha !== 'mensal' &&
      tipoFechamentoFolha !== 'semanal'
    ) {
      res.status(400).json({
        error: 'Tipo de fechamento da folha deve ser "mensal" ou "semanal".',
      });
      return;
    }
    if (
      !Number.isFinite(diaFechamentoFolha) ||
      diaFechamentoFolha < 1 ||
      diaFechamentoFolha > 31
    ) {
      res.status(400).json({ error: 'Dia de fechamento da folha deve ser entre 1 e 31.' });
      return;
    }
    if (
      !Number.isFinite(diaSemanaFechamento) ||
      diaSemanaFechamento < 1 ||
      diaSemanaFechamento > 7
    ) {
      res.status(400).json({
        error: 'Dia da semana para fechamento deve ser entre 1 (Segunda) e 7 (Domingo).',
      });
      return;
    }
    if (!isValidHHmm(horarioInicioExpediente) || !isValidHHmm(horarioFimExpediente)) {
      res.status(400).json({ error: 'Horário de início/fim do expediente inválido (use HH:mm).' });
      return;
    }
    if (horarioInicioExpediente === horarioFimExpediente) {
      res.status(400).json({ error: 'O horário de entrada e saída não podem ser iguais.' });
      return;
    }

    let botoesComissao = current.botoesComissao;
    if (body.botoesComissao !== undefined) {
      const validated = validateBotoesComissao(body.botoesComissao);
      if (typeof validated === 'string') {
        res.status(400).json({ error: validated });
        return;
      }
      botoesComissao = validated;
    }

    const updated = await ConfiguracaoModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          userId,
          key: 'default',
          nomeTurno,
          configuracaoInicialConcluida,
          valorDiaria,
          presenteismoAtivo,
          valorPresenteismo,
          metaDiasSemana,
          diasFolgaSemana,
          tipoFechamentoFolha,
          diaFechamentoFolha,
          diaSemanaFechamento,
          horarioInicioExpediente,
          horarioFimExpediente,
          botoesComissao,
        },
      },
      { upsert: true, new: true, lean: true }
    );

    if (!updated) {
      res.status(500).json({ error: 'Falha ao salvar configurações.' });
      return;
    }

    invalidateConfigCache(userId);
    const mapped = mapConfigDoc(updated);
    const dataLocal =
      typeof req.query.hoje === 'string' && isValidDateStr(req.query.hoje)
        ? req.query.hoje
        : getBrazilTodayStr();
    const horaLocal =
      typeof req.query.horaLocal === 'string' && isValidHHmm(req.query.horaLocal)
        ? req.query.horaLocal
        : getBrazilTimeHHmm();

    const turno = getOperationalShiftInfo(
      dataLocal,
      horaLocal,
      mapped.horarioInicioExpediente,
      mapped.horarioFimExpediente
    );

    // Opcionalmente atualiza diária dos dias já trabalhados no ciclo atual
    if (body.aplicarDiariaNoCicloAtual === true) {
      const cycle = getActivePayrollCycleBounds(turno.operationalDate, mapped);
      await ExpedienteModel.updateMany(
        {
          userId,
          status: 'trabalhado',
          data: { $gte: cycle.inicio, $lte: cycle.fim },
        },
        { $set: { diariaBase: mapped.valorDiaria } }
      );
    }

    await recalcularTodasSemanas(userId, mapped, turno.operationalDate);

    res.json(mapped);
  } catch (err) {
    next(err);
  }
});
