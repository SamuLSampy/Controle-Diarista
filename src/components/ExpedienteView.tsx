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
import { addDays } from '../../shared/dates';
import { calcularComissaoPorCaixas } from '../../shared/finance';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  CorBotao,
  ExpedienteDetalheResponse,
  StatusExpediente,
} from '../../shared/types';
import { api } from '../lib/api';
import { getButtonColorStyle } from '../lib/buttonStyles';
import {
  formatBRL,
  formatDateShortLabel,
  formatDayMonthBR,
  getLocalTimeHHmm,
} from '../lib/format';
import { CaminhaoEditModal } from './CaminhaoEditModal';
import { PresenteismoBanner } from './PresenteismoBanner';

interface ExpedienteViewProps {
  detalhe: ExpedienteDetalheResponse | null;
  activeShiftDate: string;
  loading: boolean;
  onSelectDate: (dateStr: string) => void;
  onUpdated: (novoDetalhe: ExpedienteDetalheResponse) => void;
  onOpenCustomButtons: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ExpedienteView({
  detalhe,
  activeShiftDate,
  loading,
  onSelectDate,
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

  if (loading && !detalhe) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-2xl bg-slate-800/70" />
        <div className="h-20 animate-pulse rounded-2xl bg-slate-800/70" />
        <div className="h-36 animate-pulse rounded-3xl bg-slate-800/70" />
        <div className="h-28 animate-pulse rounded-2xl bg-slate-800/70" />
      </div>
    );
  }

  if (!detalhe) {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-5 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-400" />
        <p className="mt-2 text-sm font-bold text-rose-200">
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
  } = detalhe;
  const currentStatus = expediente?.status ?? null;
  const isCurrentActiveShift = data === activeShiftDate;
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
    if (status === 'falta' && caminhoes.length > 0 && !confirmFaltaOpen) {
      setConfirmFaltaOpen(true);
      return;
    }

    setConfirmFaltaOpen(false);
    setSubmitting(true);
    try {
      const updated = await api.saveExpediente(
        data,
        { status },
        activeShiftDate
      );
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

  const handleClearDay = async () => {
    setSubmitting(true);
    try {
      const updated = await api.deleteExpediente(data, activeShiftDate);
      onUpdated(updated);
      triggerHaptic();
      onNotify('info', 'Dia reativado para o expediente normal.');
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
            horario: getLocalTimeHHmm(),
            quantidadeCaixas: parsedCaixas,
            valorComissao: btn.valor,
            identificacao: identificacaoInput.trim(),
            botaoLabel: btn.label,
            botaoCor: btn.cor,
          }
        : {
            data,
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
      const res = await api.updateCaminhao(id, payload, activeShiftDate);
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
      const res = await api.deleteCaminhao(id, activeShiftDate);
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
      <section className="rounded-2xl border border-slate-800/90 bg-[#111827] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Turno anterior"
            onClick={() => onSelectDate(addDays(data, -1))}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-200 active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <div className="flex items-center justify-center gap-1.5">
              {turnoInfo.isOvernight && (
                <Moon className="h-3.5 w-3.5 text-indigo-300 shrink-0" />
              )}
              <p className="truncate text-sm font-extrabold text-slate-100">
                Turno {formatDateShortLabel(data)}
              </p>
            </div>
            <p className="text-[11px] font-medium text-slate-400 tabular-nums">
              {turnoInfo.isOvernight
                ? `${formatDayMonthBR(data)} (${config.horarioInicioExpediente}) → ${formatDayMonthBR(shiftEndDate)} (${config.horarioFimExpediente})`
                : `Horário ${config.horarioInicioExpediente} → ${config.horarioFimExpediente}`}
            </p>
          </div>

          <button
            type="button"
            aria-label="Próximo turno"
            onClick={() => onSelectDate(addDays(data, 1))}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-slate-200 active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {(turnoInfo.inAfterMidnightPortion && isCurrentActiveShift) ||
        !isCurrentActiveShift ? (
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2 text-[11px]">
            {turnoInfo.inAfterMidnightPortion && isCurrentActiveShift ? (
              <span className="font-semibold text-indigo-300">
                Madrugada do turno noturno — lançamentos continuam neste expediente.
              </span>
            ) : (
              <span className="font-semibold text-amber-300">
                Visualizando outro dia ({formatDayMonthBR(data)})
              </span>
            )}

            {!isCurrentActiveShift && (
              <button
                type="button"
                onClick={() => onSelectDate(activeShiftDate)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 font-bold text-emerald-300"
              >
                <RotateCcw className="h-3 w-3" />
                Turno atual
              </button>
            )}
          </div>
        ) : null}
      </section>

      {/* 1. Controle de Presença do Dia + Desativar (Feriado/Folga) */}
      <section aria-label="Controle de presença do dia" className="space-y-2">
        {currentStatus === 'folga' ? (
          <div className="rounded-2xl border border-indigo-400/45 bg-indigo-950/35 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PowerOff className="h-5 w-5 shrink-0 text-indigo-300" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-indigo-100">
                    Dia Desativado (Feriado / Folga)
                  </p>
                  <p className="text-xs text-indigo-200/80">
                    Não conta diária e <strong>não faz perder</strong> o presenteísmo da semana.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleClearDay}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-300/50 bg-indigo-500/25 px-3 py-2 text-xs font-extrabold text-indigo-100 active:scale-95"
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
                className={`flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                  currentStatus === 'trabalhado'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-lg shadow-emerald-950/40'
                    : 'border-slate-700/90 bg-[#111827] text-slate-300 hover:border-slate-600'
                }`}
              >
                <Check
                  className={`h-5 w-5 shrink-0 ${
                    currentStatus === 'trabalhado'
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                  }`}
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-extrabold">Presente</div>
                  <div className="text-[11px] font-semibold opacity-85 tabular-nums">
                    Diária {formatBRL(config.valorDiaria)}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSetPresenca('falta')}
                className={`flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                  currentStatus === 'falta'
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200 shadow-lg shadow-rose-950/40'
                    : 'border-slate-700/90 bg-[#111827] text-slate-300 hover:border-slate-600'
                }`}
              >
                <XCircle
                  className={`h-5 w-5 shrink-0 ${
                    currentStatus === 'falta' ? 'text-rose-400' : 'text-slate-500'
                  }`}
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-extrabold">Falta</div>
                  <div className="text-[11px] font-semibold opacity-80">
                    Zera presenteísmo
                  </div>
                </div>
              </button>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSetPresenca('folga')}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#0E1422] py-2 text-xs font-bold text-slate-400 transition hover:border-indigo-500/40 hover:text-indigo-300 active:scale-[0.99]"
            >
              <PowerOff className="h-3.5 w-3.5 text-indigo-400" />
              Desativar este dia (Feriado / Folga sem perder presenteísmo)
            </button>
          </>
        )}

        {confirmFaltaOpen && (
          <div className="rounded-2xl border border-rose-500/50 bg-rose-950/45 p-3.5 text-sm">
            <p className="font-bold text-rose-200">
              Você já tem {caminhoes.length}{' '}
              {caminhoes.length === 1 ? 'caminhão lançado' : 'caminhões lançados'} neste
              expediente. Confirmar falta e zerar o presenteísmo da semana?
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmFaltaOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 font-bold text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleSetPresenca('falta')}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-500 font-extrabold text-white"
              >
                Confirmar Falta
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Destaque de Comissão do Expediente */}
      <section
        aria-label="Comissão do expediente"
        className="relative overflow-hidden rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-[#111E2D] via-[#101827] to-[#0C1320] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-400">
              Comissão do Expediente
            </p>
            <p className="mt-1 text-4xl font-black tracking-tight text-white tabular-nums">
              {formatBRL(resumoDia.totalComissoes)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-right">
            <div className="flex items-center justify-end gap-1.5 text-slate-300">
              <Truck className="h-4 w-4 text-sky-400" />
              <span className="text-xl font-black tabular-nums">
                {resumoDia.quantidadeCaminhoes}
              </span>
            </div>
            <p className="text-[11px] font-semibold text-slate-400">
              {resumoDia.quantidadeCaminhoes === 1 ? 'caminhão' : 'caminhões'}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 text-slate-300 tabular-nums">
            {resumoDia.detalhePorValor.length === 0 ? (
              <span className="text-slate-500">Sem comissões lançadas</span>
            ) : (
              resumoDia.detalhePorValor.map((item) => (
                <span
                  key={item.valor}
                  className="rounded-lg bg-slate-800/90 border border-slate-700/70 px-2 py-0.5 font-bold text-slate-200"
                >
                  {item.quantidade}× {formatBRL(item.valor)}
                </span>
              ))
            )}
          </div>

          <div className="text-slate-400 font-semibold tabular-nums">
            Total est.:{' '}
            <span className="font-extrabold text-slate-100">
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
        className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Lançamento em 1 Toque
          </h2>
          <button
            type="button"
            onClick={onOpenCustomButtons}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-300 hover:text-white active:scale-95"
          >
            <SlidersHorizontal className="h-3 w-3" />
            Personalizar
          </button>
        </div>

        <div
          className={`grid gap-3 ${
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
                className={`flex min-h-[88px] flex-col items-center justify-center rounded-2xl border-2 px-3 py-3 text-center shadow-lg transition active:scale-95 disabled:opacity-50 ${styles.button}`}
              >
                <span className="inline-flex items-center gap-1 text-sm font-extrabold">
                  <Plus className={`h-4 w-4 ${styles.valueText}`} />
                  <span className="truncate max-w-[130px]">{btn.label}</span>
                </span>
                <span
                  className={`mt-0.5 text-2xl font-black tabular-nums ${styles.valueText}`}
                >
                  {formatBRL(btn.valor)}
                </span>
                {btn.descricao && (
                  <span className={`mt-0.5 text-[11px] font-semibold ${styles.subText}`}>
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
              className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-400"
            >
              <Package className="h-3.5 w-3.5" />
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
              className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2.5 text-sm font-bold text-slate-100 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="expediente-placa"
              className="mb-1 block text-[11px] font-bold text-slate-400"
            >
              Placa / Obs. (opcional)
            </label>
            <input
              id="expediente-placa"
              type="text"
              maxLength={80}
              value={identificacaoInput}
              onChange={(e) => setIdentificacaoInput(e.target.value)}
              placeholder="Ex.: ABC-1234"
              className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        {autoMatch !== null && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleLaunchTruck()}
            className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-base font-black text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-[0.98] disabled:opacity-50"
          >
            <Plus className="h-5 w-5" />
            Lançar {parsedCaixas} caixas ({formatBRL(autoMatch.valor)})
          </button>
        )}
      </section>

      {/* 5. Lista de Caminhões do Expediente */}
      <section aria-label="Caminhões lançados no expediente" className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Caminhões do Expediente ({caminhoes.length})
          </h2>
          {caminhoes.length > 0 && (
            <span className="text-xs font-semibold text-slate-500">
              Mais recentes primeiro
            </span>
          )}
        </div>

        {caminhoes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0E1422] p-6 text-center">
            <Truck className="mx-auto h-7 w-7 text-slate-600" />
            <p className="mt-2 text-sm font-bold text-slate-400">
              Nenhum caminhão lançado neste expediente.
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Toque em um dos botões acima para registrar em 1 toque.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {caminhoes.map((cam, index) => {
              const isConfirming = confirmDeleteId === cam._id;
              const badgeStyle = getButtonColorStyle(cam.botaoCor, cam.valorComissao);
              return (
                <li
                  key={cam._id}
                  className="rounded-2xl border border-slate-800 bg-[#111827] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`inline-flex min-w-[78px] items-center justify-center rounded-xl border px-2.5 py-2 text-sm font-black tabular-nums ${badgeStyle.badge}`}
                      >
                        {formatBRL(cam.valorComissao)}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-100 tabular-nums">
                            {cam.horario}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            #{caminhoes.length - index}
                          </span>
                          {cam.botaoLabel && (
                            <span className="truncate rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                              {cam.botaoLabel}
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          {cam.quantidadeCaixas !== null && (
                            <span className="font-semibold text-slate-300 tabular-nums">
                              {cam.quantidadeCaixas} cx
                            </span>
                          )}
                          {cam.identificacao && (
                            <span className="truncate font-medium text-slate-400">
                              • {cam.identificacao}
                            </span>
                          )}
                          {cam.quantidadeCaixas === null &&
                            !cam.identificacao &&
                            !cam.botaoLabel && (
                              <span className="text-slate-500">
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
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 text-slate-200 active:scale-95"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        aria-label="Excluir caminhão"
                        onClick={() =>
                          setConfirmDeleteId(isConfirming ? null : cam._id)
                        }
                        className={`flex h-10 w-10 items-center justify-center rounded-xl border active:scale-95 ${
                          isConfirming
                            ? 'border-rose-400 bg-rose-500/25 text-rose-300'
                            : 'border-slate-700 bg-slate-800/80 text-rose-400'
                        }`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2">
                      <span className="text-xs font-bold text-rose-200">
                        Excluir este caminhão?
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200"
                        >
                          Não
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDeleteTruck(cam._id)}
                          className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-extrabold text-white"
                        >
                          Sim, excluir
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
    </div>
  );
}
