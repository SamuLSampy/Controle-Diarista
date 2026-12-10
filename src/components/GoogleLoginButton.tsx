import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    auto_select?: boolean;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      shape?: 'rectangular' | 'pill';
      text?: 'signin_with' | 'signup_with' | 'continue_with';
      locale?: string;
      width?: number;
    }
  ): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

interface GoogleLoginButtonProps {
  clientId: string;
  onCredential: (credential: string) => void;
  disabled?: boolean;
}

export function GoogleLoginButton({
  clientId,
  onCredential,
  disabled = false,
}: GoogleLoginButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onCredential);
  const [loadingScript, setLoadingScript] = useState(true);
  const [scriptError, setScriptError] = useState(false);

  callbackRef.current = onCredential;

  useEffect(() => {
    let cancelled = false;

    const renderGsi = () => {
      if (cancelled || !containerRef.current) return;
      const gsi = window.google?.accounts?.id;
      if (!gsi) return;

      containerRef.current.innerHTML = '';
      gsi.initialize({
        client_id: clientId,
        callback: (res) => {
          if (res.credential) {
            callbackRef.current(res.credential);
          }
        },
      });
      gsi.renderButton(containerRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        locale: 'pt-BR',
        width: 280,
      });
      setLoadingScript(false);
    };

    if (window.google?.accounts?.id) {
      renderGsi();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-gsi-client="true"]'
    );

    if (existingScript) {
      existingScript.addEventListener('load', renderGsi);
      existingScript.addEventListener('error', () => {
        if (!cancelled) {
          setScriptError(true);
          setLoadingScript(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gsiClient = 'true';
    script.onload = renderGsi;
    script.onerror = () => {
      if (!cancelled) {
        setScriptError(true);
        setLoadingScript(false);
      }
    };
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  if (scriptError) {
    return (
      <p className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
        Não foi possível carregar o script do Google Identity Services. Verifique
        sua conexão.
      </p>
    );
  }

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : ''}>
      {loadingScript && (
        <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando botão Google...
        </div>
      )}
      <div ref={containerRef} className="flex justify-center" />
    </div>
  );
}
