import type { ReactNode } from 'react';

interface NavIconProps {
  active?: boolean;
  className?: string;
}

/**
 * Animated custom SVG vector illustrations for the Bottom Navigation Dock
 * and the Categorized Rail Hub cards (GPU-composited CSS animations, zero lag).
 */
export function AnimatedHomeNavIcon({ active }: NavIconProps) {
  return (
    <svg viewBox="0 0 28 28" className={`w-6 h-6 transition-transform duration-300 ${active ? 'scale-110' : ''}`} fill="none">
      <path
        d="M4.5 12.5L14 4.5L23.5 12.5V22.5C23.5 23.33 22.83 24 22 24H6C5.17 24 4.5 23.33 4.5 22.5V12.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
        className={active ? 'fill-indigo-500/20' : ''}
      />
      <path d="M10.5 24V16H17.5V24" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx="14"
        cy="10.5"
        r="1.4"
        className={active ? 'fill-emerald-400 animate-pulse' : 'fill-current opacity-60'}
      />
    </svg>
  );
}

export function AnimatedRadarNavIcon({ active }: NavIconProps) {
  return (
    <svg viewBox="0 0 28 28" className={`w-6 h-6 transition-transform duration-300 ${active ? 'scale-110' : ''}`} fill="none">
      <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeWidth="1.8" className={active ? 'fill-sky-500/15' : ''} />
      <circle cx="14" cy="14" r="5" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.65" />
      <g className={active ? 'animate-radar-sweep' : 'group-hover:animate-radar-sweep'} style={{ transformOrigin: '14px 14px' }}>
        <line x1="14" y1="14" x2="19.5" y2="8.5" stroke={active ? '#38bdf8' : 'currentColor'} strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="14" cy="14" r="1.7" fill={active ? '#38bdf8' : 'currentColor'} />
    </svg>
  );
}

export function AnimatedTrainHubNavIcon({ active }: { active?: boolean }) {
  return (
    <svg viewBox="0 0 36 28" className="w-8 h-6" fill="none">
      {/* Subtle rail sleepers */}
      <line x1="4" y1="25" x2="32" y2="25" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" strokeLinecap="round" />
      {/* Front-facing streamlined locomotive */}
      <g className={active ? 'animate-rail-float' : ''}>
        <rect x="7" y="4" width="16" height="17" rx="4.5" fill="rgba(250, 204, 21, 0.18)" stroke="#facc15" strokeWidth="1.8" />
        <rect x="10" y="7" width="10" height="5.5" rx="1.5" fill="rgba(56, 189, 248, 0.35)" stroke="#fde047" strokeWidth="1.2" />
        {/* Headlights */}
        <circle cx="11" cy="16.5" r="1.4" fill="#fef08a" className="animate-pulse" />
        <circle cx="19" cy="16.5" r="1.4" fill="#fef08a" className="animate-pulse" />
        {/* Rails under train */}
        <path d="M10.5 21L8.5 24.5M19.5 21L21.5 24.5" stroke="#fde047" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      {/* Magnifier ring */}
      <circle cx="26.5" cy="17.5" r="4.2" fill="#1e1b4b" stroke="#fde047" strokeWidth="1.8" />
      <line x1="29.6" y1="20.6" x2="32.5" y2="23.5" stroke="#fde047" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function AnimatedAlertsNavIcon({ active }: NavIconProps) {
  return (
    <svg viewBox="0 0 28 28" className={`w-6 h-6 transition-transform duration-300 ${active ? 'scale-110' : ''}`} fill="none">
      <path
        d="M14 5C10.4 5 7.5 7.9 7.5 11.5V16.5L5.5 19.5H22.5L20.5 16.5V11.5C20.5 7.9 17.6 5 14 5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        className={active ? 'fill-amber-500/20' : ''}
      />
      <path d="M11.5 20C11.8 21.4 12.8 22.5 14 22.5C15.2 22.5 16.2 21.4 16.5 20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {/* Signal arcs */}
      <path d="M5 9.5C4.2 11 4.2 13 5 14.5" stroke="#fbbf24" strokeWidth="1.5" strokeLinecap="round" className="animate-pulse" />
      <path d="M23 9.5C23.8 11 23.8 13 23 14.5" stroke="#fbbf24" strokeWidth="1.5" strokeLinecap="round" className="animate-pulse" />
    </svg>
  );
}

export function AnimatedProfileNavIcon({ active }: NavIconProps) {
  return (
    <svg viewBox="0 0 28 28" className={`w-6 h-6 transition-transform duration-300 ${active ? 'scale-110' : ''}`} fill="none">
      <circle cx="14" cy="9.5" r="4" stroke="currentColor" strokeWidth="1.8" className={active ? 'fill-emerald-500/20' : ''} />
      <path
        d="M6 22.5C6.8 18.6 10 16.5 14 16.5C18 16.5 21.2 18.6 22 22.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type HubIllustrationKey =
  | 'live-map'
  | 'station-board'
  | 'pnr-charts'
  | 'disruptions'
  | 'find-train'
  | 'between-stations'
  | 'local-metro'
  | 'journey-planner'
  | 'stories'
  | 'favorites-history';

export function HubAnimatedIllustration({ kind }: { kind: HubIllustrationKey }): ReactNode {
  switch (kind) {
    case 'live-map':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <circle cx="20" cy="20" r="14" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="3 3" opacity="0.55" />
          <circle cx="20" cy="20" r="8" stroke="#818cf8" strokeWidth="1.5" opacity="0.7" />
          <g className="animate-radar-sweep" style={{ transformOrigin: '20px 20px' }}>
            <path d="M20 20L30 10" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
          </g>
          <circle cx="20" cy="20" r="3" fill="#38bdf8" />
          <circle cx="29" cy="14" r="2.2" fill="#34d399" className="animate-ping" />
        </svg>
      );

    case 'station-board':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <rect x="6" y="9" width="28" height="22" rx="4" fill="rgba(99,102,241,0.16)" stroke="#818cf8" strokeWidth="1.8" />
          <line x1="10" y1="16" x2="23" y2="16" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
          <line x1="10" y1="22" x2="20" y2="22" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
          <circle cx="29" cy="16" r="2" fill="#34d399" className="animate-pulse" />
          <circle cx="29" cy="22" r="2" fill="#fbbf24" className="animate-pulse" />
        </svg>
      );

    case 'pnr-charts':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <path
            d="M7 13C7 11.34 8.34 10 10 10H30C31.66 10 33 11.34 33 13V17C31.34 17 30 18.34 30 20C30 21.66 31.34 23 33 23V27C33 28.66 31.66 30 30 30H10C8.34 30 7 28.66 7 27V23C8.66 23 10 21.66 10 20C10 18.34 8.66 17 7 17V13Z"
            fill="rgba(245,158,11,0.16)"
            stroke="#fbbf24"
            strokeWidth="1.8"
          />
          <line x1="14" y1="17" x2="26" y2="17" stroke="#fde68a" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="14" y1="23" x2="22" y2="23" stroke="#fcd34d" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="10" y1="20" x2="30" y2="20" stroke="#34d399" strokeWidth="1.5" className="animate-ticket-scan" />
        </svg>
      );

    case 'disruptions':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <circle cx="20" cy="20" r="14" fill="rgba(244,63,94,0.14)" className="animate-pulse" />
          <path d="M20 9L31 28H9L20 9Z" stroke="#fb7185" strokeWidth="1.9" strokeLinejoin="round" />
          <line x1="20" y1="16" x2="20" y2="21.5" stroke="#fecdd3" strokeWidth="2" strokeLinecap="round" />
          <circle cx="20" cy="24.5" r="1.2" fill="#fecdd3" />
        </svg>
      );

    case 'find-train':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <g className="animate-rail-float">
            <rect x="10" y="7" width="20" height="20" rx="5" fill="rgba(99,102,241,0.22)" stroke="#818cf8" strokeWidth="1.8" />
            <rect x="13.5" y="10.5" width="13" height="7" rx="2" fill="rgba(56,189,248,0.3)" stroke="#a5b4fc" strokeWidth="1.3" />
            <circle cx="15" cy="22.5" r="1.5" fill="#fde047" className="animate-pulse" />
            <circle cx="25" cy="22.5" r="1.5" fill="#fde047" className="animate-pulse" />
          </g>
          <path d="M13 28L9.5 33M27 28L30.5 33M11 31H29" stroke="#6366f1" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'between-stations':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <circle cx="11" cy="14" r="3.5" fill="rgba(56,189,248,0.25)" stroke="#38bdf8" strokeWidth="1.8" />
          <circle cx="29" cy="26" r="3.5" fill="rgba(52,211,153,0.25)" stroke="#34d399" strokeWidth="1.8" />
          <path d="M14.5 14H27.5M24 10.5L27.5 14L24 17.5" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M25.5 26H12.5M16 22.5L12.5 26L16 29.5" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'journey-planner':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <circle cx="10" cy="28" r="3.2" fill="#38bdf8" />
          <circle cx="20" cy="13" r="3.2" fill="#fbbf24" className="animate-pulse" />
          <circle cx="30" cy="24" r="3.2" fill="#34d399" />
          <path d="M12.5 25.5L18.2 15.6M22.2 15.3L28 21.8" stroke="#94a3b8" strokeWidth="1.8" strokeDasharray="3 2" />
        </svg>
      );

    case 'local-metro':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <rect x="8" y="8" width="24" height="20" rx="5" fill="rgba(16,185,129,0.16)" stroke="#34d399" strokeWidth="1.8" />
          <rect x="12" y="12" width="16" height="7" rx="2" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.3" />
          <circle cx="14" cy="23.5" r="1.5" fill="#fbbf24" />
          <circle cx="26" cy="23.5" r="1.5" fill="#fbbf24" />
          <path d="M11 32L14 28M29 32L26 28" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'stories':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <path d="M6 29L15 14L22 24L27 17L34 29H6Z" fill="rgba(16,185,129,0.2)" stroke="#34d399" strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="28" cy="11" r="3" fill="#fbbf24" className="animate-pulse" />
        </svg>
      );

    case 'favorites-history':
    default:
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none">
          <circle cx="20" cy="20" r="12" fill="rgba(168,85,247,0.16)" stroke="#c084fc" strokeWidth="1.8" />
          <path d="M20 13V20L24.5 23" stroke="#e9d5ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}
