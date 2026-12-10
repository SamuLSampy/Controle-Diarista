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
  SHORT_WEEKDAY_LABELS,
  analisarTurno,
  getActivePayrollCycleBounds,
  getOperationalShiftInfo,
  getWeekdayLabelISO,
} from '../../shared/dates';
import { DEFAULT_BOTOES_COMISSAO } from '../../shared/finance';
import type {
  AuthMeResponse,
  BotaoComissaoDTO,
  ConfiguracaoDTO,
  CorBotao,
  HealthResponse,
  TipoFechamentoFolha,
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
  const [nomeTurno, setNomeTurno] = useState('');
  const [valorDiaria, setValorDiaria] = useState('120');
  const [aplicarCiclo, setAplicarCiclo] = useState(false);
  const [presenteismoAtivo, setPresenteismoAtivo] = useState(true);
  const [valorPresenteismo, setValorPresenteismo] = useState('10');
  const [metaDiasSemana, setMetaDiasSemana] = useState('6');
  const [diasFolgaSemana, setDiasFolgaSemana] = useState<number[]>([7]);
  const [tipoFechamento, setTipoFechamento] = useState<TipoFechamentoFolha>('mensal');
  const [diaFechamentoFolha, setDiaFechamentoFolha] = useState('20');
  const [diaSemanaFechamento, setDiaSemanaFechamento] = useState(6);
  const [horarioInicio, setHorarioInicio] = useState('22:00');
  const [horarioFim, setHorarioFim] = useState('06:00');
  const [botoes, setBotoes] = useState<BotaoComissaoDTO[]>(DEFAULT_BOTOES_COMISSAO);

  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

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
      setNomeTurno(config.nomeTurno || '');
      setValorDiaria(String(config.valorDiaria));
      setPresenteismoAtivo(config.presenteismoAtivo);
      setValorPresenteismo(String(config.valorPresenteismo));
      setMetaDiasSemana(String(config.metaDiasSemana));
      setDiasFolgaSemana(config.diasFolgaSemana ?? [7]);
      setTipoFechamento(config.tipoFechamentoFolha || 'mensal');
      setDiaFechamentoFolha(String(config.diaFechamentoFolha));
      setDiaSemanaFechamento(config.diaSemanaFechamento || 6);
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
        nomeTurno: nomeTurno.trim(),
        valorDiaria: Number(valorDiaria),
        presenteismoAtivo,
        valorPresenteismo: Number(valorPresenteismo),
        metaDiasSemana: Math.trunc(Number(metaDiasSemana)),
        diasFolgaSemana,
        tipoFechamentoFolha: tipoFechamento,
        diaFechamentoFolha: Math.trunc(Number(diaFechamentoFolha)),
        diaSemanaFechamento,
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
  const previewCycle = getActivePayrollCycleBounds(shiftPreview.operationalDate, {
    tipoFechamentoFolha: tipoFechamento,
    diaFechamentoFolha: closingDayNum,
    diaSemanaFechamento,
    horarioInicioExpediente: horarioInicio,
    horarioFimExpediente: horarioFim,
  });
  const analiseTurno = analisarTurno(horarioInicio, horarioFim);
  const overnight = analiseTurno.isOvernight;
  const startDayPreview = overnight
    ? diaSemanaFechamento
    : (diaSemanaFechamento % 7) + 1;
  const lastShiftDayPreview = overnight
    ? ((diaSemanaFechamento - 2 + 7) % 7) + 1
    : diaSemanaFechamento;
  const diariaChanged =
    config !== null && Number(valorDiaria) !== Number(config.valorDiaria);

  const toggleFolga = (iso: number) => {
    setDiasFolgaSemana((prev) => {
      const next = prev.includes(iso)
        ? prev.filter((d) => d !== iso)
        : [...prev, iso].sort((a, b) => a - b);
      setMetaDiasSemana(String(Math.max(1, 7 - next.length)));
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* 1. Conta Google */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {auth?.authenticated && auth.user?.foto ? (
              <img
                src={auth.user.foto}
                alt={auth.user.nome}
                className="h-10 w-10 rounded-full border border-[#333333] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#262626] bg-black text-white">
                <User className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {auth?.authenticated && auth.user
                  ? auth.user.nome
                  : 'Conta Google & Backup'}
              </p>
              <p className="truncate text-xs text-[#777777]">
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
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] active:scale-95"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {auth?.authenticated ? 'Gerenciar' : 'Entrar'}
          </button>
        </div>
      </section>

      {/* 2. Formulário Principal */}
      <form onSubmit={handleSaveMainForm} className="space-y-4">
        {/* Horário de Expediente */}
        <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#888888]" />
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                Horário do Expediente (Turno)
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md border border-[#262626] bg-black px-2 py-0.5 text-[10px] font-semibold text-[#EDEDED]">
              {overnight ? (
                <>
                  <Moon className="h-3 w-3 text-violet-400" />
                  Consome 2 dias ({analiseTurno.duracaoFormatada})
                </>
              ) : (
                <>
                  <Sun className="h-3 w-3 text-amber-400" />
                  1 dia ({analiseTurno.duracaoFormatada || '—'})
                </>
              )}
            </span>
          </div>

          <div>
            <label
              htmlFor="cfg-nome-turno"
              className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
            >
              Nome do Turno
            </label>
            <input
              id="cfg-nome-turno"
              type="text"
              maxLength={50}
              value={nomeTurno}
              onChange={(e) => setNomeTurno(e.target.value)}
              placeholder="Ex.: Turno Noturno, 3º Turno..."
              className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-semibold text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cfg-inicio"
                className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
              >
                Entrada (Início)
              </label>
              <input
                id="cfg-inicio"
                type="time"
                required
                value={horarioInicio}
                onChange={(e) => setHorarioInicio(e.target.value)}
                className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-base font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-fim"
                className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
              >
                Saída (Fim)
              </label>
              <input
                id="cfg-fim"
                type="time"
                required
                value={horarioFim}
                onChange={(e) => setHorarioFim(e.target.value)}
                className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-base font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-black p-3 text-xs text-[#A1A1A1]">
            <p className="font-semibold text-[#EDEDED]">
              {overnight
                ? `Turno ${horarioInicio} → ${horarioFim} protegido contra virada da meia-noite`
                : `Turno diurno ${horarioInicio} → ${horarioFim}`}
            </p>
            <p className="mt-0.5 text-[#777777]">
              Agora ({getLocalTimeHHmm()}), os lançamentos entram no expediente de{' '}
              <strong className="text-white">
                {formatDateShortLabel(shiftPreview.operationalDate)}
              </strong>
              {overnight ? ` (vira o dia às ${shiftPreview.rolloverHHmm})` : ''}.
            </p>
          </div>
        </section>

        {/* Salário Diário, Presenteísmo e Fechamento */}
        <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Salário, Presenteísmo e Folha
            </h2>

            <div className="inline-flex rounded-lg border border-[#262626] bg-black p-0.5">
              <button
                type="button"
                onClick={() => setTipoFechamento('mensal')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  tipoFechamento === 'mensal'
                    ? 'bg-white text-black'
                    : 'text-[#888888] hover:text-white'
                }`}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => setTipoFechamento('semanal')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  tipoFechamento === 'semanal'
                    ? 'bg-white text-black'
                    : 'text-[#888888] hover:text-white'
                }`}
              >
                Semanal
              </button>
            </div>
          </div>

          <div className={tipoFechamento === 'mensal' ? 'grid grid-cols-2 gap-3' : ''}>
            <div>
              <label
                htmlFor="cfg-diaria"
                className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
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
                className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-base font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
              />
            </div>

            {tipoFechamento === 'mensal' && (
              <div>
                <label
                  htmlFor="cfg-fechamento"
                  className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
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
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-base font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>
            )}
          </div>

          {tipoFechamento === 'semanal' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#A1A1A1]">
                Dia da Semana do Fechamento
              </label>
              <div className="grid grid-cols-7 gap-1.5">
                {SHORT_WEEKDAY_LABELS.map((lbl, idx) => {
                  const iso = idx + 1;
                  const active = diaSemanaFechamento === iso;
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setDiaSemanaFechamento(iso)}
                      className={`rounded-lg border py-2 text-xs font-semibold transition ${
                        active
                          ? 'border-white bg-white text-black'
                          : 'border-[#262626] bg-black text-[#888888] hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {diariaChanged && (
            <label className="flex items-start gap-2.5 rounded-lg border border-[#2A2A2A] bg-black p-3 text-xs text-[#EDEDED]">
              <input
                type="checkbox"
                checked={aplicarCiclo}
                onChange={(e) => setAplicarCiclo(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-white"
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
          <div className="rounded-lg border border-[#1F1F1F] bg-black p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-white">
                  Bônus de Presenteísmo
                </p>
                <p className="text-[11px] text-[#777777]">
                  Se faltar 1 dia ativo, zera o bônus de toda a semana.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={presenteismoAtivo}
                onClick={() => setPresenteismoAtivo((v) => !v)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition ${
                  presenteismoAtivo
                    ? 'border-white bg-white'
                    : 'border-[#333333] bg-[#141414]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition ${
                    presenteismoAtivo
                      ? 'translate-x-6 bg-black'
                      : 'translate-x-1 bg-[#666666]'
                  }`}
                />
              </button>
            </div>

            {presenteismoAtivo && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label
                    htmlFor="cfg-presenteismo"
                    className="mb-1 block text-xs font-medium text-[#A1A1A1]"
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
                    className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-sm font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-meta"
                    className="mb-1 block text-xs font-medium text-[#A1A1A1]"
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
                    className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-sm font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Dias de Folga Semanal */}
          <div className="rounded-lg border border-[#1F1F1F] bg-black p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white">
                  Dia(s) de Folga Semanal
                </p>
                <p className="text-[11px] text-[#777777]">
                  Dias fixos de descanso não exigem presença na semana.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-violet-300">
                {diasFolgaSemana.length === 0
                  ? 'Sem folga'
                  : diasFolgaSemana.map((d) => getWeekdayLabelISO(d, true)).join(', ')}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {SHORT_WEEKDAY_LABELS.map((lbl, idx) => {
                const iso = idx + 1;
                const active = diasFolgaSemana.includes(iso);
                return (
                  <button
                    key={`cfg-folga-${lbl}`}
                    type="button"
                    onClick={() => toggleFolga(iso)}
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-violet-400/70 bg-[#120D1C] text-violet-200'
                        : 'border-[#262626] bg-[#0A0A0A] text-[#777777] hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-[#1F1F1F] bg-black p-3 text-xs space-y-1">
            <p className="font-semibold text-amber-400">
              {tipoFechamento === 'semanal'
                ? `Semana operacional: ${getWeekdayLabelISO(
                    startDayPreview,
                    true
                  )} a ${getWeekdayLabelISO(lastShiftDayPreview, true)}${
                    overnight
                      ? ` • Fecha na ${getWeekdayLabelISO(diaSemanaFechamento, true)}`
                      : ''
                  }`
                : `Ciclo mensal (fecha dia ${closingDayNum}):`}
            </p>
            <p className="text-[#888888] tabular-nums">
              {formatDayMonthBR(previewCycle.inicio)} até{' '}
              {formatDayMonthBR(previewCycle.fim)} (fechamento em{' '}
              {formatDayMonthBR(previewCycle.dataFechamento)})
            </p>
            {overnight && tipoFechamento === 'semanal' && (
              <p className="text-[11px] text-[#777777]">
                Último turno do ciclo: {getWeekdayLabelISO(lastShiftDayPreview, true)} (
                {horarioInicio}) → {getWeekdayLabelISO(diaSemanaFechamento, true)} (
                {horarioFim}).
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black hover:bg-[#E5E5E5] active:scale-[0.98] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Salvando...' : 'Salvar Regras e Horário'}
          </button>
        </section>
      </form>

      {/* 3. Botões de Valor de Caminhão Personalizáveis */}
      <section
        ref={buttonsSectionRef}
        className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[#888888]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Botões de Caminhão
            </h2>
          </div>

          <button
            type="button"
            onClick={handleRestoreDefaultButtons}
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-md border border-[#262626] bg-black px-2.5 py-1 text-[11px] font-medium text-[#A1A1A1] hover:text-white active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
            Padrões
          </button>
        </div>

        <p className="text-xs text-[#777777]">
          Adicione, edite ou remova os botões de comissão conforme as condições da
          sua operação.
        </p>

        <ul className="divide-y divide-[#1A1A1A] overflow-hidden rounded-lg border border-[#1F1F1F] bg-black">
          {botoes.map((b) => {
            const styles = getButtonColorStyle(b.cor, b.valor);
            const rangeText =
              b.caixasMin !== null || b.caixasMax !== null
                ? `${b.caixasMin ?? 0} a ${b.caixasMax ?? '∞'} cx`
                : 'Manual';
            return (
              <li
                key={b.id}
                className="flex items-center justify-between gap-2 p-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`rounded-md border px-2.5 py-1 text-sm font-bold tabular-nums ${styles.badge}`}
                  >
                    {formatBRL(b.valor)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {b.label}
                    </p>
                    <p className="truncate text-[11px] text-[#777777]">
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
                    className="rounded-md border border-[#262626] bg-[#0A0A0A] p-2 text-[#A1A1A1] hover:text-white active:scale-95"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remover botão"
                    disabled={saving || botoes.length <= 1}
                    onClick={() => handleDeleteButton(b.id)}
                    className="rounded-md border border-[#262626] bg-[#0A0A0A] p-2 text-[#888888] hover:text-rose-400 active:scale-95 disabled:opacity-35"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {showAddForm ? (
          <div className="rounded-lg border border-[#2A2A2A] bg-black p-3.5 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white">
              {editingBtnId ? 'Editar Botão' : 'Novo Botão de Caminhão'}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#A1A1A1]">
                  Valor (R$) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={btnValor}
                  onChange={(e) => setBtnValor(e.target.value)}
                  placeholder="Ex.: 15"
                  className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-sm font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#A1A1A1]">
                  Nome / Condição
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={btnLabel}
                  onChange={(e) => setBtnLabel(e.target.value)}
                  placeholder="Ex.: Carreta"
                  className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-sm font-semibold text-white focus:border-white/50 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#A1A1A1]">
                Subtítulo / Regra (opcional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={btnDesc}
                onChange={(e) => setBtnDesc(e.target.value)}
                placeholder="Ex.: ≥ 1.200 caixas ou Frigorífica"
                className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs font-medium text-white focus:border-white/50 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#777777]">
                  Caixas mín. (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={btnMin}
                  onChange={(e) => setBtnMin(e.target.value)}
                  placeholder="Ex.: 1200"
                  className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs font-semibold text-white focus:border-white/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#777777]">
                  Caixas máx. (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={btnMax}
                  onChange={(e) => setBtnMax(e.target.value)}
                  placeholder="Sem limite"
                  className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs font-semibold text-white focus:border-white/50 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-[#777777]">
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
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                        btnCor === c
                          ? 'border-white bg-[#141414] text-white'
                          : 'border-[#262626] bg-[#0A0A0A] text-[#777777]'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${s.swatch}`} />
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
                className="flex-1 min-h-[42px] rounded-lg border border-[#262626] bg-[#0A0A0A] text-xs font-semibold text-[#A1A1A1]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveCustomButton}
                className="flex-1 min-h-[42px] rounded-lg bg-white text-xs font-bold text-black"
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
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#2E2E2E] bg-black text-xs font-semibold text-[#EDEDED] hover:border-white/40 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Adicionar Botão de Caminhão
          </button>
        )}
      </section>

      {/* 4. Status do MongoDB Atlas */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#888888]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
              Banco de Dados (MongoDB)
            </h2>
          </div>

          <button
            type="button"
            disabled={checkingHealth}
            onClick={checkHealth}
            className="inline-flex items-center gap-1 rounded-md border border-[#262626] bg-black px-2.5 py-1 text-xs font-medium text-[#EDEDED] active:scale-95"
          >
            <RefreshCw
              className={`h-3 w-3 ${checkingHealth ? 'animate-spin' : ''}`}
            />
            Testar
          </button>
        </div>

        <div className="mt-3 divide-y divide-[#1A1A1A] overflow-hidden rounded-lg border border-[#1F1F1F] bg-black text-xs">
          <div className="flex items-center justify-between px-3 py-2.5">
            <span className="text-[#777777]">Estado da conexão</span>
            <span
              className={`font-semibold ${
                health?.ok ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {health?.ok ? 'Conectado' : health?.dbState ?? 'Verificando...'}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2.5">
            <span className="text-[#777777]">Database</span>
            <span className="font-mono text-[#EDEDED]">
              {health?.dbName ?? 'controle_diarista'}
            </span>
          </div>
          {health?.lastError && (
            <p className="bg-rose-950/30 p-2.5 text-rose-400">
              {health.lastError}
            </p>
          )}
        </div>
      </section>

      {/* 5. Instalação PWA */}
      <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-[#888888]" />
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
            Instalar no Celular (PWA)
          </h2>
        </div>

        {isStandalone ? (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#222222] bg-black p-3 text-xs font-semibold text-emerald-400">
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
            className="mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-white text-sm font-bold text-black active:scale-95"
          >
            <Download className="h-4 w-4" />
            Adicionar à Tela Inicial
          </button>
        ) : (
          <p className="mt-3 rounded-lg border border-[#1F1F1F] bg-black p-3 text-xs leading-relaxed text-[#888888]">
            No <strong className="text-white">Android (Chrome)</strong>, abra o menu{' '}
            <strong className="text-white">⋮</strong> e toque em{' '}
            <strong className="text-white">Adicionar à tela inicial</strong>. No{' '}
            <strong className="text-white">iPhone (Safari)</strong>, toque em{' '}
            <strong className="text-white">Compartilhar</strong> &rarr;{' '}
            <strong className="text-white">Adicionar à Tela de Início</strong>.
          </p>
        )}
      </section>
    </div>
  );
}
