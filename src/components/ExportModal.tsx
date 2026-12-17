import { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import {
  MONTH_NAMES_PT,
  formatDateStr,
  formatShortDateBR,
  getActivePayrollCycleBounds,
  getCalendarMonthBounds,
  getClosingDatesInMonth,
  parseDateStr,
  shiftActivePayrollCycle,
  shiftYearMonth,
} from '../../shared/dates';
import type { ConfiguracaoDTO, ModoPeriodo } from '../../shared/types';
import { api } from '../lib/api';
import { exportarFolhaExcel, exportarFolhaPdf } from '../lib/exportacao';
import { formatDayMonthBR, getLocalTodayStr } from '../lib/format';

interface ExportModalProps {
  config: ConfiguracaoDTO;
  initialModo: ModoPeriodo;
  initialReferencia: string;
  activeShiftDate: string;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ExportModal({
  config,
  initialModo,
  initialReferencia,
  activeShiftDate,
  onClose,
  onNotify,
}: ExportModalProps) {
  const baseHoje = activeShiftDate || getLocalTodayStr();
  const [modo, setModo] = useState<ModoPeriodo>(initialModo);
  const [referencia, setReferencia] = useState<string>(
    initialReferencia || baseHoje
  );
  const [mostrarValores, setMostrarValores] = useState<boolean>(true);
  const [incluirDetalhamentoDiario, setIncluirDetalhamentoDiario] =
    useState<boolean>(true);
  const [incluirCaminhoes, setIncluirCaminhoes] = useState<boolean>(true);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);

  const preview = useMemo(() => {
    if (modo === 'folha') {
      const cycle = getActivePayrollCycleBounds(referencia, config);
      const label =
        config.tipoFechamentoFolha === 'semanal'
          ? `Folha Semanal • ${formatShortDateBR(cycle.inicio)} a ${formatShortDateBR(cycle.fim)}`
          : `Ciclo ${formatShortDateBR(cycle.inicio)} a ${formatShortDateBR(cycle.fim)}`;
      return {
        label,
        inicio: cycle.inicio,
        fim: cycle.fim,
        dataFechamento: cycle.dataFechamento,
      };
    }

    const { year, month } = parseDateStr(referencia);
    const bounds = getCalendarMonthBounds(year, month);
    const closingDates = getClosingDatesInMonth(year, month, config);
    return {
      label: `${MONTH_NAMES_PT[month - 1]} ${year}`,
      inicio: bounds.inicio,
      fim: bounds.fim,
      dataFechamento: closingDates[0] ?? null,
    };
  }, [modo, referencia, config]);

  const handleShift = (delta: number) => {
    if (modo === 'folha') {
      const shifted = shiftActivePayrollCycle(referencia, config, delta);
      setReferencia(shifted.fim);
    } else {
      const { year, month } = parseDateStr(referencia);
      const next = shiftYearMonth(year, month, delta);
      setReferencia(formatDateStr(next.year, next.month, 1));
    }
  };

  const handleModoChange = (nextModo: ModoPeriodo) => {
    setModo(nextModo);
    setReferencia(baseHoje);
  };

  const nothingSelected =
    !mostrarValores && !incluirDetalhamentoDiario && !incluirCaminhoes;

  const handleExport = async (formato: 'excel' | 'pdf') => {
    if (exporting || nothingSelected) return;
    setExporting(formato);
    try {
      const dados = await api.getExportacao({ modo, referencia });
      const exportOpts = {
        mostrarValores,
        incluirDetalhamentoDiario,
        incluirCaminhoes,
      };
      const filename =
        formato === 'excel'
          ? await exportarFolhaExcel(dados, exportOpts)
          : await exportarFolhaPdf(dados, exportOpts);
      onNotify('success', `Arquivo ${filename} exportado com sucesso.`);
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Erro ao gerar arquivo de exportação.'
      );
    } finally {
      setExporting(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Exportar folha"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#262626] bg-[#0A0A0A] p-4 shadow-2xl space-y-4">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">
              Exportar Folha
            </h3>
            <p className="text-xs text-[#888888]">
              Escolha o período desejado e baixe em Excel ou PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de exportação"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262626] bg-black text-[#888888] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tipo de período */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#262626] bg-black p-1">
          <button
            type="button"
            onClick={() => handleModoChange('folha')}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              modo === 'folha'
                ? 'bg-white text-black'
                : 'text-[#888888] hover:text-white'
            }`}
          >
            {config.tipoFechamentoFolha === 'semanal'
              ? 'Folha Semanal'
              : 'Ciclo da Folha'}
          </button>
          <button
            type="button"
            onClick={() => handleModoChange('calendario')}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              modo === 'calendario'
                ? 'bg-white text-black'
                : 'text-[#888888] hover:text-white'
            }`}
          >
            Mês Civil
          </button>
        </div>

        {/* Navegador de período */}
        <div className="flex items-center justify-between rounded-xl border border-[#1F1F1F] bg-black px-2.5 py-2.5">
          <button
            type="button"
            aria-label="Folha anterior"
            onClick={() => handleShift(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#262626] bg-[#0A0A0A] text-[#EDEDED] active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="px-2 text-center">
            <p className="text-sm font-bold text-white">{preview.label}</p>
            <p className="mt-0.5 flex items-center justify-center gap-1 text-[11px] text-[#888888]">
              <Calendar className="h-3 w-3 text-amber-400" />
              {preview.dataFechamento
                ? `Fechamento: ${formatDayMonthBR(preview.dataFechamento)}`
                : `${formatDayMonthBR(preview.inicio)} a ${formatDayMonthBR(preview.fim)}`}
            </p>
          </div>

          <button
            type="button"
            aria-label="Próxima folha"
            onClick={() => handleShift(1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#262626] bg-[#0A0A0A] text-[#EDEDED] active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Opções de conteúdo */}
        <div className="divide-y divide-[#1A1A1A] overflow-hidden rounded-xl border border-[#1F1F1F] bg-black">
          <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-[#EDEDED]">
                Mostrar valores
              </p>
              <p className="text-[11px] text-[#777777]">
                Cards no topo, diárias, comissões e total
              </p>
            </div>
            <input
              type="checkbox"
              checked={mostrarValores}
              onChange={(e) => setMostrarValores(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-white"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-[#EDEDED]">
                Detalhamento diário
              </p>
              <p className="text-[11px] text-[#777777]">
                Tabela dia a dia da folha (desmarque para extrair só caminhões)
              </p>
            </div>
            <input
              type="checkbox"
              checked={incluirDetalhamentoDiario}
              onChange={(e) => setIncluirDetalhamentoDiario(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-white"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-[#EDEDED]">
                Lançamentos de caminhões
              </p>
              <p className="text-[11px] text-[#777777]">
                Data, horário, caixas, categoria e Doca / ID
              </p>
            </div>
            <input
              type="checkbox"
              checked={incluirCaminhoes}
              onChange={(e) => setIncluirCaminhoes(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-white"
            />
          </label>
        </div>

        {nothingSelected && (
          <p className="text-center text-[11px] font-medium text-amber-400">
            Selecione ao menos uma opção acima para exportar.
          </p>
        )}

        {/* Botões de ação */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={exporting !== null || nothingSelected}
            onClick={() => handleExport('excel')}
            className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-3 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50 active:scale-[0.98]"
          >
            {exporting === 'excel' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            <span>Exportar Excel</span>
          </button>

          <button
            type="button"
            disabled={exporting !== null || nothingSelected}
            onClick={() => handleExport('pdf')}
            className="flex items-center justify-center gap-2 rounded-xl bg-white px-3 py-3 text-xs font-bold text-black transition hover:bg-[#EDEDED] disabled:opacity-50 active:scale-[0.98]"
          >
            {exporting === 'pdf' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            <span>Exportar PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
