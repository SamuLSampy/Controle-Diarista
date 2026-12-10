import type { CorBotao } from '../../shared/types';

export interface CorBotaoStyle {
  name: string;
  swatch: string;
  button: string;
  valueText: string;
  subText: string;
  badge: string;
  pillActive: string;
}

export const BUTTON_COLOR_STYLES: Record<CorBotao, CorBotaoStyle> = {
  sky: {
    name: 'Azul',
    swatch: 'bg-sky-400',
    button:
      'border-sky-400/50 bg-sky-500/20 text-sky-100 shadow-sky-950/30 hover:border-sky-400',
    valueText: 'text-sky-300',
    subText: 'text-sky-200/80',
    badge: 'border-sky-400/40 bg-sky-500/20 text-sky-300',
    pillActive: 'border-sky-400 bg-sky-500/25 text-sky-100',
  },
  amber: {
    name: 'Âmbar',
    swatch: 'bg-amber-400',
    button:
      'border-amber-400/55 bg-amber-500/20 text-amber-100 shadow-amber-950/30 hover:border-amber-400',
    valueText: 'text-amber-300',
    subText: 'text-amber-200/80',
    badge: 'border-amber-400/40 bg-amber-500/20 text-amber-300',
    pillActive: 'border-amber-400 bg-amber-500/25 text-amber-100',
  },
  emerald: {
    name: 'Verde',
    swatch: 'bg-emerald-400',
    button:
      'border-emerald-400/55 bg-emerald-500/20 text-emerald-100 shadow-emerald-950/30 hover:border-emerald-400',
    valueText: 'text-emerald-300',
    subText: 'text-emerald-200/80',
    badge: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300',
    pillActive: 'border-emerald-400 bg-emerald-500/25 text-emerald-100',
  },
  violet: {
    name: 'Roxo',
    swatch: 'bg-violet-400',
    button:
      'border-violet-400/55 bg-violet-500/20 text-violet-100 shadow-violet-950/30 hover:border-violet-400',
    valueText: 'text-violet-300',
    subText: 'text-violet-200/80',
    badge: 'border-violet-400/40 bg-violet-500/20 text-violet-300',
    pillActive: 'border-violet-400 bg-violet-500/25 text-violet-100',
  },
  rose: {
    name: 'Rosa',
    swatch: 'bg-rose-400',
    button:
      'border-rose-400/55 bg-rose-500/20 text-rose-100 shadow-rose-950/30 hover:border-rose-400',
    valueText: 'text-rose-300',
    subText: 'text-rose-200/80',
    badge: 'border-rose-400/40 bg-rose-500/20 text-rose-300',
    pillActive: 'border-rose-400 bg-rose-500/25 text-rose-100',
  },
  cyan: {
    name: 'Ciano',
    swatch: 'bg-cyan-400',
    button:
      'border-cyan-400/55 bg-cyan-500/20 text-cyan-100 shadow-cyan-950/30 hover:border-cyan-400',
    valueText: 'text-cyan-300',
    subText: 'text-cyan-200/80',
    badge: 'border-cyan-400/40 bg-cyan-500/20 text-cyan-300',
    pillActive: 'border-cyan-400 bg-cyan-500/25 text-cyan-100',
  },
};

export function getButtonColorStyle(
  cor?: CorBotao | '' | null,
  fallbackValor?: number
): CorBotaoStyle {
  if (cor && cor in BUTTON_COLOR_STYLES) {
    return BUTTON_COLOR_STYLES[cor as CorBotao];
  }
  if (fallbackValor !== undefined && fallbackValor >= 10) {
    return BUTTON_COLOR_STYLES.amber;
  }
  return BUTTON_COLOR_STYLES.sky;
}
