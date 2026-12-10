import { BarChart3, CalendarDays, Settings, Truck } from 'lucide-react';

export type AppTab = 'expediente' | 'resumo' | 'historico' | 'ajustes';

interface BottomNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
}

const ITEMS: Array<{ id: AppTab; label: string; Icon: typeof Truck }> = [
  { id: 'expediente', label: 'Expediente', Icon: Truck },
  { id: 'resumo', label: 'Resumo', Icon: BarChart3 },
  { id: 'historico', label: 'Histórico', Icon: CalendarDays },
  { id: 'ajustes', label: 'Ajustes', Icon: Settings },
];

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/90 bg-[#0D1320]/95 backdrop-blur-lg pb-safe"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4 px-2 pt-1.5">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition-colors active:scale-95 ${
                active
                  ? 'text-emerald-400 bg-emerald-500/10'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : 'stroke-2'}`} />
              <span className="text-[11px] font-bold tracking-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
