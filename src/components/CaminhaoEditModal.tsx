import { useState } from 'react';
import { Package, Save, X } from 'lucide-react';
import { isValidHHmm } from '../../shared/dates';
import { calcularComissaoPorCaixas } from '../../shared/finance';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  CorBotao,
} from '../../shared/types';
import { getButtonColorStyle } from '../lib/buttonStyles';
import { formatBRL } from '../lib/format';

interface CaminhaoEditModalProps {
  caminhao: CaminhaoDTO;
  botoesComissao: BotaoComissaoDTO[];
  saving: boolean;
  onClose: () => void;
  onSave: (
    id: string,
    payload: {
      horario: string;
      quantidadeCaixas: number | null;
      valorComissao: number;
      identificacao: string;
      botaoLabel?: string;
      botaoCor?: CorBotao | '';
    }
  ) => Promise<void>;
}

export function CaminhaoEditModal({
  caminhao,
  botoesComissao,
  saving,
  onClose,
  onSave,
}: CaminhaoEditModalProps) {
  const [valorComissaoStr, setValorComissaoStr] = useState<string>(
    String(caminhao.valorComissao)
  );
  const [botaoLabel, setBotaoLabel] = useState<string>(
    caminhao.botaoLabel ?? ''
  );
  const [botaoCor, setBotaoCor] = useState<CorBotao | ''>(
    caminhao.botaoCor ?? ''
  );
  const [caixasStr, setCaixasStr] = useState<string>(
    caminhao.quantidadeCaixas !== null ? String(caminhao.quantidadeCaixas) : ''
  );
  const [horario, setHorario] = useState<string>(
    isValidHHmm(caminhao.horario) ? caminhao.horario : '22:00'
  );
  const [identificacao, setIdentificacao] = useState<string>(
    caminhao.identificacao
  );

  const handleCaixasChange = (raw: string) => {
    setCaixasStr(raw);
    const trimmed = raw.trim();
    if (trimmed !== '') {
      const num = Math.trunc(Number(trimmed));
      if (Number.isFinite(num) && num >= 0) {
        const auto = calcularComissaoPorCaixas(num, botoesComissao);
        setValorComissaoStr(String(auto.valor));
        if (auto.botao) {
          setBotaoLabel(auto.botao.label);
          setBotaoCor(auto.botao.cor);
        }
      }
    }
  };

  const handleSelectButton = (btn: BotaoComissaoDTO) => {
    setCaixasStr('');
    setValorComissaoStr(String(btn.valor));
    setBotaoLabel(btn.label);
    setBotaoCor(btn.cor);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = caixasStr.trim();
    const quantidadeCaixas =
      trimmed === '' ? null : Math.max(0, Math.trunc(Number(trimmed)));

    let finalValor = Number(valorComissaoStr);
    let finalLabel = botaoLabel;
    let finalCor = botaoCor;

    if (quantidadeCaixas !== null) {
      const auto = calcularComissaoPorCaixas(quantidadeCaixas, botoesComissao);
      finalValor = auto.valor;
      if (auto.botao) {
        finalLabel = auto.botao.label;
        finalCor = auto.botao.cor;
      }
    }

    if (!Number.isFinite(finalValor) || finalValor <= 0) return;

    await onSave(caminhao._id, {
      horario,
      quantidadeCaixas,
      valorComissao: Math.round(finalValor * 100) / 100,
      identificacao: identificacao.trim(),
      botaoLabel: finalLabel,
      botaoCor: finalCor,
    });
  };

  const currentValor = Number(valorComissaoStr);
  const caixasLocked = caixasStr.trim() !== '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Editar caminhão"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#262626] bg-[#0A0A0A] p-5 pb-safe shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold tracking-tight text-white">
            Editar Caminhão
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg border border-[#262626] bg-black p-2 text-[#A1A1A1] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Botões Rápidos {caixasLocked ? '(definido pelas caixas)' : ''}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {botoesComissao.map((btn) => {
                const selected =
                  Math.abs(currentValor - btn.valor) < 0.001 &&
                  (!botaoLabel || botaoLabel === btn.label);
                const styles = getButtonColorStyle(btn.cor, btn.valor);
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => handleSelectButton(btn)}
                    className={`min-h-[52px] rounded-lg border px-3 py-2 text-left transition ${
                      selected
                        ? styles.pillActive
                        : 'border-[#222222] bg-black text-[#888888] hover:border-[#333333]'
                    }`}
                  >
                    <div className={`text-sm font-bold tabular-nums ${selected ? styles.valueText : 'text-[#EDEDED]'}`}>
                      {formatBRL(btn.valor)}
                    </div>
                    <div className="truncate text-[11px] font-medium opacity-85">
                      {btn.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                Valor (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                disabled={caixasLocked}
                value={valorComissaoStr}
                onChange={(e) => {
                  setValorComissaoStr(e.target.value);
                  setBotaoLabel('');
                }}
                className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-semibold text-white tabular-nums disabled:opacity-50 focus:border-white/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                <Package className="h-3 w-3" />
                Caixas
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={caixasStr}
                onChange={(e) => handleCaixasChange(e.target.value)}
                placeholder="Opc."
                className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-semibold text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                Horário
              </label>
              <input
                type="time"
                required
                value={horario}
                onChange={(e) => setHorario(e.target.value)}
                className="w-full rounded-lg border border-[#262626] bg-black px-2.5 py-2.5 text-sm font-semibold text-white focus:border-white/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="editar-doca-id"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#888888]"
            >
              Doca / ID
            </label>
            <input
              id="editar-doca-id"
              type="text"
              inputMode="numeric"
              maxLength={80}
              value={identificacao}
              onChange={(e) => setIdentificacao(e.target.value)}
              placeholder="00"
              className="w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm font-medium text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] rounded-lg border border-[#262626] bg-black text-sm font-semibold text-[#A1A1A1] hover:text-white active:scale-95"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-white text-sm font-semibold text-black hover:bg-[#E5E5E5] active:scale-95 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
