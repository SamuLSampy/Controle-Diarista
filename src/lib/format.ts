import { MONTH_NAMES_PT, parseDateStr } from '../../shared/dates';

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatBRL(value: number): string {
  return brlFormatter.format(Number.isFinite(value) ? value : 0);
}

const WEEKDAY_SHORT_BY_JS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAY_LONG_BY_JS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];
const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function utcNoonFromStr(dateStr: string): Date {
  const { year, month, day } = parseDateStr(dateStr);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

export function formatDateShortLabel(dateStr: string): string {
  const dt = utcNoonFromStr(dateStr);
  const wd = WEEKDAY_SHORT_BY_JS[dt.getUTCDay()];
  const day = String(dt.getUTCDate()).padStart(2, '0');
  const mon = MONTH_SHORT_PT[dt.getUTCMonth()];
  return `${wd}, ${day} ${mon}`;
}

export function formatDateLongLabel(dateStr: string): string {
  const dt = utcNoonFromStr(dateStr);
  const wd = WEEKDAY_LONG_BY_JS[dt.getUTCDay()];
  const day = String(dt.getUTCDate()).padStart(2, '0');
  const mon = MONTH_NAMES_PT[dt.getUTCMonth()];
  return `${wd}, ${day} de ${mon}`;
}

export function formatDayMonthBR(dateStr: string): string {
  const { month, day } = parseDateStr(dateStr);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

export function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalTimeHHmm(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}
