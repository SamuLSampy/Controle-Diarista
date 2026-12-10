import {
  SHORT_WEEKDAY_LABELS,
  addDays,
  formatShortDateBR,
  getFullWeekDates,
  getOperationalWeekDates,
  getWeekStart,
} from './dates.js';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  ConfiguracaoDTO,
  DetalheComissaoValorDTO,
  DiaSemanaInfo,
  ExpedienteDTO,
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

  // Fallback clássico se nenhum botão tiver faixa correspondente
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
 * Avalia a regra de presenteísmo semanal (padrão: 6 dias, Segunda a Sábado):
 * - Se `presenteismoAtivo === false` -> status 'desativado', valor 0.
 * - Dias desativados/folga (`status === 'folga'`, ex.: feriado/Natal) reduzem a meta efetiva
 *   da semana (`metaEfetiva = max(0, metaDias - diasDesativados)`) sem zerar o presenteísmo!
 * - Qualquer falta (`status === 'falta'`) na semana -> ZERA o presenteísmo em TODOS os dias da semana.
 * - Semana fechada (hoje > sábado) com dias trabalhados < metaEfetiva -> ZERA tudo.
 * - Meta efetiva atingida (sem faltas e trabalhados >= metaEfetiva) -> ATIVO.
 * - Semana aberta, 0 faltas e trabalhados < metaEfetiva -> EM ANDAMENTO.
 */
export function avaliarPresenteismoSemana(
  weekStart: string,
  expedientesDaSemana: Pick<ExpedienteDTO, 'data' | 'status'>[],
  config: Pick<
    ConfiguracaoDTO,
    'presenteismoAtivo' | 'valorPresenteismo' | 'metaDiasSemana'
  >,
  todayStr: string
): WeekPresenteismoDTO {
  const metaDias = Math.max(1, Math.min(7, Math.trunc(config.metaDiasSemana || 6)));
  const weekSaturday = addDays(weekStart, 5);
  const semanaFechada = todayStr > weekSaturday;

  const byDate = new Map<string, StatusExpediente>();
  for (const exp of expedientesDaSemana) {
    byDate.set(exp.data, exp.status);
  }

  const operationalDates = getOperationalWeekDates(weekStart);
  const allDates = getFullWeekDates(weekStart);

  let diasFalta = 0;
  for (const d of allDates) {
    if (byDate.get(d) === 'falta') {
      diasFalta += 1;
    }
  }

  let diasTrabalhados = 0;
  let diasDesativados = 0;
  for (const d of operationalDates) {
    const st = byDate.get(d);
    if (st === 'trabalhado') {
      diasTrabalhados += 1;
    } else if (st === 'folga') {
      diasDesativados += 1;
    }
  }

  const metaEfetiva = Math.max(0, metaDias - diasDesativados);

  const sundayDate = allDates[6];
  if (byDate.get(sundayDate) === 'trabalhado' && diasTrabalhados < metaEfetiva) {
    diasTrabalhados += 1;
  }

  const dias: DiaSemanaInfo[] = operationalDates.map((d, idx) => ({
    data: d,
    diaSemanaLabel: SHORT_WEEKDAY_LABELS[idx],
    status: byDate.get(d) ?? null,
  }));

  if (config.presenteismoAtivo === false) {
    return {
      semanaInicio: weekStart,
      semanaFimOperacional: weekSaturday,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias,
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
      semanaFimOperacional: weekSaturday,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias,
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
      semanaFimOperacional: weekSaturday,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias,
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
      semanaFimOperacional: weekSaturday,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias,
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
      semanaFimOperacional: weekSaturday,
      diasTrabalhados,
      diasFalta,
      diasDesativados,
      metaDias,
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
    semanaFimOperacional: weekSaturday,
    diasTrabalhados,
    diasFalta,
    diasDesativados,
    metaDias,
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
    semanaFimOperacional: presenteismo.semanaFimOperacional,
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
    const wk = exp.semanaInicio || getWeekStart(exp.data);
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
      const wk = exp.semanaInicio || getWeekStart(exp.data);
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
