import React from 'react';

interface RakeTypeBadgeProps {
  rakeType?: string | null;
  size?: 'xs' | 'sm';
}

/**
 * Renders an LHB (red), ICF (blue), or TRAINSET (orange — including Vande Bharat, MEMU, EMU, DEMU) pill
 * beside train names strictly when a valid rake type is known. Never renders null/N/A/empty markup.
 */
const RakeTypeBadge: React.FC<RakeTypeBadgeProps> = ({ rakeType, size = 'xs' }) => {
  const rawNorm = String(rakeType || '').trim().toUpperCase();
  const norm =
    rawNorm === 'MEMU' || rawNorm === 'DEMU' || rawNorm === 'EMU'
      ? 'TRAINSET'
      : rawNorm;
  if (norm !== 'LHB' && norm !== 'ICF' && norm !== 'TRAINSET') {
    return null;
  }

  const sizeCls =
    size === 'sm'
      ? 'px-2.5 py-0.5 text-xs sm:text-sm'
      : 'px-1.5 py-0.5 text-[10px] leading-none';

  const toneCls =
    norm === 'LHB'
      ? 'bg-red-600 text-white border-red-400/70'
      : norm === 'ICF'
      ? 'bg-blue-600 text-white border-blue-400/70'
      : 'bg-orange-600 text-white border-orange-400/70';

  return (
    <span
      className={`inline-flex items-center rounded border font-black uppercase tracking-wider shadow-sm shrink-0 ${sizeCls} ${toneCls}`}
    >
      {norm}
    </span>
  );
};

export default RakeTypeBadge;
