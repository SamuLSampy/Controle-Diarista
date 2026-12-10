import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  Download,
  Edit3,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Truck,
  User,
} from 'lucide-react';
import {
  getOperationalShiftInfo,
  getPayrollCycleBounds,
  isOvernightShift,
} from '../../shared/dates';
import { DEFAULT_BOTOES_COMISSAO } from '../../shared/finance';
import type {
  AuthMeResponse,
  BotaoComissaoDTO,
  ConfiguracaoDTO,
  CorBotao,
  HealthResponse,
} from '../../shared/types';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { api } from '../lib/api';
import { BUTTON_COLOR_STYLES, getButtonColorStyle } from '../lib/buttonStyles';
import {
  formatBRL,
  formatDateShortLabel,
  formatDayMonthBR,
  getLocalTimeHHmm,
  getLocalTodayStr,
} from '../lib/format';

interface ConfiguracoesViewProps {
  config: ConfiguracaoDTO | null;
  auth: AuthMeResponse | null;
  focusSection: 'botoes' | null;
  onClearFocusSection: () => void;
  onOpenAccount: () => void;
  onConfigSaved: (updated: ConfiguracaoDTO) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const COLOR_OPTIONS: CorBotao[] = ['sky', 'amber', 'emerald', 'violet', 'rose', 'cyan'];

export function ConfiguracoesView({
  config,
  auth,
  focusSection,
  onClearFocusSection,
  onOpenAccount,
  onConfigSaved,
  onNotify,
}: ConfiguracoesViewProps) {
  const [valorDiaria, setValorDiaria] = useState('120');
  const [aplicarCiclo, setAplicarCiclo] = useState(false);
  const [presenteismoAtivo, setPresenteismoAtivo] = useState(true);
  const [valorPresenteismo, setValorPresenteismo] = useState('10');
  const [metaDiasSemana, setMetaDiasSemana] = useState('6');
  const [diaFechamentoFolha, setDiaFechamentoFolha] = useState('20');
  const [horarioInicio, setHorarioInicio] = useState('22:00');
  const [horarioFim, setHorarioFim] = useState('06:00');
  const [botoes, setBotoes] = useState<BotaoComissaoDTO[]>(DEFAULT_BOTOES_COMISSAO);

  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Editor inline de botão de caminhão
  const [editingBtnId, setEditingBtnId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [btnLabel, setBtnLabel] = useState('');
  const [btnValor, setBtnValor] = useState('');
  const [btnDesc, setBtnDesc] = useState('');
  const [btnCor, setBtnCor] = useState<CorBotao>('emerald');
  const [btnMin, setBtnMin] = useState('');
  const [btnMax, setBtnMax] = useState('');

  const buttonsSectionRef = useRef<HTMLElement | null>(null);
  const { canInstall, isStandalone, promptInstall } = usePwaInstall();

  useEffect(() => {
    if (config) {
      setValorDiaria(String(config.valorDiaria));
      setPresenteismoAtivo(config.presenteismoAtivo);
      setValorPresenteismo(String(config.valorPresenteismo));
      setMetaDiasSemana(String(config.metaDiasSemana));
      setDiaFechamentoFolha(String(config.diaFechamentoFolha));
      setHorarioInicio(config.horarioInicioExpediente || '22:00');
      setHorarioFim(config.horarioFimExpediente || '06:00');
      setBotoes(config.botoesComissao);
      setAplicarCiclo(false);
    }
  }, [config]);

  useEffect(() => {
    if (focusSection === 'botoes' && buttonsSectionRef.current) {
      buttonsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      onClearFocusSection();
    }
  }, [focusSection, onClearFocusSection]);

  const checkHealth = async () => {
    setCheckingHealth(true);
    try {
      const res = await api.getHealth();
      setHealth(res);
    } catch (err) {
      setHealth({
        ok: false,
        dbState: 'disconnected',
        dbName: 'controle_diarista',
        lastError: err instanceof Error ? err.message : 'Falha na verificação.',
      });
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const persistConfig = async (
    nextBotoes: BotaoComissaoDTO[] = botoes,
    successMsg = 'Configurações salvas! Turno, presenteísmo e totais atualizados.'
  ) => {
    setSaving(true);
    try {
      const updated = await api.updateConfiguracoes({
        valorDiaria: Number(valorDiaria),
        presenteismoAtivo,
        valorPresenteismo: Number(valorPresenteismo),
        metaDiasSemana: Math.trunc(Number(metaDiasSemana)),
        diaFechamentoFolha: Math.trunc(Number(diaFechamentoFolha)),
        horarioInicioExpediente: horarioInicio,
        horarioFimExpediente: horarioFim,
        botoesComissao: nextBotoes,
        aplicarDiariaNoCicloAtual: aplicarCiclo,
      });
      setAplicarCiclo(false);
      onConfigSaved(updated);
      onNotify('success', successMsg);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao salvar configurações.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMainForm = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistConfig(botoes);
  };

  const resetBtnEditor = () => {
    setEditingBtnId(null);
    setShowAddForm(false);
    setBtnLabel('');
    setBtnValor('');
    setBtnDesc('');
    setBtnCor('emerald');
    setBtnMin('');
    setBtnMax('');
  };

  const startEditBtn = (b: BotaoComissaoDTO) => {
    setShowAddForm(true);
    setEditingBtnId(b.id);
    setBtnLabel(b.label);
    setBtnValor(String(b.valor));
    setBtnDesc(b.descricao);
    setBtnCor(b.cor);
    setBtnMin(b.caixasMin !== null ? String(b.caixasMin) : '');
    setBtnMax(b.caixasMax !== null ? String(b.caixasMax) : '');
  };

  const handleSaveCustomButton = async () => {
    const valNum = Number(btnValor);
    if (!Number.isFinite(valNum) || valNum <= 0) {
      onNotify('error', 'Informe um valor de comissão maior que R$ 0,00.');
      return;
    }

    const parsedMin = btnMin.trim() !== '' ? Math.max(0, Math.trunc(Number(btnMin))) : null;
    const parsedMax = btnMax.trim() !== '' ? Math.max(0, Math.trunc(Number(btnMax))) : null;

    if (parsedMin !== null && parsedMax !== null && parsedMin > parsedMax) {
      onNotify('error', 'Caixas mínimas não podem ser maiores que caixas máximas.');
      return;
    }

    const item: BotaoComissaoDTO = {
      id: editingBtnId ?? `btn-${Date.now()}`,
      label: btnLabel.trim() || `Carga ${formatBRL(valNum)}`,
      valor: Math.round(valNum * 100) / 100,
      descricao: btnDesc.trim(),
      cor: btnCor,
      caixasMin: parsedMin,
      caixasMax: parsedMax,
    };

    const nextBotoes = editingBtnId
      ? botoes.map((b) => (b.id === editingBtnId ? item : b))
      : [...botoes, item];

    setBotoes(nextBotoes);
    resetBtnEditor();
    await persistConfig(
      nextBotoes,
      editingBtnId ? 'Botão atualizado!' : 'Novo botão adicionado!'
    );
  };

  const handleDeleteButton = async (id: string) => {
    if (botoes.length <= 1) {
      onNotify('error', 'Mantenha pelo menos 1 botão de caminhão.');
      return;
    }
    const nextBotoes = botoes.filter((b) => b.id !== id);
    setBotoes(nextBotoes);
    await persistConfig(nextBotoes, 'Botão removido.');
  };

  const handleRestoreDefaultButtons = async () => {
    const defaults = DEFAULT_BOTOES_COMISSAO.map((b) => ({ ...b }));
    setBotoes(defaults);
    resetBtnEditor();
    await persistConfig(defaults, 'Botões padrão (R$ 5 e R$ 10) restaurados!');
  };

  const closingDayNum = Math.max(
    1,
    Math.min(31, Math.trunc(Number(diaFechamentoFolha) || 20))
  );
  const shiftPreview = getOperationalShiftInfo(
    getLocalTodayStr(),
    getLocalTimeHHmm(),
    horarioInicio,
    horarioFim
  );
  const previewCycle = getPayrollCycleBounds(
    shiftPreview.operationalDate,
    closingDayNum
  );
  const overnight = isOvernightShift(horarioInicio, horarioFim);
  const diariaChanged =
    config !== null && Number(valorDiaria) !== Number(config.valorDiaria);

  return (
    <div className="space-y-4">
      {/* 1. Conta Google */}
      <section className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {auth?.authenticated && auth.user?.foto ? (
              <img
                src={auth.user.foto}
                alt={auth.user.nome}
                className="h-11 w-11 rounded-full border border-emerald-400/40 object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-300">
                <User className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-100 truncate">
                {auth?.authenticated && auth.user
                  ? auth.user.nome
                  : 'Conta Google & Backup'}
              </p>
              <p className="truncate text-xs text-slate-400">
                {auth?.authenticated && auth.user
                  ? auth.user.email
                  : auth?.googleEnabled
                    ? 'Entre com Google para salvar na sua conta'
                    : 'Modo local no MongoDB • configurar Google Login'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAccount}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-extrabold text-slate-100 active:scale-95"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            {auth?.authenticated ? 'Gerenciar' : 'Entrar'}
          </button>
        </div>
      </section>

      {/* 2. Formulário Principal: Horário de Expediente, Diária, Presenteísmo e Folha */}
      <form onSubmit={handleSaveMainForm} className="space-y-4">
        {/* Horário de Expediente */}
        <section className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-indigo-400" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Horário do Expediente (Turno)
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                overnight
                  ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/40'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
              }`}
            >
              {overnight ? (
                <>
                  <Moon className="h-3 w-3" />
                  Turno Noturno (2 dias)
                </>
              ) : (
                <>
                  <Sun className="h-3 w-3" />
                  Turno Diurno
                </>
              )}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cfg-inicio"
                className="mb-1.5 block text-xs font-bold text-slate-300"
              >
                Entrada (Início)
              </label>
              <input
                id="cfg-inicio"
                type="time"
                required
                value={horarioInicio}
                onChange={(e) => setHorarioInicio(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-base font-extrabold text-slate-100 tabular-nums focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-fim"
                className="mb-1.5 block text-xs font-bold text-slate-300"
              >
                Saída (Fim)
              </label>
              <input
                id="cfg-fim"
                type="time"
                required
                value={horarioFim}
                onChange={(e) => setHorarioFim(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-base font-extrabold text-slate-100 tabular-nums focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/25 p-3 text-xs text-indigo-100">
            <p className="font-bold">
              {overnight
                ? `Turno ${horarioInicio} → ${horarioFim} protegido contra virada da meia-noite`
                : `Turno diurno ${horarioInicio} → ${horarioFim}`}
            </p>
            <p className="mt-0.5 text-indigo-200/80">
              Agora ({getLocalTimeHHmm()}), os lançamentos entram no expediente de{' '}
              <strong>{formatDateShortLabel(shiftPreview.operationalDate)}</strong>
              {overnight ? ` (vira o dia às ${shiftPreview.rolloverHHmm})` : ''}.
            </p>
          </div>
        </section>

        {/* Salário Diário, Presenteísmo e Fechamento */}
        <section className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg space-y-4">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Salário, Presenteísmo e Folha
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cfg-diaria"
                className="mb-1.5 block text-xs font-bold text-slate-300"
              >
                Salário Diário (R$)
              </label>
              <input
                id="cfg-diaria"
                type="number"
                step="0.01"
                min={0}
                required
                value={valorDiaria}
                onChange={(e) => setValorDiaria(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-base font-extrabold text-slate-100 tabular-nums focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-fechamento"
                className="mb-1.5 block text-xs font-bold text-slate-300"
              >
                Dia Fechamento Folha
              </label>
              <input
                id="cfg-fechamento"
                type="number"
                min={1}
                max={31}
                required
                value={diaFechamentoFolha}
                onChange={(e) => setDiaFechamentoFolha(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-base font-extrabold text-slate-100 tabular-nums focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          {diariaChanged && (
            <label className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-3 text-xs text-emerald-100">
              <input
                type="checkbox"
                checked={aplicarCiclo}
                onChange={(e) => setAplicarCiclo(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-500"
              />
              <span>
                Aplicar a nova diária de{' '}
                <strong>{formatBRL(Number(valorDiaria) || 0)}</strong> também nos
                dias já trabalhados do ciclo atual ({formatDayMonthBR(previewCycle.inicio)}{' '}
                a {formatDayMonthBR(previewCycle.fim)}).
              </span>
            </label>
          )}

          {/* Presenteísmo Toggle + Valores */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-extrabold text-slate-100">
                  Bônus de Presenteísmo
                </p>
                <p className="text-[11px] text-slate-400">
                  Se faltar 1 dia ativo, zera o bônus de toda a semana.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={presenteismoAtivo}
                onClick={() => setPresenteismoAtivo((v) => !v)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                  presenteismoAtivo ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white transition ${
                    presenteismoAtivo ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {presenteismoAtivo && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label
                    htmlFor="cfg-presenteismo"
                    className="mb-1 block text-xs font-bold text-slate-300"
                  >
                    Valor / Dia (R$)
                  </label>
                  <input
                    id="cfg-presenteismo"
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={valorPresenteismo}
                    onChange={(e) => setValorPresenteismo(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-extrabold text-slate-100 tabular-nums focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-meta"
                    className="mb-1 block text-xs font-bold text-slate-300"
                  >
                    Meta Dias / Semana
                  </label>
                  <input
                    id="cfg-meta"
                    type="number"
                    min={1}
                    max={7}
                    required
                    value={metaDiasSemana}
                    onChange={(e) => setMetaDiasSemana(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-extrabold text-slate-100 tabular-nums focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <p className="font-bold">
              Ciclo vigente com fechamento dia {closingDayNum}:
            </p>
            <p className="mt-0.5 text-amber-300/90 tabular-nums">
              {formatDayMonthBR(previewCycle.inicio)} até{' '}
              {formatDayMonthBR(previewCycle.fim)} (etiqueta no dia{' '}
              {formatDayMonthBR(previewCycle.dataFechamento)})
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-base font-black text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-[0.98] disabled:opacity-50"
          >
            <Save className="h-5 w-5" />
            {saving ? 'Salvando...' : 'Salvar Regras e Horário'}
          </button>
        </section>
      </form>

      {/* 3. Botões de Valor de Caminhão Personalizáveis */}
      <section
        ref={buttonsSectionRef}
        className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-sky-400" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Botões de Caminhão
            </h2>
          </div>

          <button
            type="button"
            onClick={handleRestoreDefaultButtons}
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-300 active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
            Padrões
          </button>
        </div>

        <p className="text-xs text-slate-400">
          Adicione, edite ou remova os botões de comissão conforme as condições da
          sua operação.
        </p>

        <ul className="space-y-2">
          {botoes.map((b) => {
            const styles = getButtonColorStyle(b.cor, b.valor);
            const rangeText =
              b.caixasMin !== null || b.caixasMax !== null
                ? `${b.caixasMin ?? 0} a ${b.caixasMax ?? '∞'} cx`
                : 'Manual';
            return (
              <li
                key={b.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`rounded-xl border px-2.5 py-1.5 text-sm font-black tabular-nums ${styles.badge}`}
                  >
                    {formatBRL(b.valor)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-slate-100">
                      {b.label}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      {b.descricao ? `${b.descricao} • ` : ''}
                      {rangeText}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    aria-label="Editar botão"
                    onClick={() => startEditBtn(b)}
                    className="rounded-xl bg-slate-800 p-2 text-slate-200 active:scale-95"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remover botão"
                    disabled={saving || botoes.length <= 1}
                    onClick={() => handleDeleteButton(b.id)}
                    className="rounded-xl bg-slate-800 p-2 text-rose-400 active:scale-95 disabled:opacity-35"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {showAddForm ? (
          <div className="rounded-2xl border border-sky-500/35 bg-slate-900/90 p-3.5 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
              {editingBtnId ? 'Editar Botão' : 'Novo Botão de Caminhão'}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">
                  Valor (R$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={btnValor}
                  onChange={(e) => setBtnValor(e.target.value)}
                  placeholder="Ex.: 15"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-extrabold text-slate-100 tabular-nums focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">
                  Nome / Condição
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={btnLabel}
                  onChange={(e) => setBtnLabel(e.target.value)}
                  placeholder="Ex.: Carreta"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-slate-100 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-300">
                Subtítulo / Regra (opcional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={btnDesc}
                onChange={(e) => setBtnDesc(e.target.value)}
                placeholder="Ex.: ≥ 1.200 caixas ou Frigorífica"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-100 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-400">
                  Caixas mín. (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={btnMin}
                  onChange={(e) => setBtnMin(e.target.value)}
                  placeholder="Ex.: 1200"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-100 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-400">
                  Caixas máx. (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={btnMax}
                  onChange={(e) => setBtnMax(e.target.value)}
                  placeholder="Sem limite"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-100 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold text-slate-400">
                Cor do Botão
              </label>
              <div className="flex flex-wrap gap-2">
                {COLOR_OPTIONS.map((c) => {
                  const s = BUTTON_COLOR_STYLES[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBtnCor(c)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                        btnCor === c
                          ? 'border-white bg-slate-800 text-white'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${s.swatch}`} />
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={resetBtnEditor}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 text-xs font-bold text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveCustomButton}
                className="flex-1 min-h-[44px] rounded-xl bg-emerald-500 text-xs font-black text-slate-950"
              >
                {editingBtnId ? 'Atualizar Botão' : 'Adicionar Botão'}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              resetBtnEditor();
              setShowAddForm(true);
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-sky-400/50 bg-sky-500/10 text-sm font-extrabold text-sky-300 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Adicionar Botão de Caminhão
          </button>
        )}
      </section>

      {/* 4. Status do MongoDB Atlas */}
      <section className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-emerald-400" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Banco de Dados (MongoDB)
            </h2>
          </div>

          <button
            type="button"
            disabled={checkingHealth}
            onClick={checkHealth}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-200 active:scale-95"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`}
            />
            Testar
          </button>
        </div>

        <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-400">Estado da conexão</span>
            <span
              className={`font-extrabold ${
                health?.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {health?.ok ? 'Conectado' : health?.dbState ?? 'Verificando...'}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="font-semibold text-slate-400">Database</span>
            <span className="font-mono text-slate-200">
              {health?.dbName ?? 'controle_diarista'}
            </span>
          </div>
          {health?.lastError && (
            <p className="mt-2 rounded-lg bg-rose-950/60 p-2 text-rose-300">
              {health.lastError}
            </p>
          )}
        </div>
      </section>

      {/* 5. Instalação PWA */}
      <section className="rounded-3xl border border-slate-800 bg-[#111827] p-4 shadow-lg">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-sky-400" />
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
            Instalar no Celular (PWA)
          </h2>
        </div>

        {isStandalone ? (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-950/30 p-3 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            App já está rodando instalado na tela inicial!
          </div>
        ) : canInstall ? (
          <button
            type="button"
            onClick={async () => {
              const res = await promptInstall();
              if (res === 'accepted') {
                onNotify('success', 'App adicionado à tela inicial!');
              }
            }}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-sky-400/50 bg-sky-500/20 text-sm font-extrabold text-sky-200 active:scale-95"
          >
            <Download className="h-4 w-4" />
            Adicionar à Tela Inicial
          </button>
        ) : (
          <p className="mt-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-3 text-xs leading-relaxed text-slate-300">
            No <strong>Android (Chrome)</strong>, abra o menu <strong>⋮</strong> e
            toque em <strong>Adicionar à tela inicial</strong>. No{' '}
            <strong>iPhone (Safari)</strong>, toque em{' '}
            <strong>Compartilhar</strong> &rarr;{' '}
            <strong>Adicionar à Tela de Início</strong>.
          </p>
        )}
      </section>
    </div>
  );
}
