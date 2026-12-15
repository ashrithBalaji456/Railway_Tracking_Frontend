import React from 'react';

interface DisruptionBadgeProps {
  status?: string | null;
  message?: string | null;
  showMessage?: boolean;
  size?: 'xs' | 'sm';
}

export const formatDisruptionLabel = (status?: string | null): string | null => {
  const norm = String(status || '').trim().toUpperCase();
  if (!norm) return null;
  if (norm.includes('PARTIAL') || norm.includes('SHORT')) return 'PARTIAL CANCEL';
  if (norm.includes('CANCEL')) return 'CANCELLED';
  if (norm.includes('DIVERT')) return 'DIVERTED';
  if (norm.includes('RESCHED')) return 'RESCHEDULED';
  return 'DISRUPTED';
};

/**
 * Displays a concise CANCELLED / PARTIAL CANCEL / DIVERTED / RESCHEDULED badge
 * (and optional reason message) strictly when a disruption exists.
 */
const DisruptionBadge: React.FC<DisruptionBadgeProps> = ({
  status,
  message,
  showMessage = false,
  size = 'xs',
}) => {
  const label = formatDisruptionLabel(status);
  if (!label) return null;

  const sizeCls =
    size === 'sm'
      ? 'px-2.5 py-0.5 text-xs'
      : 'px-2 py-0.5 text-[10px] leading-none';

  const toneCls =
    label === 'CANCELLED'
      ? 'bg-rose-600/95 text-white border-rose-400/70'
      : label === 'PARTIAL CANCEL'
      ? 'bg-amber-600/95 text-white border-amber-400/70'
      : label === 'DIVERTED'
      ? 'bg-purple-600/95 text-white border-purple-400/70'
      : label === 'RESCHEDULED'
      ? 'bg-yellow-500/95 text-slate-950 border-yellow-300/80'
      : 'bg-orange-600/95 text-white border-orange-400/70';

  const cleanMessage = message && message.trim() !== '' && message.trim().toLowerCase() !== 'null'
    ? message.trim()
    : null;

  return (
    <>
      <span
        className={`inline-flex items-center rounded-md border font-black uppercase tracking-wider shadow-sm shrink-0 ${sizeCls} ${toneCls}`}
      >
        {label}
      </span>
      {showMessage && cleanMessage && (
        <span className="block w-full text-[11px] font-medium text-rose-300/90 mt-1 leading-snug">
          {cleanMessage}
        </span>
      )}
    </>
  );
};

export default DisruptionBadge;
