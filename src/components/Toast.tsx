import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const styleMap = {
    success:
      'border-emerald-500/50 bg-emerald-950/95 text-emerald-100 shadow-emerald-950/50',
    error:
      'border-rose-500/60 bg-rose-950/95 text-rose-100 shadow-rose-950/50',
    info: 'border-sky-500/50 bg-slate-900/95 text-sky-100 shadow-slate-950/50',
  };

  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'error'
        ? AlertTriangle
        : Info;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-4">
      <div
        role="status"
        className={`pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-2xl border px-3.5 py-3 shadow-xl backdrop-blur-md ${styleMap[toast.type]}`}
      >
        <Icon className="h-5 w-5 shrink-0" />
        <p className="flex-1 text-sm font-semibold leading-snug">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso"
          className="rounded-lg p-1 opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
