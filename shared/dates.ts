import type {
  AnaliseTurnoDTO,
  CodigoTurnoExtra,
  ConfiguracaoDTO,
  SlotTurnoRef,
  TurnoExtraDTO,
  TurnoInfoDTO,
} from './types.js';

const BRAZIL_TZ = 'America/Sao_Paulo';

export const SHORT_WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;

export const WEEKDAY_FULL_LABELS_ISO = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
] as const;

export function getWeekdayLabelISO(isoDay: number, short = false): string {
  const idx = Math.max(1, Math.min(7, Math.trunc(isoDay || 1))) - 1;
  return short ? SHORT_WEEKDAY_LABELS[idx] : WEEKDAY_FULL_LABELS_ISO[idx];
}

export function getShortWeekdayLabelForDate(dateStr: string): string {
  return SHORT_WEEKDAY_LABELS[getDayOfWeekISO(dateStr) - 1];
}

export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export function isValidDateStr(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidHHmm(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function parseHHmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToHHmm(totalMinutes: number): string {
  const norm = ((Math.trunc(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseDateStr(dateStr: string): { year: number; month: number; day: number } {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

export function formatDateStr(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toUtcNoon(dateStr: string): Date {
  const { year, month, day } = parseDateStr(dateStr);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

function fromUtcNoon(dt: Date): string {
  return formatDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(dateStr: string, days: number): string {
  const dt = toUtcNoon(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUtcNoon(dt);
}

export function diffDays(startStr: string, endStr: string): number {
  const a = toUtcNoon(startStr).getTime();
  const b = toUtcNoon(endStr).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function compareDateStr(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function getBrazilTodayStr(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BRAZIL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function getBrazilTimeHHmm(now: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    timeZone: BRAZIL_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted;
}

export function isOvernightShift(inicioHHmm: string, fimHHmm: string): boolean {
  if (!isValidHHmm(inicioHHmm) || !isValidHHmm(fimHHmm)) return false;
  return parseHHmmToMinutes(inicioHHmm) > parseHHmmToMinutes(fimHHmm);
}

/**
 * Analisa automaticamente se um turno cobre 1 dia ou 2 dias (vira a meia-noite)
 * e calcula sua duração e horário de virada.
 */
export function analisarTurno(inicioHHmm: string, fimHHmm: string): AnaliseTurnoDTO {
  if (!isValidHHmm(inicioHHmm) || !isValidHHmm(fimHHmm)) {
    return {
      valido: false,
      isOvernight: false,
      diasCobertos: 1,
      duracaoMinutos: 0,
      duracaoFormatada: '',
      rolloverHHmm: '00:00',
      erro: 'Informe os horários de entrada e saída.',
    };
  }

  const startMin = parseHHmmToMinutes(inicioHHmm);
  const endMin = parseHHmmToMinutes(fimHHmm);

  if (startMin === endMin) {
    return {
      valido: false,
      isOvernight: false,
      diasCobertos: 1,
      duracaoMinutos: 0,
      duracaoFormatada: '',
      rolloverHHmm: '00:00',
      erro: 'O horário de entrada e saída não podem ser iguais.',
    };
  }

  const isOvernight = startMin > endMin;
  const diasCobertos = isOvernight ? 2 : 1;
  const duracaoMinutos = isOvernight ? 1440 - startMin + endMin : endMin - startMin;
  const horas = Math.floor(duracaoMinutos / 60);
  const mins = duracaoMinutos % 60;
  const duracaoFormatada = mins === 0 ? `${horas}h` : `${horas}h ${mins}min`;
  const rolloverHHmm = isOvernight
    ? minutesToHHmm(getShiftRolloverMinutes(inicioHHmm, fimHHmm))
    : '00:00';

  return {
    valido: true,
    isOvernight,
    diasCobertos,
    duracaoMinutos,
    duracaoFormatada,
    rolloverHHmm,
  };
}

/**
 * Para turnos noturnos (ex.: 22:00 -> 06:00), define até qual horário da manhã
 * o turno da noite anterior ainda está ativo (margem de até 3h ou metade do intervalo diurno).
 * Ex.: 22:00 -> 06:00 dá rollover às 09:00.
 */
export function getShiftRolloverMinutes(inicioHHmm: string, fimHHmm: string): number {
  if (!isOvernightShift(inicioHHmm, fimHHmm)) return 0;
  const startMin = parseHHmmToMinutes(inicioHHmm);
  const endMin = parseHHmmToMinutes(fimHHmm);
  return endMin + Math.min(180, Math.floor((startMin - endMin) / 2));
}

/**
 * Resolve qual data operacional de expediente está ativa para o par (dataCalendario, horaAtual)
 * considerando turnos noturnos que cobrem dois dias (ex.: 22:00 até 06:00).
 */
export function getOperationalShiftInfo(
  calendarDateStr: string,
  currentHHmm: string,
  inicioHHmm: string,
  fimHHmm: string
): TurnoInfoDTO {
  const safeStart = isValidHHmm(inicioHHmm) ? inicioHHmm : '22:00';
  const safeEnd = isValidHHmm(fimHHmm) ? fimHHmm : '06:00';
  const safeNow = isValidHHmm(currentHHmm) ? currentHHmm : '12:00';

  const overnight = isOvernightShift(safeStart, safeEnd);
  const rolloverMin = getShiftRolloverMinutes(safeStart, safeEnd);
  const nowMin = parseHHmmToMinutes(safeNow);

  const inAfterMidnightPortion = overnight && nowMin < rolloverMin;
  const operationalDate = inAfterMidnightPortion
    ? addDays(calendarDateStr, -1)
    : calendarDateStr;
  const shiftEndDate = overnight ? addDays(operationalDate, 1) : operationalDate;

  return {
    operationalDate,
    shiftEndDate,
    isOvernight: overnight,
    inAfterMidnightPortion,
    horarioInicio: safeStart,
    horarioFim: safeEnd,
    rolloverHHmm: minutesToHHmm(rolloverMin),
  };
}

/**
 * Calcula o timestamp real (Date) de um caminhão pertencente ao expediente `shiftData`,
 * garantindo que horários da madrugada (ex.: 01:30 num turno 22:00-06:00) fiquem
 * cronologicamente depois dos horários da noite (ex.: 23:45).
 */
export function computeTruckRecordedAt(
  shiftData: string,
  horarioHHmm: string,
  inicioHHmm: string,
  fimHHmm: string
): Date {
  const safeHorario = isValidHHmm(horarioHHmm) ? horarioHHmm : '12:00';
  const overnight = isOvernightShift(inicioHHmm, fimHHmm);
  const rolloverMin = getShiftRolloverMinutes(inicioHHmm, fimHHmm);
  const horarioMin = parseHHmmToMinutes(safeHorario);

  const realDate =
    overnight && horarioMin < rolloverMin ? addDays(shiftData, 1) : shiftData;

  return new Date(`${realDate}T${safeHorario}:00-03:00`);
}

/**
 * Retorna 1 (Segunda) até 7 (Domingo) no padrão ISO.
 */
export function getDayOfWeekISO(dateStr: string): number {
  const jsDay = toUtcNoon(dateStr).getUTCDay(); // 0=Dom..6=Sáb
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Retorna a Segunda-feira (YYYY-MM-DD) da semana ISO da data fornecida.
 */
export function getWeekStart(dateStr: string): string {
  const isoDay = getDayOfWeekISO(dateStr);
  return addDays(dateStr, -(isoDay - 1));
}

/**
 * Retorna os 6 dias operacionais (Segunda a Sábado).
 */
export function getOperationalWeekDates(weekStart: string): string[] {
  return Array.from({ length: 6 }, (_, i) => addDays(weekStart, i));
}

/**
 * Retorna todos os 7 dias (Segunda a Domingo).
 */
export function getFullWeekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function getDaysInMonth(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0, 12, 0, 0)).getUTCDate();
}

export function clampDayInMonth(year: number, month1to12: number, targetDay: number): number {
  const maxDays = getDaysInMonth(year, month1to12);
  return Math.max(1, Math.min(maxDays, Math.trunc(targetDay)));
}

export function getClosingDateForMonth(
  year: number,
  month1to12: number,
  diaFechamentoFolha: number
): string {
  const day = clampDayInMonth(year, month1to12, diaFechamentoFolha);
  return formatDateStr(year, month1to12, day);
}

export function isPayrollClosingDate(dateStr: string, diaFechamentoFolha: number): boolean {
  const { year, month } = parseDateStr(dateStr);
  return dateStr === getClosingDateForMonth(year, month, diaFechamentoFolha);
}

export function shiftYearMonth(
  year: number,
  month1to12: number,
  deltaMonths: number
): { year: number; month: number } {
  const dt = new Date(Date.UTC(year, month1to12 - 1 + deltaMonths, 1, 12, 0, 0));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
}

export interface PayrollCycleBounds {
  inicio: string;
  fim: string;
  dataFechamento: string;
  mesReferencia: { year: number; month: number };
}

/**
 * Calcula os limites do ciclo de folha de pagamento vigente para refDateStr.
 */
export function getPayrollCycleBounds(
  refDateStr: string,
  diaFechamentoFolha: number
): PayrollCycleBounds {
  const { year, month } = parseDateStr(refDateStr);
  const closingThisMonth = getClosingDateForMonth(year, month, diaFechamentoFolha);

  if (refDateStr <= closingThisMonth) {
    const prev = shiftYearMonth(year, month, -1);
    const prevClosing = getClosingDateForMonth(prev.year, prev.month, diaFechamentoFolha);
    return {
      inicio: addDays(prevClosing, 1),
      fim: closingThisMonth,
      dataFechamento: closingThisMonth,
      mesReferencia: { year, month },
    };
  }

  const next = shiftYearMonth(year, month, 1);
  const nextClosing = getClosingDateForMonth(next.year, next.month, diaFechamentoFolha);
  return {
    inicio: addDays(closingThisMonth, 1),
    fim: nextClosing,
    dataFechamento: nextClosing,
    mesReferencia: next,
  };
}

export function getCalendarMonthBounds(
  year: number,
  month1to12: number
): { inicio: string; fim: string } {
  const lastDay = getDaysInMonth(year, month1to12);
  return {
    inicio: formatDateStr(year, month1to12, 1),
    fim: formatDateStr(year, month1to12, lastDay),
  };
}

export function shiftPayrollCycle(
  refDateStr: string,
  diaFechamentoFolha: number,
  deltaMonths: number
): PayrollCycleBounds {
  const current = getPayrollCycleBounds(refDateStr, diaFechamentoFolha);
  const shifted = shiftYearMonth(current.mesReferencia.year, current.mesReferencia.month, deltaMonths);
  const closingTarget = getClosingDateForMonth(shifted.year, shifted.month, diaFechamentoFolha);
  return getPayrollCycleBounds(closingTarget, diaFechamentoFolha);
}

export interface WeeklyPayrollCycleBounds {
  inicio: string;
  fim: string;
  dataFechamento: string;
}

/**
 * Calcula os limites do ciclo semanal de 7 dias conforme o dia de fechamento (`diaSemanaFechamento`: 1=Seg .. 7=Dom).
 * - Turno diurno (`isOvernight = false`): último expediente é no próprio `diaSemanaFechamento`.
 * - Turno noturno (`isOvernight = true`, ex.: 22:00 -> 06:00): o último expediente que fecha/recebe
 *   no `diaSemanaFechamento` (ex.: Quinta) é o que começa na véspera (ex.: Quarta 22h -> Quinta 06h).
 *   Logo, a semana operacional vai de Quinta (`inicio`) até Quarta (`fim`), e `dataFechamento` é a Quinta seguinte.
 */
export function getWeeklyPayrollCycleBounds(
  refDateStr: string,
  diaSemanaFechamento: number,
  isOvernight: boolean = false
): WeeklyPayrollCycleBounds {
  const closingIso = Math.max(1, Math.min(7, Math.trunc(diaSemanaFechamento || 6)));
  const lastShiftIso = isOvernight
    ? ((closingIso - 2 + 7) % 7) + 1
    : closingIso;
  const isoDay = getDayOfWeekISO(refDateStr);
  const deltaToLast = (lastShiftIso - isoDay + 7) % 7;
  const fim = addDays(refDateStr, deltaToLast);
  const inicio = addDays(fim, -6);
  const dataFechamento = isOvernight ? addDays(fim, 1) : fim;
  return {
    inicio,
    fim,
    dataFechamento,
  };
}

type PayrollClosingConfig = Pick<
  ConfiguracaoDTO,
  'tipoFechamentoFolha' | 'diaFechamentoFolha' | 'diaSemanaFechamento'
> & {
  horarioInicioExpediente?: string;
  horarioFimExpediente?: string;
};

export type OperationalWeekConfig = Pick<
  ConfiguracaoDTO,
  'tipoFechamentoFolha' | 'diaSemanaFechamento'
> & {
  horarioInicioExpediente?: string;
  horarioFimExpediente?: string;
};

function isConfigOvernight(config: {
  horarioInicioExpediente?: string;
  horarioFimExpediente?: string;
}): boolean {
  return Boolean(
    config.horarioInicioExpediente &&
      config.horarioFimExpediente &&
      isOvernightShift(
        config.horarioInicioExpediente,
        config.horarioFimExpediente
      )
  );
}

export function getOperationalWeekStart(
  dateStr: string,
  config: OperationalWeekConfig
): string {
  if (config.tipoFechamentoFolha === 'semanal') {
    return getWeeklyPayrollCycleBounds(
      dateStr,
      config.diaSemanaFechamento,
      isConfigOvernight(config)
    ).inicio;
  }
  return getWeekStart(dateStr);
}

export function getOperationalWeekBounds(
  dateStr: string,
  config: OperationalWeekConfig
): { inicio: string; fim: string; datas: string[] } {
  const inicio = getOperationalWeekStart(dateStr, config);
  const fim = addDays(inicio, 6);
  const datas = Array.from({ length: 7 }, (_, i) => addDays(inicio, i));
  return { inicio, fim, datas };
}

export function getActivePayrollCycleBounds(
  refDateStr: string,
  config: PayrollClosingConfig
): { inicio: string; fim: string; dataFechamento: string } {
  if (config.tipoFechamentoFolha === 'semanal') {
    return getWeeklyPayrollCycleBounds(
      refDateStr,
      config.diaSemanaFechamento,
      isConfigOvernight(config)
    );
  }
  const monthly = getPayrollCycleBounds(refDateStr, config.diaFechamentoFolha);
  return {
    inicio: monthly.inicio,
    fim: monthly.fim,
    dataFechamento: monthly.dataFechamento,
  };
}

export function shiftActivePayrollCycle(
  refDateStr: string,
  config: PayrollClosingConfig,
  delta: number
): { inicio: string; fim: string; dataFechamento: string } {
  if (config.tipoFechamentoFolha === 'semanal') {
    const overnight = isConfigOvernight(config);
    const current = getWeeklyPayrollCycleBounds(
      refDateStr,
      config.diaSemanaFechamento,
      overnight
    );
    const shiftedLastShift = addDays(current.fim, delta * 7);
    return getWeeklyPayrollCycleBounds(
      shiftedLastShift,
      config.diaSemanaFechamento,
      overnight
    );
  }
  const shifted = shiftPayrollCycle(refDateStr, config.diaFechamentoFolha, delta);
  return {
    inicio: shifted.inicio,
    fim: shifted.fim,
    dataFechamento: shifted.dataFechamento,
  };
}

export function isPayrollClosingDateByConfig(
  dateStr: string,
  config: PayrollClosingConfig
): boolean {
  if (config.tipoFechamentoFolha === 'semanal') {
    const targetIso = Math.max(
      1,
      Math.min(7, Math.trunc(config.diaSemanaFechamento || 6))
    );
    return getDayOfWeekISO(dateStr) === targetIso;
  }
  return isPayrollClosingDate(dateStr, config.diaFechamentoFolha);
}

export function getClosingDatesInMonth(
  year: number,
  month1to12: number,
  config: PayrollClosingConfig
): string[] {
  if (config.tipoFechamentoFolha === 'semanal') {
    const targetIso = Math.max(
      1,
      Math.min(7, Math.trunc(config.diaSemanaFechamento || 6))
    );
    const totalDays = getDaysInMonth(year, month1to12);
    const matches: string[] = [];
    for (let day = 1; day <= totalDays; day += 1) {
      const dateStr = formatDateStr(year, month1to12, day);
      if (getDayOfWeekISO(dateStr) === targetIso) {
        matches.push(dateStr);
      }
    }
    return matches;
  }

  return [getClosingDateForMonth(year, month1to12, config.diaFechamentoFolha)];
}

export function formatShortDateBR(dateStr: string): string {
  const { month, day } = parseDateStr(dateStr);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

export function formatFullDateBR(dateStr: string): string {
  const { year, month, day } = parseDateStr(dateStr);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

export interface TurnoExtraPreset {
  codigo: CodigoTurnoExtra;
  label: string;
  horarioInicio: string;
  horarioFim: string;
}

export const TURNOS_EXTRA_PRESETS: Record<CodigoTurnoExtra, TurnoExtraPreset> = {
  T1: {
    codigo: 'T1',
    label: 'T1 • Manhã',
    horarioInicio: '06:00',
    horarioFim: '14:20',
  },
  T2: {
    codigo: 'T2',
    label: 'T2 • Tarde',
    horarioInicio: '14:20',
    horarioFim: '22:20',
  },
  T3: {
    codigo: 'T3',
    label: 'T3 • Noite',
    horarioInicio: '22:00',
    horarioFim: '06:00',
  },
};

export function isTimeInsideShiftWindow(
  horaHHmm: string,
  inicioHHmm: string,
  fimHHmm: string
): boolean {
  const nowMin = parseHHmmToMinutes(horaHHmm);
  const startMin = parseHHmmToMinutes(inicioHHmm);
  const endMin = parseHHmmToMinutes(fimHHmm);
  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin;
  }
  return nowMin >= startMin || nowMin < endMin;
}

/**
 * Resolve automaticamente qual turno está ativo agora no celular:
 * 1. Se o horário atual está dentro do turno normal -> SEMPRE abre o turno normal (evita lançar no extra).
 * 2. Se fora do turno normal, mas dentro da janela de algum Extra -> abre o Extra ativo.
 * 3. Caso contrário -> abre o turno normal operacional.
 */
export function resolveActiveShiftSelection(
  calendarDateStr: string,
  currentHHmm: string,
  config: Pick<ConfiguracaoDTO, 'horarioInicioExpediente' | 'horarioFimExpediente'>,
  extras: Pick<TurnoExtraDTO, '_id' | 'data' | 'horarioInicio' | 'horarioFim'>[] = []
): SlotTurnoRef {
  const safeNow = isValidHHmm(currentHHmm) ? currentHHmm : '12:00';
  const normalInfo = getOperationalShiftInfo(
    calendarDateStr,
    safeNow,
    config.horarioInicioExpediente,
    config.horarioFimExpediente
  );

  // Prioridade 1: dentro da janela do turno normal
  if (
    isTimeInsideShiftWindow(
      safeNow,
      config.horarioInicioExpediente,
      config.horarioFimExpediente
    )
  ) {
    return { data: normalInfo.operationalDate, extraId: null };
  }

  // Prioridade 2: dentro da janela de algum turno extra
  const nowMin = parseHHmmToMinutes(safeNow);
  const prevDate = addDays(calendarDateStr, -1);
  for (const ex of extras) {
    const startMin = parseHHmmToMinutes(ex.horarioInicio);
    const endMin = parseHHmmToMinutes(ex.horarioFim);
    if (startMin < endMin) {
      if (ex.data === calendarDateStr && nowMin >= startMin && nowMin < endMin) {
        return { data: ex.data, extraId: ex._id };
      }
    } else if (startMin > endMin) {
      if (
        (ex.data === calendarDateStr && nowMin >= startMin) ||
        (ex.data === prevDate && nowMin < endMin)
      ) {
        return { data: ex.data, extraId: ex._id };
      }
    }
  }

  // Prioridade 3: fora de ambos
  return { data: normalInfo.operationalDate, extraId: null };
}

/**
 * Monta os slots cronológicos de um dia (turno normal + extras daquele dia),
 * ordenados pelo horário de início para que `<` e `>` façam:
 * 30/12 (T3) -> 31/12 Extra (T1) -> 31/12 (T3) -> 01/01 (T3).
 */
export function buildDaySlots(
  data: string,
  config: Pick<ConfiguracaoDTO, 'horarioInicioExpediente'>,
  extrasDoDia: Pick<TurnoExtraDTO, '_id' | 'data' | 'turnoCodigo' | 'horarioInicio'>[] = []
): SlotTurnoRef[] {
  const entries: Array<{
    data: string;
    extraId: string | null;
    label?: string;
    startMin: number;
    isExtra: boolean;
    code: string;
  }> = [
    {
      data,
      extraId: null,
      startMin: parseHHmmToMinutes(config.horarioInicioExpediente || '22:00'),
      isExtra: false,
      code: '',
    },
    ...extrasDoDia
      .filter((e) => e.data === data)
      .map((e) => ({
        data: e.data,
        extraId: e._id,
        label: `Extra ${e.turnoCodigo}`,
        startMin: parseHHmmToMinutes(e.horarioInicio || '06:00'),
        isExtra: true,
        code: e.turnoCodigo,
      })),
  ];

  entries.sort((a, b) => {
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    if (a.isExtra !== b.isExtra) return a.isExtra ? 1 : -1;
    return a.code.localeCompare(b.code);
  });

  return entries.map(({ data: d, extraId, label }) => ({
    data: d,
    extraId,
    ...(label ? { label } : {}),
  }));
}
