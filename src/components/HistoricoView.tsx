import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Plus,
  PowerOff,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  MONTH_NAMES_PT,
  formatDateStr,
  getClosingDatesInMonth,
  getDayOfWeekISO,
  getDaysInMonth,
  getOperationalShiftInfo,
  getWeekdayLabelISO,
  isPayrollClosingDateByConfig,
  parseDateStr,
  shiftYearMonth,
} from '../../shared/dates';
import { DEFAULT_CONFIG, calcularComissaoPorCaixas } from '../../shared/finance';
import type {
  BotaoComissaoDTO,
  CalendarioDiaDTO,
  CalendarioMesResponse,
  CaminhaoDTO,
  ConfiguracaoDTO,
  CorBotao,
  ExpedienteDetalheResponse,
  StatusExpediente,
} from '../../shared/types';
import { api, prefetchCalendario } from '../lib/api';
import { getButtonColorStyle, DAY_HIGHLIGHT_STYLES } from '../lib/buttonStyles';
import {
  getCachedCalendario,
  getCachedExpediente,
  setCachedCalendario,
  setCachedExpediente,
} from '../lib/cache';
import {
  formatBRL,
  formatDateLongLabel,
  formatDayMonthBR,
  getLocalTimeHHmm,
  getLocalTodayStr,
} from '../lib/format';
import { CaminhaoEditModal } from './CaminhaoEditModal';
import { ExtraModal } from './ExtraModal';
import { PresenteismoBanner } from './PresenteismoBanner';

interface HistoricoViewProps {
  cacheScope: string;
  config: ConfiguracaoDTO | null;
  activeShiftDate: string;
  refreshTrigger: number;
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const WEEKDAY_HEADERS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function buildPlaceholderCalendar(
  ano: number,
  mes: number,
  config: ConfiguracaoDTO | null,
  hojeData: string
): CalendarioMesResponse {
  const cfg = config ?? DEFAULT_CONFIG;
  const folgasFixas = new Set(
    (cfg.diasFolgaSemana ?? [7]).filter((d) => d >= 1 && d <= 7)
  );
  const datasFechamentoNoMes = getClosingDatesInMonth(ano, mes, cfg);
  const totalDays = getDaysInMonth(ano, mes);
  const dias: CalendarioDiaDTO[] = [];

  for (let day = 1; day <= totalDays; day += 1) {
    const data = formatDateStr(ano, mes, day);
    dias.push({
      data,
      diaNumero: day,
      status: null,
      diariaBase: 0,
      presenteismoDia: 0,
      statusPresenteismoSemana: cfg.presenteismoAtivo ? 'em_andamento' : 'desativado',
      totalComissoes: 0,
      quantidadeCaminhoes: 0,
      totalDia: 0,
      ehHoje: data === hojeData,
      ehFechamentoFolha: isPayrollClosingDateByConfig(data, cfg),
      ehFolgaFixa: folgasFixas.has(getDayOfWeekISO(data)),
    });
  }

  return {
    ano,
    mes,
    tipoFechamentoFolha: cfg.tipoFechamentoFolha,
    diaFechamentoFolha: cfg.diaFechamentoFolha,
    diaSemanaFechamento: cfg.diaSemanaFechamento,
    dataFechamentoNoMes: datasFechamentoNoMes[0] ?? '',
    datasFechamentoNoMes,
    dias,
  };
}

export function HistoricoView({
  cacheScope,
  config,
  activeShiftDate,
  refreshTrigger,
  onDataChanged,
  onNotify,
}: HistoricoViewProps) {
  const initialDate = activeShiftDate || getLocalTodayStr();
  const initialParsed = parseDateStr(initialDate);

  const [ano, setAno] = useState(initialParsed.year);
  const [mes, setMes] = useState(initialParsed.month);
  const [calendario, setCalendario] = useState<CalendarioMesResponse | null>(
    () => getCachedCalendario(cacheScope, initialParsed.year, initialParsed.month)
  );
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [selectedExtraId, setSelectedExtraId] = useState<string | null>(null);
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [confirmRemoveExtra, setConfirmRemoveExtra] = useState(false);
  const [dayDetail, setDayDetail] = useState<ExpedienteDetalheResponse | null>(
    () => getCachedExpediente(cacheScope, initialDate, null)
  );
  const [loadingCal, setLoadingCal] = useState(false);
  const [loadingDay, setLoadingDay] = useState(false);
  const [saving, setSaving] = useState(false);

  const [caixasInput, setCaixasInput] = useState('');
  const [placaInput, setPlacaInput] = useState('');
  const [obsInput, setObsInput] = useState('');
  const [editingCaminhao, setEditingCaminhao] = useState<CaminhaoDTO | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const calReqIdRef = useRef(0);
  const dayReqIdRef = useRef(0);

  const loadCalendar = useCallback(async () => {
    const reqId = ++calReqIdRef.current;
    const cached = getCachedCalendario(cacheScope, ano, mes);
    if (cached) {
      setCalendario(cached);
    }
    setLoadingCal(true);

    try {
      const res = await api.getCalendario(ano, mes);
      if (reqId !== calReqIdRef.current) return;
      setCalendario(res);
      setCachedCalendario(cacheScope, ano, mes, res);

      // Pré-carrega mês anterior e próximo em segundo plano para navegação instantânea
      const prev = shiftYearMonth(ano, mes, -1);
      const next = shiftYearMonth(ano, mes, 1);
      void prefetchCalendario(cacheScope, prev.year, prev.month);
      void prefetchCalendario(cacheScope, next.year, next.month);
    } catch (err) {
      if (reqId !== calReqIdRef.current) return;
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao carregar calendário.'
      );
    } finally {
      if (reqId === calReqIdRef.current) {
        setLoadingCal(false);
      }
    }
  }, [cacheScope, ano, mes, onNotify]);

  const loadDayDetail = useCallback(
    async (dateStr: string, extraId?: string | null) => {
      const reqId = ++dayReqIdRef.current;
      const cached = getCachedExpediente(cacheScope, dateStr, extraId);
      if (cached) {
        setDayDetail(cached);
        setObsInput(cached.expediente?.observacoes ?? '');
      }
      setLoadingDay(!cached);

      try {
        const res = await api.getExpediente(dateStr, extraId);
        if (reqId !== dayReqIdRef.current) return;
        setDayDetail(res);
        setObsInput(res.expediente?.observacoes ?? '');
        setCachedExpediente(cacheScope, res);
      } catch (err) {
        if (reqId !== dayReqIdRef.current) return;
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Erro ao carregar dia selecionado.'
        );
      } finally {
        if (reqId === dayReqIdRef.current) {
          setLoadingDay(false);
        }
      }
    },
    [cacheScope, onNotify]
  );

  // Sempre que o turno operacional ativo mudar (bootstrap ou virada de turno), volta ao mês e dia atuais
  useEffect(() => {
    if (!activeShiftDate) return;
    const p = parseDateStr(activeShiftDate);
    setAno(p.year);
    setMes(p.month);
    setSelectedDate(activeShiftDate);
    setSelectedExtraId(null);
  }, [activeShiftDate]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar, refreshTrigger]);

  useEffect(() => {
    loadDayDetail(selectedDate, selectedExtraId);
  }, [selectedDate, selectedExtraId, loadDayDetail, refreshTrigger]);

  const handleShiftMonth = (delta: number) => {
    const next = shiftYearMonth(ano, mes, delta);
    const cachedNext = getCachedCalendario(cacheScope, next.year, next.month);
    setAno(next.year);
    setMes(next.month);
    if (cachedNext) {
      setCalendario(cachedNext);
    }
  };

  const handleGoToday = () => {
    const liveDate = config
      ? getOperationalShiftInfo(
          getLocalTodayStr(),
          getLocalTimeHHmm(),
          config.horarioInicioExpediente,
          config.horarioFimExpediente
        ).operationalDate
      : activeShiftDate || getLocalTodayStr();
    const p = parseDateStr(liveDate);
    setAno(p.year);
    setMes(p.month);
    setSelectedDate(liveDate);
  };

  const syncAfterMutation = async (updatedDay: ExpedienteDetalheResponse) => {
    dayReqIdRef.current += 1;
    setDayDetail(updatedDay);
    setObsInput(updatedDay.expediente?.observacoes ?? '');
    setCachedExpediente(cacheScope, updatedDay);
    onDataChanged();
    await loadCalendar();
  };

  const handleSavePresenca = async (status: StatusExpediente) => {
    setSaving(true);
    try {
      const updated = await api.saveExpediente(selectedDate, {
        status,
        observacoes: obsInput.trim(),
      });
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
      const updated = await api.deleteExpediente(selectedDate);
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
      const updated = await api.saveExpediente(selectedDate, {
        status: dayDetail.expediente.status,
        observacoes: obsInput.trim(),
      });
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
        extraId: dayDetail.extraAtivo?._id ?? null,
        horario:
          dayDetail.extraAtivo?.horarioInicio ||
          dayDetail.config.horarioInicioExpediente ||
          '22:00',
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

  const handleRemoveExtra = async () => {
    const extra = dayDetail?.extraAtivo;
    if (!extra) return;
    if (!confirmRemoveExtra) {
      setConfirmRemoveExtra(true);
      return;
    }
    setSaving(true);
    try {
      const res = await api.deleteExtra(extra._id);
      setConfirmRemoveExtra(false);
      setSelectedExtraId(null);
      await syncAfterMutation(res.dia);
      onNotify('info', `Extra ${extra.turnoCodigo} removido.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao remover turno extra.'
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
      const res = await api.updateCaminhao(id, payload);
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
      const res = await api.deleteCaminhao(id);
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

  // Garante que a grade NUNCA misture o offset de um mês com os dias do mês anterior durante o loading!
  const activeCalendar = useMemo(() => {
    if (calendario && calendario.ano === ano && calendario.mes === mes) {
      return calendario;
    }
    return buildPlaceholderCalendar(
      ano,
      mes,
      config,
      activeShiftDate || getLocalTodayStr()
    );
  }, [calendario, ano, mes, config, activeShiftDate]);

  const firstDayStr = formatDateStr(ano, mes, 1);
  const leadingEmptyCells = getDayOfWeekISO(firstDayStr) % 7;

  return (
    <div className="space-y-4">
      {/* Calendário Mensal */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => handleShiftMonth(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262626] bg-black text-[#EDEDED] active:scale-95"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <h2 className="flex min-w-[148px] items-center justify-center gap-1.5 text-center text-sm font-semibold text-white">
              <span>
                {MONTH_NAMES_PT[mes - 1]} {ano}
              </span>
              {loadingCal && (
                <Loader2 className="h-3 w-3 animate-spin text-[#888888]" />
              )}
            </h2>
            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => handleShiftMonth(1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262626] bg-black text-[#EDEDED] active:scale-95"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleGoToday}
            className="inline-flex items-center gap-1 rounded-lg border border-[#262626] bg-black px-2.5 py-1.5 text-xs font-medium text-[#EDEDED] hover:border-[#404040] active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
            Atual
          </button>
        </div>

        {/* Legenda & Fechamento */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#222222] bg-black px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-400">
            <CalendarCheck className="h-3.5 w-3.5" />
            {activeCalendar.tipoFechamentoFolha === 'semanal'
              ? `Fechamento Semanal: ${getWeekdayLabelISO(
                  activeCalendar.diaSemanaFechamento
                )}`
              : `Fechamento de Folha: ${formatDayMonthBR(
                  activeCalendar.dataFechamentoNoMes
                )}`}
          </span>
          <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-medium text-[#A1A1A1]">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Pres.
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
              Falta
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              Folga
            </span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wider text-[#666666]">
          {WEEKDAY_HEADERS.map((h) => (
            <div key={h} className="py-1">
              {h}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1.5">
          {Array.from({ length: leadingEmptyCells }).map((_, i) => (
            <div key={`empty-${i}`} className="h-14" />
          ))}

          {activeCalendar.dias.map((dia) => {
            const isSelected = dia.data === selectedDate;
            const highlight =
              dia.corDestaque &&
              dia.corDestaque in DAY_HIGHLIGHT_STYLES &&
              !(dia.excecaoTipo === 'sem_operacao' && dia.status === 'trabalhado')
                ? DAY_HIGHLIGHT_STYLES[dia.corDestaque]
                : null;

            const statusClasses = highlight
              ? highlight.calendarCell
              : dia.status === 'trabalhado'
                ? 'border-emerald-500/35 bg-black text-white'
                : dia.status === 'falta'
                  ? 'border-rose-500/40 bg-[#100608] text-rose-200'
                  : dia.status === 'folga'
                    ? 'border-violet-500/35 bg-[#0A0812] text-violet-200'
                    : 'border-[#1C1C1C] bg-black text-[#888888]';

            return (
              <button
                key={dia.data}
                type="button"
                onClick={() => {
                  setSelectedDate(dia.data);
                  setSelectedExtraId(null);
                  setConfirmRemoveExtra(false);
                }}
                className={`relative flex h-14 flex-col items-center justify-between rounded-lg border p-1 transition active:scale-95 ${statusClasses} ${
                  isSelected
                    ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0A0A0A]'
                    : ''
                } ${
                  dia.ehFechamentoFolha ? 'border-amber-400/70' : ''
                }`}
              >
                <div className="flex w-full items-center justify-between px-0.5">
                  <span
                    className={`text-xs font-semibold tabular-nums ${
                      dia.ehHoje ? 'text-white underline' : ''
                    }`}
                  >
                    {dia.diaNumero}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {dia.quantidadeExtras && dia.quantidadeExtras > 0 ? (
                      <span
                        title={`${dia.quantidadeExtras} turno(s) extra(s)`}
                        className="text-[7px] font-extrabold leading-none text-cyan-400"
                      >
                        +EX
                      </span>
                    ) : null}
                    {dia.ehFechamentoFolha && (
                      <span
                        title="Fechamento de Folha"
                        className="h-1.5 w-1.5 rounded-full bg-amber-400"
                      />
                    )}
                  </div>
                </div>

                <div className="w-full text-center leading-none">
                  {dia.excecaoTipo === 'adiar_pagamento' ? (
                    <span
                      className={`text-[10px] font-bold ${
                        highlight ? highlight.text : 'text-amber-400'
                      }`}
                    >
                      PRÓX
                    </span>
                  ) : dia.quantidadeCaminhoes > 0 ? (
                    <span className="block truncate text-[10px] font-bold text-sky-400 tabular-nums">
                      {dia.quantidadeCaminhoes}c • R${dia.totalComissoes}
                    </span>
                  ) : dia.status === 'falta' ? (
                    <span className="text-[10px] font-bold text-rose-400">
                      FALTA
                    </span>
                  ) : dia.status === 'folga' ? (
                    <span
                      className={`text-[10px] font-bold ${
                        highlight ? highlight.text : 'text-violet-400'
                      }`}
                    >
                      OFF
                    </span>
                  ) : dia.status === 'trabalhado' ? (
                    <span className="text-[10px] font-semibold text-emerald-400">
                      OK
                    </span>
                  ) : dia.ehFolgaFixa ? (
                    <span className="text-[9px] font-semibold text-[#666666]">
                      FOLGA
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#444444]">—</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Detalhe & Edição Retroativa */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#777777]">
              Dia Selecionado
            </p>
            <h3 className="flex items-center gap-2 text-base font-bold tracking-tight text-white">
              <span>{formatDateLongLabel(selectedDate)}</span>
              {loadingDay && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#888888]" />
              )}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {dayDetail?.resumoDia.adiadoParaProximaFolha && (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                  dayDetail.resumoDia.excecaoCor
                    ? DAY_HIGHLIGHT_STYLES[dayDetail.resumoDia.excecaoCor].pill
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                }`}
              >
                Pago na próxima folha
              </span>
            )}
            {dayDetail?.resumoDia.origemExcecao &&
              dayDetail.resumoDia.excecaoTipo === 'sem_operacao' && (
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                    dayDetail.resumoDia.excecaoCor
                      ? DAY_HIGHLIGHT_STYLES[dayDetail.resumoDia.excecaoCor].pill
                      : 'border-violet-500/40 bg-violet-500/10 text-violet-300'
                  }`}
                >
                  Sem Operação (turno)
                </span>
              )}
            {dayDetail?.ehFechamentoFolha && (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300">
                <CalendarCheck className="h-3.5 w-3.5" />
                Fechamento de Folha
              </span>
            )}
          </div>
        </div>

        {loadingDay && !dayDetail ? (
          <div className="h-36 animate-pulse rounded-xl bg-[#111111]" />
        ) : dayDetail ? (
          <>
            <PresenteismoBanner
              presenteismo={dayDetail.presenteismoSemana}
              valorDiarioConfig={dayDetail.config.valorPresenteismo}
              compact
            />

            {/* Seletor separado de turnos quando há mais de 1 turno no dia */}
            <div className="flex flex-wrap items-center gap-1.5">
              {dayDetail.extrasDoDia && dayDetail.extrasDoDia.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExtraId(null);
                      setConfirmRemoveExtra(false);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
                      !dayDetail.extraAtivo
                        ? 'border-white bg-white text-black'
                        : 'border-[#262626] bg-black text-[#A1A1A1] hover:text-white'
                    }`}
                  >
                    Turno Normal
                  </button>
                  {dayDetail.extrasDoDia.map((ex) => {
                    const active = dayDetail.extraAtivo?._id === ex._id;
                    return (
                      <button
                        key={ex._id}
                        type="button"
                        onClick={() => {
                          setSelectedExtraId(ex._id);
                          setConfirmRemoveExtra(false);
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                            : 'border-cyan-500/30 bg-black text-cyan-400 hover:bg-cyan-500/10'
                        }`}
                      >
                        Extra {ex.turnoCodigo} ({ex.horarioInicio})
                      </button>
                    );
                  })}
                </>
              )}
              <button
                type="button"
                onClick={() => setExtraModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#262626] bg-black px-2.5 py-1.5 text-xs font-medium text-[#A1A1A1] hover:border-[#404040] hover:text-white active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
                Fazer Extra
              </button>
            </div>

            {dayDetail.extraAtivo && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-cyan-500/35 bg-[#041316] px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-cyan-300">
                    Turno Extra {dayDetail.extraAtivo.turnoCodigo}
                  </p>
                  <p className="text-[11px] text-[#A1A1A1] tabular-nums">
                    {dayDetail.extraAtivo.horarioInicio} →{' '}
                    {dayDetail.extraAtivo.horarioFim} • Diária{' '}
                    {formatBRL(dayDetail.extraAtivo.diariaBase)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleRemoveExtra()}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold active:scale-95 ${
                    confirmRemoveExtra
                      ? 'border-rose-500/60 bg-rose-500/20 text-rose-300'
                      : 'border-[#262626] bg-black text-[#A1A1A1] hover:text-rose-400'
                  }`}
                >
                  <Trash2 className="h-3 w-3" />
                  {confirmRemoveExtra ? 'Confirmar' : 'Remover'}
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-[#1F1F1F] bg-black p-2.5">
                <p className="text-[10px] text-[#777777]">Diária</p>
                <p className="text-sm font-bold text-emerald-400 tabular-nums">
                  {formatBRL(dayDetail.resumoDia.diariaBase)}
                </p>
              </div>
              <div className="rounded-lg border border-[#1F1F1F] bg-black p-2.5">
                <p className="text-[10px] text-[#777777]">Comissões</p>
                <p className="text-sm font-bold text-sky-400 tabular-nums">
                  {formatBRL(dayDetail.resumoDia.totalComissoes)}
                </p>
              </div>
              <div className="rounded-lg border border-[#2A2A2A] bg-black p-2.5">
                <p className="text-[10px] text-[#A1A1A1]">Total Dia</p>
                <p className="text-sm font-extrabold text-white tabular-nums">
                  {formatBRL(dayDetail.resumoDia.totalEstimado)}
                </p>
              </div>
            </div>

            {!dayDetail.extraAtivo && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePresenca('trabalhado')}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition active:scale-95 ${
                  dayDetail.expediente?.status === 'trabalhado'
                    ? 'border-white bg-white text-black'
                    : 'border-[#262626] bg-black text-[#EDEDED]'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                Presente
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePresenca('falta')}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition active:scale-95 ${
                  dayDetail.expediente?.status === 'falta'
                    ? 'border-rose-500/70 bg-[#140709] text-rose-300'
                    : 'border-[#262626] bg-black text-[#EDEDED]'
                }`}
              >
                <XCircle className="h-3.5 w-3.5" />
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
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition active:scale-95 ${
                  dayDetail.expediente?.status === 'folga'
                    ? 'border-violet-400/70 bg-[#120D1C] text-violet-200'
                    : 'border-[#262626] bg-black text-violet-400'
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
                className="flex min-h-[42px] items-center justify-center rounded-lg border border-[#262626] bg-black text-xs font-medium text-[#777777] hover:text-white active:scale-95 disabled:opacity-40"
              >
                Limpar Dia
              </button>
            </div>
            )}

            {!dayDetail.extraAtivo && dayDetail.expediente && (
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={140}
                  value={obsInput}
                  onChange={(e) => setObsInput(e.target.value)}
                  placeholder="Observação (ex.: Natal, feriado, hora extra)"
                  className="flex-1 rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs font-medium text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveObs}
                  className="rounded-lg border border-[#262626] bg-[#111111] px-3 py-2 text-xs font-semibold text-white active:scale-95"
                >
                  Salvar Obs.
                </button>
              </div>
            )}

            {/* Lançar caminhão retroativamente */}
            <div className="rounded-lg border border-[#1F1F1F] bg-black p-3 space-y-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#888888]">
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
                  className="rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={80}
                  value={placaInput}
                  onChange={(e) => setPlacaInput(e.target.value)}
                  placeholder="Doca / ID (opc.)"
                  className="rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs font-medium text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
                />
              </div>

              {caixasInput.trim() !== '' && Number.isFinite(Number(caixasInput)) ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleAddRetroTruck()}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-white text-xs font-bold text-black active:scale-95"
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
                        className={`flex min-h-[42px] items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold active:scale-95 ${styles.button}`}
                      >
                        <Plus className={`h-3.5 w-3.5 shrink-0 ${styles.valueText}`} />
                        <span className="truncate">{btn.label}</span>
                        <span className={`tabular-nums font-bold ${styles.valueText}`}>
                          {formatBRL(btn.valor)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Lista de caminhões do dia selecionado */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#888888]">
                Caminhões neste dia ({dayDetail.caminhoes.length})
              </p>

              {dayDetail.caminhoes.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#242424] py-4 text-center text-xs text-[#666666]">
                  Nenhum caminhão registrado neste dia.
                </p>
              ) : (
                <ul className="divide-y divide-[#1A1A1A] overflow-hidden rounded-lg border border-[#1F1F1F] bg-black">
                  {dayDetail.caminhoes.map((cam) => {
                    const isConfirming = confirmDeleteId === cam._id;
                    const badgeStyle = getButtonColorStyle(
                      cam.botaoCor,
                      cam.valorComissao
                    );
                    return (
                      <li key={cam._id} className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`rounded-md border px-2 py-1 text-xs font-bold tabular-nums ${badgeStyle.badge}`}
                            >
                              {formatBRL(cam.valorComissao)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white tabular-nums">
                                {cam.horario}
                                {cam.quantidadeCaixas !== null
                                  ? ` • ${cam.quantidadeCaixas} cx`
                                  : ''}
                              </p>
                              {(cam.identificacao || cam.botaoLabel) && (
                                <p className="truncate text-[11px] text-[#777777]">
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
                              className="rounded-md border border-[#262626] bg-[#0A0A0A] p-2 text-[#A1A1A1] hover:text-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Excluir caminhão"
                              onClick={() =>
                                setConfirmDeleteId(isConfirming ? null : cam._id)
                              }
                              className="rounded-md border border-[#262626] bg-[#0A0A0A] p-2 text-[#888888] hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {isConfirming && (
                          <div className="mt-2 flex items-center justify-between rounded-md border border-rose-500/35 bg-[#0A0A0A] px-2.5 py-1.5 text-xs">
                            <span className="font-medium text-rose-300">
                              Confirmar exclusão?
                            </span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded border border-[#262626] bg-black px-2.5 py-1 font-medium text-[#EDEDED]"
                              >
                                Não
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTruck(cam._id)}
                                className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white"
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

      {extraModalOpen && dayDetail && (
        <ExtraModal
          config={dayDetail.config}
          initialDate={selectedDate}
          onClose={() => setExtraModalOpen(false)}
          onCreated={async (novoDia) => {
            setSelectedExtraId(novoDia.extraAtivo?._id ?? null);
            await syncAfterMutation(novoDia);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
