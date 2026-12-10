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

  const iconColor =
    toast.type === 'success'
      ? 'text-emerald-400'
      : toast.type === 'error'
        ? 'text-rose-400'
        : 'text-sky-400';

  const borderStyle =
    toast.type === 'error' ? 'border-rose-500/40' : 'border-[#2E2E2E]';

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
        className={`pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-xl border bg-[#0A0A0A]/95 px-3.5 py-3 text-[#EDEDED] shadow-2xl backdrop-blur-md ${borderStyle}`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
        <p className="flex-1 text-sm font-medium leading-snug">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso"
          className="rounded-lg p-1 text-[#666666] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
