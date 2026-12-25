import React from 'react';

interface StatTileProps {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'positive' | 'warning' | 'danger' | 'accent';
}

export const StatTile: React.FC<StatTileProps> = ({
  label,
  value,
  hint,
  tone = 'default',
}) => {
  const valueColor =
    tone === 'positive'
      ? 'text-[#1B6B4F]'
      : tone === 'warning'
      ? 'text-[#B4620A]'
      : tone === 'danger'
      ? 'text-[#9E2F2B]'
      : tone === 'accent'
      ? 'text-[#78492A]'
      : 'text-[#24160F]';

  return (
    <div className="rounded-xl border border-[#E5DBD1] bg-white px-4 py-3.5 sm:px-5 sm:py-4">
      <p className="text-xs font-medium text-[#5E4D42]">{label}</p>
      <p className={`mt-1.5 font-mono text-xl font-semibold tracking-tight tabular-nums sm:text-2xl ${valueColor}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-[#8C7B70]">{hint}</p>}
    </div>
  );
};
