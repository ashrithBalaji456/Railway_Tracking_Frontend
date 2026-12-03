import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, X, Sparkles } from 'lucide-react';
import { getDisruptionsSummary } from '../services/api';
import {
  AnimatedHomeNavIcon,
  AnimatedRadarNavIcon,
  AnimatedTrainHubNavIcon,
  AnimatedAlertsNavIcon,
  AnimatedProfileNavIcon,
  HubAnimatedIllustration,
  type HubIllustrationKey
} from './AnimatedRailIcons';

interface HubCardItem {
  title: string;
  subtitle: string;
  path: string;
  illustration: HubIllustrationKey;
  badge?: string;
}

interface HubSection {
  heading: string;
  items: HubCardItem[];
}

const HUB_SECTIONS: HubSection[] = [
  {
    heading: 'Charts, PNR & Live Tracking',
    items: [
      {
        title: 'Live Train Map & Speed',
        subtitle: 'Track live positions, speed & route progress on map',
        path: '/map',
        illustration: 'live-map',
      },
      {
        title: 'Station Departure Board',
        subtitle: 'See live arriving, departing & passing trains at any station',
        path: '/stations',
        illustration: 'station-board',
      },
      {
        title: 'PNR Status & Berth Charts',
        subtitle: 'Check CRIS/IRCTC status, coach layout & chart timings',
        path: '/pnr',
        illustration: 'pnr-charts',
      },
      {
        title: 'Disruptions & Exceptions',
        subtitle: 'Monitor cancelled, diverted & rescheduled trains live',
        path: '/disruptions',
        illustration: 'disruptions',
      },
    ],
  },
  {
    heading: 'Find Trains & Routes',
    items: [
      {
        title: 'Find a Train',
        subtitle: 'Search by train number or name (including new 0xxxx specials)',
        path: '/',
        illustration: 'find-train',
      },
      {
        title: 'Trains Between Stations',
        subtitle: 'Pick a From and To station with nearby corridor hubs',
        path: '/trains-between',
        illustration: 'between-stations',
      },
      {
        title: 'Multi-City Trip Planner',
        subtitle: 'Smart layover connections across Indian Railways junctions',
        path: '/journey',
        illustration: 'journey-planner',
      },
    ],
  },
  {
    heading: 'Stories & Activity',
    items: [
      {
        title: 'Himalayan & Rail Stories',
        subtitle: 'Curated scenic corridors with 4K photography & rail guides',
        path: '/blogs',
        illustration: 'stories',
        badge: '4K',
      },
      {
        title: 'Search History & Favorites',
        subtitle: 'Quickly reopen past searches, alarms & saved trains',
        path: '/history',
        illustration: 'favorites-history',
      },
    ],
  },
];

export default function BottomNavDock() {
  const [hubOpen, setHubOpen] = useState(false);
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

  // Close hub sheet on Escape key or route navigation
  useEffect(() => {
    setHubOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!hubOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHubOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hubOpen]);

  const handleNavigate = (path: string) => {
    setHubOpen(false);
    navigate(path);
  };

  const isHomeActive = currentPath === '/' && !hubOpen;
  const isMapActive = currentPath.startsWith('/map') && !hubOpen;
  const isDisruptionsActive = currentPath.startsWith('/disruptions') && !hubOpen;
  const isAccountActive =
    (currentPath.startsWith('/favorites') || currentPath.startsWith('/login') || currentPath.startsWith('/register')) &&
    !hubOpen;

  return (
    <>
      {/* Categorized Quick Hub Sheet (opens above Bottom Dock without disturbing top Navbar) */}
      {hubOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-sm flex items-end justify-center px-3 pb-24 sm:pb-24"
          onClick={() => setHubOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[75vh] overflow-y-auto rounded-3xl border border-slate-700/80 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 shadow-2xl shadow-black/80 p-4 sm:p-5 space-y-5 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-gradient-to-br from-blue-600/25 to-indigo-600/25 border border-indigo-500/40">
                  <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                    RailTrack Explorer Hub
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Charts, live boards, PNR &amp; train discovery
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHubOpen(false)}
                aria-label="Close Explorer Hub"
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Categorized Sections */}
            {HUB_SECTIONS.map((section) => (
              <div key={section.heading} className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  {section.heading}
                </p>
                <div className="space-y-2">
                  {section.items.map((item) => (
                    <button
                      key={item.path + item.title}
                      type="button"
                      onClick={() => handleNavigate(item.path)}
                      className="w-full text-left flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800/95 border border-slate-800 hover:border-indigo-500/50 shadow-sm hover:shadow-lg transition-all duration-200 cursor-pointer group"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-slate-950 border border-slate-800/90 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                          <HubAnimatedIllustration kind={item.illustration} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-100 group-hover:text-sky-300 transition-colors truncate">
                              {item.title}
                            </span>
                            {item.badge && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[9px] font-bold text-emerald-300 uppercase">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Sleek Bottom Navigation Dock (Original Top Navbar remains undisturbed) */}
      <nav
        aria-label="Quick Bottom Navigation"
        className="fixed bottom-0 inset-x-0 md:bottom-3 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-lg z-40 bg-slate-900/95 backdrop-blur-xl border-t md:border border-slate-700/80 md:rounded-2xl shadow-2xl shadow-black/80 pb-[env(safe-area-inset-bottom,0px)]"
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

          {/* 3. Center Highlighted Explorer Hub Pill */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setHubOpen((prev) => !prev)}
              aria-expanded={hubOpen}
              aria-label="Open RailTrack Explorer Hub"
              className={`px-4 py-2 rounded-full bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 hover:from-blue-600 hover:to-indigo-600 border transition-all duration-300 shadow-lg flex items-center justify-center cursor-pointer active:scale-95 ${
                hubOpen
                  ? 'border-amber-400/80 ring-2 ring-amber-400/30 shadow-indigo-500/40 scale-105'
                  : 'border-indigo-400/40 shadow-indigo-950/60 hover:scale-105'
              }`}
            >
              <AnimatedTrainHubNavIcon active={hubOpen} />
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
              <span className="absolute -top-1 -right-2.5 min-w-[18px] h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center shadow">
                {disruptionBadge || 'LIVE'}
              </span>
            </div>
            <span className="text-[10px] font-semibold tracking-tight">Alerts</span>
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
    </>
  );
}
