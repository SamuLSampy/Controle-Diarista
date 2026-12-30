import { Award, Clock, PowerOff, XCircle } from 'lucide-react';
import type { WeekPresenteismoDTO } from '../../shared/types';
import { DAY_HIGHLIGHT_STYLES } from '../lib/buttonStyles';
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
    datasTransferidasEntrada,
    datasAdiadasSaida,
  } = presenteismo;

  const firstDisplayDate = dias[0]?.data ?? presenteismo.semanaInicio;
  const lastDisplayDate =
    dias[dias.length - 1]?.data ?? presenteismo.semanaFimOperacional;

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
              Semana {formatDayMonthBR(firstDisplayDate)} a{' '}
              {formatDayMonthBR(lastDisplayDate)} • Meta{' '}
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
        <>
          <div
            className="mt-3 grid gap-1"
            style={{
              gridTemplateColumns: `repeat(${Math.min(dias.length, 9)}, minmax(0, 1fr))`,
            }}
          >
            {dias.map((d) => {
              const highlight =
                d.corDestaque && d.corDestaque in DAY_HIGHLIGHT_STYLES
                  ? DAY_HIGHLIGHT_STYLES[d.corDestaque]
                  : null;

              const dotStyle = highlight
                ? highlight.tile
                : d.status === 'trabalhado'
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

              const labelValue = d.adiadoParaProximaFolha
                ? 'PRÓX'
                : d.status === 'trabalhado'
                  ? 'OK'
                  : d.status === 'falta'
                    ? 'F'
                    : d.status === 'folga'
                      ? 'OFF'
                      : d.ehFolgaFixa
                        ? 'FOLGA'
                        : '—';

              const isCompactRow = dias.length >= 8;

              return (
                <div
                  key={d.data}
                  title={d.excecaoMotivo || undefined}
                  className={`flex flex-col items-center rounded-lg border py-1.5 text-center ${dotStyle}`}
                >
                  <span
                    className={`font-semibold uppercase ${
                      isCompactRow ? 'text-[9px]' : 'text-[10px]'
                    }`}
                  >
                    {d.diaSemanaLabel}
                  </span>
                  <span
                    className={`text-[#777777] tabular-nums leading-tight ${
                      isCompactRow ? 'text-[9px]' : 'text-[10px]'
                    }`}
                  >
                    {d.data.slice(8, 10)}
                  </span>
                  <span
                    className={`mt-0.5 font-bold ${
                      isCompactRow ? 'text-[9px]' : 'text-[10px]'
                    }`}
                  >
                    {labelValue}
                  </span>
                  {d.quantidadeExtras && d.quantidadeExtras > 0 ? (
                    <span className="mt-0.5 text-[8px] font-bold leading-none text-cyan-400">
                      +EX
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>

          {(datasTransferidasEntrada?.length || datasAdiadasSaida?.length) && (
            <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#888888]">
              {datasTransferidasEntrada && datasTransferidasEntrada.length > 0 && (
                <span>
                  {datasTransferidasEntrada.map(formatDayMonthBR).join(', ')}{' '}
                  incluso nesta folha (transferido da anterior)
                </span>
              )}
              {datasAdiadasSaida && datasAdiadasSaida.length > 0 && (
                <span>
                  {datasAdiadasSaida.map(formatDayMonthBR).join(', ')}{' '}
                  transferido para a próxima folha
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
