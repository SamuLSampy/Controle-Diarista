import { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  PowerOff,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  MONTH_NAMES_PT,
  formatDateStr,
  getDayOfWeekISO,
  parseDateStr,
  shiftYearMonth,
} from '../../shared/dates';
import { calcularComissaoPorCaixas } from '../../shared/finance';
import type {
  BotaoComissaoDTO,
  CalendarioMesResponse,
  CaminhaoDTO,
  CorBotao,
  ExpedienteDetalheResponse,
  StatusExpediente,
} from '../../shared/types';
import { api } from '../lib/api';
import { getButtonColorStyle } from '../lib/buttonStyles';
import {
  formatBRL,
  formatDateLongLabel,
  formatDayMonthBR,
  getLocalTodayStr,
} from '../lib/format';
import { CaminhaoEditModal } from './CaminhaoEditModal';
import { PresenteismoBanner } from './PresenteismoBanner';

interface HistoricoViewProps {
  activeShiftDate: string;
  refreshTrigger: number;
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const WEEKDAY_HEADERS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export function HistoricoView({
  activeShiftDate,
  refreshTrigger,
  onDataChanged,
  onNotify,
}: HistoricoViewProps) {
  const initialDate = activeShiftDate || getLocalTodayStr();
  const initialParsed = parseDateStr(initialDate);

  const [ano, setAno] = useState(initialParsed.year);
  const [mes, setMes] = useState(initialParsed.month);
  const [calendario, setCalendario] = useState<CalendarioMesResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [dayDetail, setDayDetail] = useState<ExpedienteDetalheResponse | null>(null);
  const [loadingCal, setLoadingCal] = useState(true);
  const [loadingDay, setLoadingDay] = useState(false);
  const [saving, setSaving] = useState(false);

  const [caixasInput, setCaixasInput] = useState('');
  const [placaInput, setPlacaInput] = useState('');
  const [obsInput, setObsInput] = useState('');
  const [editingCaminhao, setEditingCaminhao] = useState<CaminhaoDTO | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadCalendar = useCallback(async () => {
    setLoadingCal(true);
    try {
      const res = await api.getCalendario(ano, mes);
      setCalendario(res);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao carregar calendário.'
      );
    } finally {
      setLoadingCal(false);
    }
  }, [ano, mes, onNotify]);

  const loadDayDetail = useCallback(
    async (dateStr: string) => {
      setLoadingDay(true);
      try {
        const res = await api.getExpediente(dateStr, activeShiftDate);
        setDayDetail(res);
        setObsInput(res.expediente?.observacoes ?? '');
      } catch (err) {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Erro ao carregar dia selecionado.'
        );
      } finally {
        setLoadingDay(false);
      }
    },
    [activeShiftDate, onNotify]
  );

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar, refreshTrigger]);

  useEffect(() => {
    loadDayDetail(selectedDate);
  }, [selectedDate, loadDayDetail, refreshTrigger]);

  const handleShiftMonth = (delta: number) => {
    const next = shiftYearMonth(ano, mes, delta);
    setAno(next.year);
    setMes(next.month);
  };

  const handleGoToday = () => {
    const t = activeShiftDate || getLocalTodayStr();
    const p = parseDateStr(t);
    setAno(p.year);
    setMes(p.month);
    setSelectedDate(t);
  };

  const syncAfterMutation = async (updatedDay: ExpedienteDetalheResponse) => {
    setDayDetail(updatedDay);
    setObsInput(updatedDay.expediente?.observacoes ?? '');
    await loadCalendar();
    onDataChanged();
  };

  const handleSavePresenca = async (status: StatusExpediente) => {
    setSaving(true);
    try {
      const updated = await api.saveExpediente(
        selectedDate,
        {
          status,
          observacoes: obsInput.trim(),
        },
        activeShiftDate
      );
      await syncAfterMutation(updated);
      const label =
        status === 'trabalhado'
          ? 'Presente'
          : status === 'folga'
            ? 'Desativado (Folga)'
            : 'Falta';
      onNotify('success', `Dia ${formatDayMonthBR(selectedDate)}: ${label}.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao atualizar expediente.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearDay = async () => {
    setSaving(true);
    try {
      const updated = await api.deleteExpediente(selectedDate, activeShiftDate);
      await syncAfterMutation(updated);
      onNotify('info', `Presença de ${formatDayMonthBR(selectedDate)} limpa.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao limpar dia.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveObs = async () => {
    if (!dayDetail?.expediente) return;
    setSaving(true);
    try {
      const updated = await api.saveExpediente(
        selectedDate,
        {
          status: dayDetail.expediente.status,
          observacoes: obsInput.trim(),
        },
        activeShiftDate
      );
      await syncAfterMutation(updated);
      onNotify('success', 'Observação salva.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao salvar observação.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddRetroTruck = async (btn?: BotaoComissaoDTO) => {
    if (!dayDetail) return;
    const botoes = dayDetail.config.botoesComissao;
    const parsedCaixas =
      caixasInput.trim() !== '' && Number.isFinite(Number(caixasInput))
        ? Math.max(0, Math.trunc(Number(caixasInput)))
        : null;

    const autoMatch =
      parsedCaixas !== null
        ? calcularComissaoPorCaixas(parsedCaixas, botoes)
        : null;

    setSaving(true);
    try {
      const res = await api.addCaminhao({
        data: selectedDate,
        horario: dayDetail.config.horarioInicioExpediente || '22:00',
        quantidadeCaixas: parsedCaixas,
        valorComissao:
          btn?.valor ?? autoMatch?.valor ?? botoes[0]?.valor ?? 5,
        identificacao: placaInput.trim(),
        botaoLabel: btn?.label ?? autoMatch?.botao?.label ?? '',
        botaoCor: btn?.cor ?? autoMatch?.botao?.cor ?? '',
      });
      setCaixasInput('');
      setPlacaInput('');
      await syncAfterMutation(res.dia);
      onNotify(
        'success',
        `Caminhão ${formatBRL(res.caminhao.valorComissao)} adicionado em ${formatDayMonthBR(selectedDate)}.`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao adicionar caminhão.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleEditSave = async (
    id: string,
    payload: {
      horario: string;
      quantidadeCaixas: number | null;
      valorComissao: number;
      identificacao: string;
      botaoLabel?: string;
      botaoCor?: CorBotao | '';
    }
  ) => {
    setSaving(true);
    try {
      const res = await api.updateCaminhao(id, payload, activeShiftDate);
      setEditingCaminhao(null);
      await syncAfterMutation(res.dia);
      onNotify('success', 'Caminhão atualizado!');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao editar caminhão.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTruck = async (id: string) => {
    setSaving(true);
    try {
      const res = await api.deleteCaminhao(id, activeShiftDate);
      setConfirmDeleteId(null);
      await syncAfterMutation(res.dia);
      onNotify('info', 'Caminhão excluído.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao excluir caminhão.'
      );
    } finally {
      setSaving(false);
    }
  };

  const firstDayStr = formatDateStr(ano, mes, 1);
  const leadingEmptyCells = getDayOfWeekISO(firstDayStr) - 1;

  return (
    <div className="space-y-4">
      {/* Calendário Mensal */}
      <section className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => handleShiftMonth(-1)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-200 active:scale-95"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h2 className="min-w-[140px] text-center text-sm font-extrabold text-slate-100">
              {MONTH_NAMES_PT[mes - 1]} {ano}
            </h2>
            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => handleShiftMonth(1)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-200 active:scale-95"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleGoToday}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-bold text-slate-200 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Atual
          </button>
        </div>

        {/* Legenda & Fechamento */}
        {calendario && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
              <CalendarCheck className="h-4 w-4" />
              Fechamento de Folha: {formatDayMonthBR(calendario.dataFechamentoNoMes)}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Pres.
              </span>
              <span className="inline-flex items-center gap-1 text-rose-300">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                Falta
              </span>
              <span className="inline-flex items-center gap-1 text-indigo-300">
                <span className="h-2 w-2 rounded-full bg-indigo-400" />
                Folga
              </span>
            </div>
          </div>
        )}

        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase text-slate-500">
          {WEEKDAY_HEADERS.map((h) => (
            <div key={h} className="py-1">
              {h}
            </div>
          ))}
        </div>

        {loadingCal && !calendario ? (
          <div className="mt-2 h-56 animate-pulse rounded-2xl bg-slate-800/60" />
        ) : (
          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {Array.from({ length: leadingEmptyCells }).map((_, i) => (
              <div key={`empty-${i}`} className="h-14" />
            ))}

            {calendario?.dias.map((dia) => {
              const isSelected = dia.data === selectedDate;

              const statusClasses =
                dia.status === 'trabalhado'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-100'
                  : dia.status === 'falta'
                    ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                    : dia.status === 'folga'
                      ? 'border-indigo-400/45 bg-indigo-500/15 text-indigo-100'
                      : 'border-slate-800 bg-slate-900/60 text-slate-300';

              return (
                <button
                  key={dia.data}
                  type="button"
                  onClick={() => setSelectedDate(dia.data)}
                  className={`relative flex h-14 flex-col items-center justify-between rounded-xl border p-1 transition active:scale-95 ${statusClasses} ${
                    isSelected
                      ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-[#111827]'
                      : ''
                  } ${
                    dia.ehFechamentoFolha ? 'border-amber-400/80' : ''
                  }`}
                >
                  <div className="flex w-full items-center justify-between px-0.5">
                    <span
                      className={`text-xs font-extrabold tabular-nums ${
                        dia.ehHoje ? 'text-sky-300 underline' : ''
                      }`}
                    >
                      {dia.diaNumero}
                    </span>
                    {dia.ehFechamentoFolha && (
                      <span
                        title="Fechamento de Folha"
                        className="h-2 w-2 rounded-full bg-amber-400"
                      />
                    )}
                  </div>

                  <div className="w-full text-center leading-none">
                    {dia.quantidadeCaminhoes > 0 ? (
                      <span className="block truncate text-[10px] font-black text-sky-300 tabular-nums">
                        {dia.quantidadeCaminhoes}c • R${dia.totalComissoes}
                      </span>
                    ) : dia.status === 'falta' ? (
                      <span className="text-[10px] font-extrabold text-rose-400">
                        FALTA
                      </span>
                    ) : dia.status === 'folga' ? (
                      <span className="text-[10px] font-extrabold text-indigo-300">
                        OFF
                      </span>
                    ) : dia.status === 'trabalhado' ? (
                      <span className="text-[10px] font-bold text-emerald-400">
                        OK
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-600">—</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Detalhe & Edição Retroativa */}
      <section className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-sky-400">
              Dia Selecionado
            </p>
            <h3 className="text-base font-extrabold text-slate-50">
              {formatDateLongLabel(selectedDate)}
            </h3>
          </div>

          {dayDetail?.ehFechamentoFolha && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-xs font-extrabold text-amber-300">
              <CalendarCheck className="h-3.5 w-3.5" />
              Fechamento de Folha
            </span>
          )}
        </div>

        {loadingDay && !dayDetail ? (
          <div className="h-36 animate-pulse rounded-2xl bg-slate-800/70" />
        ) : dayDetail ? (
          <>
            <PresenteismoBanner
              presenteismo={dayDetail.presenteismoSemana}
              valorDiarioConfig={dayDetail.config.valorPresenteismo}
              compact
            />

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-900/80 p-2.5">
                <p className="text-[10px] font-semibold text-slate-400">Diária</p>
                <p className="text-sm font-extrabold text-emerald-300 tabular-nums">
                  {formatBRL(dayDetail.resumoDia.diariaBase)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-2.5">
                <p className="text-[10px] font-semibold text-slate-400">Comissões</p>
                <p className="text-sm font-extrabold text-sky-300 tabular-nums">
                  {formatBRL(dayDetail.resumoDia.totalComissoes)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-2.5">
                <p className="text-[10px] font-semibold text-slate-400">Total Dia</p>
                <p className="text-sm font-black text-white tabular-nums">
                  {formatBRL(dayDetail.resumoDia.totalEstimado)}
                </p>
              </div>
            </div>

            {/* 4 botões: Presente | Falta | Desativar (Folga) | Limpar */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePresenca('trabalhado')}
                className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold transition active:scale-95 ${
                  dayDetail.expediente?.status === 'trabalhado'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                <Check className="h-4 w-4" />
                Presente
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePresenca('falta')}
                className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold transition active:scale-95 ${
                  dayDetail.expediente?.status === 'falta'
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                <XCircle className="h-4 w-4" />
                Falta
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  dayDetail.expediente?.status === 'folga'
                    ? handleClearDay()
                    : handleSavePresenca('folga')
                }
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold transition active:scale-95 ${
                  dayDetail.expediente?.status === 'folga'
                    ? 'border-indigo-400 bg-indigo-500/25 text-indigo-200'
                    : 'border-slate-700 bg-slate-900 text-indigo-300'
                }`}
              >
                <PowerOff className="h-3.5 w-3.5" />
                {dayDetail.expediente?.status === 'folga'
                  ? 'Reativar Dia'
                  : 'Desativar (Folga)'}
              </button>

              <button
                type="button"
                disabled={saving || !dayDetail.expediente}
                onClick={handleClearDay}
                className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-400 active:scale-95 disabled:opacity-40"
              >
                Limpar Dia
              </button>
            </div>

            {dayDetail.expediente && (
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={140}
                  value={obsInput}
                  onChange={(e) => setObsInput(e.target.value)}
                  placeholder="Observação (ex.: Natal, feriado, hora extra)"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveObs}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 active:scale-95"
                >
                  Salvar Obs.
                </button>
              </div>
            )}

            {/* Lançar caminhão retroativamente com os botões configurados */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Adicionar Caminhão em {formatDayMonthBR(selectedDate)}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={caixasInput}
                  onChange={(e) => setCaixasInput(e.target.value)}
                  placeholder="Caixas (opc.)"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-100 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={80}
                  value={placaInput}
                  onChange={(e) => setPlacaInput(e.target.value)}
                  placeholder="Placa / Obs. (opc.)"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-100 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              {caixasInput.trim() !== '' && Number.isFinite(Number(caixasInput)) ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleAddRetroTruck()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-xs font-black text-slate-950 active:scale-95"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar (
                  {formatBRL(
                    calcularComissaoPorCaixas(
                      Number(caixasInput),
                      dayDetail.config.botoesComissao
                    ).valor
                  )}
                  )
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {dayDetail.config.botoesComissao.map((btn) => {
                    const styles = getButtonColorStyle(btn.cor, btn.valor);
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        disabled={saving}
                        onClick={() => handleAddRetroTruck(btn)}
                        className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-black active:scale-95 ${styles.button}`}
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{btn.label}</span>
                        <span className="tabular-nums">{formatBRL(btn.valor)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Lista de caminhões do dia selecionado */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-400">
                Caminhões neste dia ({dayDetail.caminhoes.length})
              </p>

              {dayDetail.caminhoes.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-800 py-4 text-center text-xs text-slate-500">
                  Nenhum caminhão registrado neste dia.
                </p>
              ) : (
                <ul className="space-y-2">
                  {dayDetail.caminhoes.map((cam) => {
                    const isConfirming = confirmDeleteId === cam._id;
                    const badgeStyle = getButtonColorStyle(
                      cam.botaoCor,
                      cam.valorComissao
                    );
                    return (
                      <li
                        key={cam._id}
                        className="rounded-xl border border-slate-800 bg-slate-900/70 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`rounded-lg border px-2 py-1 text-xs font-black tabular-nums ${badgeStyle.badge}`}
                            >
                              {formatBRL(cam.valorComissao)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-200 tabular-nums">
                                {cam.horario}
                                {cam.quantidadeCaixas !== null
                                  ? ` • ${cam.quantidadeCaixas} cx`
                                  : ''}
                              </p>
                              {(cam.identificacao || cam.botaoLabel) && (
                                <p className="truncate text-[11px] text-slate-400">
                                  {cam.botaoLabel ? `${cam.botaoLabel}` : ''}
                                  {cam.botaoLabel && cam.identificacao ? ' • ' : ''}
                                  {cam.identificacao}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              aria-label="Editar caminhão"
                              onClick={() => setEditingCaminhao(cam)}
                              className="rounded-lg bg-slate-800 p-2 text-slate-300"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Excluir caminhão"
                              onClick={() =>
                                setConfirmDeleteId(isConfirming ? null : cam._id)
                              }
                              className="rounded-lg bg-slate-800 p-2 text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {isConfirming && (
                          <div className="mt-2 flex items-center justify-between rounded-lg bg-rose-950/50 px-2.5 py-1.5 text-xs">
                            <span className="font-bold text-rose-200">
                              Confirmar exclusão?
                            </span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded bg-slate-800 px-2.5 py-1 font-bold text-slate-200"
                              >
                                Não
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTruck(cam._id)}
                                className="rounded bg-rose-500 px-2.5 py-1 font-extrabold text-white"
                              >
                                Excluir
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : null}
      </section>

      {editingCaminhao && dayDetail && (
        <CaminhaoEditModal
          caminhao={editingCaminhao}
          botoesComissao={dayDetail.config.botoesComissao}
          saving={saving}
          onClose={() => setEditingCaminhao(null)}
          onSave={handleEditSave}
        />
      )}
    </div>
  );
}
