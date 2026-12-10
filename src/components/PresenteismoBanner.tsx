import { Award, Clock, PowerOff, XCircle } from 'lucide-react';
import type { WeekPresenteismoDTO } from '../../shared/types';
import { formatBRL, formatDayMonthBR } from '../lib/format';

interface PresenteismoBannerProps {
  presenteismo: WeekPresenteismoDTO;
  valorDiarioConfig: number;
  compact?: boolean;
}

export function PresenteismoBanner({
  presenteismo,
  valorDiarioConfig,
  compact = false,
}: PresenteismoBannerProps) {
  const {
    status,
    mensagem,
    valorTotal,
    dias,
    metaEfetiva,
    diasTrabalhados,
    diasDesativados,
  } = presenteismo;

  const theme =
    status === 'ativo'
      ? {
          card: 'border-[#262626] bg-[#0A0A0A]',
          badge: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400',
          text: 'text-emerald-400',
          Icon: Award,
        }
      : status === 'em_andamento'
        ? {
            card: 'border-[#262626] bg-[#0A0A0A]',
            badge: 'border-amber-500/40 bg-amber-500/10 text-amber-400',
            text: 'text-amber-400',
            Icon: Clock,
          }
        : status === 'desativado'
          ? {
              card: 'border-[#1F1F1F] bg-[#0A0A0A]',
              badge: 'border-[#262626] bg-[#111111] text-[#888888]',
              text: 'text-[#A1A1A1]',
              Icon: PowerOff,
            }
          : {
              card: 'border-rose-500/35 bg-[#0A0A0A]',
              badge: 'border-rose-500/40 bg-rose-500/10 text-rose-400',
              text: 'text-rose-400',
              Icon: XCircle,
            };

  const Icon = theme.Icon;

  return (
    <div className={`rounded-xl border p-3.5 ${theme.card}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon className={`h-4 w-4 shrink-0 ${theme.text}`} />
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight text-[#EDEDED]">
              {mensagem}
            </p>
            <p className="mt-0.5 text-xs text-[#777777]">
              Semana {formatDayMonthBR(presenteismo.semanaInicio)} a{' '}
              {formatDayMonthBR(presenteismo.semanaFimOperacional)} • Meta{' '}
              {metaEfetiva} {metaEfetiva === 1 ? 'dia' : 'dias'}
              {diasDesativados > 0 ? ` (${diasDesativados} off)` : ''} •{' '}
              {formatBRL(valorDiarioConfig)}/dia
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span
            className={`inline-block rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${theme.badge}`}
          >
            {status === 'perdido' || status === 'desativado'
              ? 'R$ 0,00'
              : `${status === 'ativo' ? '+' : '~'}${formatBRL(valorTotal)}`}
          </span>
          {status === 'em_andamento' && (
            <p className="mt-0.5 text-[10px] font-medium text-[#777777] tabular-nums">
              {diasTrabalhados}/{metaEfetiva} em aberto
            </p>
          )}
        </div>
      </div>

      {!compact && (
        <div className="mt-3 grid grid-cols-7 gap-1">
          {dias.map((d) => {
            const dotStyle =
              d.status === 'trabalhado'
                ? status === 'perdido'
                  ? 'border-[#262626] bg-[#111111] text-[#888888]'
                  : 'border-emerald-500/40 bg-black text-emerald-400'
                : d.status === 'falta'
                  ? 'border-rose-500/40 bg-black text-rose-400'
                  : d.status === 'folga'
                    ? 'border-violet-500/40 bg-black text-violet-400'
                    : d.ehFolgaFixa
                      ? 'border-dashed border-[#2A2A2A] bg-[#050505] text-[#666666]'
                      : 'border-[#1F1F1F] bg-black text-[#555555]';

            const labelValue =
              d.status === 'trabalhado'
                ? 'OK'
                : d.status === 'falta'
                  ? 'F'
                  : d.status === 'folga'
                    ? 'OFF'
                    : d.ehFolgaFixa
                      ? 'FOLGA'
                      : '—';

            return (
              <div
                key={d.data}
                className={`flex flex-col items-center rounded-lg border py-1.5 text-center ${dotStyle}`}
              >
                <span className="text-[10px] font-semibold uppercase">
                  {d.diaSemanaLabel}
                </span>
                <span className="text-[10px] text-[#777777] tabular-nums leading-tight">
                  {d.data.slice(8, 10)}
                </span>
                <span className="mt-0.5 text-[10px] font-bold">
                  {labelValue}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
