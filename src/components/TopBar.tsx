import {
  CalendarCheck,
  CheckCircle2,
  CloudOff,
  Loader2,
  Moon,
  Sun,
  Truck,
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
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090D16]/95 backdrop-blur-md pt-safe">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
            <Truck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-base font-extrabold tracking-tight text-slate-50">
                Diárias Log
              </h1>
              {ehFechamentoFolha && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                  <CalendarCheck className="h-3 w-3" />
                  Folha
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <span>{formatDateShortLabel(operationalDate)}</span>
              {turnoInfo && (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 tabular-nums">
                  {turnoInfo.isOvernight ? (
                    <Moon className="h-2.5 w-2.5 text-indigo-300" />
                  ) : (
                    <Sun className="h-2.5 w-2.5 text-amber-300" />
                  )}
                  {turnoInfo.horarioInicio}–{turnoInfo.horarioFim}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {syncState === 'saving' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-500/30 px-2 py-1 text-[11px] font-semibold text-sky-300">
              <Loader2 className="h-3 w-3 animate-spin" />
              Salvando
            </span>
          ) : syncState === 'error' || dbConnected === false ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/40 px-2 py-1 text-[11px] font-semibold text-rose-300">
              <CloudOff className="h-3 w-3" />
              Erro DB
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-1 text-[11px] font-semibold text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              {syncState === 'saved' ? 'Salvo' : 'Online'}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenAccount}
            aria-label="Conta Google"
            className="flex h-9 items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/90 px-2 text-xs font-bold text-slate-200 transition active:scale-95 hover:border-slate-600"
          >
            {auth?.authenticated && auth.user?.foto ? (
              <img
                src={auth.user.foto}
                alt={auth.user.nome}
                className="h-6 w-6 rounded-full object-cover"
              />
            ) : (
              <User className="h-4 w-4 text-sky-300" />
            )}
            <span className="hidden xs:inline max-w-[68px] truncate">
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
