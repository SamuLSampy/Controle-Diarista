import {
  CalendarCheck,
  Loader2,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import type { AuthMeResponse, TurnoInfoDTO } from '../../shared/types';
import type { SyncState } from '../lib/api';
import { formatDateShortLabel } from '../lib/format';

interface TopBarProps {
  operationalDate: string;
  turnoInfo?: TurnoInfoDTO;
  ehFechamentoFolha: boolean;
  syncState: SyncState;
  dbConnected: boolean | null;
  auth: AuthMeResponse | null;
  onOpenAccount: () => void;
}

export function TopBar({
  operationalDate,
  turnoInfo,
  ehFechamentoFolha,
  syncState,
  dbConnected,
  auth,
  onOpenAccount,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1F1F1F] bg-black/90 backdrop-blur-md pt-safe">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          {/* Minimalist Vercel-inspired geometric mark */}
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#262626] bg-[#0A0A0A] text-white sm:h-9 sm:w-9">
            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
              <polygon points="12,4 21,19 3,19" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-[14px] font-bold tracking-tight text-white sm:text-[15px]">
                Diárias Log
              </h1>
              {ehFechamentoFolha && (
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                  <CalendarCheck className="h-3 w-3 shrink-0" />
                  Folha
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-[#888888] sm:text-xs">
              <span className="whitespace-nowrap">
                {formatDateShortLabel(operationalDate)}
              </span>
              {turnoInfo && (
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#222222] bg-[#0A0A0A] px-1.5 py-0.5 text-[10px] font-medium leading-none text-[#A1A1A1] tabular-nums">
                  {turnoInfo.isOvernight ? (
                    <Moon className="h-2.5 w-2.5 shrink-0 text-[#A1A1A1]" />
                  ) : (
                    <Sun className="h-2.5 w-2.5 shrink-0 text-[#A1A1A1]" />
                  )}
                  {turnoInfo.horarioInicio}–{turnoInfo.horarioFim}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {syncState === 'saving' ? (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#262626] bg-[#0A0A0A] px-2 py-1 text-[10px] font-medium text-[#EDEDED] sm:gap-1.5 sm:px-2.5 sm:text-[11px]">
              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-sky-400" />
              Salvando
            </span>
          ) : syncState === 'error' || dbConnected === false ? (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rose-500/40 bg-[#0A0A0A] px-2 py-1 text-[10px] font-medium text-rose-400 sm:gap-1.5 sm:px-2.5 sm:text-[11px]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
              Erro DB
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#222222] bg-[#0A0A0A] px-2 py-1 text-[10px] font-medium text-[#A1A1A1] sm:gap-1.5 sm:px-2.5 sm:text-[11px]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              {syncState === 'saved' ? 'Salvo' : 'Online'}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenAccount}
            aria-label="Conta Google"
            className="vercel-pro-pill flex h-8 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-2 text-xs font-medium text-[#EDEDED] transition hover:bg-[#141414] active:scale-95 sm:px-2.5"
          >
            {auth?.authenticated && auth.user?.foto ? (
              <img
                src={auth.user.foto}
                alt={auth.user.nome}
                className="h-5 w-5 shrink-0 rounded-full object-cover"
              />
            ) : (
              <User className="h-3.5 w-3.5 shrink-0 text-[#EDEDED]" />
            )}
            <span className="max-w-[58px] truncate sm:max-w-[72px]">
              {auth?.authenticated && auth.user
                ? auth.user.nome.split(' ')[0]
                : 'Entrar'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
