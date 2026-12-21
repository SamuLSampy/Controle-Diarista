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
import { getGoogleClientId, getReadUserIds, setSessionCookie } from '../auth.js';
import { ensureDatabaseConnected } from '../db.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { ExpedienteModel } from '../models/Expediente.js';
import {
  carregarDetalheDia,
  dedupeExpedientesForRead,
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
    const [expedienteAtual, hasLocalData] = await Promise.all([
      carregarDetalheDia(userId, turno.operationalDate, dataLocal, horaLocal),
      req.authUser
        ? Promise.resolve(false)
        : Promise.all([
            ExpedienteModel.countDocuments({ userId: readFilter }),
            CaminhaoModel.countDocuments({ userId: readFilter }),
          ]).then(([e, c]) => e > 0 || c > 0),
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
    const config = await getOrCreateConfiguracao(userId);

    const { hojeData, modo, inicio, fim, dataFechamento, label } =
      resolvePeriodoQuery(req.query as Record<string, unknown>, config);

    const currentWeekStart = getOperationalWeekStart(hojeData, config);
    const currentWeekEnd = addDays(currentWeekStart, 6);

    const periodoWeekStart = getOperationalWeekStart(inicio, config);
    const periodoWeekEnd = addDays(getOperationalWeekStart(fim, config), 6);

    const minExpDate =
      periodoWeekStart < currentWeekStart ? periodoWeekStart : currentWeekStart;
    const maxExpDate =
      periodoWeekEnd > currentWeekEnd ? periodoWeekEnd : currentWeekEnd;

    const minCamDate = inicio < currentWeekStart ? inicio : currentWeekStart;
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

    const expsSemanaAtual = allExps.filter(
      (e) => e.data >= currentWeekStart && e.data <= currentWeekEnd
    );
    const camsSemanaAtual = allCams.filter(
      (c) => c.data >= currentWeekStart && c.data <= currentWeekEnd
    );

    const semanaAtual = calcularResumoSemana(
      currentWeekStart,
      expsSemanaAtual,
      camsSemanaAtual,
      config,
      hojeData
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

    const camsNoPeriodo = allCams.filter((c) => c.data >= inicio && c.data <= fim);
    const periodo = calcularResumoPeriodo(
      { modo, inicio, fim, dataFechamento, label },
      allExps.filter(
        (e) => e.data >= periodoWeekStart && e.data <= periodoWeekEnd
      ),
      camsNoPeriodo,
      config,
      hojeData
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
    const config = await getOrCreateConfiguracao(userId);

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

    const readIds = getReadUserIds(userId);
    const userFilter = readIds.length > 1 ? { $in: readIds } : userId;

    const [expDocsRaw, camDocs] = await Promise.all([
      ExpedienteModel.find({
        userId: userFilter,
        data: { $gte: weekStartMin, $lte: weekEndMax },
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
        cached = avaliarPresenteismoSemana(
          wk,
          expsByWeek.get(wk) ?? [],
          config,
          hojeData
        );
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
      const weekEval = getWeekEval(getOperationalWeekStart(data, config));
      const camStat = camStatsByDate.get(data) ?? { total: 0, count: 0 };

      const diariaBase = exp?.status === 'trabalhado' ? Number(exp.diariaBase) : 0;
      const presenteismoDia =
        exp?.status === 'trabalhado' ? weekEval.valorPorDia : 0;

      dias.push({
        data,
        diaNumero: day,
        status: exp?.status ?? null,
        diariaBase,
        presenteismoDia,
        statusPresenteismoSemana: weekEval.status,
        totalComissoes: camStat.total,
        quantidadeCaminhoes: camStat.count,
        totalDia: diariaBase + presenteismoDia + camStat.total,
        ehHoje: data === hojeData,
        ehFechamentoFolha: isPayrollClosingDateByConfig(data, config),
        ehFolgaFixa: folgasFixas.has(getDayOfWeekISO(data)),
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
    const config = await getOrCreateConfiguracao(userId);

    const { hojeData, modo, inicio, fim, dataFechamento, label } =
      resolvePeriodoQuery(req.query as Record<string, unknown>, config);

    const periodoWeekStart = getOperationalWeekStart(inicio, config);
    const periodoWeekEnd = addDays(getOperationalWeekStart(fim, config), 6);

    const readIds = getReadUserIds(userId);
    const userFilter = readIds.length > 1 ? { $in: readIds } : userId;

    const [expDocsRaw, camDocs] = await Promise.all([
      ExpedienteModel.find({
        userId: userFilter,
        data: { $gte: periodoWeekStart, $lte: periodoWeekEnd },
      })
        .select('userId data semanaInicio status diariaBase statusPresenteismoSemana valorPresenteismoAplicado observacoes')
        .lean(),
      CaminhaoModel.find({
        userId: userFilter,
        data: { $gte: inicio, $lte: fim },
      })
        .select('expedienteId data horario registradoEm quantidadeCaixas valorComissao identificacao botaoLabel botaoCor')
        .sort({ data: 1, registradoEm: 1 })
        .lean(),
    ]);

    const expDocs = dedupeExpedientesForRead(expDocsRaw, userId);
    const exps = expDocs.map(mapExpedienteDoc);
    const caminhoes = camDocs.map(mapCaminhaoDoc);

    const periodo = calcularResumoPeriodo(
      { modo, inicio, fim, dataFechamento, label },
      exps,
      caminhoes,
      config,
      hojeData
    );

    const dias = montarDiasExportacao(
      inicio,
      fim,
      exps,
      caminhoes,
      config,
      hojeData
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
