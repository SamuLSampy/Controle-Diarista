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
      className="fixed bottom-0 inset-x-0 z-40 border-t border-[#1F1F1F] bg-black/95 backdrop-blur-lg pb-safe"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4 px-2">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 px-1 py-1.5 transition-colors active:scale-95 ${
                active ? 'text-white' : 'text-[#666666] hover:text-[#A1A1A1]'
              }`}
            >
              {active && (
                <span className="absolute top-0 h-[2px] w-10 rounded-full bg-white" />
              )}
              <Icon className={`h-5 w-5 ${active ? 'stroke-[2.2]' : 'stroke-[1.75]'}`} />
              <span className="text-[11px] font-semibold tracking-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
