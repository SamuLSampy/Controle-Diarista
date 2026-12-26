import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { AuthMeResponse } from '../../shared/types';
import { api } from '../lib/api';
import { GoogleLoginButton } from './GoogleLoginButton';

interface AccountModalProps {
  auth: AuthMeResponse | null;
  onClose: () => void;
  onAuthLoaded?: (nextAuth: AuthMeResponse) => void;
  onAuthChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AccountModal({
  auth,
  onClose,
  onAuthLoaded,
  onAuthChanged,
  onNotify,
}: AccountModalProps) {
  const [busy, setBusy] = useState(false);
  const [importLocal, setImportLocal] = useState(true);
  const [localAuth, setLocalAuth] = useState<AuthMeResponse | null>(auth);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(auth === null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteChecked, setDeleteChecked] = useState(false);
  const [deleteCountdown, setDeleteCountdown] = useState(3);

  useEffect(() => {
    if (!deleteOpen || !deleteChecked) {
      setDeleteCountdown(3);
      return;
    }
    setDeleteCountdown(3);
    const interval = window.setInterval(() => {
      setDeleteCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [deleteOpen, deleteChecked]);

  const handleCloseDelete = () => {
    if (busy) return;
    setDeleteOpen(false);
    setDeleteChecked(false);
    setDeleteCountdown(3);
  };

  const handleConfirmDeleteAll = async () => {
    if (!deleteChecked || deleteCountdown > 0 || busy) return;
    setBusy(true);
    try {
      await api.deleteAllUserData();
      setDeleteOpen(false);
      setDeleteChecked(false);
      setDeleteCountdown(3);
      onAuthChanged();
      onNotify('success', 'Todos os seus dados foram deletados permanentemente.');
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Não foi possível deletar seus dados.'
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (auth !== null) {
      setLocalAuth(auth);
      setLoadingAuth(false);
      setLoadError(null);
    }
  }, [auth]);

  const fetchAuthStatus = useCallback(async () => {
    setLoadingAuth(true);
    setLoadError(null);
    try {
      const fresh = await api.getAuthMe();
      setLocalAuth(fresh);
      onAuthLoaded?.(fresh);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Não foi possível verificar as opções de login.'
      );
    } finally {
      setLoadingAuth(false);
    }
  }, [onAuthLoaded]);

  useEffect(() => {
    if (auth === null) {
      void fetchAuthStatus();
    }
  }, [auth, fetchAuthStatus]);

  const handleGoogleCredential = async (credential: string) => {
    setBusy(true);
    try {
      const res = await api.loginWithGoogle(credential, importLocal);
      onAuthChanged();
      onNotify('success', `Bem-vindo, ${res.user.nome}!`);
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao entrar com Google.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await api.logout();
      onAuthChanged();
      onNotify('info', 'Você saiu da conta Google.');
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Erro ao sair da conta.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Conta e Login Google"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#262626] bg-[#0A0A0A] p-5 pb-safe shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-bold tracking-tight text-white">
              Conta & Sincronização
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg border border-[#262626] bg-black p-2 text-[#A1A1A1] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loadingAuth && !localAuth ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[#262626] bg-black px-4 py-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
            <p className="text-sm font-medium text-[#EDEDED]">
              Carregando opções de login...
            </p>
          </div>
        ) : loadError && !localAuth ? (
          <div className="space-y-3 rounded-xl border border-rose-500/40 bg-black p-4 text-center">
            <p className="text-xs font-medium text-rose-300">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchAuthStatus()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-[#EDEDED] active:scale-95"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tentar novamente
            </button>
          </div>
        ) : localAuth?.authenticated && localAuth.user ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3.5 rounded-xl border border-[#262626] bg-black p-4">
              {localAuth.user.foto ? (
                <img
                  src={localAuth.user.foto}
                  alt={localAuth.user.nome}
                  className="h-11 w-11 rounded-full border border-[#333333] object-cover"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#262626] bg-[#111111] text-white">
                  <User className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">
                  {localAuth.user.nome}
                </p>
                <p className="truncate text-xs text-[#888888]">
                  {localAuth.user.email}
                </p>
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" />
                  Conta Google conectada
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleLogout}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-black text-sm font-semibold text-rose-400 hover:bg-rose-500/10 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
              Sair da Conta Google
            </button>
          </div>
        ) : localAuth?.googleEnabled && localAuth.googleClientId ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-[#A1A1A1]">
              Entre com sua conta <strong className="text-white">Google</strong> para
              manter seus turnos, diárias e comissões vinculados ao seu perfil em
              qualquer aparelho.
            </p>

            {localAuth.hasLocalData && (
              <label className="flex items-start gap-2.5 rounded-xl border border-[#262626] bg-black p-3 text-xs text-[#EDEDED]">
                <input
                  type="checkbox"
                  checked={importLocal}
                  onChange={(e) => setImportLocal(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-white"
                />
                <span>
                  <strong>Migrar registros existentes</strong> — importar os
                  lançamentos já salvos neste dispositivo para sua conta Google.
                </span>
              </label>
            )}

            <div className="rounded-xl border border-[#262626] bg-black p-4">
              <GoogleLoginButton
                clientId={localAuth.googleClientId}
                onCredential={handleGoogleCredential}
                disabled={busy}
              />
            </div>

            {(window.location.hostname === 'localhost' ||
              window.location.hostname === '127.0.0.1') && (
              <p className="text-[11px] leading-relaxed text-[#777777]">
                Testando no localhost? Confirme que{' '}
                <code className="text-[#EDEDED]">http://localhost:3001</code> está
                adicionado em <em>Origens JavaScript autorizadas</em> no Google Cloud
                Console (produção Vercel já autorizada).
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#262626] bg-black p-3.5 text-xs text-[#EDEDED]">
              <p className="flex items-center gap-1.5 font-semibold text-amber-400">
                <KeyRound className="h-4 w-4" />
                Modo Local Ativo (Google OAuth aguardando Client ID)
              </p>
              <p className="mt-1 leading-relaxed text-[#A1A1A1]">
                Seus dados já estão sendo salvos no <strong className="text-white">MongoDB Atlas</strong>.
                Para habilitar o botão <strong className="text-white">Continuar com Google</strong>:
              </p>
            </div>

            <ol className="space-y-2 rounded-xl border border-[#1F1F1F] bg-black p-3.5 text-xs text-[#A1A1A1]">
              <li>
                <strong className="text-white">1.</strong> No{' '}
                <span className="text-sky-400">Google Cloud Console</span>, crie
                um <strong className="text-white">ID do cliente OAuth 2.0 (Aplicativo da Web)</strong>.
              </li>
              <li>
                <strong className="text-white">2.</strong> Em <em>Origens JavaScript autorizadas</em>,
                adicione{' '}
                <code className="rounded border border-[#262626] bg-[#111111] px-1.5 py-0.5 text-white">
                  {window.location.origin}
                </code>
                .
              </li>
              <li>
                <strong className="text-white">3.</strong> Cole o Client ID em{' '}
                <code className="rounded border border-[#262626] bg-[#111111] px-1.5 py-0.5 text-white">
                  GOOGLE_CLIENT_ID
                </code>{' '}
                no arquivo <code className="text-white">.env</code> e reinicie o servidor.
              </li>
            </ol>

            <div className="flex items-center gap-2 rounded-lg border border-[#1F1F1F] bg-black px-3 py-2 text-[11px] text-[#888888]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              Quando você ativar o login Google, seus registros locais serão
              migrados automaticamente.
            </div>
          </div>
        )}

        {/* Zona de Perigo — Deletar Todos os Dados (LGPD Art. 18, VI) */}
        <div className="border-t border-[#1F1F1F] pt-4">
          {!deleteOpen ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDeleteChecked(false);
                setDeleteCountdown(3);
                setDeleteOpen(true);
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-bold text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50 active:scale-[0.98]"
            >
              <Trash2 className="h-4 w-4" />
              Deletar Todos os Dados
            </button>
          ) : (
            <div className="space-y-3 rounded-xl border border-rose-500/50 bg-[#140508] p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div className="min-w-0 text-xs leading-relaxed text-rose-200">
                  <p className="font-bold text-rose-300">
                    Ação irreversível!
                  </p>
                  <p className="mt-0.5 text-[11px] text-rose-200/85">
                    Isso apagará permanentemente todos os seus expedientes,
                    caminhões, configurações
                    {localAuth?.authenticated
                      ? ' e o cadastro da sua conta Google'
                      : ''}{' '}
                    neste app.
                  </p>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-rose-500/30 bg-black/60 p-2.5 text-[11px] text-[#EDEDED]">
                <input
                  type="checkbox"
                  checked={deleteChecked}
                  disabled={busy}
                  onChange={(e) => setDeleteChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-rose-500"
                />
                <span>
                  Entendo que esta ação é permanente e quero deletar todos os
                  meus dados.
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCloseDelete}
                  className="min-h-[42px] rounded-lg border border-[#333333] bg-black px-3 text-xs font-semibold text-[#EDEDED] hover:bg-[#141414] disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!deleteChecked || deleteCountdown > 0 || busy}
                  onClick={() => void handleConfirmDeleteAll()}
                  className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-45 active:scale-[0.98]"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {!deleteChecked
                      ? 'Confirmar exclusão'
                      : deleteCountdown > 0
                        ? `Aguarde ${deleteCountdown}s...`
                        : 'Confirmar e Deletar'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
