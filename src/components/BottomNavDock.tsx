import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getDisruptionsSummary } from '../services/api';
import {
  AnimatedHomeNavIcon,
  AnimatedRadarNavIcon,
  AnimatedTrainHubNavIcon,
  AnimatedAlertsNavIcon,
  AnimatedProfileNavIcon,
} from './AnimatedRailIcons';

export default function BottomNavDock() {
  const [disruptionBadge, setDisruptionBadge] = useState<string>('');
  const location = useLocation();
  const navigate = useNavigate();

  const isAuthenticated = !!localStorage.getItem('accessToken');
  const currentPath = location.pathname;

  // Fetch disruptions count silently for the dock badge (e.g. 9+)
  useEffect(() => {
    let active = true;
    getDisruptionsSummary()
      .then((res) => {
        if (!active) return;
        const total = Number(res?.data?.total || 0);
        if (total > 9) setDisruptionBadge('9+');
        else if (total > 0) setDisruptionBadge(String(total));
      })
      .catch(() => {
        // Silent fallback if backend is sleeping or offline
      });
    return () => {
      active = false;
    };
  }, []);

  const handleNavigate = (path: string) => {
    navigate(path);
  };

  const isHomeActive = currentPath === '/';
  const isMapActive = currentPath.startsWith('/map');
  const isExploreActive = currentPath.startsWith('/explore');
  const isDisruptionsActive = currentPath.startsWith('/disruptions');
  const isAccountActive =
    currentPath.startsWith('/favorites') ||
    currentPath.startsWith('/alerts') ||
    currentPath.startsWith('/login') ||
    currentPath.startsWith('/register');

  return (
    <nav
      aria-label="Quick Bottom Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 md:bottom-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-lg z-40 bg-slate-900/95 backdrop-blur-xl border-t md:border border-slate-700/80 md:rounded-2xl shadow-2xl shadow-black/80 pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="grid grid-cols-5 items-center h-16 px-2">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => handleNavigate('/')}
          className={`group flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors cursor-pointer ${
            isHomeActive ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <AnimatedHomeNavIcon active={isHomeActive} />
          <span className="text-[10px] font-semibold tracking-tight">Home</span>
        </button>

        {/* 2. Live Map & Speed */}
        <button
          type="button"
          onClick={() => handleNavigate('/map')}
          className={`group flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors cursor-pointer ${
            isMapActive ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <AnimatedRadarNavIcon active={isMapActive} />
          <span className="text-[10px] font-semibold tracking-tight">Live Radar</span>
        </button>

        {/* 3. Center Highlighted Explorer Hub Full-Page Route */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => handleNavigate('/explore')}
            aria-label="Open RailTrack Explorer Hub"
            className={`px-4 py-2 rounded-full bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 hover:from-blue-600 hover:to-indigo-600 border transition-all duration-300 shadow-lg flex items-center justify-center cursor-pointer active:scale-95 ${
              isExploreActive
                ? 'border-amber-400/80 ring-2 ring-amber-400/30 shadow-indigo-500/40 scale-105'
                : 'border-indigo-400/40 shadow-indigo-950/60 hover:scale-105'
            }`}
          >
            <AnimatedTrainHubNavIcon active={isExploreActive} />
          </button>
        </div>

        {/* 4. Disruptions & Alerts with Live Badge */}
        <button
          type="button"
          onClick={() => handleNavigate('/disruptions')}
          className={`group relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors cursor-pointer ${
            isDisruptionsActive ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="relative">
            <AnimatedAlertsNavIcon active={isDisruptionsActive} />
            {disruptionBadge && (
              <span className="absolute -top-1 -right-2.5 min-w-[18px] h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center shadow">
                {disruptionBadge}
              </span>
            )}
          </div>
          <span className="text-[10px] font-semibold tracking-tight">Disruptions</span>
        </button>

        {/* 5. Account / Favorites */}
        <button
          type="button"
          onClick={() => handleNavigate(isAuthenticated ? '/favorites' : '/login')}
          className={`group relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors cursor-pointer ${
            isAccountActive ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="relative">
            <AnimatedProfileNavIcon active={isAccountActive} />
            {isAuthenticated && (
              <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-slate-900" />
            )}
          </div>
          <span className="text-[10px] font-semibold tracking-tight">
            {isAuthenticated ? 'Saved' : 'Sign In'}
          </span>
        </button>
      </div>
    </nav>
  );
}
