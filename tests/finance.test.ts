import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analisarTurno,
  computeTruckRecordedAt,
  getCalendarMonthBounds,
  getClosingDatesInMonth,
  getOperationalShiftInfo,
  getPayrollCycleBounds,
  getWeekStart,
  getWeeklyPayrollCycleBounds,
  isPayrollClosingDateByConfig,
  shiftActivePayrollCycle,
} from '../shared/dates.js';
import {
  DEFAULT_CONFIG,
  agruparComissoesPorValor,
  avaliarPresenteismoSemana,
  calcularComissaoPorCaixas,
  calcularResumoPeriodo,
} from '../shared/finance.js';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  ExpedienteDTO,
} from '../shared/types.js';

function makeExpediente(
  data: string,
  status: 'trabalhado' | 'falta' | 'folga',
  diariaBase = 120
): ExpedienteDTO {
  return {
    data,
    semanaInicio: getWeekStart(data),
    status,
    diariaBase: status === 'trabalhado' ? diariaBase : 0,
    statusPresenteismoSemana: 'em_andamento',
    valorPresenteismoAplicado: 0,
    observacoes: '',
  };
}

function makeCaminhao(data: string, valorComissao: number): CaminhaoDTO {
  return {
    _id: `cam-${data}-${valorComissao}-${Math.random()}`,
    data,
    horario: '23:00',
    registradoEm: `${data}T23:00:00-03:00`,
    quantidadeCaixas: null,
    valorComissao,
    identificacao: '',
  };
}

test('calcularComissaoPorCaixas usa botões padrão e botões personalizados', () => {
  assert.equal(calcularComissaoPorCaixas(0).valor, 5);
  assert.equal(calcularComissaoPorCaixas(799).valor, 5);
  assert.equal(calcularComissaoPorCaixas(800).valor, 10);
  assert.equal(calcularComissaoPorCaixas(1200).valor, 10);

  const customBotoes: BotaoComissaoDTO[] = [
    {
      id: 'b1',
      label: 'Leve',
      valor: 5,
      descricao: '< 800 cx',
      cor: 'sky',
      caixasMin: 0,
      caixasMax: 799,
    },
    {
      id: 'b2',
      label: 'Média',
      valor: 10,
      descricao: '800–1199 cx',
      cor: 'amber',
      caixasMin: 800,
      caixasMax: 1199,
    },
    {
      id: 'b3',
      label: 'Carreta',
      valor: 15,
      descricao: '≥ 1200 cx',
      cor: 'emerald',
      caixasMin: 1200,
      caixasMax: null,
    },
  ];

  assert.equal(calcularComissaoPorCaixas(500, customBotoes).valor, 5);
  assert.equal(calcularComissaoPorCaixas(900, customBotoes).valor, 10);
  assert.equal(calcularComissaoPorCaixas(1400, customBotoes).valor, 15);
  assert.equal(calcularComissaoPorCaixas(1400, customBotoes).botao?.label, 'Carreta');
});

test('agruparComissoesPorValor agrupa valores personalizados corretamente', () => {
  const agrupado = agruparComissoesPorValor([
    makeCaminhao('2026-12-10', 15),
    makeCaminhao('2026-12-10', 5),
    makeCaminhao('2026-12-10', 15),
    makeCaminhao('2026-12-10', 10),
  ]);
  assert.deepEqual(agrupado, [
    { valor: 5, quantidade: 1, total: 5 },
    { valor: 10, quantidade: 1, total: 10 },
    { valor: 15, quantidade: 2, total: 30 },
  ]);
});

test('turno noturno 22:00-06:00 cobre dois dias sem dividir o expediente e ordena horários da madrugada', () => {
  // 23:30 do dia 10 ainda pertence ao turno do dia 10
  const t2330 = getOperationalShiftInfo('2026-12-10', '23:30', '22:00', '06:00');
  assert.equal(t2330.isOvernight, true);
  assert.equal(t2330.operationalDate, '2026-12-10');
  assert.equal(t2330.shiftEndDate, '2026-12-11');
  assert.equal(t2330.inAfterMidnightPortion, false);

  // 00:15, 05:50 e 07:30 do dia 11 ainda pertencem ao turno iniciado dia 10! (rollover às 09:00)
  for (const hr of ['00:15', '05:50', '07:30']) {
    const info = getOperationalShiftInfo('2026-12-11', hr, '22:00', '06:00');
    assert.equal(info.operationalDate, '2026-12-10');
    assert.equal(info.inAfterMidnightPortion, true);
  }

  // 10:00 e 21:45 do dia 11 já pertencem ao turno do dia 11
  for (const hr of ['10:00', '21:45']) {
    const info = getOperationalShiftInfo('2026-12-11', hr, '22:00', '06:00');
    assert.equal(info.operationalDate, '2026-12-11');
    assert.equal(info.inAfterMidnightPortion, false);
  }

  // Turno diurno (08:00-17:00) nunca recua de dia
  const dayShift = getOperationalShiftInfo('2026-12-11', '02:00', '08:00', '17:00');
  assert.equal(dayShift.isOvernight, false);
  assert.equal(dayShift.operationalDate, '2026-12-11');

  // Caminhão às 01:30 da madrugada no turno 2026-12-10 deve ser cronologicamente posterior a 23:45
  const rec2345 = computeTruckRecordedAt('2026-12-10', '23:45', '22:00', '06:00');
  const rec0130 = computeTruckRecordedAt('2026-12-10', '01:30', '22:00', '06:00');
  assert.ok(rec0130.getTime() > rec2345.getTime());
});

test('analisarTurno detecta 1 dia, 2 dias (madrugada), duração e horários inválidos', () => {
  const diurno = analisarTurno('08:00', '17:00');
  assert.equal(diurno.valido, true);
  assert.equal(diurno.isOvernight, false);
  assert.equal(diurno.diasCobertos, 1);
  assert.equal(diurno.duracaoFormatada, '9h');

  const noturno = analisarTurno('22:00', '06:00');
  assert.equal(noturno.valido, true);
  assert.equal(noturno.isOvernight, true);
  assert.equal(noturno.diasCobertos, 2);
  assert.equal(noturno.duracaoFormatada, '8h');
  assert.equal(noturno.rolloverHHmm, '09:00');

  const quebrado = analisarTurno('23:30', '07:00');
  assert.equal(quebrado.valido, true);
  assert.equal(quebrado.isOvernight, true);
  assert.equal(quebrado.diasCobertos, 2);
  assert.equal(quebrado.duracaoFormatada, '7h 30min');

  const igual = analisarTurno('22:00', '22:00');
  assert.equal(igual.valido, false);
  assert.ok(igual.erro);

  const vazio = analisarTurno('', '06:00');
  assert.equal(vazio.valido, false);
});

test('presenteísmo semanal: ativo, falta zera tudo, dia desativado (Natal/folga) e regra desligada', () => {
  const weekStart = '2026-12-21'; // Semana do Natal (Seg 21 a Sáb 26)

  // 1) 5 trabalhados + Natal (25/12) desativado ('folga') -> ATIVO com meta efetiva 5/5 (+50)
  const natalWeek = [
    makeExpediente('2026-12-21', 'trabalhado'),
    makeExpediente('2026-12-22', 'trabalhado'),
    makeExpediente('2026-12-23', 'trabalhado'),
    makeExpediente('2026-12-24', 'trabalhado'),
    makeExpediente('2026-12-25', 'folga'),
    makeExpediente('2026-12-26', 'trabalhado'),
  ];
  const natalEval = avaliarPresenteismoSemana(
    weekStart,
    natalWeek,
    DEFAULT_CONFIG,
    '2026-12-28'
  );
  assert.equal(natalEval.status, 'ativo');
  assert.equal(natalEval.diasDesativados, 1);
  assert.equal(natalEval.metaEfetiva, 5);
  assert.equal(natalEval.diasTrabalhados, 5);
  assert.equal(natalEval.valorTotal, 50);

  // 2) Se houver 1 falta mesmo com 1 folga -> PERDIDO (zera todos os dias)
  const natalComFalta = [
    makeExpediente('2026-12-21', 'trabalhado'),
    makeExpediente('2026-12-22', 'trabalhado'),
    makeExpediente('2026-12-23', 'trabalhado'),
    makeExpediente('2026-12-24', 'trabalhado'),
    makeExpediente('2026-12-25', 'folga'),
    makeExpediente('2026-12-26', 'falta'),
  ];
  const faltaEval = avaliarPresenteismoSemana(
    weekStart,
    natalComFalta,
    DEFAULT_CONFIG,
    '2026-12-28'
  );
  assert.equal(faltaEval.status, 'perdido');
  assert.equal(faltaEval.valorPorDia, 0);
  assert.equal(faltaEval.valorTotal, 0);

  // 3) Se reativar o dia (remover a folga) numa semana fechada com só 5 trabalhados -> perdido
  const reactivatedIncomplete = natalWeek.filter((e) => e.data !== '2026-12-25');
  const incompleteEval = avaliarPresenteismoSemana(
    weekStart,
    reactivatedIncomplete,
    DEFAULT_CONFIG,
    '2026-12-28'
  );
  assert.equal(incompleteEval.status, 'perdido');
  assert.equal(incompleteEval.motivo, 'semana_fechada_incompleta');

  // 4) Presenteísmo desativado nas configurações -> status 'desativado', 0
  const disabledEval = avaliarPresenteismoSemana(
    weekStart,
    natalWeek,
    { ...DEFAULT_CONFIG, presenteismoAtivo: false },
    '2026-12-28'
  );
  assert.equal(disabledEval.status, 'desativado');
  assert.equal(disabledEval.valorTotal, 0);
});

test('ciclo de folha e clamp de dia 31 em fevereiro', () => {
  const c1 = getPayrollCycleBounds('2026-12-10', 20);
  assert.equal(c1.inicio, '2026-11-21');
  assert.equal(c1.fim, '2026-12-20');

  const c2 = getPayrollCycleBounds('2026-12-21', 20);
  assert.equal(c2.inicio, '2026-12-21');
  assert.equal(c2.fim, '2027-01-20');

  const febCal = getCalendarMonthBounds(2026, 2);
  assert.equal(febCal.inicio, '2026-02-01');
  assert.equal(febCal.fim, '2026-02-28');

  const febCycle = getPayrollCycleBounds('2026-02-15', 31);
  assert.equal(febCycle.inicio, '2026-02-01');
  assert.equal(febCycle.fim, '2026-02-28');
});

test('fechamento semanal: limites, navegação e marcação no calendário', () => {
  // 2026-12-10 é Quinta-feira (ISO 4)
  // Fechamento Sábado (6) -> 06/12 (Dom) a 12/12 (Sáb)
  const satBounds = getWeeklyPayrollCycleBounds('2026-12-10', 6);
  assert.equal(satBounds.inicio, '2026-12-06');
  assert.equal(satBounds.fim, '2026-12-12');
  assert.equal(satBounds.dataFechamento, '2026-12-12');

  // No próprio dia do fechamento (Sáb 12/12) continua no mesmo ciclo; no dia seguinte (Dom 13/12) vira o próximo!
  const onClosing = getWeeklyPayrollCycleBounds('2026-12-12', 6);
  assert.equal(onClosing.inicio, '2026-12-06');
  assert.equal(onClosing.fim, '2026-12-12');

  const dayAfter = getWeeklyPayrollCycleBounds('2026-12-13', 6);
  assert.equal(dayAfter.inicio, '2026-12-13');
  assert.equal(dayAfter.fim, '2026-12-19');

  // Fechamento Sexta-feira (5) e Domingo (7)
  const friBounds = getWeeklyPayrollCycleBounds('2026-12-10', 5);
  assert.equal(friBounds.inicio, '2026-12-05');
  assert.equal(friBounds.fim, '2026-12-11');

  const sunBounds = getWeeklyPayrollCycleBounds('2026-12-10', 7);
  assert.equal(sunBounds.inicio, '2026-12-07');
  assert.equal(sunBounds.fim, '2026-12-13');

  // Navegação anterior/próxima semana e mês
  const cfgSemanal = {
    tipoFechamentoFolha: 'semanal' as const,
    diaFechamentoFolha: 20,
    diaSemanaFechamento: 6,
  };
  const prevWeek = shiftActivePayrollCycle('2026-12-10', cfgSemanal, -1);
  assert.equal(prevWeek.inicio, '2026-11-29');
  assert.equal(prevWeek.fim, '2026-12-05');

  const nextWeek = shiftActivePayrollCycle('2026-12-10', cfgSemanal, 1);
  assert.equal(nextWeek.inicio, '2026-12-13');
  assert.equal(nextWeek.fim, '2026-12-19');

  const cfgMensal = {
    tipoFechamentoFolha: 'mensal' as const,
    diaFechamentoFolha: 20,
    diaSemanaFechamento: 6,
  };
  const prevMonth = shiftActivePayrollCycle('2026-12-10', cfgMensal, -1);
  assert.equal(prevMonth.inicio, '2026-10-21');
  assert.equal(prevMonth.fim, '2026-11-20');

  // Todos os sábados de Dezembro 2026 marcados no calendário (05, 12, 19, 26)
  const closingDec = getClosingDatesInMonth(2026, 12, cfgSemanal);
  assert.deepEqual(closingDec, [
    '2026-12-05',
    '2026-12-12',
    '2026-12-19',
    '2026-12-26',
  ]);
  assert.equal(isPayrollClosingDateByConfig('2026-12-12', cfgSemanal), true);
  assert.equal(isPayrollClosingDateByConfig('2026-12-11', cfgSemanal), false);
});

test('calcularResumoPeriodo conta dias desativados sem contar como falta e soma só dias do ciclo', () => {
  const exps: ExpedienteDTO[] = [
    makeExpediente('2026-12-14', 'trabalhado'),
    makeExpediente('2026-12-15', 'folga'),
    makeExpediente('2026-12-16', 'trabalhado'),
    makeExpediente('2026-12-17', 'trabalhado'),
    makeExpediente('2026-12-18', 'trabalhado'),
    makeExpediente('2026-12-19', 'trabalhado'),
  ];
  const cams: CaminhaoDTO[] = [
    makeCaminhao('2026-12-14', 5),
    makeCaminhao('2026-12-16', 15),
  ];

  const resumo = calcularResumoPeriodo(
    {
      modo: 'folha',
      inicio: '2026-11-17',
      fim: '2026-12-16',
      dataFechamento: '2026-12-16',
    },
    exps,
    cams,
    DEFAULT_CONFIG,
    '2026-12-20'
  );

  // Dentro de 17/11..16/12 há 2 dias trabalhados (14 e 16) e 1 folga (15)
  assert.equal(resumo.diasTrabalhados, 2);
  assert.equal(resumo.diasFalta, 0);
  assert.equal(resumo.diasDesativados, 1);
  assert.equal(resumo.totalDiarias, 240);
  assert.equal(resumo.totalPresenteismo, 20);
  assert.equal(resumo.totalComissoes, 20);
  assert.equal(resumo.totalGeral, 280);
});
