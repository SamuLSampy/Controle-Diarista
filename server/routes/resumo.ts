import { Router } from 'express';
import {
  MONTH_NAMES_PT,
  addDays,
  formatDateStr,
  formatShortDateBR,
  getActivePayrollCycleBounds,
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getCalendarMonthBounds,
  getClosingDatesInMonth,
  getDayOfWeekISO,
  getDaysInMonth,
  getOperationalShiftInfo,
  getOperationalWeekStart,
  isPayrollClosingDateByConfig,
  isValidDateStr,
  isValidHHmm,
  parseDateStr,
} from '../../shared/dates.js';
import {
  avaliarPresenteismoSemana,
  calcularResumoDia,
  calcularResumoPeriodo,
  calcularResumoSemana,
  filtrarExcecoesDoUsuario,
  getDatasTransferidasParaPeriodoFolha,
  getDatasTransferidasParaSemana,
  montarDiasExportacao,
} from '../../shared/finance.js';
import type {
  AuthMeResponse,
  BootstrapResponse,
  CalendarioDiaDTO,
  CalendarioMesResponse,
  ConfiguracaoDTO,
  ExportacaoFolhaResponse,
  ModoPeriodo,
  ResumoCompletoResponse,
  WeekPresenteismoDTO,
} from '../../shared/types.js';
import {
  getGoogleClientId,
  getReadUserIds,
  isUserAdmin,
  setSessionCookie,
} from '../auth.js';
import { ensureDatabaseConnected } from '../db.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { ExpedienteModel } from '../models/Expediente.js';
import {
  carregarDetalheDia,
  dedupeExpedientesForRead,
  getExcecoesAtivas,
  getOrCreateConfiguracao,
  mapCaminhaoDoc,
  mapExpedienteDoc,
} from '../services/financeiroService.js';

export const resumoRouter = Router();

// Endpoint único de inicialização: evita 2 chamadas separadas (/auth/me + /expedientes/atual) no cold start
resumoRouter.get('/bootstrap', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const userId = req.userId;
    const config = await getOrCreateConfiguracao(userId);

    const dataLocal =
      typeof req.query.dataLocal === 'string' && isValidDateStr(req.query.dataLocal)
        ? req.query.dataLocal
        : typeof req.query.hoje === 'string' && isValidDateStr(req.query.hoje)
          ? req.query.hoje
          : getBrazilTodayStr();
    const horaLocal =
      typeof req.query.horaLocal === 'string' && isValidHHmm(req.query.horaLocal)
        ? req.query.horaLocal
        : getBrazilTimeHHmm();

    const turno = getOperationalShiftInfo(
      dataLocal,
      horaLocal,
      config.horarioInicioExpediente,
      config.horarioFimExpediente
    );

    const clientId = getGoogleClientId();
    const readIds = getReadUserIds(userId);
    const readFilter = readIds.length > 1 ? { $in: readIds } : userId;
    const [expedienteAtual, hasLocalData, isAdmin] = await Promise.all([
      carregarDetalheDia(userId, turno.operationalDate, dataLocal, horaLocal),
      req.authUser
        ? Promise.resolve(false)
        : Promise.all([
            ExpedienteModel.countDocuments({ userId: readFilter }),
            CaminhaoModel.countDocuments({ userId: readFilter }),
          ]).then(([e, c]) => e > 0 || c > 0),
      req.authUser ? isUserAdmin(userId) : Promise.resolve(false),
    ]);

    const renewedSessionToken = req.authUser
      ? setSessionCookie(req, res, req.authUser)
      : undefined;

    const auth: AuthMeResponse = {
      authenticated: Boolean(req.authUser),
      googleEnabled: Boolean(clientId),
      googleClientId: clientId,
      user: req.authUser,
      hasLocalData,
      isAdmin,
      ...(renewedSessionToken ? { sessionToken: renewedSessionToken } : {}),
    };

    const payload: BootstrapResponse = {
      auth,
      expedienteAtual,
    };
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

function resolvePeriodoQuery(
  query: Record<string, unknown>,
  config: ConfiguracaoDTO
): {
  hojeData: string;
  modo: ModoPeriodo;
  inicio: string;
  fim: string;
  dataFechamento: string | null;
  label: string;
} {
  const rawHoje =
    typeof query.hoje === 'string' && isValidDateStr(query.hoje)
      ? query.hoje
      : getBrazilTodayStr();
  const horaLocal =
    typeof query.horaLocal === 'string' && isValidHHmm(query.horaLocal)
      ? query.horaLocal
      : getBrazilTimeHHmm();

  const hojeData =
    typeof query.hoje === 'string' &&
    isValidDateStr(query.hoje) &&
    query.turnoResolvido === '1'
      ? query.hoje
      : getOperationalShiftInfo(
          rawHoje,
          horaLocal,
          config.horarioInicioExpediente,
          config.horarioFimExpediente
        ).operationalDate;

  const modo: ModoPeriodo =
    query.modo === 'calendario' ? 'calendario' : 'folha';

  const refData =
    typeof query.referencia === 'string' && isValidDateStr(query.referencia)
      ? query.referencia
      : hojeData;

  let inicio: string;
  let fim: string;
  let dataFechamento: string | null = null;
  let label: string;

  if (modo === 'folha') {
    const cycle = getActivePayrollCycleBounds(refData, config);
    inicio = cycle.inicio;
    fim = cycle.fim;
    dataFechamento = cycle.dataFechamento;
    label =
      config.tipoFechamentoFolha === 'semanal'
        ? `Folha Semanal • ${formatShortDateBR(inicio)} a ${formatShortDateBR(fim)}`
        : `Ciclo ${formatShortDateBR(inicio)} a ${formatShortDateBR(fim)}`;
  } else {
    const { year, month } = parseDateStr(refData);
    const bounds = getCalendarMonthBounds(year, month);
    inicio = bounds.inicio;
    fim = bounds.fim;
    const closingDates = getClosingDatesInMonth(year, month, config);
    dataFechamento = closingDates[0] ?? null;
    label = `${MONTH_NAMES_PT[month - 1]} ${year}`;
  }

  return { hojeData, modo, inicio, fim, dataFechamento, label };
}

resumoRouter.get('/resumo', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const userId = req.userId;
    const [config, excecoesAtivas] = await Promise.all([
      getOrCreateConfiguracao(userId),
      getExcecoesAtivas(),
    ]);
    const excecoesUser = filtrarExcecoesDoUsuario(excecoesAtivas, config);

    const { hojeData, modo, inicio, fim, dataFechamento, label } =
      resolvePeriodoQuery(req.query as Record<string, unknown>, config);

    const currentWeekStart = getOperationalWeekStart(hojeData, config);
    const currentWeekEnd = addDays(currentWeekStart, 6);

    const periodoWeekStart = getOperationalWeekStart(inicio, config);
    const periodoWeekEnd = addDays(getOperationalWeekStart(fim, config), 6);

    const incomingWeekDates = getDatasTransferidasParaSemana(
      currentWeekStart,
      config,
      excecoesUser
    ).map((e) => e.data);
    const incomingPeriodDates =
      modo === 'folha'
        ? getDatasTransferidasParaPeriodoFolha(
            inicio,
            fim,
            config,
            excecoesUser
          ).map((e) => e.data)
        : [];
    const extraDates = Array.from(
      new Set([...incomingWeekDates, ...incomingPeriodDates])
    );

    const minExpBase =
      periodoWeekStart < currentWeekStart ? periodoWeekStart : currentWeekStart;
    const minExpDate = extraDates.reduce(
      (min, d) => (d < min ? d : min),
      minExpBase
    );
    const maxExpDate =
      periodoWeekEnd > currentWeekEnd ? periodoWeekEnd : currentWeekEnd;

    const minCamBase = inicio < currentWeekStart ? inicio : currentWeekStart;
    const minCamDate = extraDates.reduce(
      (min, d) => (d < min ? d : min),
      minCamBase
    );
    const maxCamDate = fim > currentWeekEnd ? fim : currentWeekEnd;

    const readIds = getReadUserIds(userId);
    const userFilter = readIds.length > 1 ? { $in: readIds } : userId;

    const [expDocsRaw, camDocs] = await Promise.all([
      ExpedienteModel.find({
        userId: userFilter,
        data: { $gte: minExpDate, $lte: maxExpDate },
      })
        .select('userId data semanaInicio status diariaBase statusPresenteismoSemana valorPresenteismoAplicado observacoes')
        .lean(),
      CaminhaoModel.find({
        userId: userFilter,
        data: { $gte: minCamDate, $lte: maxCamDate },
      })
        .select('expedienteId data horario registradoEm quantidadeCaixas valorComissao identificacao botaoLabel botaoCor')
        .lean(),
    ]);

    const expDocs = dedupeExpedientesForRead(expDocsRaw, userId);
    const allExps = expDocs.map(mapExpedienteDoc);
    const allCams = camDocs.map(mapCaminhaoDoc);

    const incomingWeekSet = new Set(incomingWeekDates);
    const expsSemanaAtual = allExps.filter(
      (e) =>
        (e.data >= currentWeekStart && e.data <= currentWeekEnd) ||
        incomingWeekSet.has(e.data)
    );
    const camsSemanaAtual = allCams.filter(
      (c) =>
        (c.data >= currentWeekStart && c.data <= currentWeekEnd) ||
        incomingWeekSet.has(c.data)
    );

    const semanaAtual = calcularResumoSemana(
      currentWeekStart,
      expsSemanaAtual,
      camsSemanaAtual,
      config,
      hojeData,
      excecoesUser
    );

    const expHoje = expsSemanaAtual.find((e) => e.data === hojeData) ?? null;
    const camsHoje = camsSemanaAtual.filter((c) => c.data === hojeData);
    const hoje = calcularResumoDia(
      hojeData,
      expHoje,
      camsHoje,
      semanaAtual.presenteismo,
      config
    );
    const semOpHoje = excecoesUser.find(
      (e) => e.data === hojeData && e.tipo === 'sem_operacao'
    );
    const adiarHoje = excecoesUser.find(
      (e) => e.data === hojeData && e.tipo === 'adiar_pagamento'
    );
    if (!expHoje && semOpHoje) {
      hoje.status = 'folga';
      hoje.origemExcecao = true;
      hoje.excecaoTipo = 'sem_operacao';
      hoje.excecaoCor = semOpHoje.cor;
      hoje.excecaoMotivo = semOpHoje.motivo;
    }
    if (adiarHoje) {
      hoje.adiadoParaProximaFolha = true;
      hoje.excecaoTipo = 'adiar_pagamento';
      hoje.excecaoCor = adiarHoje.cor;
      hoje.excecaoMotivo = adiarHoje.motivo;
    }

    const incomingPeriodSet = new Set(incomingPeriodDates);
    const camsNoPeriodo = allCams.filter(
      (c) => (c.data >= inicio && c.data <= fim) || incomingPeriodSet.has(c.data)
    );
    const expsNoPeriodo = allExps.filter(
      (e) =>
        (e.data >= periodoWeekStart && e.data <= periodoWeekEnd) ||
        incomingPeriodSet.has(e.data)
    );
    const periodo = calcularResumoPeriodo(
      { modo, inicio, fim, dataFechamento, label },
      expsNoPeriodo,
      camsNoPeriodo,
      config,
      hojeData,
      excecoesUser
    );

    const payload: ResumoCompletoResponse = {
      hojeData,
      config,
      hoje,
      semanaAtual,
      periodo,
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

resumoRouter.get('/calendario', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const userId = req.userId;
    const [config, excecoesAtivas] = await Promise.all([
      getOrCreateConfiguracao(userId),
      getExcecoesAtivas(),
    ]);
    const excecoesUser = filtrarExcecoesDoUsuario(excecoesAtivas, config);
    const semOpByDate = new Map(
      excecoesUser.filter((e) => e.tipo === 'sem_operacao').map((e) => [e.data, e])
    );
    const adiarByDate = new Map(
      excecoesUser.filter((e) => e.tipo === 'adiar_pagamento').map((e) => [e.data, e])
    );

    const rawHoje =
      typeof req.query.hoje === 'string' && isValidDateStr(req.query.hoje)
        ? req.query.hoje
        : getBrazilTodayStr();
    const horaLocal =
      typeof req.query.horaLocal === 'string' && isValidHHmm(req.query.horaLocal)
        ? req.query.horaLocal
        : getBrazilTimeHHmm();

    const hojeData =
      req.query.turnoResolvido === '1'
        ? rawHoje
        : getOperationalShiftInfo(
            rawHoje,
            horaLocal,
            config.horarioInicioExpediente,
            config.horarioFimExpediente
          ).operationalDate;

    const todayParsed = parseDateStr(hojeData);
    const anoRaw = req.query.ano ? Number(req.query.ano) : todayParsed.year;
    const mesRaw = req.query.mes ? Number(req.query.mes) : todayParsed.month;

    const ano =
      Number.isFinite(anoRaw) && anoRaw >= 2000 && anoRaw <= 2100
        ? Math.trunc(anoRaw)
        : todayParsed.year;
    const mes =
      Number.isFinite(mesRaw) && mesRaw >= 1 && mesRaw <= 12
        ? Math.trunc(mesRaw)
        : todayParsed.month;

    const { inicio, fim } = getCalendarMonthBounds(ano, mes);
    const weekStartMin = getOperationalWeekStart(inicio, config);
    const weekEndMax = addDays(getOperationalWeekStart(fim, config), 6);
    const queryMin = addDays(weekStartMin, -7);

    const readIds = getReadUserIds(userId);
    const userFilter = readIds.length > 1 ? { $in: readIds } : userId;

    const [expDocsRaw, camDocs] = await Promise.all([
      ExpedienteModel.find({
        userId: userFilter,
        data: { $gte: queryMin, $lte: weekEndMax },
      })
        .select('userId data semanaInicio status diariaBase statusPresenteismoSemana valorPresenteismoAplicado observacoes')
        .lean(),
      CaminhaoModel.find({
        userId: userFilter,
        data: { $gte: inicio, $lte: fim },
      })
        .select('data valorComissao')
        .lean(),
    ]);

    const expDocs = dedupeExpedientesForRead(expDocsRaw, userId);
    const exps = expDocs.map(mapExpedienteDoc);

    const expByDate = new Map(exps.map((e) => [e.data, e]));
    const expsByWeek = new Map<string, typeof exps>();
    for (const e of exps) {
      const wk = getOperationalWeekStart(e.data, config);
      const arr = expsByWeek.get(wk);
      if (arr) arr.push(e);
      else expsByWeek.set(wk, [e]);
    }

    const weekEvalCache = new Map<string, WeekPresenteismoDTO>();
    const getWeekEval = (wk: string): WeekPresenteismoDTO => {
      let cached = weekEvalCache.get(wk);
      if (!cached) {
        const list = [...(expsByWeek.get(wk) ?? [])];
        const seen = new Set(list.map((e) => e.data));
        for (const ex of getDatasTransferidasParaSemana(wk, config, excecoesUser)) {
          const inc = expByDate.get(ex.data);
          if (inc && !seen.has(inc.data)) {
            list.push(inc);
            seen.add(inc.data);
          }
        }
        cached = avaliarPresenteismoSemana(wk, list, config, hojeData, excecoesUser);
        weekEvalCache.set(wk, cached);
      }
      return cached;
    };

    const camStatsByDate = new Map<string, { total: number; count: number }>();
    for (const c of camDocs) {
      const prev = camStatsByDate.get(c.data) ?? { total: 0, count: 0 };
      prev.total += Number(c.valorComissao) || 0;
      prev.count += 1;
      camStatsByDate.set(c.data, prev);
    }

    const folgasFixas = new Set(
      (config.diasFolgaSemana ?? [7]).filter((d) => d >= 1 && d <= 7)
    );
    const datasFechamentoNoMes = getClosingDatesInMonth(ano, mes, config);
    const dataFechamentoNoMes = datasFechamentoNoMes[0] ?? '';
    const totalDays = getDaysInMonth(ano, mes);
    const dias: CalendarioDiaDTO[] = [];

    for (let day = 1; day <= totalDays; day += 1) {
      const data = formatDateStr(ano, mes, day);
      const exp = expByDate.get(data) ?? null;
      const semOpEx = semOpByDate.get(data);
      const adiarEx = adiarByDate.get(data);
      const weekEval = getWeekEval(getOperationalWeekStart(data, config));
      const camStat = camStatsByDate.get(data) ?? { total: 0, count: 0 };

      const statusEfetivo = exp?.status ?? (semOpEx ? 'folga' : null);
      const origemExcecao = !exp && Boolean(semOpEx);
      const diariaBase =
        statusEfetivo === 'trabalhado' ? Number(exp?.diariaBase ?? 0) : 0;
      const presenteismoDia =
        statusEfetivo === 'trabalhado' ? weekEval.valorPorDia : 0;

      const corDestaque = adiarEx
        ? adiarEx.cor
        : origemExcecao && semOpEx
          ? semOpEx.cor
          : null;
      const excecaoTipo = adiarEx
        ? 'adiar_pagamento'
        : origemExcecao
          ? 'sem_operacao'
          : null;
      const excecaoMotivo = adiarEx
        ? adiarEx.motivo
        : origemExcecao && semOpEx
          ? semOpEx.motivo
          : undefined;

      dias.push({
        data,
        diaNumero: day,
        status: statusEfetivo,
        diariaBase,
        presenteismoDia,
        statusPresenteismoSemana: weekEval.status,
        totalComissoes: camStat.total,
        quantidadeCaminhoes: camStat.count,
        totalDia: diariaBase + presenteismoDia + camStat.total,
        ehHoje: data === hojeData,
        ehFechamentoFolha: isPayrollClosingDateByConfig(data, config),
        ehFolgaFixa: folgasFixas.has(getDayOfWeekISO(data)),
        ...(corDestaque ? { corDestaque } : {}),
        ...(excecaoTipo ? { excecaoTipo } : {}),
        ...(excecaoMotivo ? { excecaoMotivo } : {}),
        ...(origemExcecao ? { origemExcecao: true } : {}),
      });
    }

    const response: CalendarioMesResponse = {
      ano,
      mes,
      tipoFechamentoFolha: config.tipoFechamentoFolha,
      diaFechamentoFolha: config.diaFechamentoFolha,
      diaSemanaFechamento: config.diaSemanaFechamento,
      dataFechamentoNoMes,
      datasFechamentoNoMes,
      dias,
    };

    res.json(response);
  } catch (err) {
    next(err);
  }
});

resumoRouter.get('/exportacao', async (req, res, next) => {
  try {
    await ensureDatabaseConnected();
    const userId = req.userId;
    const [config, excecoesAtivas] = await Promise.all([
      getOrCreateConfiguracao(userId),
      getExcecoesAtivas(),
    ]);
    const excecoesUser = filtrarExcecoesDoUsuario(excecoesAtivas, config);

    const { hojeData, modo, inicio, fim, dataFechamento, label } =
      resolvePeriodoQuery(req.query as Record<string, unknown>, config);

    const periodoWeekStart = getOperationalWeekStart(inicio, config);
    const periodoWeekEnd = addDays(getOperationalWeekStart(fim, config), 6);
    const incomingDates =
      modo === 'folha'
        ? getDatasTransferidasParaPeriodoFolha(
            inicio,
            fim,
            config,
            excecoesUser
          ).map((e) => e.data)
        : [];
    const incomingSet = new Set(incomingDates);
    const adiarSet = new Set(
      excecoesUser
        .filter((e) => e.tipo === 'adiar_pagamento')
        .map((e) => e.data)
    );

    const minExpDate = incomingDates.reduce(
      (min, d) => (d < min ? d : min),
      periodoWeekStart
    );
    const minCamDate = incomingDates.reduce(
      (min, d) => (d < min ? d : min),
      inicio
    );

    const readIds = getReadUserIds(userId);
    const userFilter = readIds.length > 1 ? { $in: readIds } : userId;

    const [expDocsRaw, camDocs] = await Promise.all([
      ExpedienteModel.find({
        userId: userFilter,
        data: { $gte: minExpDate, $lte: periodoWeekEnd },
      })
        .select('userId data semanaInicio status diariaBase statusPresenteismoSemana valorPresenteismoAplicado observacoes')
        .lean(),
      CaminhaoModel.find({
        userId: userFilter,
        data: { $gte: minCamDate, $lte: fim },
      })
        .select('expedienteId data horario registradoEm quantidadeCaixas valorComissao identificacao botaoLabel botaoCor')
        .sort({ data: 1, registradoEm: 1 })
        .lean(),
    ]);

    const expDocs = dedupeExpedientesForRead(expDocsRaw, userId);
    const exps = expDocs.map(mapExpedienteDoc);
    const allCaminhoes = camDocs.map(mapCaminhaoDoc);
    const caminhoes = allCaminhoes.filter((c) => {
      if (modo === 'folha' && incomingSet.has(c.data)) return true;
      if (c.data < inicio || c.data > fim) return false;
      if (modo === 'folha' && adiarSet.has(c.data)) return false;
      return true;
    });

    const periodo = calcularResumoPeriodo(
      { modo, inicio, fim, dataFechamento, label },
      exps,
      caminhoes,
      config,
      hojeData,
      excecoesUser
    );

    const dias = montarDiasExportacao(
      inicio,
      fim,
      exps,
      caminhoes,
      config,
      hojeData,
      excecoesUser,
      modo
    );

    const payload: ExportacaoFolhaResponse = {
      geradoEm: new Date().toISOString(),
      hojeData,
      usuario: req.authUser
        ? { nome: req.authUser.nome, email: req.authUser.email }
        : null,
      config,
      periodo,
      dias,
      caminhoes,
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});
