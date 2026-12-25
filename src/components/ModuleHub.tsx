import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { SubNavItem } from '../types';

interface ModuleHubProps {
  title: string;
  subtitle: string;
  items: SubNavItem[];
  counts?: Record<string, number>;
  accentBg?: string;
  accentText?: string;
  icons?: Record<string, React.ReactNode>;
  headerAction?: React.ReactNode;
  onSelect: (id: string) => void;
}

export const ModuleHub: React.FC<ModuleHubProps> = ({
  title,
  subtitle,
  items,
  counts,
  accentBg = 'bg-[#78492A]/10',
  accentText = 'text-[#78492A]',
  icons,
  headerAction,
  onSelect,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#24160F]">{title}</h1>
          <p className="mt-1 text-sm text-[#5E4D42]">{subtitle}</p>
        </div>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const count = counts?.[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className="group flex flex-col justify-between rounded-xl border border-[#E5DBD1] bg-white p-5 text-left transition hover:border-[#C9B3A1] hover:shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg ${accentBg} ${accentText}`}
                  >
                    {icons?.[item.id]}
                  </div>
                  {typeof count === 'number' && (
                    <span className="tabular-nums text-lg font-bold text-[#24160F]">{count}</span>
                  )}
                </div>
                <h2 className="mt-4 font-display text-base font-bold text-[#24160F]">
                  {item.label}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#5E4D42]">{item.description}</p>
              </div>
              <div className={`mt-4 inline-flex items-center gap-1.5 text-xs font-semibold ${accentText}`}>
                <span>Ouvrir</span>
                <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
