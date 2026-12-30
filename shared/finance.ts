import {
  addDays,
  formatShortDateBR,
  getDayOfWeekISO,
  getFullWeekDates,
  getOperationalWeekStart,
  getShortWeekdayLabelForDate,
  isPayrollClosingDateByConfig,
  parseHHmmToMinutes,
  shiftActivePayrollCycle,
} from './dates.js';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  ConfiguracaoDTO,
  DetalheComissaoValorDTO,
  DiaSemanaInfo,
  ExcecaoCalendarioDTO,
  ExpedienteDTO,
  ExportacaoDiaDTO,
  ModoPeriodo,
  ResumoDiaDTO,
  ResumoPeriodoDTO,
  ResumoSemanaDTO,
  StatusExpediente,
  TurnoExtraDTO,
  WeekPresenteismoDTO,
} from './types.js';

export const DEFAULT_BOTOES_COMISSAO: BotaoComissaoDTO[] = [
  {
    id: 'padrao-5',
    label: 'Carga Pequena',
    valor: 5,
    descricao: '< 800 caixas',
    cor: 'sky',
    caixasMin: 0,
    caixasMax: 799,
  },
  {
    id: 'padrao-10',
    label: 'Carga Grande',
    valor: 10,
    descricao: '≥ 800 caixas',
    cor: 'amber',
    caixasMin: 800,
    caixasMax: null,
  },
];

export const DEFAULT_CONFIG: ConfiguracaoDTO = {
  nomeTurno: '',
  configuracaoInicialConcluida: false,
  valorDiaria: 120,
  presenteismoAtivo: true,
  valorPresenteismo: 10,
  metaDiasSemana: 6,
  diasFolgaSemana: [7], // Domingo por padrão
  tipoFechamentoFolha: 'mensal',
  diaFechamentoFolha: 20,
  diaSemanaFechamento: 6,
  horarioInicioExpediente: '22:00',
  horarioFimExpediente: '06:00',
  botoesComissao: DEFAULT_BOTOES_COMISSAO,
};

/**
 * Determina o valor da comissão a partir da quantidade de caixas,
 * usando as faixas configuradas nos botões personalizados (ou fallback <800 -> 5, >=800 -> 10).
 */
export function calcularComissaoPorCaixas(
  quantidadeCaixas: number,
  botoes: BotaoComissaoDTO[] = DEFAULT_BOTOES_COMISSAO
): { valor: number; botao: BotaoComissaoDTO | null } {
  const q = Math.max(0, Math.trunc(quantidadeCaixas));
  const comFaixa = botoes.filter(
    (b) => b.caixasMin !== null || b.caixasMax !== null
  );

  const matches = comFaixa.filter((b) => {
    const okMin = b.caixasMin === null || q >= b.caixasMin;
    const okMax = b.caixasMax === null || q <= b.caixasMax;
    return okMin && okMax;
  });

  if (matches.length > 0) {
    matches.sort((a, b) => (b.caixasMin ?? -1) - (a.caixasMin ?? -1));
    return { valor: matches[0].valor, botao: matches[0] };
  }

  const fallbackValor = q < 800 ? 5 : 10;
  const matchedByValue =
    botoes.find((b) => Number(b.valor) === fallbackValor) ?? null;
  return { valor: fallbackValor, botao: matchedByValue };
}

export function agruparComissoesPorValor(
  caminhoes: Pick<CaminhaoDTO, 'valorComissao'>[]
): DetalheComissaoValorDTO[] {
  const map = new Map<number, { quantidade: number; total: number }>();

  for (const c of caminhoes) {
    const val = Number(c.valorComissao);
    if (!Number.isFinite(val) || val <= 0) continue;
    const cur = map.get(val) ?? { quantidade: 0, total: 0 };
    cur.quantidade += 1;
    cur.total += val;
    map.set(val, cur);
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([valor, stats]) => ({
      valor,
      quantidade: stats.quantidade,
      total: stats.total,
    }));
}

export function excecaoAplicaAoUsuario(
  ex: ExcecaoCalendarioDTO,
  config: Pick<ConfiguracaoDTO, 'horarioInicioExpediente' | 'horarioFimExpediente'>
): boolean {
  if (!ex.ativo) return false;
  if (ex.escopoTipo === 'todos') return true;
  return (
    ex.horarioInicio === config.horarioInicioExpediente &&
    ex.horarioFim === config.horarioFimExpediente
  );
}

export function filtrarExcecoesDoUsuario(
  excecoes: ExcecaoCalendarioDTO[] = [],
  config: Pick<ConfiguracaoDTO, 'horarioInicioExpediente' | 'horarioFimExpediente'>
): ExcecaoCalendarioDTO[] {
  if (!excecoes || excecoes.length === 0) return [];
  return excecoes.filter((ex) => excecaoAplicaAoUsuario(ex, config));
}

export function getDatasTransferidasParaSemana(
  weekStart: string,
  config: Pick<
    ConfiguracaoDTO,
    | 'tipoFechamentoFolha'
    | 'diaSemanaFechamento'
    | 'horarioInicioExpediente'
    | 'horarioFimExpediente'
  >,
  excecoes: ExcecaoCalendarioDTO[] = []
): ExcecaoCalendarioDTO[] {
  const aplicaveis = filtrarExcecoesDoUsuario(excecoes, config);
  const byDate = new Map<string, ExcecaoCalendarioDTO>();
  for (const ex of aplicaveis) {
    if (ex.tipo !== 'adiar_pagamento') continue;
    const targetWeekStart = addDays(getOperationalWeekStart(ex.data, config), 7);
    if (targetWeekStart === weekStart) {
      byDate.set(ex.data, ex);
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.data.localeCompare(b.data));
}

export function getDatasTransferidasParaPeriodoFolha(
  inicio: string,
  fim: string,
  config: Pick<
    ConfiguracaoDTO,
    | 'tipoFechamentoFolha'
    | 'diaFechamentoFolha'
    | 'diaSemanaFechamento'
    | 'horarioInicioExpediente'
    | 'horarioFimExpediente'
  >,
  excecoes: ExcecaoCalendarioDTO[] = []
): ExcecaoCalendarioDTO[] {
  const aplicaveis = filtrarExcecoesDoUsuario(excecoes, config);
  const byDate = new Map<string, ExcecaoCalendarioDTO>();
  for (const ex of aplicaveis) {
    if (ex.tipo !== 'adiar_pagamento') continue;
    const nextCycle = shiftActivePayrollCycle(ex.data, config, 1);
    if (nextCycle.inicio === inicio && nextCycle.fim === fim) {
      byDate.set(ex.data, ex);
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * Avalia a regra de presenteísmo semanal ao longo da janela de 7 dias iniciada em `weekStart`
 * (ex.: Seg–Dom no modo mensal, ou Qui–Qua quando o fechamento semanal é Quarta-feira),
 * respeitando os dias de folga semanal configurados (`diasFolgaSemana`) e exceções globais/do turno.
 */
export function avaliarPresenteismoSemana(
  weekStart: string,
  expedientesDaSemana: Pick<ExpedienteDTO, 'data' | 'status'>[],
  config: Pick<
    ConfiguracaoDTO,
    | 'presenteismoAtivo'
    | 'valorPresenteismo'
    | 'metaDiasSemana'
    | 'diasFolgaSemana'
    | 'tipoFechamentoFolha'
    | 'diaSemanaFechamento'
    | 'horarioInicioExpediente'
    | 'horarioFimExpediente'
  >,
  todayStr: string,
  excecoes: ExcecaoCalendarioDTO[] = [],
  extras: TurnoExtraDTO[] = []
): WeekPresenteismoDTO {
  const allDates = getFullWeekDates(weekStart); // [D+0 .. D+6]
  const weekEnd = allDates[6];

  const folgasFixas = new Set(
    (config.diasFolgaSemana ?? [7]).filter((d) => d >= 1 && d <= 7)
  );

  const aplicaveis = filtrarExcecoesDoUsuario(excecoes, config);
  const semOpByDate = new Map<string, ExcecaoCalendarioDTO>();
  const adiarByDate = new Map<string, ExcecaoCalendarioDTO>();
  for (const ex of aplicaveis) {
    if (ex.tipo === 'sem_operacao') semOpByDate.set(ex.data, ex);
    else if (ex.tipo === 'adiar_pagamento') adiarByDate.set(ex.data, ex);
  }

  const incomingDeferred = getDatasTransferidasParaSemana(
    weekStart,
    config,
    aplicaveis
  );
  const outgoingDeferredDates = allDates.filter((d) => adiarByDate.has(d));
  const outgoingDeferredSet = new Set(outgoingDeferredDates);

  const extraCountByDate = new Map<string, number>();
  for (const ex of extras) {
    extraCountByDate.set(ex.data, (extraCountByDate.get(ex.data) ?? 0) + 1);
  }

  // Último dia útil da janela efetiva para definir se a semana já fechou
  let ultimoDiaUtil = weekEnd;
  for (let i = allDates.length - 1; i >= 0; i -= 1) {
    const d = allDates[i];
    if (!folgasFixas.has(getDayOfWeekISO(d)) && !outgoingDeferredSet.has(d)) {
      ultimoDiaUtil = d;
      break;
    }
  }
  const semanaFechada = todayStr > ultimoDiaUtil;

  const byDate = new Map<string, StatusExpediente>();
  for (const exp of expedientesDaSemana) {
    byDate.set(exp.data, exp.status);
  }

  let diasFalta = 0;
  let diasTrabalhados = 0;
  let diasDesativados = 0;
  let incomingWorkDays = 0;
  let outgoingWorkDays = 0;
  let quantidadeExtrasPagos = 0;

  const dias: DiaSemanaInfo[] = [];

  // 1. Dias transferidos da folha anterior (aparecem ANTES do início da semana, ex.: QUA 23 antes de QUI 24)
  for (const ex of incomingDeferred) {
    const d = ex.data;
    const manualSt = byDate.get(d) ?? null;
    const semOpEx = semOpByDate.get(d);
    const ehFolgaFixa = folgasFixas.has(getDayOfWeekISO(d));
    const st: StatusExpediente | null =
      manualSt !== null ? manualSt : semOpEx ? 'folga' : null;
    const origemExcecao = manualSt === null && Boolean(semOpEx);
    const qExtras = extraCountByDate.get(d) ?? 0;
    quantidadeExtrasPagos += qExtras;

    if (!ehFolgaFixa) incomingWorkDays += 1;
    if (st === 'falta') diasFalta += 1;
    else if (st === 'trabalhado') diasTrabalhados += 1;
    else if (st === 'folga' && !ehFolgaFixa) diasDesativados += 1;

    dias.push({
      data: d,
      diaSemanaLabel: getShortWeekdayLabelForDate(d),
      status: st,
      ehFolgaFixa,
      transferidoDaFolhaAnterior: true,
      corDestaque: ex.cor,
      origemExcecao,
      excecaoMotivo: ex.motivo || semOpEx?.motivo || '',
      ...(qExtras > 0 ? { quantidadeExtras: qExtras } : {}),
    });
  }

  // 2. Dias regulares da semana
  for (const d of allDates) {
    const ehFolgaFixa = folgasFixas.has(getDayOfWeekISO(d));
    const manualSt = byDate.get(d) ?? null;
    const semOpEx = semOpByDate.get(d);
    const adiarEx = adiarByDate.get(d);

    if (outgoingDeferredSet.has(d) && adiarEx) {
      if (!ehFolgaFixa) outgoingWorkDays += 1;
      dias.push({
        data: d,
        diaSemanaLabel: getShortWeekdayLabelForDate(d),
        status: manualSt,
        ehFolgaFixa,
        adiadoParaProximaFolha: true,
        corDestaque: adiarEx.cor,
        origemExcecao: false,
        excecaoMotivo: adiarEx.motivo || '',
      });
      continue;
    }

    const st: StatusExpediente | null =
      manualSt !== null ? manualSt : semOpEx ? 'folga' : null;
    const origemExcecao = manualSt === null && Boolean(semOpEx);
    const qExtras = extraCountByDate.get(d) ?? 0;
    quantidadeExtrasPagos += qExtras;

    if (st === 'falta') diasFalta += 1;
    else if (st === 'trabalhado') diasTrabalhados += 1;
    else if (st === 'folga' && !ehFolgaFixa) diasDesativados += 1;

    dias.push({
      data: d,
      diaSemanaLabel: getShortWeekdayLabelForDate(d),
      status: st,
      ehFolgaFixa,
      ...(origemExcecao && semOpEx
        ? {
            corDestaque: semOpEx.cor,
            origemExcecao: true,
            excecaoMotivo: semOpEx.motivo || '',
          }
        : {}),
      ...(qExtras > 0 ? { quantidadeExtras: qExtras } : {}),
    });
  }

  const diasUteisFixos = Math.max(0, 7 - folgasFixas.size);
  const metaBase =
    diasUteisFixos === 0
      ? 0
      : Math.min(
          diasUteisFixos,
          Math.max(1, Math.min(7, Math.trunc(config.metaDiasSemana || diasUteisFixos)))
        );
  const metaEfetiva = Math.max(
    0,
    metaBase - outgoingWorkDays + incomingWorkDays - diasDesativados
  );

  const extraTransferencia: Partial<WeekPresenteismoDTO> = {};
  if (incomingDeferred.length > 0) {
    extraTransferencia.datasTransferidasEntrada = incomingDeferred.map((e) => e.data);
  }
  if (outgoingDeferredDates.length > 0) {
    extraTransferencia.datasAdiadasSaida = outgoingDeferredDates;
  }
  if (quantidadeExtrasPagos > 0) {
    extraTransferencia.quantidadeExtras = quantidadeExtrasPagos;
  }

  const extraSuffix =
    quantidadeExtrasPagos > 0
      ? ` • ${quantidadeExtrasPagos} ${quantidadeExtrasPagos === 1 ? 'extra' : 'extras'}`
      : '';

  if (config.presenteismoAtivo === false) {
    return {
      semanaInicio: weekStart,
      semanaFimOperacional: weekEnd,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias: metaBase,
      metaEfetiva,
      semanaFechada,
      status: 'desativado',
      motivo: 'regra_desativada',
      valorPorDia: 0,
      valorTotal: 0,
      confirmado: false,
      mensagem: 'Presenteísmo desativado nas configurações',
      dias,
      ...extraTransferencia,
    };
  }

  if (diasFalta > 0) {
    return {
      semanaInicio: weekStart,
      semanaFimOperacional: weekEnd,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias: metaBase,
      metaEfetiva,
      semanaFechada,
      status: 'perdido',
      motivo: 'falta_na_semana',
      valorPorDia: 0,
      valorTotal: 0,
      confirmado: false,
      mensagem: 'Perdido por falta nesta semana (zerado em todos os dias)',
      dias,
      ...extraTransferencia,
    };
  }

  if (metaEfetiva === 0) {
    if (quantidadeExtrasPagos > 0) {
      const valorPorDia = Number(config.valorPresenteismo) || 0;
      return {
        semanaInicio: weekStart,
        semanaFimOperacional: weekEnd,
        diasTrabalhados,
        diasFalta,
        diasDesativados,
        metaDias: metaBase,
        metaEfetiva,
        semanaFechada,
        status: 'ativo',
        motivo: 'meta_atingida',
        valorPorDia,
        valorTotal: quantidadeExtrasPagos * valorPorDia,
        confirmado: true,
        mensagem: `Presenteísmo ativo${extraSuffix}`,
        dias,
        ...extraTransferencia,
      };
    }
    return {
      semanaInicio: weekStart,
      semanaFimOperacional: weekEnd,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias: metaBase,
      metaEfetiva,
      semanaFechada,
      status: 'desativado',
      motivo: 'sem_dias_ativos',
      valorPorDia: 0,
      valorTotal: 0,
      confirmado: false,
      mensagem: 'Semana sem dias ativos (folga/feriado)',
      dias,
      ...extraTransferencia,
    };
  }

  if (diasTrabalhados >= metaEfetiva) {
    const valorPorDia = Number(config.valorPresenteismo) || 0;
    const valorTotal = (diasTrabalhados + quantidadeExtrasPagos) * valorPorDia;
    const extraFolga =
      diasDesativados > 0
        ? ` • ${diasDesativados} ${diasDesativados === 1 ? 'folga' : 'folgas'}`
        : '';
    return {
      semanaInicio: weekStart,
      semanaFimOperacional: weekEnd,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias: metaBase,
      metaEfetiva,
      semanaFechada,
      status: 'ativo',
      motivo: 'meta_atingida',
      valorPorDia,
      valorTotal,
      confirmado: true,
      mensagem: `Presenteísmo da semana: Ativo (${diasTrabalhados}/${metaEfetiva} dias${extraFolga}${extraSuffix})`,
      dias,
      ...extraTransferencia,
    };
  }

  if (semanaFechada) {
    return {
      semanaInicio: weekStart,
      semanaFimOperacional: weekEnd,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias: metaBase,
      metaEfetiva,
      semanaFechada,
      status: 'perdido',
      motivo: 'semana_fechada_incompleta',
      valorPorDia: 0,
      valorTotal: 0,
      confirmado: false,
      mensagem: `Não atingiu a meta (${diasTrabalhados}/${metaEfetiva} dias)`,
      dias,
      ...extraTransferencia,
    };
  }

  const valorPorDia = Number(config.valorPresenteismo) || 0;
  const extraFolga =
    diasDesativados > 0
      ? ` • ${diasDesativados} ${diasDesativados === 1 ? 'folga' : 'folgas'}`
      : '';
  return {
    semanaInicio: weekStart,
    semanaFimOperacional: weekEnd,
    diasTrabalhados,
    diasFalta,
    diasDesativados,
    metaDias: metaBase,
    metaEfetiva,
    semanaFechada,
    status: 'em_andamento',
    motivo: 'em_progresso',
    valorPorDia,
    valorTotal: (diasTrabalhados + quantidadeExtrasPagos) * valorPorDia,
    confirmado: false,
    mensagem: `Em andamento (${diasTrabalhados}/${metaEfetiva} dias${extraFolga}${extraSuffix})`,
    dias,
    ...extraTransferencia,
  };
}

export function calcularResumoDia(
  data: string,
  expediente: Pick<ExpedienteDTO, 'status' | 'diariaBase'> | null,
  caminhoes: Pick<CaminhaoDTO, 'valorComissao'>[],
  weekEval: WeekPresenteismoDTO,
  config: Pick<ConfiguracaoDTO, 'valorDiaria'>
): ResumoDiaDTO {
  let totalComissoes = 0;
  for (const c of caminhoes) {
    totalComissoes += Number(c.valorComissao) || 0;
  }

  const status = expediente?.status ?? null;
  const diariaBase =
    status === 'trabalhado'
      ? Number(expediente?.diariaBase ?? config.valorDiaria)
      : 0;
  const presenteismoDia = status === 'trabalhado' ? weekEval.valorPorDia : 0;

  return {
    data,
    status,
    diariaBase,
    presenteismoDia,
    presenteismoConfirmado: status === 'trabalhado' && weekEval.confirmado,
    totalComissoes,
    quantidadeCaminhoes: caminhoes.length,
    detalhePorValor: agruparComissoesPorValor(caminhoes),
    totalEstimado: diariaBase + totalComissoes + presenteismoDia,
  };
}

export function calcularResumoSemana(
  weekStart: string,
  expedientesDaSemana: ExpedienteDTO[],
  caminhoesDaSemana: CaminhaoDTO[],
  config: ConfiguracaoDTO,
  todayStr: string,
  excecoes: ExcecaoCalendarioDTO[] = [],
  extras: TurnoExtraDTO[] = []
): ResumoSemanaDTO {
  const presenteismo = avaliarPresenteismoSemana(
    weekStart,
    expedientesDaSemana,
    config,
    todayStr,
    excecoes,
    extras
  );

  const paidDates = new Set(
    presenteismo.dias
      .filter((d) => !d.adiadoParaProximaFolha)
      .map((d) => d.data)
  );

  let totalDiarias = 0;
  let totalPresenteismo = 0;
  for (const exp of expedientesDaSemana) {
    if (exp.status === 'trabalhado' && paidDates.has(exp.data)) {
      totalDiarias += Number(exp.diariaBase);
      totalPresenteismo += presenteismo.valorPorDia;
    }
  }

  const extrasPagos = extras.filter((ex) => paidDates.has(ex.data));
  let totalExtras = 0;
  for (const ex of extrasPagos) {
    totalExtras += Number(ex.diariaBase) || 0;
    totalPresenteismo += presenteismo.valorPorDia;
  }

  const caminhoesPagos = caminhoesDaSemana.filter((c) => paidDates.has(c.data));
  let totalComissoes = 0;
  for (const c of caminhoesPagos) {
    totalComissoes += Number(c.valorComissao) || 0;
  }

  return {
    semanaInicio: weekStart,
    semanaFimOperacional: addDays(weekStart, 6),
    presenteismo,
    totalDiarias,
    totalExtras,
    quantidadeExtras: extrasPagos.length,
    totalComissoes,
    totalPresenteismo,
    totalCaminhoes: caminhoesPagos.length,
    detalhePorValor: agruparComissoesPorValor(caminhoesPagos),
    totalGeral: totalDiarias + totalExtras + totalComissoes + totalPresenteismo,
  };
}

export function calcularResumoPeriodo(
  params: {
    modo: ModoPeriodo;
    inicio: string;
    fim: string;
    dataFechamento: string | null;
    label?: string;
  },
  allExpedientesCoveringFullWeeks: ExpedienteDTO[],
  caminhoesNoPeriodo: CaminhaoDTO[],
  config: ConfiguracaoDTO,
  todayStr: string,
  excecoes: ExcecaoCalendarioDTO[] = [],
  extras: TurnoExtraDTO[] = []
): ResumoPeriodoDTO {
  const { modo, inicio, fim, dataFechamento } = params;
  const aplicaveis = filtrarExcecoesDoUsuario(excecoes, config);
  const semOpSet = new Set(
    aplicaveis.filter((e) => e.tipo === 'sem_operacao').map((e) => e.data)
  );
  const adiarSet = new Set(
    aplicaveis.filter((e) => e.tipo === 'adiar_pagamento').map((e) => e.data)
  );
  const folgasFixas = new Set(
    (config.diasFolgaSemana ?? [7]).filter((d) => d >= 1 && d <= 7)
  );

  const incoming =
    modo === 'folha'
      ? getDatasTransferidasParaPeriodoFolha(inicio, fim, config, aplicaveis)
      : [];
  const incomingDates = incoming.map((e) => e.data);
  const incomingSet = new Set(incomingDates);

  const outgoingSet = new Set<string>();
  const paidDatesList: string[] = [...incomingDates];
  {
    let cursor = inicio;
    let guard = 0;
    while (cursor <= fim && guard < 62) {
      guard += 1;
      if (modo === 'folha' && adiarSet.has(cursor)) {
        outgoingSet.add(cursor);
      } else {
        paidDatesList.push(cursor);
      }
      cursor = addDays(cursor, 1);
    }
  }
  const paidDatesSet = new Set(paidDatesList);

  const expByDate = new Map<string, ExpedienteDTO>();
  const byWeek = new Map<string, ExpedienteDTO[]>();
  for (const exp of allExpedientesCoveringFullWeeks) {
    expByDate.set(exp.data, exp);
    const wk = getOperationalWeekStart(exp.data, config);
    const list = byWeek.get(wk);
    if (list) list.push(exp);
    else byWeek.set(wk, [exp]);
  }

  const extrasByDate = new Map<string, TurnoExtraDTO[]>();
  const extrasByWeek = new Map<string, TurnoExtraDTO[]>();
  for (const ex of extras) {
    const dArr = extrasByDate.get(ex.data);
    if (dArr) dArr.push(ex);
    else extrasByDate.set(ex.data, [ex]);
    const wk = getOperationalWeekStart(ex.data, config);
    const wArr = extrasByWeek.get(wk);
    if (wArr) wArr.push(ex);
    else extrasByWeek.set(wk, [ex]);
  }

  const weekEvals = new Map<string, WeekPresenteismoDTO>();
  const getWeekEval = (wk: string): WeekPresenteismoDTO => {
    let cached = weekEvals.get(wk);
    if (!cached) {
      const list = [...(byWeek.get(wk) ?? [])];
      const existingDates = new Set(list.map((e) => e.data));
      const weekExtras = [...(extrasByWeek.get(wk) ?? [])];
      const existingExtraIds = new Set(weekExtras.map((e) => e._id));
      for (const ex of getDatasTransferidasParaSemana(wk, config, aplicaveis)) {
        const expInc = expByDate.get(ex.data);
        if (expInc && !existingDates.has(expInc.data)) {
          list.push(expInc);
          existingDates.add(expInc.data);
        }
        for (const tEx of extrasByDate.get(ex.data) ?? []) {
          if (!existingExtraIds.has(tEx._id)) {
            weekExtras.push(tEx);
            existingExtraIds.add(tEx._id);
          }
        }
      }
      cached = avaliarPresenteismoSemana(
        wk,
        list,
        config,
        todayStr,
        aplicaveis,
        weekExtras
      );
      weekEvals.set(wk, cached);
    }
    return cached;
  };

  let diasTrabalhados = 0;
  let diasFalta = 0;
  let diasDesativados = 0;
  let totalDiarias = 0;
  let totalExtras = 0;
  let quantidadeExtras = 0;
  let totalPresenteismo = 0;
  let totalPresenteismoConfirmado = 0;
  let totalPresenteismoEmAndamento = 0;

  for (const d of paidDatesList) {
    const evalWk =
      modo === 'folha' && incomingSet.has(d)
        ? addDays(getOperationalWeekStart(d, config), 7)
        : getOperationalWeekStart(d, config);

    const dayExtras = extrasByDate.get(d) ?? [];
    if (dayExtras.length > 0) {
      const weekEval = getWeekEval(evalWk);
      for (const ex of dayExtras) {
        quantidadeExtras += 1;
        totalExtras += Number(ex.diariaBase) || 0;
        const bonusDia = weekEval.valorPorDia;
        totalPresenteismo += bonusDia;
        if (weekEval.confirmado) {
          totalPresenteismoConfirmado += bonusDia;
        } else if (bonusDia > 0) {
          totalPresenteismoEmAndamento += bonusDia;
        }
      }
    }

    const exp = expByDate.get(d);
    if (exp) {
      if (exp.status === 'falta') {
        diasFalta += 1;
        continue;
      }
      if (exp.status === 'folga') {
        diasDesativados += 1;
        continue;
      }
      if (exp.status === 'trabalhado') {
        diasTrabalhados += 1;
        totalDiarias += Number(exp.diariaBase);
        const weekEval = getWeekEval(evalWk);
        const bonusDia = weekEval.valorPorDia;
        totalPresenteismo += bonusDia;
        if (weekEval.confirmado) {
          totalPresenteismoConfirmado += bonusDia;
        } else if (bonusDia > 0) {
          totalPresenteismoEmAndamento += bonusDia;
        }
      }
      continue;
    }

    if (semOpSet.has(d) && !folgasFixas.has(getDayOfWeekISO(d))) {
      diasDesativados += 1;
    }
  }

  const caminhoesPagos = caminhoesNoPeriodo.filter((c) =>
    paidDatesSet.has(c.data) && !outgoingSet.has(c.data)
  );
  let totalComissoes = 0;
  for (const c of caminhoesPagos) {
    totalComissoes += Number(c.valorComissao) || 0;
  }

  return {
    modo,
    inicio,
    fim,
    dataFechamento,
    label: params.label ?? `${formatShortDateBR(inicio)} a ${formatShortDateBR(fim)}`,
    diasTrabalhados,
    diasFalta,
    diasDesativados,
    totalDiarias,
    totalExtras,
    quantidadeExtras,
    totalPresenteismo,
    totalPresenteismoConfirmado,
    totalPresenteismoEmAndamento,
    totalComissoes,
    totalCaminhoes: caminhoesPagos.length,
    detalhePorValor: agruparComissoesPorValor(caminhoesPagos),
    totalGeral: totalDiarias + totalExtras + totalPresenteismo + totalComissoes,
  };
}

/**
 * Monta a lista diária completa de um período (`inicio`..`fim`) para exportação
 * em Excel e PDF, mantendo 100% de consistência com `calcularResumoPeriodo`.
 */
export function montarDiasExportacao(
  inicio: string,
  fim: string,
  allExpedientesCoveringFullWeeks: ExpedienteDTO[],
  caminhoesNoPeriodo: CaminhaoDTO[],
  config: ConfiguracaoDTO,
  todayStr: string,
  excecoes: ExcecaoCalendarioDTO[] = [],
  modo: ModoPeriodo = 'folha',
  extras: TurnoExtraDTO[] = []
): ExportacaoDiaDTO[] {
  const aplicaveis = filtrarExcecoesDoUsuario(excecoes, config);
  const semOpByDate = new Map<string, ExcecaoCalendarioDTO>();
  const adiarByDate = new Map<string, ExcecaoCalendarioDTO>();
  for (const ex of aplicaveis) {
    if (ex.tipo === 'sem_operacao') semOpByDate.set(ex.data, ex);
    else if (ex.tipo === 'adiar_pagamento') adiarByDate.set(ex.data, ex);
  }

  const incoming =
    modo === 'folha'
      ? getDatasTransferidasParaPeriodoFolha(inicio, fim, config, aplicaveis)
      : [];

  const expByDate = new Map<string, ExpedienteDTO>();
  const byWeek = new Map<string, ExpedienteDTO[]>();
  for (const exp of allExpedientesCoveringFullWeeks) {
    expByDate.set(exp.data, exp);
    const wk = getOperationalWeekStart(exp.data, config);
    const arr = byWeek.get(wk);
    if (arr) arr.push(exp);
    else byWeek.set(wk, [exp]);
  }

  const extrasByDate = new Map<string, TurnoExtraDTO[]>();
  const extrasByWeek = new Map<string, TurnoExtraDTO[]>();
  for (const ex of extras) {
    const dArr = extrasByDate.get(ex.data);
    if (dArr) dArr.push(ex);
    else extrasByDate.set(ex.data, [ex]);
    const wk = getOperationalWeekStart(ex.data, config);
    const wArr = extrasByWeek.get(wk);
    if (wArr) wArr.push(ex);
    else extrasByWeek.set(wk, [ex]);
  }

  const weekEvals = new Map<string, WeekPresenteismoDTO>();
  const getWeekEval = (wk: string): WeekPresenteismoDTO => {
    let cached = weekEvals.get(wk);
    if (!cached) {
      const list = [...(byWeek.get(wk) ?? [])];
      const existingDates = new Set(list.map((e) => e.data));
      const weekExtras = [...(extrasByWeek.get(wk) ?? [])];
      const existingExtraIds = new Set(weekExtras.map((e) => e._id));
      for (const ex of getDatasTransferidasParaSemana(wk, config, aplicaveis)) {
        const expInc = expByDate.get(ex.data);
        if (expInc && !existingDates.has(expInc.data)) {
          list.push(expInc);
          existingDates.add(expInc.data);
        }
        for (const tEx of extrasByDate.get(ex.data) ?? []) {
          if (!existingExtraIds.has(tEx._id)) {
            weekExtras.push(tEx);
            existingExtraIds.add(tEx._id);
          }
        }
      }
      cached = avaliarPresenteismoSemana(
        wk,
        list,
        config,
        todayStr,
        aplicaveis,
        weekExtras
      );
      weekEvals.set(wk, cached);
    }
    return cached;
  };

  const normalCamStatsByDate = new Map<string, { count: number; total: number }>();
  const extraCamStatsById = new Map<string, { count: number; total: number }>();
  for (const c of caminhoesNoPeriodo) {
    if (c.extraId) {
      const prev = extraCamStatsById.get(c.extraId) ?? { count: 0, total: 0 };
      prev.count += 1;
      prev.total += Number(c.valorComissao) || 0;
      extraCamStatsById.set(c.extraId, prev);
    } else {
      const prev = normalCamStatsByDate.get(c.data) ?? { count: 0, total: 0 };
      prev.count += 1;
      prev.total += Number(c.valorComissao) || 0;
      normalCamStatsByDate.set(c.data, prev);
    }
  }

  const folgasFixas = new Set(
    (config.diasFolgaSemana ?? [7]).filter((d) => d >= 1 && d <= 7)
  );

  const pushDateRows = (
    target: ExportacaoDiaDTO[],
    d: string,
    weekEval: WeekPresenteismoDTO,
    opts: { transferido?: boolean; excecaoMotivo?: string }
  ) => {
    const exp = expByDate.get(d) ?? null;
    const semOpEx = semOpByDate.get(d);
    const normalCam = normalCamStatsByDate.get(d) ?? { count: 0, total: 0 };
    const statusEfetivo: StatusExpediente | null =
      exp?.status ?? (semOpEx ? 'folga' : null);
    const diariaBase =
      statusEfetivo === 'trabalhado' ? Number(exp?.diariaBase ?? 0) : 0;
    const presenteismoDia =
      statusEfetivo === 'trabalhado' ? weekEval.valorPorDia : 0;

    const normalRow: { startMin: number; dto: ExportacaoDiaDTO } = {
      startMin: parseHHmmToMinutes(config.horarioInicioExpediente || '22:00'),
      dto: {
        data: d,
        diaSemanaLabel: getShortWeekdayLabelForDate(d),
        status: statusEfetivo,
        ehFolgaFixa: folgasFixas.has(getDayOfWeekISO(d)),
        ehFechamentoFolha: isPayrollClosingDateByConfig(d, config),
        diariaBase,
        presenteismoDia,
        statusPresenteismoSemana: weekEval.status,
        quantidadeCaminhoes: normalCam.count,
        totalComissoes: normalCam.total,
        totalDia: diariaBase + presenteismoDia + normalCam.total,
        observacoes:
          exp?.observacoes ||
          (opts.transferido ? opts.excecaoMotivo || '' : '') ||
          (semOpEx && !exp ? semOpEx.motivo : ''),
        ...(opts.transferido ? { transferidoDaFolhaAnterior: true } : {}),
        ...(opts.excecaoMotivo ? { excecaoMotivo: opts.excecaoMotivo } : {}),
      },
    };

    const extraRows = (extrasByDate.get(d) ?? []).map((ex) => {
      const camStat = extraCamStatsById.get(ex._id) ?? { count: 0, total: 0 };
      const exDiaria = Number(ex.diariaBase) || 0;
      const exPres = weekEval.valorPorDia;
      return {
        startMin: parseHHmmToMinutes(ex.horarioInicio || '06:00'),
        dto: {
          data: d,
          diaSemanaLabel: getShortWeekdayLabelForDate(d),
          status: 'trabalhado' as StatusExpediente,
          ehFolgaFixa: folgasFixas.has(getDayOfWeekISO(d)),
          ehFechamentoFolha: isPayrollClosingDateByConfig(d, config),
          diariaBase: exDiaria,
          presenteismoDia: exPres,
          statusPresenteismoSemana: weekEval.status,
          quantidadeCaminhoes: camStat.count,
          totalComissoes: camStat.total,
          totalDia: exDiaria + exPres + camStat.total,
          observacoes: ex.observacoes || `${ex.horarioInicio}–${ex.horarioFim}`,
          ehExtra: true,
          turnoCodigo: ex.turnoCodigo,
          ...(opts.transferido ? { transferidoDaFolhaAnterior: true } : {}),
        },
      };
    });

    const allRows = [normalRow, ...extraRows].sort((a, b) => {
      if (a.startMin !== b.startMin) return a.startMin - b.startMin;
      if (Boolean(a.dto.ehExtra) !== Boolean(b.dto.ehExtra)) {
        return a.dto.ehExtra ? 1 : -1;
      }
      return (a.dto.turnoCodigo || '').localeCompare(b.dto.turnoCodigo || '');
    });

    for (const r of allRows) {
      target.push(r.dto);
    }
  };

  const dias: ExportacaoDiaDTO[] = [];

  // 1. Dias transferidos da folha anterior (aparecem no início da folha)
  for (const ex of incoming) {
    const d = ex.data;
    const semOpEx = semOpByDate.get(d);
    const targetWk = addDays(getOperationalWeekStart(d, config), 7);
    const weekEval = getWeekEval(targetWk);
    pushDateRows(dias, d, weekEval, {
      transferido: true,
      excecaoMotivo: ex.motivo || semOpEx?.motivo || '',
    });
  }

  // 2. Dias do período principal
  let cursor = inicio;
  let guard = 0;

  while (cursor <= fim && guard < 62) {
    guard += 1;
    const exp = expByDate.get(cursor) ?? null;
    const semOpEx = semOpByDate.get(cursor);
    const adiarEx = modo === 'folha' ? adiarByDate.get(cursor) : undefined;
    const weekEval = getWeekEval(getOperationalWeekStart(cursor, config));

    if (adiarEx) {
      const statusEfetivo: StatusExpediente | null =
        exp?.status ?? (semOpEx ? 'folga' : null);
      dias.push({
        data: cursor,
        diaSemanaLabel: getShortWeekdayLabelForDate(cursor),
        status: statusEfetivo,
        ehFolgaFixa: folgasFixas.has(getDayOfWeekISO(cursor)),
        ehFechamentoFolha: isPayrollClosingDateByConfig(cursor, config),
        diariaBase: 0,
        presenteismoDia: 0,
        statusPresenteismoSemana: weekEval.status,
        quantidadeCaminhoes: 0,
        totalComissoes: 0,
        totalDia: 0,
        observacoes: exp?.observacoes || adiarEx.motivo || '',
        adiadoParaProximaFolha: true,
        excecaoMotivo: adiarEx.motivo || '',
      });
      cursor = addDays(cursor, 1);
      continue;
    }

    pushDateRows(dias, cursor, weekEval, {
      excecaoMotivo:
        semOpEx && !exp && semOpEx.motivo ? semOpEx.motivo : undefined,
    });

    cursor = addDays(cursor, 1);
  }

  return dias;
}
