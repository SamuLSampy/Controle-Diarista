import { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Moon,
  Package,
  Plus,
  Power,
  PowerOff,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { addDays, getDayOfWeekISO } from '../../shared/dates';
import { calcularComissaoPorCaixas } from '../../shared/finance';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  CorBotao,
  ExpedienteDetalheResponse,
  SlotTurnoRef,
  StatusExpediente,
} from '../../shared/types';
import { api } from '../lib/api';
import { DAY_HIGHLIGHT_STYLES, getButtonColorStyle } from '../lib/buttonStyles';
import {
  formatBRL,
  formatDateShortLabel,
  formatDayMonthBR,
  getLocalTimeHHmm,
  getLocalTodayStr,
} from '../lib/format';
import { CaminhaoEditModal } from './CaminhaoEditModal';
import { ExtraModal } from './ExtraModal';
import { PresenteismoBanner } from './PresenteismoBanner';

interface ExpedienteViewProps {
  detalhe: ExpedienteDetalheResponse | null;
  activeShiftDate: string;
  loading: boolean;
  onSelectDate: (dateStr: string) => void;
  onSelectSlot?: (slot: SlotTurnoRef) => void;
  onGoCurrentShift: () => void;
  onUpdated: (novoDetalhe: ExpedienteDetalheResponse) => void;
  onOpenCustomButtons: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ExpedienteView({
  detalhe,
  activeShiftDate,
  loading,
  onSelectDate,
  onSelectSlot,
  onGoCurrentShift,
  onUpdated,
  onOpenCustomButtons,
  onNotify,
}: ExpedienteViewProps) {
  const [caixasInput, setCaixasInput] = useState('');
  const [identificacaoInput, setIdentificacaoInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmFaltaOpen, setConfirmFaltaOpen] = useState(false);
  const [editingCaminhao, setEditingCaminhao] = useState<CaminhaoDTO | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [confirmRemoveExtra, setConfirmRemoveExtra] = useState(false);

  if (loading && !detalhe) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]" />
        <div className="h-20 animate-pulse rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]" />
        <div className="h-36 animate-pulse rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]" />
        <div className="h-28 animate-pulse rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]" />
      </div>
    );
  }

  if (!detalhe) {
    return (
      <div className="rounded-xl border border-rose-500/40 bg-[#0A0A0A] p-5 text-center">
        <AlertCircle className="mx-auto h-7 w-7 text-rose-400" />
        <p className="mt-2 text-sm font-semibold text-rose-300">
          Não foi possível carregar o expediente.
        </p>
      </div>
    );
  }

  const {
    config,
    expediente,
    caminhoes,
    presenteismoSemana,
    resumoDia,
    data,
    turnoInfo,
    extraAtivo,
    extrasDoDia,
    prevSlot,
    nextSlot,
  } = detalhe;
  const isViewingExtra = Boolean(extraAtivo);
  const currentStatus = isViewingExtra ? 'trabalhado' : expediente?.status ?? null;
  const isScheduledFolga = config.diasFolgaSemana?.includes(getDayOfWeekISO(data)) ?? false;
  const isCurrentActiveShift = !isViewingExtra && data === activeShiftDate;
  const navigateSlot = (slot: SlotTurnoRef) => {
    setConfirmRemoveExtra(false);
    if (onSelectSlot) onSelectSlot(slot);
    else onSelectDate(slot.data);
  };
  const handleRemoveExtra = async () => {
    if (!extraAtivo) return;
    if (!confirmRemoveExtra) {
      setConfirmRemoveExtra(true);
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.deleteExtra(extraAtivo._id);
      setConfirmRemoveExtra(false);
      onUpdated(res.dia);
      onNotify('info', `Extra ${extraAtivo.turnoCodigo} removido.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao remover turno extra.'
      );
    } finally {
      setSubmitting(false);
    }
  };
  const nowHHmm = getLocalTimeHHmm();
  const waitingShiftStart =
    currentStatus === null &&
    isCurrentActiveShift &&
    turnoInfo.isOvernight &&
    !turnoInfo.inAfterMidnightPortion &&
    nowHHmm < config.horarioInicioExpediente;
  const shiftEndDate = turnoInfo.isOvernight ? addDays(data, 1) : data;

  const parsedCaixas =
    caixasInput.trim() !== '' && Number.isFinite(Number(caixasInput))
      ? Math.max(0, Math.trunc(Number(caixasInput)))
      : null;

  const autoMatch =
    parsedCaixas !== null
      ? calcularComissaoPorCaixas(parsedCaixas, config.botoesComissao)
      : null;

  const triggerHaptic = () => {
    try {
      navigator.vibrate?.(15);
    } catch {
      // ignora em dispositivos sem suporte
    }
  };

  const handleSetPresenca = async (status: StatusExpediente) => {
    if (currentStatus === status) {
      if (caminhoes.length > 0 && status === 'trabalhado') {
        onNotify(
          'info',
          'Há caminhões lançados hoje. Exclua os caminhões ou marque Falta/Folga.'
        );
        return;
      }
      await handleClearDay('Marcação do dia removida.');
      return;
    }

    if (status === 'falta' && caminhoes.length > 0 && !confirmFaltaOpen) {
      setConfirmFaltaOpen(true);
      return;
    }

    setConfirmFaltaOpen(false);
    setSubmitting(true);
    try {
      const updated = await api.saveExpediente(data, { status });
      onUpdated(updated);
      triggerHaptic();
      onNotify(
        'success',
        status === 'trabalhado'
          ? `Presença marcada! Diária de ${formatBRL(updated.resumoDia.diariaBase)} registrada.`
          : status === 'folga'
            ? 'Dia desativado (Feriado/Folga). Presenteísmo da semana protegido!'
            : 'Falta registrada. Presenteísmo da semana recalculado.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao atualizar presença.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearDay = async (msg = 'Dia reativado para o expediente normal.') => {
    setSubmitting(true);
    try {
      const updated = await api.deleteExpediente(data);
      onUpdated(updated);
      triggerHaptic();
      onNotify('info', msg);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao reativar dia.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLaunchTruck = async (btn?: BotaoComissaoDTO) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const payload = btn
        ? {
            data,
            extraId: extraAtivo?._id ?? null,
            horario: getLocalTimeHHmm(),
            quantidadeCaixas: parsedCaixas,
            valorComissao: btn.valor,
            identificacao: identificacaoInput.trim(),
            botaoLabel: btn.label,
            botaoCor: btn.cor,
          }
        : {
            data,
            extraId: extraAtivo?._id ?? null,
            horario: getLocalTimeHHmm(),
            quantidadeCaixas: parsedCaixas,
            valorComissao: autoMatch?.valor ?? config.botoesComissao[0]?.valor ?? 5,
            identificacao: identificacaoInput.trim(),
            botaoLabel: autoMatch?.botao?.label ?? '',
            botaoCor: (autoMatch?.botao?.cor ?? '') as CorBotao | '',
          };

      const res = await api.addCaminhao(payload);
      onUpdated(res.dia);
      setCaixasInput('');
      setIdentificacaoInput('');
      triggerHaptic();
      onNotify(
        'success',
        `Caminhão ${formatBRL(res.caminhao.valorComissao)} lançado!`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao lançar caminhão.'
      );
    } finally {
      setSubmitting(false);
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
    setSubmitting(true);
    try {
      const res = await api.updateCaminhao(id, payload);
      onUpdated(res.dia);
      setEditingCaminhao(null);
      onNotify('success', 'Caminhão atualizado!');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao editar caminhão.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTruck = async (id: string) => {
    setSubmitting(true);
    try {
      const res = await api.deleteCaminhao(id);
      onUpdated(res.dia);
      setConfirmDeleteId(null);
      onNotify('info', 'Caminhão removido.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao excluir caminhão.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 0. Barra do Turno / Expediente Operacional */}
      <section
        className={`rounded-xl border px-3 py-2.5 ${
          isViewingExtra
            ? 'border-cyan-500/40 bg-[#041316]'
            : 'border-[#1F1F1F] bg-[#0A0A0A]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Turno anterior"
            onClick={() => navigateSlot(prevSlot ?? { data: addDays(data, -1), extraId: null })}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222222] bg-black text-[#A1A1A1] hover:text-white active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <div className="flex items-center justify-center gap-1.5">
              {isViewingExtra ? (
                <span className="rounded border border-cyan-500/50 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-cyan-300">
                  Extra {extraAtivo?.turnoCodigo}
                </span>
              ) : (
                turnoInfo.isOvernight && (
                  <Moon className="h-3.5 w-3.5 text-[#888888] shrink-0" />
                )
              )}
              <p className="truncate text-sm font-semibold tracking-tight text-white">
                {isViewingExtra
                  ? formatDateShortLabel(data)
                  : `${config.nomeTurno ? `${config.nomeTurno} • ` : 'Turno '}${formatDateShortLabel(data)}`}
              </p>
            </div>
            <p className="text-[11px] text-[#777777] tabular-nums">
              {isViewingExtra && extraAtivo
                ? `Horário ${extraAtivo.horarioInicio} → ${extraAtivo.horarioFim}`
                : turnoInfo.isOvernight
                  ? `${formatDayMonthBR(data)} (${config.horarioInicioExpediente}) → ${formatDayMonthBR(shiftEndDate)} (${config.horarioFimExpediente})`
                  : `Horário ${config.horarioInicioExpediente} → ${config.horarioFimExpediente}`}
            </p>
          </div>

          <button
            type="button"
            aria-label="Próximo turno"
            onClick={() => navigateSlot(nextSlot ?? { data: addDays(data, 1), extraId: null })}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222222] bg-black text-[#A1A1A1] hover:text-white active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {(turnoInfo.inAfterMidnightPortion && isCurrentActiveShift) ||
        !isCurrentActiveShift ||
        (!isViewingExtra && extrasDoDia && extrasDoDia.length > 0) ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1A1A1A] pt-2 text-[11px]">
            {isViewingExtra ? (
              <span className="font-medium text-cyan-300">
                Dobrada separada • Diária {formatBRL(extraAtivo?.diariaBase ?? 0)}
              </span>
            ) : turnoInfo.inAfterMidnightPortion && isCurrentActiveShift ? (
              <span className="font-medium text-[#A1A1A1]">
                Madrugada do turno noturno — lançamentos continuam neste expediente.
              </span>
            ) : !isCurrentActiveShift ? (
              <span className="font-medium text-amber-400">
                Visualizando outro dia ({formatDayMonthBR(data)})
              </span>
            ) : (
              <span className="font-medium text-cyan-400">
                {extrasDoDia?.length === 1
                  ? `1 extra neste dia (${extrasDoDia[0].turnoCodigo})`
                  : `${extrasDoDia?.length} extras neste dia`}
              </span>
            )}

            <div className="flex items-center gap-1.5">
              {!isViewingExtra && extrasDoDia && extrasDoDia.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    navigateSlot({ data, extraId: extrasDoDia[0]._id })
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                >
                  Ver Extra ({extrasDoDia[0].turnoCodigo})
                </button>
              )}
              {!isCurrentActiveShift && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRemoveExtra(false);
                    onGoCurrentShift();
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-black hover:bg-[#E5E5E5]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Turno atual
                </button>
              )}
            </div>
          </div>
        ) : null}

        {detalhe.excecoesDia && detalhe.excecoesDia.length > 0 && (
          <div className="mt-2.5 space-y-1 border-t border-[#181818] pt-2 text-center">
            {detalhe.excecoesDia.map((ex) => {
              const st = DAY_HIGHLIGHT_STYLES[ex.cor] ?? DAY_HIGHLIGHT_STYLES.violet;
              const isOverridden =
                ex.tipo === 'sem_operacao' && currentStatus === 'trabalhado';
              return (
                <div key={ex._id}>
                  <p className="inline-flex items-center justify-center gap-1.5 text-[11px] font-normal text-[#888888]">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        ex.tipo === 'adiar_pagamento' ? 'bg-sky-400/80' : st.dot
                      }`}
                    />
                    <span>
                      {ex.tipo === 'adiar_pagamento' ? (
                        <>
                          Pagamento transferido para a{' '}
                          <span className="text-[#C8C8C8]">próxima folha</span>
                        </>
                      ) : isOverridden ? (
                        <>
                          Sem operação no turno{' '}
                          <span className="text-[#C8C8C8]">(seu Presente prevalece)</span>
                        </>
                      ) : (
                        <>
                          Sem operação no turno —{' '}
                          <span className="text-[#C8C8C8]">não conta falta</span>
                        </>
                      )}
                    </span>
                  </p>
                  {ex.motivo && (
                    <p className="mt-0.5 text-[10px] font-normal text-[#666666]">
                      {ex.motivo}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Botão Fazer Extra — entre o seletor < > e Presente / Falta */}
      {!isViewingExtra ? (
        <button
          type="button"
          disabled={submitting}
          onClick={() => setExtraModalOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2 text-xs font-medium text-[#A1A1A1] transition hover:border-[#333333] hover:text-[#EDEDED] disabled:opacity-50 active:scale-[0.99]"
        >
          <Plus className="h-3.5 w-3.5 text-[#888888]" />
          <span>Fazer Extra</span>
        </button>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-cyan-500/35 bg-black px-3 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => navigateSlot({ data, extraId: null })}
            className="font-semibold text-[#EDEDED] hover:text-white"
          >
            ← Ir p/ turno normal
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleRemoveExtra()}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
              confirmRemoveExtra
                ? 'border-rose-500/60 bg-rose-500/20 text-rose-300'
                : 'border-[#262626] bg-[#0A0A0A] text-[#A1A1A1] hover:text-rose-400'
            }`}
          >
            <Trash2 className="h-3 w-3" />
            {confirmRemoveExtra ? 'Confirmar exclusão' : 'Remover Extra'}
          </button>
        </div>
      )}

      {/* 1. Controle de Presença do Dia + Desativar (Feriado/Folga) */}
      {!isViewingExtra && (
      <section aria-label="Controle de presença do dia" className="space-y-2">
        {currentStatus === 'folga' ? (
          <div className="rounded-xl border border-[#262626] bg-[#0A0A0A] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PowerOff className="h-4 w-4 shrink-0 text-violet-400" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    Dia Desativado (Feriado / Folga)
                  </p>
                  <p className="text-xs text-[#888888]">
                    Não conta diária e <strong className="text-[#EDEDED]">não faz perder</strong> o presenteísmo da semana.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => handleClearDay()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] active:scale-95"
              >
                <Power className="h-3.5 w-3.5" />
                Reativar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSetPresenca('trabalhado')}
                className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                  currentStatus === 'trabalhado'
                    ? 'border-white bg-white text-black'
                    : 'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#3A3A3A]'
                }`}
              >
                <Check
                  className={`h-4 w-4 shrink-0 ${
                    currentStatus === 'trabalhado'
                      ? 'text-emerald-600 stroke-[2.5]'
                      : 'text-[#666666]'
                  }`}
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-bold">Presente</div>
                  <div
                    className={`text-[11px] font-medium tabular-nums ${
                      currentStatus === 'trabalhado'
                        ? 'text-black/70'
                        : 'text-[#888888]'
                    }`}
                  >
                    {currentStatus === 'trabalhado' && caminhoes.length === 0
                      ? 'Marcado • toque p/ limpar'
                      : `Diária ${formatBRL(config.valorDiaria)}`}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSetPresenca('falta')}
                className={`flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                  currentStatus === 'falta'
                    ? 'border-rose-500/70 bg-[#140709] text-rose-200'
                    : 'border-[#262626] bg-[#0A0A0A] text-[#EDEDED] hover:border-[#3A3A3A]'
                }`}
              >
                <XCircle
                  className={`h-4 w-4 shrink-0 ${
                    currentStatus === 'falta' ? 'text-rose-400' : 'text-[#666666]'
                  }`}
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-bold">Falta</div>
                  <div className="text-[11px] font-medium text-[#888888]">
                    Zera presenteísmo
                  </div>
                </div>
              </button>
            </div>

            {waitingShiftStart && !isScheduledFolga && (
              <p className="rounded-lg border border-[#1F1F1F] bg-[#050505] px-3 py-2 text-center text-[11px] text-[#888888]">
                Seu turno de hoje começa às{' '}
                <strong className="text-white">{config.horarioInicioExpediente}</strong> —
                marque <strong className="text-white">Presente</strong> quando iniciar o
                expediente.
              </p>
            )}

            {currentStatus === null && isScheduledFolga && (
              <p className="rounded-lg border border-dashed border-[#2A2A2A] bg-[#050505] px-3 py-2 text-center text-[11px] text-[#888888]">
                Hoje é seu dia de folga semanal configurado — não desconta presenteísmo
                (marque <strong className="text-white">Presente</strong> se trabalhar extra).
              </p>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSetPresenca('folga')}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1F1F1F] bg-[#050505] py-2 text-xs font-medium text-[#888888] transition hover:border-[#333333] hover:text-[#EDEDED] active:scale-[0.99]"
            >
              <PowerOff className="h-3.5 w-3.5 text-violet-400" />
              Desativar este dia (Feriado / Folga sem perder presenteísmo)
            </button>
          </>
        )}

        {confirmFaltaOpen && (
          <div className="rounded-xl border border-rose-500/40 bg-[#0A0A0A] p-3.5 text-sm">
            <p className="font-semibold text-rose-300">
              Você já tem {caminhoes.length}{' '}
              {caminhoes.length === 1 ? 'caminhão lançado' : 'caminhões lançados'} neste
              expediente. Confirmar falta e zerar o presenteísmo da semana?
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmFaltaOpen(false)}
                className="flex-1 min-h-[42px] rounded-lg border border-[#262626] bg-black text-xs font-semibold text-[#A1A1A1]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSetPresenca('falta')}
                className="flex-1 min-h-[42px] rounded-lg bg-rose-500 text-xs font-bold text-white"
              >
                Confirmar Falta
              </button>
            </div>
          </div>
        )}
      </section>
      )}

      {/* 2. Destaque de Comissão do Expediente */}
      <section
        aria-label="Comissão do expediente"
        className="rounded-xl border border-[#262626] bg-gradient-to-b from-[#111111] to-[#050505] p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#888888]">
              Comissão do Expediente
            </p>
            <p className="mt-1.5 text-4xl font-extrabold tracking-tight text-white tabular-nums">
              {formatBRL(resumoDia.totalComissoes)}
            </p>
          </div>

          <div className="rounded-lg border border-[#262626] bg-black px-3 py-2 text-right">
            <div className="flex items-center justify-end gap-1.5 text-white">
              <Truck className="h-3.5 w-3.5 text-[#888888]" />
              <span className="text-lg font-bold tabular-nums">
                {resumoDia.quantidadeCaminhoes}
              </span>
            </div>
            <p className="text-[10px] font-medium text-[#777777]">
              {resumoDia.quantidadeCaminhoes === 1 ? 'caminhão' : 'caminhões'}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#1F1F1F] pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
            {resumoDia.detalhePorValor.length === 0 ? (
              <span className="text-[#666666]">Sem comissões lançadas</span>
            ) : (
              resumoDia.detalhePorValor.map((item) => (
                <span
                  key={item.valor}
                  className="rounded-md border border-[#242424] bg-black px-2 py-0.5 text-[11px] font-semibold text-[#EDEDED]"
                >
                  {item.quantidade}× {formatBRL(item.valor)}
                </span>
              ))
            )}
          </div>

          <div className="text-[#888888] font-medium tabular-nums">
            Total est.:{' '}
            <span className="font-bold text-white">
              {formatBRL(resumoDia.totalEstimado)}
            </span>
          </div>
        </div>
      </section>

      {/* 3. Indicador Compacto do Presenteísmo Semanal */}
      <PresenteismoBanner
        presenteismo={presenteismoSemana}
        valorDiarioConfig={config.valorPresenteismo}
        compact
      />

      {/* 4. Lançamento em 1 Toque (Botões Personalizáveis) */}
      <section
        aria-label="Lançar caminhão"
        className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Lançamento em 1 Toque
          </h2>
          <button
            type="button"
            onClick={onOpenCustomButtons}
            className="inline-flex items-center gap-1 rounded-md border border-[#262626] bg-black px-2 py-1 text-[11px] font-medium text-[#A1A1A1] hover:text-white active:scale-95"
          >
            <SlidersHorizontal className="h-3 w-3" />
            Personalizar
          </button>
        </div>

        <div
          className={`grid gap-2.5 ${
            config.botoesComissao.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {config.botoesComissao.map((btn) => {
            const styles = getButtonColorStyle(btn.cor, btn.valor);
            return (
              <button
                key={btn.id}
                type="button"
                disabled={submitting}
                onClick={() => handleLaunchTruck(btn)}
                className={`relative flex min-h-[86px] flex-col items-center justify-center overflow-hidden rounded-xl border px-3 py-3 text-center transition active:scale-95 disabled:opacity-50 ${styles.button}`}
              >
                <span className={`absolute top-0 inset-x-0 h-[2px] ${styles.topAccent}`} />
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#EDEDED]">
                  <Plus className={`h-3.5 w-3.5 ${styles.valueText}`} />
                  <span className="truncate max-w-[130px]">{btn.label}</span>
                </span>
                <span
                  className={`mt-1 text-2xl font-extrabold tracking-tight tabular-nums ${styles.valueText}`}
                >
                  {formatBRL(btn.valor)}
                </span>
                {btn.descricao && (
                  <span className={`mt-0.5 text-[11px] font-medium ${styles.subText}`}>
                    {btn.descricao}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Campos opcionais de caixas e placa */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="expediente-caixas"
              className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#888888]"
            >
              <Package className="h-3 w-3" />
              Qtd. caixas (opcional)
            </label>
            <input
              id="expediente-caixas"
              type="number"
              inputMode="numeric"
              min={0}
              value={caixasInput}
              onChange={(e) => setCaixasInput(e.target.value)}
              placeholder="Ex.: 850"
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-semibold text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="expediente-placa"
              className="mb-1 block text-[11px] font-medium text-[#888888]"
            >
              Doca / ID (opcional)
            </label>
            <input
              id="expediente-placa"
              type="number"
              inputMode="numeric"
              min={0}
              value={identificacaoInput}
              onChange={(e) => setIdentificacaoInput(e.target.value)}
              placeholder="00"
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-medium text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
            />
          </div>
        </div>

        {autoMatch !== null && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleLaunchTruck()}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black hover:bg-[#E5E5E5] active:scale-[0.98] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Lançar {parsedCaixas} caixas ({formatBRL(autoMatch.valor)})
          </button>
        )}
      </section>

      {/* 5. Lista de Caminhões do Expediente (Estilo lista agrupada Vercel) */}
      <section aria-label="Caminhões lançados no expediente" className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Caminhões do Expediente ({caminhoes.length})
          </h2>
          {caminhoes.length > 0 && (
            <span className="text-[11px] font-medium text-[#666666]">
              Mais recentes primeiro
            </span>
          )}
        </div>

        {caminhoes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#242424] bg-[#050505] p-6 text-center">
            <Truck className="mx-auto h-6 w-6 text-[#444444]" />
            <p className="mt-2 text-sm font-medium text-[#888888]">
              Nenhum caminhão lançado neste expediente.
            </p>
            <p className="mt-0.5 text-xs text-[#555555]">
              Toque em um dos botões acima para registrar em 1 toque.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#1A1A1A] overflow-hidden rounded-xl border border-[#1F1F1F] bg-[#0A0A0A]">
            {caminhoes.map((cam, index) => {
              const isConfirming = confirmDeleteId === cam._id;
              const badgeStyle = getButtonColorStyle(cam.botaoCor, cam.valorComissao);
              return (
                <li key={cam._id} className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`inline-flex min-w-[76px] items-center justify-center rounded-lg border px-2.5 py-1.5 text-sm font-bold tabular-nums ${badgeStyle.badge}`}
                      >
                        {formatBRL(cam.valorComissao)}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white tabular-nums">
                            {cam.horario}
                          </span>
                          <span className="text-[11px] text-[#666666]">
                            #{caminhoes.length - index}
                          </span>
                          {cam.botaoLabel && (
                            <span className="truncate rounded-md border border-[#222222] bg-black px-1.5 py-0.5 text-[10px] font-medium text-[#A1A1A1]">
                              {cam.botaoLabel}
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#888888]">
                          {cam.quantidadeCaixas !== null && (
                            <span className="font-medium text-[#EDEDED] tabular-nums">
                              {cam.quantidadeCaixas} cx
                            </span>
                          )}
                          {cam.identificacao && (
                            <span className="truncate">• {cam.identificacao}</span>
                          )}
                          {cam.quantidadeCaixas === null &&
                            !cam.identificacao &&
                            !cam.botaoLabel && (
                              <span className="text-[#666666]">
                                Lançamento rápido
                              </span>
                            )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Editar caminhão"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setEditingCaminhao(cam);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#222222] bg-black text-[#A1A1A1] hover:text-white active:scale-95"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label="Excluir caminhão"
                        onClick={() =>
                          setConfirmDeleteId(isConfirming ? null : cam._id)
                        }
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border active:scale-95 ${
                          isConfirming
                            ? 'border-rose-500/60 bg-rose-500/15 text-rose-400'
                            : 'border-[#222222] bg-black text-[#888888] hover:text-rose-400'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-black px-3 py-2">
                      <span className="text-xs font-medium text-rose-300">
                        Excluir este caminhão?
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md border border-[#262626] bg-[#111111] px-3 py-1 text-xs font-medium text-[#EDEDED]"
                        >
                          Não
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDeleteTruck(cam._id)}
                          className="rounded-md bg-rose-500 px-3 py-1 text-xs font-semibold text-white"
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
      </section>

      {editingCaminhao && (
        <CaminhaoEditModal
          caminhao={editingCaminhao}
          botoesComissao={config.botoesComissao}
          saving={submitting}
          onClose={() => setEditingCaminhao(null)}
          onSave={handleEditSave}
        />
      )}

      {extraModalOpen && (
        <ExtraModal
          config={config}
          initialDate={getLocalTodayStr()}
          onClose={() => setExtraModalOpen(false)}
          onCreated={(novoDia) => onUpdated(novoDia)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
