import { useState } from 'react';
import { Calendar, Clock, Loader2, Plus, X } from 'lucide-react';
import { TURNOS_EXTRA_PRESETS } from '../../shared/dates';
import type { CodigoTurnoExtra, ConfiguracaoDTO, ExpedienteDetalheResponse } from '../../shared/types';
import { api } from '../lib/api';
import { getLocalTodayStr } from '../lib/format';

interface ExtraModalProps {
  config: ConfiguracaoDTO;
  initialDate?: string;
  onClose: () => void;
  onCreated: (dia: ExpedienteDetalheResponse) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const CODIGOS: CodigoTurnoExtra[] = ['T1', 'T2', 'T3'];

export function ExtraModal({
  config,
  initialDate,
  onClose,
  onCreated,
  onNotify,
}: ExtraModalProps) {
  const defaultCodigo: CodigoTurnoExtra =
    config.horarioInicioExpediente >= '20:00' ? 'T1' : 'T2';
  const [turnoCodigo, setTurnoCodigo] = useState<CodigoTurnoExtra>(defaultCodigo);
  const [data, setData] = useState<string>(initialDate || getLocalTodayStr());
  const [horarioInicio, setHorarioInicio] = useState<string>(
    TURNOS_EXTRA_PRESETS[defaultCodigo].horarioInicio
  );
  const [horarioFim, setHorarioFim] = useState<string>(
    TURNOS_EXTRA_PRESETS[defaultCodigo].horarioFim
  );
  const [diariaInput, setDiariaInput] = useState<string>(
    String(config.valorDiaria)
  );
  const [obs, setObs] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const handleSelectTurno = (codigo: CodigoTurnoExtra) => {
    setTurnoCodigo(codigo);
    setHorarioInicio(TURNOS_EXTRA_PRESETS[codigo].horarioInicio);
    setHorarioFim(TURNOS_EXTRA_PRESETS[codigo].horarioFim);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) {
      onNotify('error', 'Informe a data do turno extra.');
      return;
    }
    const parsedDiaria = Number(diariaInput.replace(',', '.'));
    if (!Number.isFinite(parsedDiaria) || parsedDiaria < 0) {
      onNotify('error', 'Informe um valor de diária válido.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.createExtra({
        data,
        turnoCodigo,
        horarioInicio,
        horarioFim,
        diariaBase: parsedDiaria,
        observacoes: obs.trim(),
      });
      onCreated(res.dia);
      onNotify(
        'success',
        `Extra ${turnoCodigo} adicionado! Já está aberto para lançar caminhões.`
      );
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao criar turno extra.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 p-0 sm:items-center sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Fazer Extra"
    >
      <form
        onSubmit={handleSubmit}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#262626] bg-[#0A0A0A] p-5 pb-safe shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">Fazer Extra</h3>
            <p className="text-xs text-[#888888]">
              Adicione um turno extra (dobrada) com diária e caminhões separados.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de extra"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262626] bg-black text-[#888888] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Turno T1 / T2 / T3 */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Selecione o turno
          </p>
          <div className="grid grid-cols-3 gap-2">
            {CODIGOS.map((codigo) => {
              const preset = TURNOS_EXTRA_PRESETS[codigo];
              const active = turnoCodigo === codigo;
              return (
                <button
                  key={codigo}
                  type="button"
                  onClick={() => handleSelectTurno(codigo)}
                  className={`flex flex-col items-center rounded-xl border px-2 py-2.5 text-center transition active:scale-95 ${
                    active
                      ? 'border-cyan-400/70 bg-cyan-500/15 text-white'
                      : 'border-[#262626] bg-black text-[#A1A1A1] hover:border-[#404040]'
                  }`}
                >
                  <span
                    className={`text-sm font-extrabold ${
                      active ? 'text-cyan-300' : 'text-white'
                    }`}
                  >
                    {codigo}
                  </span>
                  <span className="mt-0.5 text-[10px] text-[#888888] tabular-nums">
                    {preset.horarioInicio}–{preset.horarioFim}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Horário ajustável */}
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              <Clock className="h-3 w-3" /> Início
            </span>
            <input
              type="time"
              required
              value={horarioInicio}
              onChange={(e) => setHorarioInicio(e.target.value)}
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white outline-none focus:border-cyan-400/60"
            />
          </label>
          <label className="block space-y-1">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              <Clock className="h-3 w-3" /> Fim
            </span>
            <input
              type="time"
              required
              value={horarioFim}
              onChange={(e) => setHorarioFim(e.target.value)}
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white outline-none focus:border-cyan-400/60"
            />
          </label>
        </div>

        {/* Data + Diária */}
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              <Calendar className="h-3 w-3" /> Data do extra
            </span>
            <input
              type="date"
              required
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white outline-none focus:border-cyan-400/60"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Diária (R$)
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              required
              value={diariaInput}
              onChange={(e) => setDiariaInput(e.target.value)}
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white tabular-nums outline-none focus:border-cyan-400/60"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Observação (opcional)
          </span>
          <input
            type="text"
            maxLength={160}
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            placeholder="Ex.: Dobrada após turno noturno"
            className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white placeholder-[#555555] outline-none focus:border-cyan-400/60"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-[#262626] bg-black text-xs font-semibold text-[#EDEDED] hover:bg-[#141414] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-white text-xs font-bold text-black transition hover:bg-[#EDEDED] disabled:opacity-50 active:scale-[0.98]"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Confirmar</span>
          </button>
        </div>
      </form>
    </div>
  );
}
