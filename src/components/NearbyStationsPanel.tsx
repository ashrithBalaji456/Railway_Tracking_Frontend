import React from 'react';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { getNearbyClusterStationsMeta, type NearbyStationMeta } from '../utils/stationClusters';
import { openGoogleMapsDirections } from '../utils/googleMapsLinks';

interface NearbyStationMatch extends NearbyStationMeta {
  matchedTrainCount: number;
}

interface NearbyStationsPanelProps {
  nearbyActive: boolean;
  sourceCode?: string;
  sourceName?: string;
  destCode?: string;
  destName?: string;
  journeys?: Array<any>;
  translateStation?: (name: string) => string;
}

const NearbyStationsPanel: React.FC<NearbyStationsPanelProps> = ({
  nearbyActive,
  sourceCode,
  sourceName,
  destCode,
  destName,
  journeys = [],
  translateStation = (n) => n,
}) => {
  if (!nearbyActive || (!sourceCode && !destCode)) {
    return null;
  }

  const srcUpper = sourceCode?.trim().toUpperCase();
  const dstUpper = destCode?.trim().toUpperCase();

  // Count how many journeys actually depart/arrive at each nearby station
  const originCounts = new Map<string, number>();
  const destCounts = new Map<string, number>();
  const observedOriginNames = new Map<string, string>();
  const observedDestNames = new Map<string, string>();

  for (const j of journeys) {
    const oCode = String(j?.originStationCode || '').trim().toUpperCase();
    const dCode = String(j?.destinationStationCode || '').trim().toUpperCase();
    if (oCode && srcUpper && oCode !== srcUpper) {
      originCounts.set(oCode, (originCounts.get(oCode) || 0) + 1);
      if (j?.originStationName) observedOriginNames.set(oCode, String(j.originStationName));
    }
    if (dCode && dstUpper && dCode !== dstUpper) {
      destCounts.set(dCode, (destCounts.get(dCode) || 0) + 1);
      if (j?.destinationStationName) observedDestNames.set(dCode, String(j.destinationStationName));
    }
  }

  const nearbyOrigins: NearbyStationMatch[] = getNearbyClusterStationsMeta(
    srcUpper,
    Array.from(originCounts.keys())
  ).map((st) => ({
    ...st,
    name: observedOriginNames.get(st.code) || st.name,
    matchedTrainCount: originCounts.get(st.code) || 0,
  }));

  const nearbyDests: NearbyStationMatch[] = getNearbyClusterStationsMeta(
    dstUpper,
    Array.from(destCounts.keys())
  ).map((st) => ({
    ...st,
    name: observedDestNames.get(st.code) || st.name,
    matchedTrainCount: destCounts.get(st.code) || 0,
  }));

  if (nearbyOrigins.length === 0 && nearbyDests.length === 0) {
    return null;
  }

  const handleOpenStationMaps = (st: NearbyStationMatch) => {
    openGoogleMapsDirections({
      destLat: st.lat,
      destLng: st.lng,
      destLabel: `${st.name} Railway Station (${st.code}), India`,
    });
  };

  const renderGroup = (
    title: string,
    stations: NearbyStationMatch[],
    accent: 'sky' | 'purple'
  ) => {
    if (stations.length === 0) return null;
    const isSky = accent === 'sky';
    return (
      <div className="space-y-1.5">
        <div
          className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
            isSky ? 'text-sky-300' : 'text-purple-300'
          }`}
        >
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          <span>{title}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {stations.map((st) => (
            <button
              key={`${accent}-${st.code}`}
              type="button"
              onClick={() => handleOpenStationMaps(st)}
              title={`Open Google Maps directions to ${st.name} (${st.code})`}
              className={`group inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-left transition cursor-pointer active:scale-[0.98] shadow-sm ${
                st.matchedTrainCount > 0
                  ? isSky
                    ? 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/60 ring-1 ring-sky-400/30 text-white'
                    : 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/60 ring-1 ring-purple-400/30 text-white'
                  : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700/80 text-slate-200'
              }`}
            >
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-black ${
                  isSky ? 'bg-sky-500/25 text-sky-200' : 'bg-purple-500/25 text-purple-200'
                }`}
              >
                {st.code}
              </span>
              <span className="text-xs font-bold truncate max-w-[150px]">
                {translateStation(st.name)}
              </span>
              {st.distanceKm !== null && (
                <span className="text-[10px] text-slate-300/90 font-semibold">
                  · {st.distanceKm} km
                </span>
              )}
              {st.matchedTrainCount > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 font-bold">
                  {st.matchedTrainCount} {st.matchedTrainCount === 1 ? 'train' : 'trains'}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-extrabold ${
                  isSky
                    ? 'bg-emerald-500/20 text-emerald-300 group-hover:bg-emerald-500/35'
                    : 'bg-emerald-500/20 text-emerald-300 group-hover:bg-emerald-500/35'
                }`}
              >
                <Navigation className="w-2.5 h-2.5" />
                <span>Maps</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-80" />
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-2xl bg-gradient-to-br from-slate-900/95 via-[#0c162b] to-emerald-950/25 border border-emerald-500/35 p-3.5 sm:p-4 space-y-3 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 text-emerald-400" />
          <span>Nearby Corridor Stations Highlighted</span>
        </div>
        <span className="text-[11px] text-slate-400">
          Tap any station to open Google Maps directions from your location
        </span>
      </div>

      {renderGroup(
        `Near ${sourceName ? translateStation(sourceName) : srcUpper} (${srcUpper})`,
        nearbyOrigins,
        'sky'
      )}
      {renderGroup(
        `Near ${destName ? translateStation(destName) : dstUpper} (${dstUpper})`,
        nearbyDests,
        'purple'
      )}
    </div>
  );
};

export default NearbyStationsPanel;
