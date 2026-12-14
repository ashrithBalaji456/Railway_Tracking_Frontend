import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Layers,
  MapPin,
  RefreshCw,
  Sparkles,
  Train as TrainIcon,
} from 'lucide-react';
import CoachCabinInterior from './CoachCabinInterior';
import {
  getEffectiveCapacity,
  normalizeCoachClass,
  type CoachItemShape,
  type NormalizedClass,
} from '../utils/coachSeatLayouts';

export type CoachItem = CoachItemShape;

export interface CoachCompositionData {
  trainNumber: string;
  trainName?: string | null;
  rakeType?: string | null;
  rakeTypeInferred?: boolean;
  totalCoaches?: number | null;
  coachPosition?: string | null;
  summary?: Record<string, number> | null;
  coaches?: CoachItem[] | null;
  stationCode?: string | null;
  stationName?: string | null;
  platform?: string | null;
  reversal?: boolean | null;
  updatedAt?: string | null;
  source?: string | null;
}

interface CoachLayout3DProps {
  trainNumber: string;
  trainName?: string;
  trainType?: string;
  composition: CoachCompositionData | null;
  fallbackCoachPosition?: string | null;
  fallbackRakeType?: string | null;
  routeStations: Array<{ stationCode: string; stationName: string; isHalt?: boolean }>;
  selectedStation: string;
  onSelectStation: (stationCode: string) => void;
  onRefresh: () => void;
  isLoading: boolean;
  isStationLoading: boolean;
}

const CoachLayout3D: React.FC<CoachLayout3DProps> = ({
  trainNumber,
  trainName,
  trainType,
  composition,
  fallbackCoachPosition,
  fallbackRakeType,
  routeStations,
  selectedStation,
  onSelectStation,
  onRefresh,
  isLoading,
  isStationLoading,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<'3D' | '2D'>('3D');
  const [manualRakeOverride, setManualRakeOverride] = useState<'AUTO' | 'LHB' | 'ICF'>('AUTO');

  const isVandeBharat = useMemo(
    () => ((trainName || '') + ' ' + (trainType || '')).toUpperCase().includes('VANDE BHARAT'),
    [trainName, trainType]
  );
  const isGaribRath = useMemo(
    () => ((trainName || '') + ' ' + (trainType || '')).toUpperCase().includes('GARIB RATH'),
    [trainName, trainType]
  );

  const detectedRakeRaw = (composition?.rakeType || fallbackRakeType || '').toUpperCase();
  const effectiveRake = manualRakeOverride !== 'AUTO' ? manualRakeOverride : detectedRakeRaw;
  const isLhb = effectiveRake === 'LHB' || effectiveRake === 'TRAINSET' || isVandeBharat;
  const isIcf = effectiveRake === 'ICF';

  const coaches: CoachItem[] = useMemo(() => {
    if (composition?.coaches && composition.coaches.length > 0) {
      return composition.coaches;
    }
    const rawPos = composition?.coachPosition || fallbackCoachPosition || '';
    if (!rawPos.trim()) return [];
    return rawPos
      .split('-')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .map((code, idx) => ({ position: idx + 1, code }));
  }, [composition, fallbackCoachPosition]);

  useEffect(() => {
    if (coaches.length === 0) return;
    const firstPassengerIdx = coaches.findIndex((c) => {
      const cls = normalizeCoachClass(c);
      return !['LOCO', 'EOG', 'SLRD', 'PC'].includes(cls);
    });
    setSelectedIdx(firstPassengerIdx >= 0 ? firstPassengerIdx : 0);
    setSelectedSeat(null);
  }, [trainNumber, composition?.coachPosition, composition?.stationCode, coaches.length]);

  const activeCoach = coaches[selectedIdx] || null;
  const activeClass: NormalizedClass = activeCoach ? normalizeCoachClass(activeCoach) : 'OTHER';

  const effectiveCapacity = useMemo(() => {
    if (!activeCoach) return 0;
    return getEffectiveCapacity(
      activeClass,
      isLhb || !isIcf,
      isVandeBharat,
      isGaribRath,
      activeCoach,
      selectedIdx,
      coaches.length
    );
  }, [activeCoach, activeClass, isLhb, isIcf, isVandeBharat, isGaribRath, selectedIdx, coaches.length]);

  const isNightTime = useMemo(() => {
    const hr = new Date().getHours();
    return hr >= 19 || hr < 6;
  }, []);

  const getCoachLivery = (cls: NormalizedClass) => {
    if (cls === 'LOCO') {
      return isVandeBharat
        ? 'from-slate-100 via-slate-200 to-orange-500 text-slate-900 border-orange-400'
        : 'from-slate-700 via-slate-800 to-slate-900 text-amber-300 border-slate-500';
    }
    if (cls === 'EOG' || cls === 'SLRD') return 'from-slate-700 to-slate-800 text-slate-300 border-slate-600';
    if (cls === 'PC') return 'from-amber-700/80 to-amber-900 text-amber-100 border-amber-500/60';
    if (['1A', 'HA', '2A', '3A', '3E', 'EC', 'EV', 'EA'].includes(cls)) {
      if (isVandeBharat) return 'from-slate-100 via-slate-200 to-indigo-100 text-slate-900 border-indigo-400';
      if (isLhb) return 'from-red-600 via-red-700 to-rose-900 text-white border-red-400/70';
      if (isIcf) return 'from-blue-600 via-blue-700 to-indigo-900 text-white border-blue-400/70';
      return 'from-indigo-600 to-slate-800 text-white border-indigo-400/60';
    }
    if (['SL', '2S', 'CC', 'GEN'].includes(cls)) {
      if (isVandeBharat) return 'from-slate-100 via-slate-200 to-sky-100 text-slate-900 border-sky-400';
      if (isLhb) return 'from-red-700 via-red-800 to-slate-900 text-red-50 border-red-500/60';
      if (isIcf) return 'from-blue-700 via-blue-800 to-slate-900 text-blue-50 border-blue-500/60';
      return 'from-slate-800 to-slate-900 text-slate-200 border-slate-600';
    }
    return 'from-slate-800 to-slate-900 text-slate-300 border-slate-700';
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
      {/* 1. Header Control Bar */}
      <div className="p-4 sm:p-5 border-b border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/30 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-extrabold text-slate-100 text-base sm:text-lg flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Scenic 3D Coach Position &amp; Berth Layout</span>
            </h3>
            {isLhb && !isVandeBharat && (
              <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-black uppercase tracking-wider shadow-sm">
                LHB
              </span>
            )}
            {isVandeBharat && (
              <span className="px-2 py-0.5 rounded bg-orange-500 text-white text-[10px] font-black uppercase tracking-wider shadow-sm">
                TRAINSET
              </span>
            )}
            {isIcf && (
              <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-black uppercase tracking-wider shadow-sm">
                ICF
              </span>
            )}
            {!isLhb && !isIcf && (
              <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-200 text-[10px] font-bold uppercase tracking-wider">
                {effectiveRake || 'STANDARD'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
            <span>{coaches.length > 0 ? `${coaches.length} coaches mapped` : 'Awaiting live coach formation'}</span>
            {composition?.updatedAt && (
              <>
                <span>•</span>
                <span>Synced {new Date(composition.updatedAt).toLocaleDateString()}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {routeStations.length > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <select
                value={selectedStation}
                onChange={(e) => onSelectStation(e.target.value)}
                disabled={isStationLoading}
                className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none cursor-pointer max-w-[160px]"
                title="Check platform alignment & engine reversals at a specific station"
              >
                <option value="" className="bg-slate-950 text-slate-300">
                  Origin Orientation
                </option>
                {selectedStation &&
                  !routeStations.some(
                    (st) => st.stationCode?.toUpperCase() === selectedStation.toUpperCase()
                  ) && (
                    <option value={selectedStation} className="bg-slate-950 text-slate-200">
                      At {selectedStation}
                    </option>
                  )}
                {routeStations.map((st, idx) => (
                  <option key={`${st.stationCode}-${idx}`} value={st.stationCode} className="bg-slate-950 text-slate-200">
                    At {st.stationCode} ({st.stationName})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px] font-bold">
            {(['AUTO', 'LHB', 'ICF'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setManualRakeOverride(opt)}
                className={`px-2 py-1 rounded-md cursor-pointer transition ${
                  manualRakeOverride === opt
                    ? opt === 'LHB'
                      ? 'bg-red-600 text-white'
                      : opt === 'ICF'
                      ? 'bg-blue-600 text-white'
                      : 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt === 'AUTO' ? 'Auto' : opt}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setViewMode(viewMode === '3D' ? '2D' : '3D')}
            className="flex items-center gap-1 bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition"
          >
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>{viewMode} View</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || isStationLoading}
            className="flex items-center gap-1 bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition disabled:opacity-50"
            title="Re-check latest coach composition from RailRadar"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading || isStationLoading ? 'animate-spin text-indigo-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Station Reversal Callout */}
      {selectedStation && composition && (
        <div
          className={`px-4 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 border-b ${
            composition.reversal
              ? 'bg-amber-950/50 border-amber-800/50 text-amber-200'
              : 'bg-emerald-950/30 border-emerald-900/40 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <ArrowLeftRight className={`w-4 h-4 ${composition.reversal ? 'text-amber-400' : 'text-emerald-400'}`} />
            <span>
              {composition.reversal
                ? `Engine Reversal at ${composition.stationCode || selectedStation}: Coach order reflects reversal.`
                : `Platform alignment checked for ${composition.stationName || composition.stationCode || selectedStation}.`}
            </span>
          </div>
          {composition.platform && (
            <span className="px-2 py-0.5 rounded bg-black/30 border border-white/10 font-bold text-white">
              Expected PF #{composition.platform}
            </span>
          )}
        </div>
      )}

      {/* 2. Scenic 3D Exterior Train Bar */}
      <div className="relative overflow-hidden border-b border-slate-800">
        <div
          className={`relative px-3 pt-6 pb-5 ${
            isNightTime
              ? 'bg-gradient-to-b from-slate-950 via-indigo-950/80 to-slate-900'
              : 'bg-gradient-to-b from-sky-950/70 via-slate-900 to-slate-900'
          }`}
        >
          <svg
            className="absolute inset-x-0 top-0 w-full h-24 opacity-30 pointer-events-none select-none"
            preserveAspectRatio="none"
            viewBox="0 0 1200 120"
          >
            {isNightTime ? (
              <>
                <circle cx="90" cy="22" r="1.5" fill="#e2e8f0" />
                <circle cx="240" cy="14" r="1" fill="#e2e8f0" />
                <circle cx="480" cy="26" r="1.5" fill="#fde68a" />
                <circle cx="720" cy="18" r="1" fill="#e2e8f0" />
                <circle cx="980" cy="24" r="1.5" fill="#e2e8f0" />
                <circle cx="1100" cy="22" r="10" fill="#fef3c7" opacity="0.5" />
              </>
            ) : (
              <circle cx="1050" cy="24" r="14" fill="#fbbf24" opacity="0.45" />
            )}
            <path d="M0 95 L120 62 L240 88 L390 48 L540 85 L700 54 L860 90 L1030 50 L1200 84 L1200 120 L0 120 Z" fill="#0f172a" />
          </svg>

          {isLoading ? (
            <div className="relative z-10 py-8 text-center text-xs text-slate-400 font-semibold flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Loading 3D coach formation from RailRadar...</span>
            </div>
          ) : coaches.length === 0 ? (
            <div className="relative z-10 py-6 text-center text-xs text-slate-400 space-y-2">
              <TrainIcon className="w-6 h-6 text-slate-500 mx-auto" />
              <p>Exact coach composition is not yet published by RailRadar for train {trainNumber}.</p>
              <p className="text-[11px] text-slate-500">Tap Refresh or check station coach guidance boards before boarding.</p>
            </div>
          ) : (
            <div className="relative z-10 w-full overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
              <div className="flex items-end space-x-2 min-w-max px-2 pt-2 relative">
                {coaches.map((coach, idx) => {
                  const cls = normalizeCoachClass(coach);
                  const isSel = selectedIdx === idx;
                  const livery = getCoachLivery(cls);
                  return (
                    <button
                      key={`${coach.code}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedIdx(idx);
                        setSelectedSeat(null);
                      }}
                      className={`group flex flex-col items-center focus:outline-none cursor-pointer transition-transform duration-200 ${
                        isSel ? '-translate-y-1.5 scale-105' : 'hover:-translate-y-0.5'
                      }`}
                    >
                      <div
                        style={{
                          boxShadow: isSel
                            ? '0 10px 20px rgba(99,102,241,0.45), inset 0 2px 2px rgba(255,255,255,0.35)'
                            : '0 6px 10px rgba(0,0,0,0.55), inset 0 2px 1px rgba(255,255,255,0.2)',
                        }}
                        className={`relative h-14 min-w-[4.7rem] px-3 bg-gradient-to-b ${livery} border-2 ${
                          cls === 'LOCO'
                            ? isVandeBharat
                              ? 'rounded-l-3xl rounded-r-lg'
                              : 'rounded-l-2xl rounded-r-md'
                            : 'rounded-lg'
                        } ${isSel ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-slate-900' : ''} flex flex-col justify-between py-1.5`}
                      >
                        <div className="w-full flex justify-center gap-1">
                          <span className="h-0.5 w-4 rounded-full bg-white/40" />
                          <span className="h-0.5 w-4 rounded-full bg-white/40" />
                        </div>
                        <span className="text-xs font-black tracking-wide leading-none text-center drop-shadow">
                          {coach.code}
                        </span>
                        <div className="flex items-center justify-center gap-1 px-1">
                          {[0, 1, 2, 3].map((w) => (
                            <span key={w} className="w-2 h-1.5 rounded-[2px] bg-slate-950/70 border border-white/15" />
                          ))}
                        </div>
                      </div>
                      <div className="w-full flex justify-between px-2 -mt-0.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border-2 border-slate-500 shadow" />
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border-2 border-slate-500 shadow" />
                      </div>
                      <span className={`mt-1 text-[10px] font-extrabold ${isSel ? 'text-amber-300' : 'text-slate-400'}`}>
                        #{idx + 1} {cls !== 'OTHER' && cls !== 'LOCO' ? `• ${cls}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-1 h-2 w-full bg-gradient-to-r from-slate-600 via-slate-400 to-slate-600 rounded-full opacity-60 relative">
                <div
                  className="absolute inset-0 opacity-60"
                  style={{
                    backgroundImage: 'repeating-linear-gradient(90deg, transparent 0px, transparent 10px, #0f172a 10px, #0f172a 14px)',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Shared Interactive 3D / 2D Interior with Shortest-Door Navigation */}
      {activeCoach && (
        <div className="p-4 sm:p-6 bg-slate-950/60">
          <CoachCabinInterior
            coachLabel={`Coach ${activeCoach.code}`}
            classDisplayName={activeCoach.className || activeClass}
            normalizedClass={activeClass}
            capacity={effectiveCapacity}
            isLhb={isLhb}
            isIcf={isIcf}
            isVandeBharat={isVandeBharat}
            viewMode={viewMode}
            onToggleViewMode={() => setViewMode(viewMode === '3D' ? '2D' : '3D')}
            selectedSeat={selectedSeat}
            onSelectSeat={setSelectedSeat}
          />
        </div>
      )}
    </div>
  );
};

export default CoachLayout3D;
