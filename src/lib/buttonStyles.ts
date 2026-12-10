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
