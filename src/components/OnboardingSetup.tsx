import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import {
  SHORT_WEEKDAY_LABELS,
  analisarTurno,
  getActivePayrollCycleBounds,
  getWeekdayLabelISO,
} from '../../shared/dates';
import type {
  AuthMeResponse,
  ConfiguracaoDTO,
  TipoFechamentoFolha,
} from '../../shared/types';
import { api } from '../lib/api';
import { formatDayMonthBR, getLocalTodayStr } from '../lib/format';

interface OnboardingSetupProps {
  initialConfig: ConfiguracaoDTO;
  auth: AuthMeResponse | null;
  onOpenAccount: () => void;
  onCompleted: (updated: ConfiguracaoDTO) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const SHIFT_NAME_SUGGESTIONS = [
  'Turno Noturno',
  '1º Turno',
  '2º Turno',
  '3º Turno',
];

const SCHEDULE_PRESETS = [
  { label: '22:00 – 06:00', inicio: '22:00', fim: '06:00' },
  { label: '07:00 – 17:00', inicio: '07:00', fim: '17:00' },
  { label: '14:00 – 22:00', inicio: '14:00', fim: '22:00' },
];

export function OnboardingSetup({
  initialConfig,
  auth,
  onOpenAccount,
  onCompleted,
  onNotify,
}: OnboardingSetupProps) {
  const [nomeTurno, setNomeTurno] = useState(initialConfig.nomeTurno || '');
  const [horarioInicio, setHorarioInicio] = useState('');
  const [horarioFim, setHorarioFim] = useState('');
  const [valorDiaria, setValorDiaria] = useState(String(initialConfig.valorDiaria));
  const [valorPresenteismo, setValorPresenteismo] = useState(
    String(initialConfig.valorPresenteismo)
  );
  const [tipoFechamento, setTipoFechamento] = useState<TipoFechamentoFolha>(
    initialConfig.tipoFechamentoFolha || 'mensal'
  );
  const [diaFechamentoFolha, setDiaFechamentoFolha] = useState(
    String(initialConfig.diaFechamentoFolha)
  );
  const [diaSemanaFechamento, setDiaSemanaFechamento] = useState(
    initialConfig.diaSemanaFechamento || 6
  );
  const [diasFolgaSemana, setDiasFolgaSemana] = useState<number[]>(
    initialConfig.diasFolgaSemana ?? [7]
  );
  const [saving, setSaving] = useState(false);

  const toggleFolga = (iso: number) => {
    setDiasFolgaSemana((prev) =>
      prev.includes(iso)
        ? prev.filter((d) => d !== iso)
        : [...prev, iso].sort((a, b) => a - b)
    );
  };

  const analise = analisarTurno(horarioInicio, horarioFim);
  const canSubmit = nomeTurno.trim().length > 0 && analise.valido && !saving;
  const previewCycle = getActivePayrollCycleBounds(getLocalTodayStr(), {
    tipoFechamentoFolha: tipoFechamento,
    diaFechamentoFolha: Math.max(1, Math.min(31, Math.trunc(Number(diaFechamentoFolha) || 20))),
    diaSemanaFechamento,
    horarioInicioExpediente: horarioInicio,
    horarioFimExpediente: horarioFim,
  });
  const overnight = analise.valido && analise.isOvernight;
  const startDayPreview = overnight
    ? diaSemanaFechamento
    : (diaSemanaFechamento % 7) + 1;
  const lastShiftDayPreview = overnight
    ? ((diaSemanaFechamento - 2 + 7) % 7) + 1
    : diaSemanaFechamento;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSaving(true);
    try {
      const updated = await api.updateConfiguracoes({
        nomeTurno: nomeTurno.trim(),
        horarioInicioExpediente: horarioInicio,
        horarioFimExpediente: horarioFim,
        valorDiaria: Number(valorDiaria) || 120,
        valorPresenteismo: Number(valorPresenteismo) || 10,
        tipoFechamentoFolha: tipoFechamento,
        diaFechamentoFolha: Math.max(
          1,
          Math.min(31, Math.trunc(Number(diaFechamentoFolha) || 20))
        ),
        diaSemanaFechamento,
        diasFolgaSemana,
        metaDiasSemana: Math.max(1, 7 - diasFolgaSemana.length),
        configuracaoInicialConcluida: true,
      });
      onNotify('success', 'Expediente configurado! Bom trabalho.');
      onCompleted(updated);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao salvar configuração inicial.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh bg-black text-[#EDEDED]">
      {/* Header minimalista */}
      <header className="border-b border-[#1F1F1F] bg-black/90 pt-safe">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262626] bg-[#0A0A0A] text-white">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
                <polygon points="12,4 21,19 3,19" />
              </svg>
            </div>
            <span className="text-sm font-bold tracking-tight text-white">
              Diárias Log
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenAccount}
            className="vercel-pro-pill flex h-8 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-2.5 text-xs font-medium text-[#EDEDED] hover:bg-[#141414] active:scale-95"
          >
            <User className="h-3.5 w-3.5" />
            <span>
              {auth?.authenticated && auth.user
                ? auth.user.nome.split(' ')[0]
                : 'Já tem conta? Entrar'}
            </span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-6 pb-12">
        <div className="mb-5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#262626] bg-[#0A0A0A] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#A1A1A1]">
            Configuração Obrigatória
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
            Configure seu Expediente
          </h1>
          <p className="mt-1 text-sm text-[#888888]">
            Informe seu turno e horário de trabalho. O app detecta automaticamente
            se o expediente cobre dois dias.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Bloco 1: Turno e Horário */}
          <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#888888]" />
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                1. Turno e Horário (Obrigatório)
              </h2>
            </div>

            <div>
              <label
                htmlFor="ob-nome-turno"
                className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
              >
                Nome do seu Turno *
              </label>
              <input
                id="ob-nome-turno"
                type="text"
                required
                maxLength={50}
                value={nomeTurno}
                onChange={(e) => setNomeTurno(e.target.value)}
                placeholder="Ex.: 3º Turno, Noturno, Manhã..."
                className="w-full rounded-lg border border-[#262626] bg-black px-3.5 py-3 text-sm font-semibold text-white placeholder:text-[#555555] focus:border-white/50 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SHIFT_NAME_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setNomeTurno(s)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                      nomeTurno.trim() === s
                        ? 'border-white bg-white text-black'
                        : 'border-[#242424] bg-black text-[#888888] hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ob-inicio"
                  className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
                >
                  Entrada (Início) *
                </label>
                <input
                  id="ob-inicio"
                  type="time"
                  required
                  value={horarioInicio}
                  onChange={(e) => setHorarioInicio(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-3 text-base font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ob-fim"
                  className="mb-1.5 block text-xs font-medium text-[#A1A1A1]"
                >
                  Saída (Fim) *
                </label>
                <input
                  id="ob-fim"
                  type="time"
                  required
                  value={horarioFim}
                  onChange={(e) => setHorarioFim(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-3 text-base font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#666666] mr-1">Atalhos:</span>
              {SCHEDULE_PRESETS.map((p) => {
                const active = horarioInicio === p.inicio && horarioFim === p.fim;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setHorarioInicio(p.inicio);
                      setHorarioFim(p.fim);
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium tabular-nums transition ${
                      active
                        ? 'border-white bg-white text-black'
                        : 'border-[#242424] bg-black text-[#888888] hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Banner de Detecção Automática de Múltiplos Dias */}
            {!horarioInicio || !horarioFim ? (
              <div className="rounded-lg border border-dashed border-[#242424] bg-black p-3 text-xs text-[#777777]">
                Digite os horários de entrada e saída para detectar automaticamente se o
                turno cobre 1 ou 2 dias.
              </div>
            ) : !analise.valido ? (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-[#140709] p-3 text-xs font-medium text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                {analise.erro}
              </div>
            ) : analise.isOvernight ? (
              <div className="rounded-lg border border-violet-500/40 bg-[#0D0914] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-violet-300">
                    <Moon className="h-4 w-4 text-violet-400" />
                    Turno consome 2 dias (vira a meia-noite)
                  </span>
                  <span className="rounded-md border border-violet-500/40 bg-black px-2 py-0.5 font-bold text-violet-200 tabular-nums">
                    {analise.duracaoFormatada}
                  </span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[#A1A1A1]">
                  Dia 1 (<strong className="text-white">{horarioInicio}</strong>) → Dia 2 (
                  <strong className="text-white">{horarioFim}</strong>). Caminhões lançados
                  após 00:00 continuam no mesmo expediente até às{' '}
                  <strong className="text-white">{analise.rolloverHHmm}</strong>.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-500/35 bg-[#06120B] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                    <Sun className="h-4 w-4 text-emerald-400" />
                    Turno de 1 dia (mesmo dia)
                  </span>
                  <span className="rounded-md border border-emerald-500/35 bg-black px-2 py-0.5 font-bold text-emerald-200 tabular-nums">
                    {analise.duracaoFormatada}
                  </span>
                </div>
                <p className="mt-1.5 text-[#A1A1A1]">
                  Início e fim no mesmo dia ({horarioInicio} → {horarioFim}).
                </p>
              </div>
            )}
          </section>

          {/* Bloco 2: Valores e Fechamento */}
          <section className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                2. Valores e Fechamento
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

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="ob-diaria"
                  className="mb-1 block text-[11px] font-medium text-[#A1A1A1]"
                >
                  Diária (R$)
                </label>
                <input
                  id="ob-diaria"
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={valorDiaria}
                  onChange={(e) => setValorDiaria(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ob-pres"
                  className="mb-1 block text-[11px] font-medium text-[#A1A1A1]"
                >
                  Presenteísmo (R$)
                </label>
                <input
                  id="ob-pres"
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={valorPresenteismo}
                  onChange={(e) => setValorPresenteismo(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>
            </div>

            {tipoFechamento === 'mensal' ? (
              <div>
                <label
                  htmlFor="ob-fech"
                  className="mb-1 block text-[11px] font-medium text-[#A1A1A1]"
                >
                  Dia do Fechamento Mensal (1 a 31)
                </label>
                <input
                  id="ob-fech"
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={diaFechamentoFolha}
                  onChange={(e) => setDiaFechamentoFolha(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-sm font-bold text-white tabular-nums focus:border-white/50 focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1A1]">
                  Dia da Semana do Fechamento
                </label>
                <div className="grid grid-cols-7 gap-1">
                  {SHORT_WEEKDAY_LABELS.map((lbl, idx) => {
                    const iso = idx + 1;
                    const active = diaSemanaFechamento === iso;
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setDiaSemanaFechamento(iso)}
                        className={`rounded-lg border py-2 text-[11px] font-semibold transition ${
                          active
                            ? 'border-white bg-white text-black'
                            : 'border-[#242424] bg-black text-[#888888] hover:text-white'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-[#1F1F1F] bg-black px-3 py-2 text-[11px] text-[#888888] tabular-nums space-y-1">
              <p>
                <span className="font-semibold text-amber-400">
                  {tipoFechamento === 'semanal'
                    ? `Semana operacional: ${getWeekdayLabelISO(
                        startDayPreview,
                        true
                      )} a ${getWeekdayLabelISO(lastShiftDayPreview, true)}${
                        overnight ? ` • Fecha na ${getWeekdayLabelISO(diaSemanaFechamento, true)}` : ''
                      }`
                    : `Fecha todo dia ${Math.max(1, Math.min(31, Math.trunc(Number(diaFechamentoFolha) || 20)))}`}
                  :
                </span>{' '}
                ciclo atual de <strong className="text-white">{formatDayMonthBR(previewCycle.inicio)}</strong> até{' '}
                <strong className="text-white">{formatDayMonthBR(previewCycle.fim)}</strong>
              </p>
              {overnight && tipoFechamento === 'semanal' && (
                <p className="text-[10px] text-[#777777]">
                  Último turno incluído: {getWeekdayLabelISO(lastShiftDayPreview, true)} ({horarioInicio}) →{' '}
                  {getWeekdayLabelISO(diaSemanaFechamento, true)} ({horarioFim}).
                </p>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-[11px] font-medium text-[#A1A1A1]">
                  Dia(s) da sua Folga Semanal
                </label>
                <span className="text-[10px] text-[#777777]">
                  Meta: {Math.max(0, 7 - diasFolgaSemana.length)} dias/sem
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {SHORT_WEEKDAY_LABELS.map((lbl, idx) => {
                  const iso = idx + 1;
                  const active = diasFolgaSemana.includes(iso);
                  return (
                    <button
                      key={`folga-${lbl}`}
                      type="button"
                      onClick={() => toggleFolga(iso)}
                      className={`rounded-lg border py-2 text-[11px] font-semibold transition ${
                        active
                          ? 'border-violet-400/70 bg-[#120D1C] text-violet-200'
                          : 'border-[#242424] bg-black text-[#777777] hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10px] text-[#666666]">
                {diasFolgaSemana.length === 0
                  ? 'Nenhuma folga fixa (7 dias ativos).'
                  : `Folga fixa: ${diasFolgaSemana
                      .map((d) => getWeekdayLabelISO(d, true))
                      .join(', ')} — não desconta presenteísmo.`}
              </p>
            </div>
          </section>

          <button
            type="submit"
            disabled={!canSubmit}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-black transition hover:bg-[#E5E5E5] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>
              {saving ? 'Salvando configuração...' : 'Concluir Configuração e Começar'}
            </span>
            {!saving && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>
      </main>
    </div>
  );
}
