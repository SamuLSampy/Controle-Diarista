import {
  addDays,
  formatShortDateBR,
  getDayOfWeekISO,
  getFullWeekDates,
  getOperationalWeekStart,
  getShortWeekdayLabelForDate,
  isPayrollClosingDateByConfig,
} from './dates.js';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  ConfiguracaoDTO,
  DetalheComissaoValorDTO,
  DiaSemanaInfo,
  ExpedienteDTO,
  ExportacaoDiaDTO,
  ModoPeriodo,
  ResumoDiaDTO,
  ResumoPeriodoDTO,
  ResumoSemanaDTO,
  StatusExpediente,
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

/**
 * Avalia a regra de presenteísmo semanal ao longo da janela de 7 dias iniciada em `weekStart`
 * (ex.: Seg–Dom no modo mensal, ou Qui–Qua quando o fechamento semanal é Quarta-feira),
 * respeitando os dias de folga semanal configurados (`diasFolgaSemana`).
 */
export function avaliarPresenteismoSemana(
  weekStart: string,
  expedientesDaSemana: Pick<ExpedienteDTO, 'data' | 'status'>[],
  config: Pick<
    ConfiguracaoDTO,
    'presenteismoAtivo' | 'valorPresenteismo' | 'metaDiasSemana' | 'diasFolgaSemana'
  >,
  todayStr: string
): WeekPresenteismoDTO {
  const allDates = getFullWeekDates(weekStart); // [D+0 .. D+6]
  const weekEnd = allDates[6];

  const folgasFixas = new Set(
    (config.diasFolgaSemana ?? [7]).filter((d) => d >= 1 && d <= 7)
  );

  // Último dia útil da janela de 7 dias para definir se a semana já fechou
  let ultimoDiaUtil = weekEnd;
  for (let i = allDates.length - 1; i >= 0; i -= 1) {
    if (!folgasFixas.has(getDayOfWeekISO(allDates[i]))) {
      ultimoDiaUtil = allDates[i];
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

  const dias: DiaSemanaInfo[] = allDates.map((d) => {
    const st = byDate.get(d) ?? null;
    const ehFolgaFixa = folgasFixas.has(getDayOfWeekISO(d));

    if (st === 'falta') diasFalta += 1;
    else if (st === 'trabalhado') diasTrabalhados += 1;
    else if (st === 'folga' && !ehFolgaFixa) diasDesativados += 1;

    return {
      data: d,
      diaSemanaLabel: getShortWeekdayLabelForDate(d),
      status: st,
      ehFolgaFixa,
    };
  });

  const diasUteisFixos = Math.max(0, 7 - folgasFixas.size);
  const metaBase =
    diasUteisFixos === 0
      ? 0
      : Math.min(
          diasUteisFixos,
          Math.max(1, Math.min(7, Math.trunc(config.metaDiasSemana || diasUteisFixos)))
        );
  const metaEfetiva = Math.max(0, metaBase - diasDesativados);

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
    };
  }

  if (metaEfetiva === 0) {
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
    };
  }

  if (diasTrabalhados >= metaEfetiva) {
    const valorPorDia = Number(config.valorPresenteismo) || 0;
    const valorTotal = diasTrabalhados * valorPorDia;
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
      mensagem: `Presenteísmo da semana: Ativo (${diasTrabalhados}/${metaEfetiva} dias${extraFolga})`,
      dias,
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
    valorTotal: diasTrabalhados * valorPorDia,
    confirmado: false,
    mensagem: `Em andamento (${diasTrabalhados}/${metaEfetiva} dias${extraFolga})`,
    dias,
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
  todayStr: string
): ResumoSemanaDTO {
  const presenteismo = avaliarPresenteismoSemana(
    weekStart,
    expedientesDaSemana,
    config,
    todayStr
  );

  let totalDiarias = 0;
  let totalPresenteismo = 0;
  for (const exp of expedientesDaSemana) {
    if (exp.status === 'trabalhado') {
      totalDiarias += Number(exp.diariaBase);
      totalPresenteismo += presenteismo.valorPorDia;
    }
  }

  let totalComissoes = 0;
  for (const c of caminhoesDaSemana) {
    totalComissoes += Number(c.valorComissao) || 0;
  }

  return {
    semanaInicio: weekStart,
    semanaFimOperacional: addDays(weekStart, 6),
    presenteismo,
    totalDiarias,
    totalComissoes,
    totalPresenteismo,
    totalCaminhoes: caminhoesDaSemana.length,
    detalhePorValor: agruparComissoesPorValor(caminhoesDaSemana),
    totalGeral: totalDiarias + totalComissoes + totalPresenteismo,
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
  todayStr: string
): ResumoPeriodoDTO {
  const { modo, inicio, fim, dataFechamento } = params;

  const byWeek = new Map<string, ExpedienteDTO[]>();
  for (const exp of allExpedientesCoveringFullWeeks) {
    const wk = getOperationalWeekStart(exp.data, config);
    const list = byWeek.get(wk);
    if (list) list.push(exp);
    else byWeek.set(wk, [exp]);
  }

  const weekEvals = new Map<string, WeekPresenteismoDTO>();
  for (const [wk, list] of byWeek.entries()) {
    weekEvals.set(wk, avaliarPresenteismoSemana(wk, list, config, todayStr));
  }

  let diasTrabalhados = 0;
  let diasFalta = 0;
  let diasDesativados = 0;
  let totalDiarias = 0;
  let totalPresenteismo = 0;
  let totalPresenteismoConfirmado = 0;
  let totalPresenteismoEmAndamento = 0;

  for (const exp of allExpedientesCoveringFullWeeks) {
    if (exp.data < inicio || exp.data > fim) continue;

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
      const wk = getOperationalWeekStart(exp.data, config);
      const weekEval = weekEvals.get(wk);
      const bonusDia = weekEval ? weekEval.valorPorDia : 0;
      totalPresenteismo += bonusDia;
      if (weekEval?.confirmado) {
        totalPresenteismoConfirmado += bonusDia;
      } else if (bonusDia > 0) {
        totalPresenteismoEmAndamento += bonusDia;
      }
    }
  }

  let totalComissoes = 0;
  for (const c of caminhoesNoPeriodo) {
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
    totalPresenteismo,
    totalPresenteismoConfirmado,
    totalPresenteismoEmAndamento,
    totalComissoes,
    totalCaminhoes: caminhoesNoPeriodo.length,
    detalhePorValor: agruparComissoesPorValor(caminhoesNoPeriodo),
    totalGeral: totalDiarias + totalPresenteismo + totalComissoes,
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
  todayStr: string
): ExportacaoDiaDTO[] {
  const expByDate = new Map<string, ExpedienteDTO>();
  const byWeek = new Map<string, ExpedienteDTO[]>();

  for (const exp of allExpedientesCoveringFullWeeks) {
    expByDate.set(exp.data, exp);
    const wk = getOperationalWeekStart(exp.data, config);
    const arr = byWeek.get(wk);
    if (arr) arr.push(exp);
    else byWeek.set(wk, [exp]);
  }

  const weekEvals = new Map<string, WeekPresenteismoDTO>();
  const getWeekEval = (wk: string): WeekPresenteismoDTO => {
    let cached = weekEvals.get(wk);
    if (!cached) {
      cached = avaliarPresenteismoSemana(
        wk,
        byWeek.get(wk) ?? [],
        config,
        todayStr
      );
      weekEvals.set(wk, cached);
    }
    return cached;
  };

  const camStatsByDate = new Map<string, { count: number; total: number }>();
  for (const c of caminhoesNoPeriodo) {
    const prev = camStatsByDate.get(c.data) ?? { count: 0, total: 0 };
    prev.count += 1;
    prev.total += Number(c.valorComissao) || 0;
    camStatsByDate.set(c.data, prev);
  }

  const folgasFixas = new Set(
    (config.diasFolgaSemana ?? [7]).filter((d) => d >= 1 && d <= 7)
  );

  const dias: ExportacaoDiaDTO[] = [];
  let cursor = inicio;
  let guard = 0;

  while (cursor <= fim && guard < 62) {
    guard += 1;
    const exp = expByDate.get(cursor) ?? null;
    const weekEval = getWeekEval(getOperationalWeekStart(cursor, config));
    const camStat = camStatsByDate.get(cursor) ?? { count: 0, total: 0 };
    const diariaBase = exp?.status === 'trabalhado' ? Number(exp.diariaBase) : 0;
    const presenteismoDia =
      exp?.status === 'trabalhado' ? weekEval.valorPorDia : 0;

    dias.push({
      data: cursor,
      diaSemanaLabel: getShortWeekdayLabelForDate(cursor),
      status: exp?.status ?? null,
      ehFolgaFixa: folgasFixas.has(getDayOfWeekISO(cursor)),
      ehFechamentoFolha: isPayrollClosingDateByConfig(cursor, config),
      diariaBase,
      presenteismoDia,
      statusPresenteismoSemana: weekEval.status,
      quantidadeCaminhoes: camStat.count,
      totalComissoes: camStat.total,
      totalDia: diariaBase + presenteismoDia + camStat.total,
      observacoes: exp?.observacoes ?? '',
    });

    cursor = addDays(cursor, 1);
  }

  return dias;
}
