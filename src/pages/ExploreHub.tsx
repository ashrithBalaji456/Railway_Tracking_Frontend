import { useNavigate } from 'react-router-dom';
import { ChevronRight, Sparkles } from 'lucide-react';
import {
  HubAnimatedIllustration,
  type HubIllustrationKey,
} from '../components/AnimatedRailIcons';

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
        title: 'Where Is Your Seat? (3D)',
        subtitle: 'Preview LHB/ICF coach layouts & walk from shortest entry door',
        path: '/seat-finder',
        illustration: 'pnr-charts',
        badge: '3D',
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
        title: 'Local, MMTS & Metro Guide',
        subtitle: 'Mumbai, Kolkata, Chennai, Hyderabad locals + 18 Metro cities & RRTS',
        path: '/local-metro',
        illustration: 'local-metro',
        badge: 'NEW',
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

export default function ExploreHub() {
  const navigate = useNavigate();

  return (
    <div className="min-h-[calc(100vh-8.5rem)] w-full bg-slate-950 px-1.5 sm:px-6 py-4 sm:py-8">
      <div className="w-full lg:max-w-5xl mx-auto space-y-6">
        {/* Full-Page Header */}
        <header className="flex items-center gap-3 pb-4 border-b border-slate-800/80">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-blue-600/25 to-indigo-600/25 border border-indigo-500/40 shrink-0">
            <Sparkles className="w-5 h-5 text-amber-400 animate-pulse" />
          </div>
          <div>
            <h1 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight">
              Find Your Train &amp; Explorer Hub
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              Charts, live boards, PNR predictions &amp; route discovery
            </p>
          </div>
        </header>

        {/* Categorized Sections */}
        {HUB_SECTIONS.map((section) => (
          <section key={section.heading} className="space-y-3">
            <h2 className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
              {section.heading}
            </h2>
            <div className="space-y-2.5">
              {section.items.map((item) => (
                <button
                  key={item.path + item.title}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className="w-full text-left flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-800/95 border border-slate-800 hover:border-indigo-500/50 shadow-sm hover:shadow-lg transition-all duration-200 cursor-pointer group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-slate-950 border border-slate-800/90 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <HubAnimatedIllustration kind={item.illustration} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm sm:text-base font-bold text-slate-100 group-hover:text-sky-300 transition-colors truncate">
                          {item.title}
                        </span>
                        {item.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[9px] font-bold text-emerald-300 uppercase shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
