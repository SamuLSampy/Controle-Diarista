import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedOrigin } from '../server/app.js';
import {
  getReadUserIds,
  isValidGuestUserId,
  signSessionToken,
  verifySessionToken,
} from '../server/auth.js';
import {
  dedupeExpedientesForRead,
  mapCaminhaoDoc,
} from '../server/services/financeiroService.js';
import {
  analisarTurno,
  buildDaySlots,
  computeTruckRecordedAt,
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getCalendarMonthBounds,
  getClosingDatesInMonth,
  getOperationalShiftInfo,
  getOperationalWeekBounds,
  getPayrollCycleBounds,
  getWeekStart,
  getWeeklyPayrollCycleBounds,
  isPayrollClosingDateByConfig,
  isValidHHmm,
  resolveActiveShiftSelection,
  shiftActivePayrollCycle,
} from '../shared/dates.js';
import {
  DEFAULT_CONFIG,
  agruparComissoesPorValor,
  avaliarPresenteismoSemana,
  calcularComissaoPorCaixas,
  calcularResumoPeriodo,
  calcularResumoSemana,
  excecaoAplicaAoUsuario,
  montarDiasExportacao,
} from '../shared/finance.js';
import {
  buildExcelWorkbook,
  buildExportFilename,
  buildPdfDocument,
  compartilharTexto,
  formatarCaminhoesParaTransferencia,
} from '../src/lib/exportacao.js';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  ExcecaoCalendarioDTO,
  ExpedienteDTO,
  TurnoExtraDTO,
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

test('semana operacional dinâmica (Quinta a Quarta com Domingo trabalhado e folga no Sábado)', () => {
  const cfgQuiQua = {
    tipoFechamentoFolha: 'semanal' as const,
    diaSemanaFechamento: 3, // Quarta-feira
  };

  // Quinta 2026-12-10 inicia a semana 10/12 (Qui) a 16/12 (Qua)
  const b1 = getOperationalWeekBounds('2026-12-10', cfgQuiQua);
  assert.equal(b1.inicio, '2026-12-10');
  assert.equal(b1.fim, '2026-12-16');

  // Quarta 2026-12-09 fecha a semana 03/12 (Qui) a 09/12 (Qua)
  const b2 = getOperationalWeekBounds('2026-12-09', cfgQuiQua);
  assert.equal(b2.inicio, '2026-12-03');
  assert.equal(b2.fim, '2026-12-09');

  // Trabalhando Qui, Sex, Dom, Seg, Ter, Qua (6 dias) com Sábado (6) de folga fixa
  const cfgFolgaSab = {
    ...DEFAULT_CONFIG,
    ...cfgQuiQua,
    diasFolgaSemana: [6], // Sábado
    metaDiasSemana: 6,
  };

  const exps6Dias = [
    makeExpediente('2026-12-10', 'trabalhado'), // Qui
    makeExpediente('2026-12-11', 'trabalhado'), // Sex
    makeExpediente('2026-12-13', 'trabalhado'), // Dom (trabalhado!)
    makeExpediente('2026-12-14', 'trabalhado'), // Seg
    makeExpediente('2026-12-15', 'trabalhado'), // Ter
    makeExpediente('2026-12-16', 'trabalhado'), // Qua
  ];

  const eval6 = avaliarPresenteismoSemana(
    '2026-12-10',
    exps6Dias,
    cfgFolgaSab,
    '2026-12-17'
  );
  assert.equal(eval6.status, 'ativo');
  assert.equal(eval6.valorTotal, 60);
  assert.deepEqual(
    eval6.dias.map((d) => d.diaSemanaLabel),
    ['Qui', 'Sex', 'Sáb', 'Dom', 'Seg', 'Ter', 'Qua']
  );
  assert.equal(eval6.dias[2].ehFolgaFixa, true); // Sábado
  assert.equal(eval6.dias[3].status, 'trabalhado'); // Domingo

  // Feriado manual na Sexta (11/12 = 'folga'), 5 dias trabalhados -> ativo (+50)
  const expsFeriado = [
    makeExpediente('2026-12-10', 'trabalhado'),
    makeExpediente('2026-12-11', 'folga'),
    makeExpediente('2026-12-13', 'trabalhado'),
    makeExpediente('2026-12-14', 'trabalhado'),
    makeExpediente('2026-12-15', 'trabalhado'),
    makeExpediente('2026-12-16', 'trabalhado'),
  ];
  const evalFeriado = avaliarPresenteismoSemana(
    '2026-12-10',
    expsFeriado,
    cfgFolgaSab,
    '2026-12-17'
  );
  assert.equal(evalFeriado.status, 'ativo');
  assert.equal(evalFeriado.metaEfetiva, 5);
  assert.equal(evalFeriado.valorTotal, 50);

  // Falta no Domingo -> perdido (0)
  const expsFaltaDom = [
    makeExpediente('2026-12-10', 'trabalhado'),
    makeExpediente('2026-12-11', 'trabalhado'),
    makeExpediente('2026-12-13', 'falta'),
    makeExpediente('2026-12-14', 'trabalhado'),
    makeExpediente('2026-12-15', 'trabalhado'),
    makeExpediente('2026-12-16', 'trabalhado'),
  ];
  const evalFaltaDom = avaliarPresenteismoSemana(
    '2026-12-10',
    expsFaltaDom,
    cfgFolgaSab,
    '2026-12-17'
  );
  assert.equal(evalFaltaDom.status, 'perdido');
  assert.equal(evalFaltaDom.valorTotal, 0);
});

test('turno noturno 22:00-06:00 com fechamento semanal na Quinta: semana Qui a Qua', () => {
  const cfgNoturnoQui = {
    tipoFechamentoFolha: 'semanal' as const,
    diaSemanaFechamento: 4, // Quinta-feira
    diaFechamentoFolha: 20,
    horarioInicioExpediente: '22:00',
    horarioFimExpediente: '06:00',
  };

  // Na madrugada de Quinta 10/12 às 05:30, o turno operacional ainda é Quarta 09/12
  const turnoMadrugada = getOperationalShiftInfo(
    '2026-12-10',
    '05:30',
    '22:00',
    '06:00'
  );
  assert.equal(turnoMadrugada.operationalDate, '2026-12-09');

  const semanaAnterior = getOperationalWeekBounds(
    turnoMadrugada.operationalDate,
    cfgNoturnoQui
  );
  assert.equal(semanaAnterior.inicio, '2026-12-03'); // Qui passada
  assert.equal(semanaAnterior.fim, '2026-12-09'); // Qua (último turno antes do pagamento)

  const cicloAnterior = shiftActivePayrollCycle('2026-12-09', cfgNoturnoQui, 0);
  assert.equal(cicloAnterior.inicio, '2026-12-03');
  assert.equal(cicloAnterior.fim, '2026-12-09');
  assert.equal(cicloAnterior.dataFechamento, '2026-12-10'); // Paga Quinta 10/12

  // Na Quinta 10/12 após a virada (13:48 ou 22:00), já está na NOVA semana: Qui 10/12 a Qua 16/12!
  const turnoQuintaNoite = getOperationalShiftInfo(
    '2026-12-10',
    '22:00',
    '22:00',
    '06:00'
  );
  assert.equal(turnoQuintaNoite.operationalDate, '2026-12-10');

  const semanaNova = getOperationalWeekBounds(
    turnoQuintaNoite.operationalDate,
    cfgNoturnoQui
  );
  assert.equal(semanaNova.inicio, '2026-12-10');
  assert.equal(semanaNova.fim, '2026-12-16');

  const cicloNovo = shiftActivePayrollCycle('2026-12-10', cfgNoturnoQui, 0);
  assert.equal(cicloNovo.inicio, '2026-12-10');
  assert.equal(cicloNovo.fim, '2026-12-16');
  assert.equal(cicloNovo.dataFechamento, '2026-12-17'); // Paga Quinta 17/12

  // Voltando 1 ciclo a partir de 2026-12-10 e depois mais 1 a partir de shifted.fim
  const prev1 = shiftActivePayrollCycle('2026-12-10', cfgNoturnoQui, -1);
  assert.equal(prev1.inicio, '2026-12-03');
  assert.equal(prev1.fim, '2026-12-09');
  assert.equal(prev1.dataFechamento, '2026-12-10');

  const prev2 = shiftActivePayrollCycle(prev1.fim, cfgNoturnoQui, -1);
  assert.equal(prev2.inicio, '2026-11-26');
  assert.equal(prev2.fim, '2026-12-02');
});

test('signSessionToken e verifySessionToken autenticam usuário sem consultar MongoDB e rejeitam adulteração', () => {
  const token = signSessionToken({
    id: '507f1f77bcf86cd799439011',
    email: 'samuel@exemplo.com',
    nome: 'Samuel Sampaio',
    foto: 'https://example.com/avatar.png',
  });

  const decoded = verifySessionToken(token);
  assert.ok(decoded);
  assert.equal(decoded.userId, '507f1f77bcf86cd799439011');
  assert.equal(decoded.email, 'samuel@exemplo.com');
  assert.equal(decoded.nome, 'Samuel Sampaio');
  assert.equal(decoded.foto, 'https://example.com/avatar.png');
  assert.ok(decoded.exp > Date.now());

  // Adulteração de assinatura ou payload deve retornar null
  const [payloadPart, sigPart] = token.split('.');
  const tampered = `${payloadPart}.${sigPart.slice(0, -1)}${sigPart.endsWith('a') ? 'b' : 'a'}`;
  assert.equal(verifySessionToken(tampered), null);
  assert.equal(verifySessionToken('token-invalido'), null);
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

test('mapCaminhaoDoc lida com registradoEm ausente ou inválido sem lançar Invalid time value', () => {
  const validDate = new Date('2026-12-10T22:15:00.000Z');
  const mappedValid = mapCaminhaoDoc({
    _id: '507f1f77bcf86cd799439011',
    data: '2026-12-10',
    horario: '22:15',
    registradoEm: validDate,
    quantidadeCaixas: 900,
    valorComissao: 10,
  });
  assert.equal(mappedValid.registradoEm, '2026-12-10T22:15:00.000Z');

  const mappedMissing = mapCaminhaoDoc({
    _id: '507f1f77bcf86cd799439012',
    data: '2026-12-10',
    horario: '23:00',
    registradoEm: undefined,
    quantidadeCaixas: null,
    valorComissao: 5,
  });
  assert.ok(!Number.isNaN(new Date(mappedMissing.registradoEm).getTime()));

  const mappedInvalid = mapCaminhaoDoc({
    _id: '507f1f77bcf86cd799439013',
    data: '2026-12-10',
    horario: '23:10',
    registradoEm: 'data-invalida',
    quantidadeCaixas: null,
    valorComissao: 5,
  });
  assert.ok(!Number.isNaN(new Date(mappedInvalid.registradoEm).getTime()));
});

test('montarDiasExportacao bate exatamente com calcularResumoPeriodo', () => {
  const cfg = {
    ...DEFAULT_CONFIG,
    tipoFechamentoFolha: 'semanal' as const,
    diaSemanaFechamento: 4, // Quinta
    diasFolgaSemana: [6], // Sábado
    metaDiasSemana: 6,
  };
  const inicio = '2026-12-03';
  const fim = '2026-12-09';
  const exps: ExpedienteDTO[] = [
    makeExpediente('2026-12-03', 'trabalhado'),
    makeExpediente('2026-12-04', 'trabalhado'),
    makeExpediente('2026-12-06', 'trabalhado'),
    makeExpediente('2026-12-07', 'trabalhado'),
    makeExpediente('2026-12-08', 'trabalhado'),
    makeExpediente('2026-12-09', 'trabalhado'),
  ];
  const cams: CaminhaoDTO[] = [
    makeCaminhao('2026-12-03', 10),
    makeCaminhao('2026-12-06', 5),
    makeCaminhao('2026-12-06', 10),
  ];

  const resumo = calcularResumoPeriodo(
    {
      modo: 'folha',
      inicio,
      fim,
      dataFechamento: '2026-12-10',
      label: 'Folha Semanal • 03/12 a 09/12',
    },
    exps,
    cams,
    cfg,
    '2026-12-11'
  );
  const dias = montarDiasExportacao(inicio, fim, exps, cams, cfg, '2026-12-11');

  assert.equal(dias.length, 7);
  assert.equal(dias[0].data, '2026-12-03');
  assert.equal(dias[0].ehFechamentoFolha, true);
  assert.equal(dias[2].data, '2026-12-05'); // Sábado
  assert.equal(dias[2].ehFolgaFixa, true);

  const somaDiarias = dias.reduce((acc, d) => acc + d.diariaBase, 0);
  const somaPres = dias.reduce((acc, d) => acc + d.presenteismoDia, 0);
  const somaCom = dias.reduce((acc, d) => acc + d.totalComissoes, 0);
  const somaTotal = dias.reduce((acc, d) => acc + d.totalDia, 0);
  const somaCam = dias.reduce((acc, d) => acc + d.quantidadeCaminhoes, 0);

  assert.equal(somaDiarias, resumo.totalDiarias);
  assert.equal(somaPres, resumo.totalPresenteismo);
  assert.equal(somaCom, resumo.totalComissoes);
  assert.equal(somaTotal, resumo.totalGeral);
  assert.equal(somaCam, resumo.totalCaminhoes);
});

test('buildExcelWorkbook gera 3 abas com totais exatos e respeita incluirCaminhoes=false', async () => {
  const cfg = { ...DEFAULT_CONFIG };
  const inicio = '2026-12-03';
  const fim = '2026-12-09';
  const exps: ExpedienteDTO[] = [
    makeExpediente('2026-12-03', 'trabalhado'),
    makeExpediente('2026-12-04', 'trabalhado'),
    makeExpediente('2026-12-05', 'folga'),
  ];
  const cams: CaminhaoDTO[] = [
    { ...makeCaminhao('2026-12-03', 10), horario: '23:10', quantidadeCaixas: 850, identificacao: 'ABC-1234', botaoLabel: '800+ caixas' },
    { ...makeCaminhao('2026-12-04', 5), horario: '01:20', quantidadeCaixas: 400, identificacao: '', botaoLabel: '< 800 caixas' },
  ];

  const periodo = calcularResumoPeriodo(
    {
      modo: 'folha',
      inicio,
      fim,
      dataFechamento: '2026-12-10',
      label: 'Folha Semanal • 03/12 a 09/12',
    },
    exps,
    cams,
    cfg,
    '2026-12-11'
  );
  const dias = montarDiasExportacao(inicio, fim, exps, cams, cfg, '2026-12-11');

  const payload = {
    geradoEm: '2026-12-11T20:00:00.000Z',
    hojeData: '2026-12-11',
    usuario: { nome: 'Samuel', email: 'samuel@exemplo.com' },
    config: cfg,
    periodo,
    dias,
    caminhoes: cams,
  };

  assert.equal(buildExportFilename(periodo, 'xlsx'), 'folha_2026-12-03_a_2026-12-09.xlsx');
  assert.equal(
    buildExportFilename({ ...periodo, modo: 'calendario', inicio: '2026-12-01' }, 'pdf'),
    'mes_2026-12.pdf'
  );

  const { XLSX, wb } = await buildExcelWorkbook(payload, { incluirCaminhoes: true });
  assert.deepEqual(wb.SheetNames, ['Resumo', 'Diário', 'Caminhões']);

  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
  const parsed = XLSX.read(buf, { type: 'buffer' });
  const diarioRows = XLSX.utils.sheet_to_json<(string | number)[]>(parsed.Sheets['Diário'], { header: 1 });
  // 1 cabeçalho + 7 dias + 1 linha TOTAL = 9
  assert.equal(diarioRows.length, 9);
  assert.equal(diarioRows[3][2], 'Sem Operação'); // 2026-12-05 (folga/desativado)
  assert.equal(diarioRows[4][2], 'Sem Operação'); // 2026-12-06 (domingo/fixa)
  const totalRow = diarioRows[8];
  assert.equal(totalRow[0], 'TOTAL');
  assert.equal(totalRow[2], '2 trab. | 0 falta(s) | 1 sem op.');
  assert.equal(totalRow[3], periodo.totalDiarias);
  assert.equal(totalRow[6], periodo.totalComissoes);
  assert.equal(totalRow[7], periodo.totalGeral);

  const resumoRows = XLSX.utils.sheet_to_json<(string | number)[]>(parsed.Sheets['Resumo'], { header: 1 });
  assert.ok(resumoRows.some((r) => r[0] === 'Dias Sem Operação' && r[1] === 1));
  for (const sheetRows of [resumoRows, diarioRows]) {
    for (const row of sheetRows) {
      for (const cell of row) {
        if (typeof cell === 'string') {
          assert.ok(!/folga/i.test(cell), `Encontrado "folga" inesperado em: ${cell}`);
        }
      }
    }
  }

  const camRows = XLSX.utils.sheet_to_json<(string | number)[]>(parsed.Sheets['Caminhões'], { header: 1 });
  // 1 cabeçalho + 2 caminhões + 1 TOTAL = 4
  assert.equal(camRows.length, 4);
  assert.deepEqual(camRows[0], ['Data', 'Horário', 'Caixas', 'Categoria', 'Doca / ID', 'Comissão (R$)']);
  assert.equal(camRows[3][5], 15);

  const { wb: wbSemCam } = await buildExcelWorkbook(payload, { incluirCaminhoes: false });
  assert.deepEqual(wbSemCam.SheetNames, ['Resumo', 'Diário']);

  // Modo sem valores: omite aba Resumo e colunas monetárias em Diário e Caminhões
  const { wb: wbSemValores } = await buildExcelWorkbook(payload, {
    mostrarValores: false,
    incluirDetalhamentoDiario: true,
    incluirCaminhoes: true,
  });
  assert.deepEqual(wbSemValores.SheetNames, ['Diário', 'Caminhões']);
  const diarioSemVal = XLSX.utils.sheet_to_json<(string | number)[]>(
    wbSemValores.Sheets['Diário'],
    { header: 1 }
  );
  assert.deepEqual(diarioSemVal[0], ['Data', 'Dia', 'Status']);
  const camSemVal = XLSX.utils.sheet_to_json<(string | number)[]>(
    wbSemValores.Sheets['Caminhões'],
    { header: 1 }
  );
  assert.deepEqual(camSemVal[0], ['Data', 'Horário', 'Caixas', 'Categoria', 'Doca / ID']);

  // Modo apenas caminhões sem valores nem detalhamento diário
  const { wb: wbSoCaminhoes } = await buildExcelWorkbook(payload, {
    mostrarValores: false,
    incluirDetalhamentoDiario: false,
    incluirCaminhoes: true,
  });
  assert.deepEqual(wbSoCaminhoes.SheetNames, ['Caminhões']);
});

test('getBrazilTimeHHmm nunca retorna 24:xx na meia-noite e turno noturno mantém dia anterior até o rollover', () => {
  // 2026-12-15 00:15 em São Paulo (UTC-3 = 03:15 UTC)
  const meiaNoite15 = new Date('2026-12-15T03:15:00.000Z');
  const hhmm = getBrazilTimeHHmm(meiaNoite15);
  assert.equal(hhmm, '00:15');
  assert.equal(isValidHHmm(hhmm), true);
  assert.equal(getBrazilTodayStr(meiaNoite15), '2026-12-15');

  // Às 01:30 de 2026-12-15, turno 22:00 -> 06:00 ainda pertence ao expediente de 2026-12-14
  const madrugada = getOperationalShiftInfo('2026-12-15', '01:30', '22:00', '06:00');
  assert.equal(madrugada.operationalDate, '2026-12-14');
  assert.equal(madrugada.inAfterMidnightPortion, true);
  assert.equal(madrugada.shiftEndDate, '2026-12-15');

  // Às 09:00 de 2026-12-15 (rollover), já pertence ao novo expediente 2026-12-15
  const manha = getOperationalShiftInfo('2026-12-15', '09:00', '22:00', '06:00');
  assert.equal(manha.operationalDate, '2026-12-15');
  assert.equal(manha.inAfterMidnightPortion, false);
});

test('buildPdfDocument respeita layout Fechamento de Folha e toggles de seções/valores', async () => {
  const cfg = { ...DEFAULT_CONFIG };
  const inicio = '2026-12-10';
  const fim = '2026-12-16';
  const exps: ExpedienteDTO[] = [
    makeExpediente('2026-12-10', 'trabalhado'),
    makeExpediente('2026-12-11', 'folga'),
  ];
  const cams: CaminhaoDTO[] = [
    {
      ...makeCaminhao('2026-12-10', 10),
      horario: '22:55',
      quantidadeCaixas: 850,
      identificacao: '12',
      botaoLabel: 'Carga Grande',
    },
  ];
  const periodo = calcularResumoPeriodo(
    {
      modo: 'folha',
      inicio,
      fim,
      dataFechamento: '2026-12-17',
      label: 'Folha Semanal • 10/12 a 16/12',
    },
    exps,
    cams,
    cfg,
    '2026-12-17'
  );
  const dias = montarDiasExportacao(inicio, fim, exps, cams, cfg, '2026-12-17');
  const payload = {
    geradoEm: '2026-12-17T18:33:00.000Z',
    hojeData: '2026-12-17',
    usuario: { nome: 'Samuel Sampaio', email: 'samuel@exemplo.com' },
    config: cfg,
    periodo,
    dias,
    caminhoes: cams,
  };

  // 1. Completo
  const fullPdf = await buildPdfDocument(payload, {
    mostrarValores: true,
    incluirDetalhamentoDiario: true,
    incluirCaminhoes: true,
  });
  assert.equal(fullPdf.filename, 'folha_2026-12-10_a_2026-12-16.pdf');
  const fullRaw = fullPdf.doc.output();
  assert.ok(fullRaw.includes('Fechamento de Folha'));
  assert.ok(fullRaw.includes('Doca / ID'));
  assert.ok(!fullRaw.includes('TOTAL A RECEBER'));
  assert.ok(!fullRaw.includes('samuel@exemplo.com'));
  assert.ok(fullRaw.includes('Sem Opera'));
  assert.ok(fullRaw.includes('1 sem op.'));
  assert.ok(!/folga/i.test(fullRaw));

  // 2. Sem valores
  const noValPdf = await buildPdfDocument(payload, {
    mostrarValores: false,
    incluirDetalhamentoDiario: true,
    incluirCaminhoes: true,
  });
  const noValRaw = noValPdf.doc.output();
  assert.ok(noValRaw.includes('Detalhamento Di'));
  assert.ok(!noValRaw.includes('DI\\301RIAS FIXAS') && !noValRaw.includes('R$ 120,00'));

  // 3. Apenas caminhões (sem Detalhamento Diário e sem valores)
  const trucksOnlyPdf = await buildPdfDocument(payload, {
    mostrarValores: false,
    incluirDetalhamentoDiario: false,
    incluirCaminhoes: true,
  });
  const trucksOnlyRaw = trucksOnlyPdf.doc.output();
  assert.ok(trucksOnlyRaw.includes('amentos de Caminh'));
  assert.ok(!trucksOnlyRaw.includes('Detalhamento Di'));
});

test('isValidGuestUserId e getReadUserIds isolam Google e combinam guest com legado local', () => {
  assert.equal(isValidGuestUserId('guest:12345678-abcd-efgh'), true);
  assert.equal(isValidGuestUserId('local'), false);
  assert.equal(isValidGuestUserId(''), false);
  assert.equal(isValidGuestUserId('guest:abc'), false);
  assert.equal(isValidGuestUserId('guest:com espaco!'), false);

  assert.deepEqual(getReadUserIds('guest:12345678-abcd'), [
    'guest:12345678-abcd',
    'local',
  ]);
  assert.deepEqual(getReadUserIds('6b1acf762acaec2ebf514a41'), [
    '6b1acf762acaec2ebf514a41',
  ]);
  assert.deepEqual(getReadUserIds('local'), ['local']);
});

test('dedupeExpedientesForRead prioriza o ID próprio do guest sobre legado local na mesma data', () => {
  const docs = [
    { userId: 'local', data: '2026-12-16', status: 'trabalhado' as const },
    { userId: 'local', data: '2026-12-17', status: 'falta' as const },
    { userId: 'guest:device-1111', data: '2026-12-17', status: 'trabalhado' as const },
    { userId: 'guest:device-1111', data: '2026-12-18', status: 'trabalhado' as const },
  ];

  const deduped = dedupeExpedientesForRead(docs, 'guest:device-1111');
  assert.equal(deduped.length, 3);
  const byDate = new Map(deduped.map((d) => [d.data, d]));
  assert.equal(byDate.get('2026-12-16')?.userId, 'local');
  assert.equal(byDate.get('2026-12-17')?.userId, 'guest:device-1111');
  assert.equal(byDate.get('2026-12-17')?.status, 'trabalhado');
  assert.equal(byDate.get('2026-12-18')?.userId, 'guest:device-1111');
});

test('formatarCaminhoesParaTransferencia gera formato fixo para WhatsApp sem título nem valores', () => {
  const basePayload = {
    geradoEm: '2026-12-22T10:00:00.000Z',
    hojeData: '2026-12-22',
    usuario: { nome: 'Samuel', email: 'samuel@exemplo.com' },
    config: DEFAULT_CONFIG,
    periodo: calcularResumoPeriodo(
      {
        modo: 'folha',
        inicio: '2026-12-17',
        fim: '2026-12-23',
        dataFechamento: '2026-12-24',
        label: 'Folha Semanal • 17/12 a 23/12',
      },
      [],
      [],
      DEFAULT_CONFIG,
      '2026-12-22'
    ),
    dias: [],
    caminhoes: [
      { ...makeCaminhao('2026-12-17', 5), horario: '02:32', botaoLabel: 'Carga Pequena', identificacao: '25' },
      { ...makeCaminhao('2026-12-17', 10), horario: '04:12', botaoLabel: 'Carga Grande', identificacao: 'Doca  12' },
      { ...makeCaminhao('2026-12-18', 5), horario: '22:12', botaoLabel: 'Carga Pequena', identificacao: '01' },
      { ...makeCaminhao('2026-12-18', 5), horario: '23:00', botaoLabel: 'Carga Pequena', identificacao: '' },
    ],
  };

  assert.equal(
    formatarCaminhoesParaTransferencia(basePayload),
    [
      '- 17/12/2026 - 02:32 - Carga Pequena - Doca 25',
      '- 17/12/2026 - 04:12 - Carga Grande - Doca 12',
      '- 18/12/2026 - 22:12 - Carga Pequena - Doca 01',
      '- 18/12/2026 - 23:00 - Carga Pequena',
    ].join('\n')
  );

  assert.equal(
    formatarCaminhoesParaTransferencia({ ...basePayload, caminhoes: [] }),
    ''
  );
});

test('compartilharTexto usa navigator.share somente com text, ignora AbortError e cai no clipboard como fallback', async () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const setMockNavigator = (mock: unknown) => {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      writable: true,
      value: mock,
    });
  };

  try {
    const sample = '- 17/12/2026 - 02:32 - Carga Pequena - Doca 25';

    // 1. navigator.share disponível e resolve -> envia somente { text }
    let receivedPayload: ShareData | null = null;
    setMockNavigator({
      share: async (data: ShareData) => {
        receivedPayload = data;
      },
    });
    const resShared = await compartilharTexto(sample);
    assert.equal(resShared, 'shared');
    assert.deepEqual(receivedPayload, { text: sample });

    // 2. AbortError (usuário fechou menu de compartilhamento) -> retorna 'cancelled'
    setMockNavigator({
      share: async () => {
        const err = new Error('User cancelled');
        err.name = 'AbortError';
        throw err;
      },
    });
    const resCancelled = await compartilharTexto(sample);
    assert.equal(resCancelled, 'cancelled');

    // 3. Sem navigator.share -> fallback para clipboard.writeText
    let copiedText: string | null = null;
    setMockNavigator({
      clipboard: {
        writeText: async (text: string) => {
          copiedText = text;
        },
      },
    });
    const resFallback = await compartilharTexto(sample);
    assert.equal(resFallback, 'copied_fallback');
    assert.equal(copiedText, sample);
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'navigator', originalDescriptor);
    } else {
      delete (globalThis as { navigator?: unknown }).navigator;
    }
  }
});

test('exceção sem_operacao desativa dia, reduz meta e respeita prioridade do usuário se trabalhar', () => {
  const cfg = {
    ...DEFAULT_CONFIG,
    tipoFechamentoFolha: 'semanal' as const,
    diaSemanaFechamento: 4, // Quinta -> semana Qui..Qua
    diasFolgaSemana: [6], // Sábado
    metaDiasSemana: 6,
    valorDiaria: 120,
    valorPresenteismo: 10,
  };
  const excecoes: ExcecaoCalendarioDTO[] = [
    {
      _id: 'ex-24',
      data: '2026-12-24',
      tipo: 'sem_operacao',
      escopoTipo: 'todos',
      horarioInicio: '',
      horarioFim: '',
      cor: 'cyan',
      motivo: 'Véspera de Natal',
      ativo: true,
    },
  ];

  // Sem registro manual no dia 24/12: aparece como 'folga' (origemExcecao) com cor 'cyan' e meta cai de 6 para 5
  const exps5 = [
    makeExpediente('2026-12-25', 'trabalhado'),
    makeExpediente('2026-12-27', 'trabalhado'),
    makeExpediente('2026-12-28', 'trabalhado'),
    makeExpediente('2026-12-29', 'trabalhado'),
    makeExpediente('2026-12-30', 'trabalhado'),
  ];
  const evAuto = avaliarPresenteismoSemana('2026-12-24', exps5, cfg, '2026-12-31', excecoes);
  assert.equal(evAuto.dias[0].data, '2026-12-24');
  assert.equal(evAuto.dias[0].status, 'folga');
  assert.equal(evAuto.dias[0].origemExcecao, true);
  assert.equal(evAuto.dias[0].corDestaque, 'cyan');
  assert.equal(evAuto.metaEfetiva, 5);
  assert.equal(evAuto.status, 'ativo');
  assert.equal(evAuto.valorTotal, 50);

  // Se o colega trabalhou no dia 24/12 e marcou 'trabalhado', a marcação dele TEM PRIORIDADE
  const expsCom24 = [makeExpediente('2026-12-24', 'trabalhado'), ...exps5];
  const evOverride = avaliarPresenteismoSemana('2026-12-24', expsCom24, cfg, '2026-12-31', excecoes);
  assert.equal(evOverride.dias[0].status, 'trabalhado');
  assert.equal(Boolean(evOverride.dias[0].origemExcecao), false);
  assert.equal(evOverride.metaEfetiva, 6);
  assert.equal(evOverride.diasTrabalhados, 6);
  assert.equal(evOverride.valorTotal, 60);
});

test('adiar_pagamento em 23/12 + sem_operacao em 24/12 move QUA 23 para antes de QUI 24 com totais exatos', () => {
  const cfg = {
    ...DEFAULT_CONFIG,
    tipoFechamentoFolha: 'semanal' as const,
    diaSemanaFechamento: 4, // Quinta -> folhas Qui..Qua
    diasFolgaSemana: [6], // Sábado
    metaDiasSemana: 6,
    valorDiaria: 120,
    valorPresenteismo: 10,
    horarioInicioExpediente: '22:00',
    horarioFimExpediente: '06:00',
  };

  const excecoes: ExcecaoCalendarioDTO[] = [
    {
      _id: 'ex-adiar-23',
      data: '2026-12-23',
      tipo: 'adiar_pagamento',
      escopoTipo: 'turno',
      horarioInicio: '22:00',
      horarioFim: '06:00',
      cor: 'amber',
      motivo: 'Pago na próxima folha',
      ativo: true,
    },
    {
      _id: 'ex-semop-24',
      data: '2026-12-24',
      tipo: 'sem_operacao',
      escopoTipo: 'todos',
      horarioInicio: '',
      horarioFim: '',
      cor: 'cyan',
      motivo: 'Sem operação Natal',
      ativo: true,
    },
  ];

  const allExps: ExpedienteDTO[] = [
    // Semana 1: 17/12 (Qui) .. 23/12 (Qua) — 6 dias trabalhados (Sáb 19 folga fixa)
    makeExpediente('2026-12-17', 'trabalhado'),
    makeExpediente('2026-12-18', 'trabalhado'),
    makeExpediente('2026-12-20', 'trabalhado'),
    makeExpediente('2026-12-21', 'trabalhado'),
    makeExpediente('2026-12-22', 'trabalhado'),
    makeExpediente('2026-12-23', 'trabalhado'),
    // Semana 2: 24/12 (Qui) .. 30/12 (Qua) — 24 sem_operacao, 25..30 trabalhados (5 dias)
    makeExpediente('2026-12-25', 'trabalhado'),
    makeExpediente('2026-12-27', 'trabalhado'),
    makeExpediente('2026-12-28', 'trabalhado'),
    makeExpediente('2026-12-29', 'trabalhado'),
    makeExpediente('2026-12-30', 'trabalhado'),
  ];

  const allCams: CaminhaoDTO[] = [
    makeCaminhao('2026-12-22', 10),
    makeCaminhao('2026-12-23', 15), // Deve sair da folha 1 e entrar na folha 2
    makeCaminhao('2026-12-28', 20),
  ];

  // Folha 1 (17/12 a 23/12): paga 5 dias (17, 18, 20, 21, 22) + R$ 10 comissão; 23 marcado como adiado
  const sem1 = calcularResumoSemana('2026-12-17', allExps, allCams, cfg, '2026-12-31', excecoes);
  assert.equal(sem1.presenteismo.metaEfetiva, 5);
  assert.equal(sem1.presenteismo.status, 'ativo');
  assert.equal(sem1.totalDiarias, 5 * 120);
  assert.equal(sem1.totalPresenteismo, 5 * 10);
  assert.equal(sem1.totalComissoes, 10);
  assert.equal(sem1.totalGeral, 660);
  assert.equal(sem1.presenteismo.dias[6].data, '2026-12-23');
  assert.equal(sem1.presenteismo.dias[6].adiadoParaProximaFolha, true);
  assert.equal(sem1.presenteismo.dias[6].corDestaque, 'amber');

  const per1 = calcularResumoPeriodo(
    { modo: 'folha', inicio: '2026-12-17', fim: '2026-12-23', dataFechamento: '2026-12-24' },
    allExps,
    allCams,
    cfg,
    '2026-12-31',
    excecoes
  );
  assert.equal(per1.totalGeral, 660);
  assert.equal(per1.totalCaminhoes, 1);

  // Folha 2 (24/12 a 30/12): 8 dias exibidos começando por QUA 23 antes de QUI 24!
  const sem2 = calcularResumoSemana('2026-12-24', allExps, allCams, cfg, '2026-12-31', excecoes);
  assert.equal(sem2.presenteismo.dias.length, 8);
  assert.equal(sem2.presenteismo.dias[0].data, '2026-12-23');
  assert.equal(sem2.presenteismo.dias[0].diaSemanaLabel, 'Qua');
  assert.equal(sem2.presenteismo.dias[0].transferidoDaFolhaAnterior, true);
  assert.equal(sem2.presenteismo.dias[0].corDestaque, 'amber');
  assert.equal(sem2.presenteismo.dias[1].data, '2026-12-24');
  assert.equal(sem2.presenteismo.dias[1].status, 'folga');
  assert.equal(sem2.presenteismo.dias[1].corDestaque, 'cyan');
  assert.equal(sem2.presenteismo.metaEfetiva, 6); // 6 - 0 + 1 (23) - 1 (24) = 6
  assert.equal(sem2.presenteismo.diasTrabalhados, 6); // 23 + 25,27,28,29,30
  assert.equal(sem2.totalDiarias, 6 * 120);
  assert.equal(sem2.totalPresenteismo, 6 * 10);
  assert.equal(sem2.totalComissoes, 35); // 15 (dia 23) + 20 (dia 28)
  assert.equal(sem2.totalGeral, 815);

  const per2 = calcularResumoPeriodo(
    { modo: 'folha', inicio: '2026-12-24', fim: '2026-12-30', dataFechamento: '2026-12-31' },
    allExps,
    allCams,
    cfg,
    '2026-12-31',
    excecoes
  );
  assert.equal(per2.totalGeral, 815);
  assert.equal(per2.totalCaminhoes, 2);

  // Soma das duas folhas == 11 diárias + 11 presenteísmos + R$ 45 comissões = R$ 1.475,00 (zero centavos perdidos!)
  assert.equal(per1.totalGeral + per2.totalGeral, 11 * 120 + 11 * 10 + 45);

  // Exportação bate centavo por centavo com per1 e per2
  const diasExp2 = montarDiasExportacao('2026-12-24', '2026-12-30', allExps, allCams, cfg, '2026-12-31', excecoes, 'folha');
  assert.equal(diasExp2.length, 8);
  assert.equal(diasExp2[0].data, '2026-12-23');
  assert.equal(diasExp2[0].transferidoDaFolhaAnterior, true);
  assert.equal(diasExp2.reduce((s, d) => s + d.totalDia, 0), per2.totalGeral);
});

test('excecaoAplicaAoUsuario filtra corretamente por escopo turno vs todos', () => {
  const turnoNoite = { horarioInicioExpediente: '22:00', horarioFimExpediente: '06:00' };
  const turnoDia = { horarioInicioExpediente: '07:00', horarioFimExpediente: '15:00' };

  const exTodos: ExcecaoCalendarioDTO = {
    _id: '1',
    data: '2026-12-24',
    tipo: 'sem_operacao',
    escopoTipo: 'todos',
    horarioInicio: '',
    horarioFim: '',
    cor: 'violet',
    motivo: '',
    ativo: true,
  };
  const exNoite: ExcecaoCalendarioDTO = {
    _id: '2',
    data: '2026-12-23',
    tipo: 'adiar_pagamento',
    escopoTipo: 'turno',
    horarioInicio: '22:00',
    horarioFim: '06:00',
    cor: 'amber',
    motivo: '',
    ativo: true,
  };
  const exPausada: ExcecaoCalendarioDTO = { ...exTodos, _id: '3', ativo: false };

  assert.equal(excecaoAplicaAoUsuario(exTodos, turnoNoite), true);
  assert.equal(excecaoAplicaAoUsuario(exTodos, turnoDia), true);
  assert.equal(excecaoAplicaAoUsuario(exNoite, turnoNoite), true);
  assert.equal(excecaoAplicaAoUsuario(exNoite, turnoDia), false);
  assert.equal(excecaoAplicaAoUsuario(exPausada, turnoNoite), false);
});

test('isAllowedOrigin permite Vercel, localhost em qualquer porta, VERCEL_URL e ALLOWED_ORIGINS e bloqueia terceiros', () => {
  assert.equal(isAllowedOrigin(undefined, {}), true);
  assert.equal(isAllowedOrigin('https://controle-diarista-eta.vercel.app', {}), true);
  assert.equal(isAllowedOrigin('https://controle-diarista-eta.vercel.app/', {}), true);
  assert.equal(isAllowedOrigin('http://localhost:5173', {}), true);
  assert.equal(isAllowedOrigin('http://localhost:3001', {}), true);
  assert.equal(isAllowedOrigin('https://localhost:8443', {}), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:4173', {}), true);
  assert.equal(isAllowedOrigin('http://[::1]:8080', {}), true);
  assert.equal(
    isAllowedOrigin('https://preview-abc.vercel.app', {
      VERCEL_URL: 'preview-abc.vercel.app',
    }),
    true
  );
  assert.equal(
    isAllowedOrigin('https://meu-dominio.com.br', {
      ALLOWED_ORIGINS: 'https://outro.com, https://meu-dominio.com.br/',
    }),
    true
  );

  // Origens externas devem ser bloqueadas
  assert.equal(isAllowedOrigin('https://evil.com', {}), false);
  assert.equal(isAllowedOrigin('https://controle-diarista-eta.vercel.app.evil.com', {}), false);
  assert.equal(isAllowedOrigin('http://localhost.evil.com', {}), false);
});

test('resolveActiveShiftSelection abre Extra durante o turno extra e muda automaticamente ao entrar no turno normal', () => {
  const cfg = {
    horarioInicioExpediente: '22:00',
    horarioFimExpediente: '06:00',
  };
  const extras = [
    {
      _id: 'ex-t1-31',
      data: '2026-12-31',
      horarioInicio: '06:00',
      horarioFim: '14:20',
    },
  ];

  // Às 09:15 do dia 31/12 está dentro do Extra T1 (06:00-14:20) -> abre Extra T1
  assert.deepEqual(resolveActiveShiftSelection('2026-12-31', '09:15', cfg, extras), {
    data: '2026-12-31',
    extraId: 'ex-t1-31',
  });

  // Às 22:00 do dia 31/12 entrou no turno normal (22:00-06:00) -> muda automaticamente para o turno normal!
  assert.deepEqual(resolveActiveShiftSelection('2026-12-31', '22:00', cfg, extras), {
    data: '2026-12-31',
    extraId: null,
  });

  // Às 02:30 do dia 01/01 ainda está no turno normal de 31/12 -> mantém turno normal de 31/12
  assert.deepEqual(resolveActiveShiftSelection('2027-01-01', '02:30', cfg, extras), {
    data: '2026-12-31',
    extraId: null,
  });

  // Às 18:00 do dia 31/12 está fora de ambos -> abre turno normal de 31/12
  assert.deepEqual(resolveActiveShiftSelection('2026-12-31', '18:00', cfg, extras), {
    data: '2026-12-31',
    extraId: null,
  });
});

test('buildDaySlots ordena cronologicamente 31/12 Extra (T1) antes de 31/12 Normal (T3)', () => {
  const slots = buildDaySlots(
    '2026-12-31',
    { horarioInicioExpediente: '22:00' },
    [
      {
        _id: 'ex-t1',
        data: '2026-12-31',
        turnoCodigo: 'T1',
        horarioInicio: '06:00',
      },
    ]
  );

  assert.equal(slots.length, 2);
  assert.deepEqual(slots[0], { data: '2026-12-31', extraId: 'ex-t1', label: 'Extra T1' });
  assert.deepEqual(slots[1], { data: '2026-12-31', extraId: null });
});

test('extras somam diária + presenteísmo + comissões separadamente sem mascarar falta na meta', () => {
  const cfg = {
    ...DEFAULT_CONFIG,
    tipoFechamentoFolha: 'semanal' as const,
    diaSemanaFechamento: 4, // Qui..Qua
    diasFolgaSemana: [6, 7],
    metaDiasSemana: 5,
    valorDiaria: 120,
    valorPresenteismo: 10,
  };
  const exps: ExpedienteDTO[] = [
    makeExpediente('2026-12-31', 'trabalhado'),
    makeExpediente('2027-01-01', 'trabalhado'),
  ];
  const extras: TurnoExtraDTO[] = [
    {
      _id: 'ex-t1-31',
      data: '2026-12-31',
      turnoCodigo: 'T1',
      horarioInicio: '06:00',
      horarioFim: '14:20',
      diariaBase: 120,
      observacoes: 'Dobrada',
    },
  ];
  const cams: CaminhaoDTO[] = [
    { ...makeCaminhao('2026-12-31', 5), extraId: 'ex-t1-31' }, // Extra
    { ...makeCaminhao('2026-12-31', 10), extraId: null }, // Normal
  ];

  // Em andamento: 2 normais + 1 extra = 2*120 (diárias) + 120 (extra) + 3*10 (pres) + 15 (comissões) = 405
  const sem = calcularResumoSemana('2026-12-31', exps, cams, cfg, '2027-01-02', [], extras);
  assert.equal(sem.presenteismo.diasTrabalhados, 2); // extra NÃO conta como dia normal na meta
  assert.equal(sem.presenteismo.quantidadeExtras, 1);
  assert.equal(sem.totalDiarias, 240);
  assert.equal(sem.totalExtras, 120);
  assert.equal(sem.quantidadeExtras, 1);
  assert.equal(sem.totalPresenteismo, 30);
  assert.equal(sem.totalComissoes, 15);
  assert.equal(sem.totalGeral, 405);

  const per = calcularResumoPeriodo(
    { modo: 'folha', inicio: '2026-12-31', fim: '2027-01-06', dataFechamento: '2027-01-07' },
    exps,
    cams,
    cfg,
    '2027-01-02',
    [],
    extras
  );
  assert.equal(per.totalGeral, 405);
  assert.equal(per.totalExtras, 120);
  assert.equal(per.quantidadeExtras, 1);

  const diasExp = montarDiasExportacao(
    '2026-12-31',
    '2027-01-06',
    exps,
    cams,
    cfg,
    '2027-01-02',
    [],
    'folha',
    extras
  );
  // Dia 31/12 tem 2 linhas: Extra (T1 06:00) ANTES de Normal (T3 22:00)
  assert.equal(diasExp[0].data, '2026-12-31');
  assert.equal(diasExp[0].ehExtra, true);
  assert.equal(diasExp[0].turnoCodigo, 'T1');
  assert.equal(diasExp[0].totalComissoes, 5);
  assert.equal(diasExp[1].data, '2026-12-31');
  assert.equal(Boolean(diasExp[1].ehExtra), false);
  assert.equal(diasExp[1].totalComissoes, 10);
  assert.equal(diasExp.reduce((s, d) => s + d.totalDia, 0), per.totalGeral);

  // Com 1 falta em dia normal: presenteísmo zera para TODOS (inclusive para o extra!)
  const expsComFalta: ExpedienteDTO[] = [...exps, makeExpediente('2027-01-04', 'falta')];
  const semFalta = calcularResumoSemana('2026-12-31', expsComFalta, cams, cfg, '2027-01-05', [], extras);
  assert.equal(semFalta.presenteismo.status, 'perdido');
  assert.equal(semFalta.totalPresenteismo, 0);
  assert.equal(semFalta.totalExtras, 120); // mantém diária do extra
});
