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
          card: 'border-emerald-500/40 bg-emerald-950/35',
          badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          text: 'text-emerald-300',
          Icon: Award,
        }
      : status === 'em_andamento'
        ? {
            card: 'border-amber-500/35 bg-amber-950/25',
            badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
            text: 'text-amber-300',
            Icon: Clock,
          }
        : status === 'desativado'
          ? {
              card: 'border-slate-700 bg-slate-900/60',
              badge: 'bg-slate-800 text-slate-300 border-slate-700',
              text: 'text-slate-300',
              Icon: PowerOff,
            }
          : {
              card: 'border-rose-500/40 bg-rose-950/35',
              badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
              text: 'text-rose-300',
              Icon: XCircle,
            };

  const Icon = theme.Icon;

  return (
    <div className={`rounded-2xl border p-3.5 ${theme.card}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`h-5 w-5 shrink-0 ${theme.text}`} />
          <div className="min-w-0">
            <p className={`text-sm font-bold leading-tight ${theme.text}`}>
              {mensagem}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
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
            className={`inline-block rounded-lg border px-2 py-0.5 text-xs font-extrabold tabular-nums ${theme.badge}`}
          >
            {status === 'perdido' || status === 'desativado'
              ? 'R$ 0,00'
              : `${status === 'ativo' ? '+' : '~'}${formatBRL(valorTotal)}`}
          </span>
          {status === 'em_andamento' && (
            <p className="mt-0.5 text-[10px] font-medium text-amber-400/80">
              {diasTrabalhados}/{metaEfetiva} em aberto
            </p>
          )}
        </div>
      </div>

      {!compact && (
        <div className="mt-3 grid grid-cols-6 gap-1.5">
          {dias.map((d) => {
            const dotStyle =
              d.status === 'trabalhado'
                ? status === 'perdido'
                  ? 'border-slate-600 bg-slate-800 text-slate-300'
                  : 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                : d.status === 'falta'
                  ? 'border-rose-500/60 bg-rose-500/25 text-rose-300'
                  : d.status === 'folga'
                    ? 'border-indigo-400/50 bg-indigo-500/20 text-indigo-200'
                    : 'border-slate-700/80 bg-slate-900/70 text-slate-500';

            return (
              <div
                key={d.data}
                className={`flex flex-col items-center rounded-xl border py-1.5 text-center ${dotStyle}`}
              >
                <span className="text-[10px] font-bold uppercase">
                  {d.diaSemanaLabel}
                </span>
                <span className="mt-0.5 text-[11px] font-extrabold">
                  {d.status === 'trabalhado'
                    ? 'OK'
                    : d.status === 'falta'
                      ? 'F'
                      : d.status === 'folga'
                        ? 'OFF'
                        : '—'}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
