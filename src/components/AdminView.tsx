import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  Loader2,
  Pause,
  Play,
  Plus,
  PowerOff,
  Shield,
  Trash2,
} from 'lucide-react';
import { getShortWeekdayLabelForDate } from '../../shared/dates';
import type {
  ConfiguracaoDTO,
  CorBotao,
  EscopoExcecaoCalendario,
  ExcecaoCalendarioDTO,
  TipoExcecaoCalendario,
} from '../../shared/types';
import { api } from '../lib/api';
import { DAY_HIGHLIGHT_STYLES } from '../lib/buttonStyles';
import { formatDayMonthBR, getLocalTodayStr } from '../lib/format';

interface AdminViewProps {
  config: ConfiguracaoDTO | null;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const COLOR_OPTIONS: CorBotao[] = [
  'violet',
  'amber',
  'sky',
  'emerald',
  'rose',
  'cyan',
];

export function AdminView({ config, onChanged, onNotify }: AdminViewProps) {
  const [excecoes, setExcecoes] = useState<ExcecaoCalendarioDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [tipo, setTipo] = useState<TipoExcecaoCalendario>('adiar_pagamento');
  const [data, setData] = useState<string>(getLocalTodayStr());
  const [cor, setCor] = useState<CorBotao>('amber');
  const [escopoTipo, setEscopoTipo] = useState<EscopoExcecaoCalendario>('turno');
  const [horarioInicio, setHorarioInicio] = useState(
    config?.horarioInicioExpediente || '22:00'
  );
  const [horarioFim, setHorarioFim] = useState(
    config?.horarioFimExpediente || '06:00'
  );
  const [motivo, setMotivo] = useState('');

  const loadExcecoes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminExcecoes();
      setExcecoes(res.excecoes);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar as regras de admin.'
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadExcecoes();
  }, [loadExcecoes]);

  const handleSelectTipo = (nextTipo: TipoExcecaoCalendario) => {
    setTipo(nextTipo);
    if (nextTipo === 'sem_operacao') {
      setEscopoTipo('todos');
      setCor('violet');
    } else {
      setEscopoTipo('turno');
      setCor('amber');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) {
      onNotify('error', 'Escolha uma data válida.');
      return;
    }
    setSaving(true);
    try {
      await api.createAdminExcecao({
        data,
        tipo,
        escopoTipo,
        horarioInicio: escopoTipo === 'turno' ? horarioInicio : '',
        horarioFim: escopoTipo === 'turno' ? horarioFim : '',
        cor,
        motivo: motivo.trim(),
        ativo: true,
      });
      setMotivo('');
      onNotify(
        'success',
        tipo === 'adiar_pagamento'
          ? `Dia ${formatDayMonthBR(data)} configurado para pagar na próxima folha.`
          : `Dia ${formatDayMonthBR(data)} marcado como Sem Operação.`
      );
      await loadExcecoes();
      onChanged();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao criar regra.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAtivo = async (ex: ExcecaoCalendarioDTO) => {
    setSaving(true);
    try {
      await api.updateAdminExcecao(ex._id, { ativo: !ex.ativo });
      onNotify(
        'info',
        ex.ativo ? 'Regra pausada.' : 'Regra reativada com sucesso.'
      );
      await loadExcecoes();
      onChanged();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao atualizar regra.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setSaving(true);
    try {
      await api.deleteAdminExcecao(id);
      setConfirmDeleteId(null);
      onNotify('success', 'Regra removida.');
      await loadExcecoes();
      onChanged();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao remover regra.'
      );
    } finally {
      setSaving(false);
    }
  };

  const previewStyle = DAY_HIGHLIGHT_STYLES[cor];
  const previewDayLabel = data ? getShortWeekdayLabelForDate(data) : 'QUA';
  const previewDayNum = data ? data.slice(8, 10) : '23';
  const previewStatusLabel = tipo === 'adiar_pagamento' ? 'PRÓX' : 'OFF';

  return (
    <div className="space-y-4">
      {/* Cabeçalho privado */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-400">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">Painel Admin</h2>
            <p className="mt-0.5 text-xs text-[#888888]">
              Regras globais de calendário aplicadas por turno (inclusive para
              quem usa sem login). Os lançamentos individuais dos colegas
              continuam 100% privados e têm prioridade caso trabalhem no dia.
            </p>
          </div>
        </div>
      </section>

      {/* Nova regra */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4"
      >
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Tipo de ajuste
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSelectTipo('adiar_pagamento')}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                tipo === 'adiar_pagamento'
                  ? 'border-amber-500/60 bg-amber-500/10 text-white'
                  : 'border-[#262626] bg-black text-[#888888] hover:text-white'
              }`}
            >
              <CalendarClock className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-bold leading-tight">
                Pagar na próxima folha
              </span>
              <span className="text-[10px] text-[#777777]">
                Move o dia para a semana seguinte
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTipo('sem_operacao')}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                tipo === 'sem_operacao'
                  ? 'border-violet-500/60 bg-violet-500/10 text-white'
                  : 'border-[#262626] bg-black text-[#888888] hover:text-white'
              }`}
            >
              <PowerOff className="h-4 w-4 text-violet-400" />
              <span className="text-xs font-bold leading-tight">
                Desativar dia
              </span>
              <span className="text-[10px] text-[#777777]">
                Marca como Sem Operação
              </span>
            </button>
          </div>
        </div>

        {/* Data + Escopo */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Data do expediente
            </span>
            <input
              type="date"
              required
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-medium text-white outline-none focus:border-white/50"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Aplicar em
            </span>
            <select
              value={escopoTipo}
              onChange={(e) =>
                setEscopoTipo(e.target.value as EscopoExcecaoCalendario)
              }
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-medium text-white outline-none focus:border-white/50"
            >
              <option value="todos">Todos os turnos</option>
              <option value="turno">Turno específico</option>
            </select>
          </label>
        </div>

        {escopoTipo === 'turno' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                Início do turno
              </span>
              <input
                type="time"
                required
                value={horarioInicio}
                onChange={(e) => setHorarioInicio(e.target.value)}
                className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white outline-none focus:border-white/50"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                Fim do turno
              </span>
              <input
                type="time"
                required
                value={horarioFim}
                onChange={(e) => setHorarioFim(e.target.value)}
                className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white outline-none focus:border-white/50"
              />
            </label>
          </div>
        )}

        {/* Cor + Preview */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1F1F1F] bg-black p-3">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Cor nos celulares
            </p>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((c) => {
                const st = DAY_HIGHLIGHT_STYLES[c];
                const selected = cor === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCor(c)}
                    title={st.name}
                    aria-label={`Cor ${st.name}`}
                    className={`h-7 w-7 rounded-full border-2 transition active:scale-95 ${st.swatch} ${
                      selected
                        ? 'scale-110 border-white ring-2 ring-white/30'
                        : 'border-black opacity-65 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="shrink-0 text-center">
            <p className="mb-1 text-[9px] font-semibold uppercase tracking-wider text-[#666666]">
              Prévia
            </p>
            <div
              className={`flex w-12 flex-col items-center rounded-lg border py-1.5 text-center ${previewStyle.tile}`}
            >
              <span className="text-[10px] font-semibold uppercase">
                {previewDayLabel}
              </span>
              <span className="text-[10px] text-[#888888] tabular-nums leading-tight">
                {previewDayNum}
              </span>
              <span className="mt-0.5 text-[10px] font-bold">
                {previewStatusLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Motivo opcional */}
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Aviso / Motivo (opcional)
          </span>
          <input
            type="text"
            maxLength={120}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder={
              tipo === 'adiar_pagamento'
                ? 'Ex.: Fechamento antecipado de Natal'
                : 'Ex.: Sem operação no feriado'
            }
            className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm text-white placeholder-[#555555] outline-none focus:border-white/50"
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold text-black transition hover:bg-[#EDEDED] disabled:opacity-50 active:scale-[0.98]"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          <span>Aplicar Regra</span>
        </button>
      </form>

      {/* Lista de regras cadastradas */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Regras Cadastradas ({excecoes.length})
          </h3>
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#888888]" />}
        </div>

        {!loading && excecoes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#262626] bg-black p-4 text-center text-xs text-[#666666]">
            Nenhuma regra de calendário cadastrada.
          </p>
        ) : (
          <div className="space-y-2">
            {excecoes.map((ex) => {
              const style =
                DAY_HIGHLIGHT_STYLES[ex.cor] ?? DAY_HIGHLIGHT_STYLES.violet;
              const isConfirming = confirmDeleteId === ex._id;
              return (
                <div
                  key={ex._id}
                  className={`flex items-center justify-between gap-3 rounded-xl border bg-black p-3 ${
                    ex.ativo ? 'border-[#262626]' : 'border-[#1A1A1A] opacity-55'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex w-11 shrink-0 flex-col items-center rounded-lg border py-1 text-center ${style.tile}`}
                    >
                      <span className="text-[9px] font-semibold uppercase">
                        {getShortWeekdayLabelForDate(ex.data)}
                      </span>
                      <span className="text-xs font-bold tabular-nums leading-tight">
                        {formatDayMonthBR(ex.data)}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">
                        {ex.tipo === 'adiar_pagamento'
                          ? 'Pagar na próxima folha'
                          : 'Sem Operação'}
                        {!ex.ativo && (
                          <span className="ml-1.5 text-[10px] font-medium text-[#777777]">
                            (pausada)
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[11px] text-[#888888]">
                        {ex.escopoTipo === 'todos'
                          ? 'Todos os turnos'
                          : `Turno ${ex.horarioInicio}–${ex.horarioFim}`}
                        {ex.motivo ? ` • ${ex.motivo}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleToggleAtivo(ex)}
                      title={ex.ativo ? 'Pausar regra' : 'Ativar regra'}
                      aria-label={ex.ativo ? 'Pausar regra' : 'Ativar regra'}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262626] bg-[#0A0A0A] text-[#A1A1A1] hover:text-white active:scale-95"
                    >
                      {ex.ativo ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDelete(ex._id)}
                      title={isConfirming ? 'Confirmar exclusão' : 'Excluir regra'}
                      aria-label={
                        isConfirming ? 'Confirmar exclusão' : 'Excluir regra'
                      }
                      className={`flex h-8 items-center justify-center rounded-lg border px-2 text-[11px] font-semibold transition active:scale-95 ${
                        isConfirming
                          ? 'border-rose-500/60 bg-rose-500/20 text-rose-300'
                          : 'border-[#262626] bg-[#0A0A0A] text-[#A1A1A1] hover:text-rose-400'
                      }`}
                    >
                      {isConfirming ? 'Confirmar' : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
