import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  RotateCcw,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  formatDateStr,
  getActivePayrollCycleBounds,
  getClosingDateForMonth,
  getWeekdayLabelISO,
  parseDateStr,
  shiftActivePayrollCycle,
  shiftYearMonth,
} from '../../shared/dates';
import type { ModoPeriodo, ResumoCompletoResponse } from '../../shared/types';
import { api, prefetchResumo } from '../lib/api';
import { getCachedResumo, setCachedResumo } from '../lib/cache';
import { formatBRL, formatDayMonthBR, getLocalTodayStr } from '../lib/format';
import { ExportModal } from './ExportModal';
import { PresenteismoBanner } from './PresenteismoBanner';

interface ResumoViewProps {
  cacheScope: string;
  activeShiftDate: string;
  refreshTrigger: number;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ResumoView({
  cacheScope,
  activeShiftDate,
  refreshTrigger,
  onNotify,
}: ResumoViewProps) {
  const initialRef = activeShiftDate || getLocalTodayStr();
  const [modo, setModo] = useState<ModoPeriodo>('folha');
  const [referencia, setReferencia] = useState<string>(() => initialRef);
  const [resumo, setResumo] = useState<ResumoCompletoResponse | null>(
    () => getCachedResumo(cacheScope, 'folha', initialRef)
  );
  const [loading, setLoading] = useState(
    () => getCachedResumo(cacheScope, 'folha', initialRef) === null
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const reqIdRef = useRef(0);

  const loadResumo = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    const cached = getCachedResumo(cacheScope, modo, referencia);
    if (cached) {
      setResumo(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const data = await api.getResumo({ modo, referencia });
      if (reqId !== reqIdRef.current) return;
      setResumo(data);
      setCachedResumo(cacheScope, modo, referencia, data);

      // Pré-carrega período anterior e próximo em segundo plano
      if (modo === 'folha') {
        const prev = shiftActivePayrollCycle(referencia, data.config, -1);
        const next = shiftActivePayrollCycle(referencia, data.config, 1);
        void prefetchResumo(cacheScope, 'folha', prev.fim);
        void prefetchResumo(cacheScope, 'folha', next.fim);
      } else {
        const { year, month } = parseDateStr(referencia);
        const prevM = shiftYearMonth(year, month, -1);
        const nextM = shiftYearMonth(year, month, 1);
        void prefetchResumo(
          cacheScope,
          'calendario',
          formatDateStr(prevM.year, prevM.month, 1)
        );
        void prefetchResumo(
          cacheScope,
          'calendario',
          formatDateStr(nextM.year, nextM.month, 1)
        );
      }
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao carregar resumo financeiro.'
      );
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [cacheScope, modo, referencia, onNotify]);

  useEffect(() => {
    setReferencia(activeShiftDate || getLocalTodayStr());
  }, [activeShiftDate]);

  useEffect(() => {
    loadResumo();
  }, [loadResumo, refreshTrigger]);

  const handleShiftPeriod = (delta: number) => {
    if (!resumo) return;
    if (modo === 'folha') {
      const shifted = shiftActivePayrollCycle(referencia, resumo.config, delta);
      setReferencia(shifted.fim);
    } else {
      const { year, month } = parseDateStr(referencia);
      const next = shiftYearMonth(year, month, delta);
      setReferencia(formatDateStr(next.year, next.month, 1));
    }
  };

  const handleModeChange = (nextMode: ModoPeriodo) => {
    setModo(nextMode);
    setReferencia(activeShiftDate || getLocalTodayStr());
  };

  if (loading && !resumo) {
    return (
      <div className="space-y-4">
        <div className="h-36 animate-pulse rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]" />
        <div className="h-44 animate-pulse rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]" />
        <div className="h-64 animate-pulse rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]" />
      </div>
    );
  }

  if (!resumo) return null;

  const { hoje, semanaAtual, periodo, config } = resumo;
  const closingPreview = getClosingDateForMonth(
    parseDateStr(periodo.fim).year,
    parseDateStr(periodo.fim).month,
    config.diaFechamentoFolha
  );

  const totalBase = Math.max(1, periodo.totalGeral);
  const totalExtrasPeriodo = periodo.totalExtras ?? 0;
  const qtdExtrasPeriodo = periodo.quantidadeExtras ?? 0;
  const pctDiarias = Math.round((periodo.totalDiarias / totalBase) * 100);
  const pctExtras = Math.round((totalExtrasPeriodo / totalBase) * 100);
  const pctPres = Math.round((periodo.totalPresenteismo / totalBase) * 100);
  const pctCom = Math.max(0, 100 - pctDiarias - pctExtras - pctPres);

  const totalExtrasSemana = semanaAtual.totalExtras ?? 0;
  const qtdExtrasSemana = semanaAtual.quantidadeExtras ?? 0;

  const currentPeriodTarget =
    modo === 'folha'
      ? getActivePayrollCycleBounds(activeShiftDate || getLocalTodayStr(), config).fim
      : `${parseDateStr(activeShiftDate || getLocalTodayStr()).year}-${parseDateStr(activeShiftDate || getLocalTodayStr()).month}`;
  const isViewingCurrentPeriod =
    modo === 'folha'
      ? periodo.fim === currentPeriodTarget
      : `${parseDateStr(periodo.inicio).year}-${parseDateStr(periodo.inicio).month}` ===
        currentPeriodTarget;

  return (
    <div className="space-y-4">
      {/* 1. Hoje (Turno Atual) */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-[#888888]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Expediente ({formatDayMonthBR(hoje.data)})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {hoje.adiadoParaProximaFolha && (
              <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                Pago na próxima folha
              </span>
            )}
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                hoje.status === 'trabalhado'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : hoje.status === 'falta'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                    : hoje.status === 'folga'
                      ? 'border-violet-500/40 bg-violet-500/10 text-violet-400'
                      : 'border-[#262626] bg-black text-[#888888]'
              }`}
            >
              {hoje.status === 'trabalhado'
                ? 'Presente'
                : hoje.status === 'falta'
                  ? 'Falta'
                  : hoje.status === 'folga'
                    ? hoje.origemExcecao
                      ? 'Sem Operação'
                      : 'Folga / Off'
                    : 'Não marcado'}
            </span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-[#1F1F1F] bg-black p-3">
            <p className="text-[11px] text-[#888888]">Comissões</p>
            <p className="mt-1 text-base font-bold text-sky-400 tabular-nums">
              {formatBRL(hoje.totalComissoes)}
            </p>
            <p className="text-[10px] text-[#666666] tabular-nums">
              {hoje.quantidadeCaminhoes} caminhões
            </p>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-black p-3">
            <p className="text-[11px] text-[#888888]">Diária Fixa</p>
            <p className="mt-1 text-base font-bold text-emerald-400 tabular-nums">
              {formatBRL(hoje.diariaBase)}
            </p>
            <p className="text-[10px] text-[#666666] tabular-nums">
              +{formatBRL(hoje.presenteismoDia)} pres.
            </p>
          </div>

          <div className="rounded-lg border border-[#333333] bg-gradient-to-b from-[#141414] to-black p-3">
            <p className="text-[11px] text-[#A1A1A1]">Total Dia</p>
            <p className="mt-1 text-base font-extrabold text-white tabular-nums">
              {formatBRL(hoje.totalEstimado)}
            </p>
            <p className="text-[10px] text-[#777777]">
              {hoje.presenteismoConfirmado ? 'Confirmado' : 'Estimado'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Semana Atual */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#888888]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Semana Atual (
              {formatDayMonthBR(
                semanaAtual.presenteismo.dias[0]?.data ?? semanaAtual.semanaInicio
              )}{' '}
              a{' '}
              {formatDayMonthBR(
                semanaAtual.presenteismo.dias[
                  semanaAtual.presenteismo.dias.length - 1
                ]?.data ?? semanaAtual.semanaFimOperacional
              )}
              )
            </h2>
          </div>
          <span className="text-base font-bold text-white tabular-nums">
            {formatBRL(semanaAtual.totalGeral)}
          </span>
        </div>

        <PresenteismoBanner
          presenteismo={semanaAtual.presenteismo}
          valorDiarioConfig={config.valorPresenteismo}
        />

        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg border border-[#1F1F1F] bg-black px-2 py-2.5">
            <p className="text-[11px] text-[#777777]">Diárias</p>
            <p className="mt-0.5 text-sm font-bold text-emerald-400 tabular-nums">
              {formatBRL(semanaAtual.totalDiarias)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1F1F1F] bg-black px-2 py-2.5">
            <p className="text-[11px] text-[#777777]">
              Extras{qtdExtrasSemana > 0 ? ` (${qtdExtrasSemana})` : ''}
            </p>
            <p className="mt-0.5 text-sm font-bold text-cyan-400 tabular-nums">
              {formatBRL(totalExtrasSemana)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1F1F1F] bg-black px-2 py-2.5">
            <p className="text-[11px] text-[#777777]">Comissões</p>
            <p className="mt-0.5 text-sm font-bold text-sky-400 tabular-nums">
              {formatBRL(semanaAtual.totalComissoes)}
            </p>
          </div>
          <div className="rounded-lg border border-[#1F1F1F] bg-black px-2 py-2.5">
            <p className="text-[11px] text-[#777777]">Presenteísmo</p>
            <p className="mt-0.5 text-sm font-bold text-amber-400 tabular-nums">
              {formatBRL(semanaAtual.totalPresenteismo)}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Mês / Ciclo da Folha */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#888888]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Acumulado do Período
            </h2>
          </div>

          <div className="inline-flex rounded-lg border border-[#262626] bg-black p-0.5">
            <button
              type="button"
              onClick={() => handleModeChange('folha')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                modo === 'folha'
                  ? 'bg-white text-black'
                  : 'text-[#888888] hover:text-white'
              }`}
            >
              {config.tipoFechamentoFolha === 'semanal'
                ? 'Folha Semanal'
                : 'Ciclo Folha'}
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('calendario')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                modo === 'calendario'
                  ? 'bg-white text-black'
                  : 'text-[#888888] hover:text-white'
              }`}
            >
              Mês Civil
            </button>
          </div>
        </div>

        {/* Navegação do período */}
        <div className="flex items-center justify-between rounded-lg border border-[#1F1F1F] bg-black px-2 py-2">
          <button
            type="button"
            aria-label="Período anterior"
            onClick={() => handleShiftPeriod(-1)}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#262626] bg-[#0A0A0A] text-[#EDEDED] active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="text-center">
            <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-white">
              <span>{periodo.label}</span>
              {loading && (
                <Loader2 className="h-3 w-3 animate-spin text-[#888888]" />
              )}
              {!isViewingCurrentPeriod && (
                <button
                  type="button"
                  onClick={() =>
                    setReferencia(activeShiftDate || getLocalTodayStr())
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#333333] bg-[#141414] px-1.5 py-0.5 text-[10px] font-semibold text-white hover:border-white/50"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Atual
                </button>
              )}
            </p>
            <p className="flex items-center justify-center gap-1 text-[11px] text-[#888888]">
              <Calendar className="h-3 w-3 text-amber-400" />
              {config.tipoFechamentoFolha === 'semanal'
                ? `Fechamento semanal: ${getWeekdayLabelISO(
                    config.diaSemanaFechamento,
                    true
                  )}, ${formatDayMonthBR(periodo.dataFechamento ?? closingPreview)}`
                : `Fechamento da folha: ${formatDayMonthBR(
                    periodo.dataFechamento ?? closingPreview
                  )}`}
            </p>
          </div>

          <button
            type="button"
            aria-label="Próximo período"
            onClick={() => handleShiftPeriod(1)}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#262626] bg-[#0A0A0A] text-[#EDEDED] active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Total Geral + Barra de Composição */}
        <div className="rounded-xl border border-[#262626] bg-gradient-to-b from-[#121212] to-black p-4">
          <div className="text-center">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#888888]">
              Total Acumulado (
              {modo === 'folha'
                ? config.tipoFechamentoFolha === 'semanal'
                  ? 'Folha Semanal'
                  : 'Ciclo da Folha'
                : 'Mês Calendário'}
              )
            </p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight text-white tabular-nums">
              {formatBRL(periodo.totalGeral)}
            </p>
          </div>

          {periodo.totalGeral > 0 && (
            <div className="mt-3.5">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#1A1A1A]">
                <div
                  style={{ width: `${pctDiarias}%` }}
                  className="bg-emerald-400"
                  title={`Diárias (${pctDiarias}%)`}
                />
                {pctExtras > 0 && (
                  <div
                    style={{ width: `${pctExtras}%` }}
                    className="bg-cyan-400"
                    title={`Extras (${pctExtras}%)`}
                  />
                )}
                <div
                  style={{ width: `${pctPres}%` }}
                  className="bg-amber-400"
                  title={`Presenteísmo (${pctPres}%)`}
                />
                <div
                  style={{ width: `${pctCom}%` }}
                  className="bg-sky-400"
                  title={`Comissões (${pctCom}%)`}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap justify-between gap-x-2 gap-y-1 text-[10px] font-medium text-[#888888] tabular-nums">
                <span className="text-emerald-400">Diárias {pctDiarias}%</span>
                <span className="text-cyan-400">Extras {pctExtras}%</span>
                <span className="text-amber-400">Present. {pctPres}%</span>
                <span className="text-sky-400">Comissões {pctCom}%</span>
              </div>
            </div>
          )}
        </div>

        {/* Detalhamento agrupado estilo Vercel */}
        <div className="divide-y divide-[#1A1A1A] overflow-hidden rounded-lg border border-[#1F1F1F] bg-black text-sm">
          <div className="flex items-center justify-between px-3.5 py-2.5">
            <span className="font-medium text-[#A1A1A1]">Diárias Fixas</span>
            <span className="font-bold text-white tabular-nums">
              {formatBRL(periodo.totalDiarias)}
            </span>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5">
            <div>
              <span className="font-medium text-[#A1A1A1]">Extras</span>
              <p className="text-[11px] text-[#666666] tabular-nums">
                {qtdExtrasPeriodo === 0
                  ? 'Nenhum turno extra'
                  : `${qtdExtrasPeriodo} ${qtdExtrasPeriodo === 1 ? 'extra' : 'extras'}`}
              </p>
            </div>
            <span className="font-bold text-cyan-400 tabular-nums">
              {formatBRL(totalExtrasPeriodo)}
            </span>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5">
            <div>
              <span className="font-medium text-[#A1A1A1]">Presenteísmo</span>
              {periodo.totalPresenteismoEmAndamento > 0 && (
                <p className="text-[11px] text-amber-400">
                  ({formatBRL(periodo.totalPresenteismoConfirmado)} conf. +{' '}
                  {formatBRL(periodo.totalPresenteismoEmAndamento)} em aberto)
                </p>
              )}
            </div>
            <span className="font-bold text-amber-400 tabular-nums">
              {formatBRL(periodo.totalPresenteismo)}
            </span>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5">
            <div>
              <span className="font-medium text-[#A1A1A1]">Comissões</span>
              <p className="text-[11px] text-[#666666] tabular-nums">
                {periodo.detalhePorValor.length === 0
                  ? 'Nenhum caminhão'
                  : periodo.detalhePorValor
                      .map((d) => `${d.quantidade}× ${formatBRL(d.valor)}`)
                      .join(' • ')}
              </p>
            </div>
            <span className="font-bold text-sky-400 tabular-nums">
              {formatBRL(periodo.totalComissoes)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5 pt-1 text-center">
          <div className="rounded-lg border border-[#1F1F1F] bg-black px-1 py-2">
            <div className="flex items-center justify-center gap-0.5 text-white">
              <Truck className="h-3 w-3 text-sky-400 shrink-0" />
              <span className="text-xs font-bold tabular-nums">
                {periodo.totalCaminhoes}
              </span>
            </div>
            <p className="text-[9px] font-medium text-[#777777]">Cam.</p>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-black px-1 py-2">
            <p className="text-xs font-bold text-emerald-400 tabular-nums">
              {periodo.diasTrabalhados}
            </p>
            <p className="text-[9px] font-medium text-[#777777]">Trab.</p>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-black px-1 py-2">
            <p className="text-xs font-bold text-cyan-400 tabular-nums">
              {qtdExtrasPeriodo}
            </p>
            <p className="text-[9px] font-medium text-[#777777]">Extras</p>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-black px-1 py-2">
            <p className="text-xs font-bold text-rose-400 tabular-nums">
              {periodo.diasFalta}
            </p>
            <p className="text-[9px] font-medium text-[#777777]">Faltas</p>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-black px-1 py-2">
            <p className="text-xs font-bold text-violet-400 tabular-nums">
              {periodo.diasDesativados}
            </p>
            <p className="text-[9px] font-medium text-[#777777]">Folgas</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#262626] bg-black px-4 py-3 text-xs font-bold text-white transition hover:border-[#444444] hover:bg-[#111111] active:scale-[0.99]"
        >
          <Download className="h-4 w-4 text-emerald-400" />
          <span>Exportar Folha (Excel / PDF)</span>
        </button>
      </section>

      {exportModalOpen && (
        <ExportModal
          config={config}
          initialModo={modo}
          initialReferencia={referencia}
          activeShiftDate={activeShiftDate}
          onClose={() => setExportModalOpen(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
