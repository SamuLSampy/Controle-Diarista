import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { AuthMeResponse } from '../../shared/types';
import { api } from '../lib/api';
import { GoogleLoginButton } from './GoogleLoginButton';

interface AccountModalProps {
  auth: AuthMeResponse | null;
  onClose: () => void;
  onAuthChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AccountModal({
  auth,
  onClose,
  onAuthChanged,
  onNotify,
}: AccountModalProps) {
  const [busy, setBusy] = useState(false);
  const [importLocal, setImportLocal] = useState(true);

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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Conta e Login Google"
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-700 bg-[#111827] p-5 pb-safe shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h2 className="text-lg font-extrabold text-slate-50">
              Conta & Sincronização
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-xl bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {auth?.authenticated && auth.user ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-4">
              {auth.user.foto ? (
                <img
                  src={auth.user.foto}
                  alt={auth.user.nome}
                  className="h-12 w-12 rounded-full border border-emerald-400/50 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <User className="h-6 w-6" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-extrabold text-slate-50">
                  {auth.user.nome}
                </p>
                <p className="truncate text-xs text-slate-400">
                  {auth.user.email}
                </p>
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Conta Google conectada
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleLogout}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 font-bold text-rose-200 active:scale-95"
            >
              <LogOut className="h-4 w-4" />
              Sair da Conta Google
            </button>
          </div>
        ) : auth?.googleEnabled && auth.googleClientId ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-300">
              Entre com sua conta <strong>Google</strong> para manter seus
              turnos, diárias e comissões vinculados ao seu perfil em qualquer
              aparelho.
            </p>

            {auth.hasLocalData && (
              <label className="flex items-start gap-2.5 rounded-2xl border border-sky-500/35 bg-sky-950/25 p-3 text-xs text-sky-100">
                <input
                  type="checkbox"
                  checked={importLocal}
                  onChange={(e) => setImportLocal(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-500"
                />
                <span>
                  <strong>Migrar registros existentes</strong> — importar os
                  lançamentos já salvos neste dispositivo para sua conta Google.
                </span>
              </label>
            )}

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <GoogleLoginButton
                clientId={auth.googleClientId}
                onCredential={handleGoogleCredential}
                disabled={busy}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border border-amber-500/35 bg-amber-950/25 p-3.5 text-xs text-amber-100">
              <p className="flex items-center gap-1.5 font-extrabold text-amber-300">
                <KeyRound className="h-4 w-4" />
                Modo Local Ativo (Google OAuth aguardando Client ID)
              </p>
              <p className="mt-1 leading-relaxed text-amber-100/85">
                Seus dados já estão sendo salvos com segurança no{' '}
                <strong>MongoDB Atlas</strong>. Para habilitar o botão{' '}
                <strong>Entrar com Google</strong>:
              </p>
            </div>

            <ol className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-3.5 text-xs text-slate-300">
              <li>
                <strong>1.</strong> No{' '}
                <span className="text-sky-300">Google Cloud Console</span>, crie
                um <strong>ID do cliente OAuth 2.0 (Aplicativo da Web)</strong>.
              </li>
              <li>
                <strong>2.</strong> Em <em>Origens JavaScript autorizadas</em>,
                adicione{' '}
                <code className="rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">
                  {window.location.origin}
                </code>
                .
              </li>
              <li>
                <strong>3.</strong> Cole o Client ID em{' '}
                <code className="rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">
                  GOOGLE_CLIENT_ID
                </code>{' '}
                no arquivo <code className="text-slate-200">.env</code> e reinicie
                o servidor.
              </li>
            </ol>

            <div className="flex items-center gap-2 rounded-xl bg-slate-900/70 px-3 py-2 text-[11px] text-slate-400">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
              Quando você ativar o login Google, seus registros locais serão
              migrados automaticamente.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
