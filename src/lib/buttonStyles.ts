import type { CorBotao } from '../../shared/types';

export interface CorBotaoStyle {
  name: string;
  swatch: string;
  dot: string;
  topAccent: string;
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
    dot: 'bg-sky-400',
    topAccent: 'bg-sky-400',
    button:
      'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#404040] hover:bg-[#111111]',
    valueText: 'text-sky-400',
    subText: 'text-[#888888]',
    badge: 'border-[#262626] bg-[#111111] text-sky-400',
    pillActive: 'border-sky-400/70 bg-[#141414] text-white',
  },
  amber: {
    name: 'Âmbar',
    swatch: 'bg-amber-400',
    dot: 'bg-amber-400',
    topAccent: 'bg-amber-400',
    button:
      'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#404040] hover:bg-[#111111]',
    valueText: 'text-amber-400',
    subText: 'text-[#888888]',
    badge: 'border-[#262626] bg-[#111111] text-amber-400',
    pillActive: 'border-amber-400/70 bg-[#141414] text-white',
  },
  emerald: {
    name: 'Verde',
    swatch: 'bg-emerald-400',
    dot: 'bg-emerald-400',
    topAccent: 'bg-emerald-400',
    button:
      'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#404040] hover:bg-[#111111]',
    valueText: 'text-emerald-400',
    subText: 'text-[#888888]',
    badge: 'border-[#262626] bg-[#111111] text-emerald-400',
    pillActive: 'border-emerald-400/70 bg-[#141414] text-white',
  },
  violet: {
    name: 'Roxo',
    swatch: 'bg-violet-400',
    dot: 'bg-violet-400',
    topAccent: 'bg-violet-400',
    button:
      'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#404040] hover:bg-[#111111]',
    valueText: 'text-violet-400',
    subText: 'text-[#888888]',
    badge: 'border-[#262626] bg-[#111111] text-violet-400',
    pillActive: 'border-violet-400/70 bg-[#141414] text-white',
  },
  rose: {
    name: 'Rosa',
    swatch: 'bg-rose-400',
    dot: 'bg-rose-400',
    topAccent: 'bg-rose-400',
    button:
      'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#404040] hover:bg-[#111111]',
    valueText: 'text-rose-400',
    subText: 'text-[#888888]',
    badge: 'border-[#262626] bg-[#111111] text-rose-400',
    pillActive: 'border-rose-400/70 bg-[#141414] text-white',
  },
  cyan: {
    name: 'Ciano',
    swatch: 'bg-cyan-400',
    dot: 'bg-cyan-400',
    topAccent: 'bg-cyan-400',
    button:
      'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#404040] hover:bg-[#111111]',
    valueText: 'text-cyan-400',
    subText: 'text-[#888888]',
    badge: 'border-[#262626] bg-[#111111] text-cyan-400',
    pillActive: 'border-cyan-400/70 bg-[#141414] text-white',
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

export interface DayHighlightStyle {
  name: string;
  tile: string;
  calendarCell: string;
  text: string;
  pill: string;
  dot: string;
  swatch: string;
}

export const DAY_HIGHLIGHT_STYLES: Record<CorBotao, DayHighlightStyle> = {
  sky: {
    name: 'Azul',
    tile: 'border-sky-500/50 bg-[#041018] text-sky-300',
    calendarCell: 'border-sky-500/45 bg-[#041018] text-sky-200',
    text: 'text-sky-400',
    pill: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
    dot: 'bg-sky-400',
    swatch: 'bg-sky-400',
  },
  amber: {
    name: 'Âmbar',
    tile: 'border-amber-500/50 bg-[#140E02] text-amber-300',
    calendarCell: 'border-amber-500/45 bg-[#140E02] text-amber-200',
    text: 'text-amber-400',
    pill: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    dot: 'bg-amber-400',
    swatch: 'bg-amber-400',
  },
  emerald: {
    name: 'Verde',
    tile: 'border-emerald-500/50 bg-[#04130C] text-emerald-300',
    calendarCell: 'border-emerald-500/45 bg-[#04130C] text-emerald-200',
    text: 'text-emerald-400',
    pill: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    dot: 'bg-emerald-400',
    swatch: 'bg-emerald-400',
  },
  violet: {
    name: 'Roxo',
    tile: 'border-violet-500/50 bg-[#0B0716] text-violet-300',
    calendarCell: 'border-violet-500/45 bg-[#0B0716] text-violet-200',
    text: 'text-violet-400',
    pill: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
    dot: 'bg-violet-400',
    swatch: 'bg-violet-400',
  },
  rose: {
    name: 'Rosa',
    tile: 'border-rose-500/50 bg-[#16060A] text-rose-300',
    calendarCell: 'border-rose-500/45 bg-[#16060A] text-rose-200',
    text: 'text-rose-400',
    pill: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    dot: 'bg-rose-400',
    swatch: 'bg-rose-400',
  },
  cyan: {
    name: 'Ciano',
    tile: 'border-cyan-500/50 bg-[#041316] text-cyan-300',
    calendarCell: 'border-cyan-500/45 bg-[#041316] text-cyan-200',
    text: 'text-cyan-400',
    pill: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
    dot: 'bg-cyan-400',
    swatch: 'bg-cyan-400',
  },
};
