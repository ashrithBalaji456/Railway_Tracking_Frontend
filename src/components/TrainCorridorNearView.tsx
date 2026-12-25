import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Radio, AlertCircle, TrainFront } from 'lucide-react';
import { getTrainCorridor } from '../services/api';
import { formatDelayInHours, getDelayTextColorClass } from '../utils/liveStatusUtils';

export interface CorridorStation {
  stationCode: string;
  stationName: string;
  category?: string | null;
  sequenceNumber: number;
  distanceKm: number;
  isCurrentTrainHalt: boolean;
  isCurrentLocation: boolean;
  platformCount: number;
  platformSource: 'VERIFIED' | 'EXPANDED' | 'AUTO' | string;
  assignedPlatformForCurrent?: number | null;
  scheduledArrival?: string | null;
  scheduledDeparture?: string | null;
  actualOrExpectedTime?: string | null;
}

export interface CorridorTrain {
  trainNumber: string;
  trainName: string;
  trainType?: string | null;
  categoryBadge: string;
  relation: 'CURRENT' | 'AHEAD' | 'BEHIND' | 'CROSSING' | 'CROSSED' | string;
  directionSign: number; // +1 up (same dir), -1 down (opposite dir)
  corridorPos: number;   // 0 .. stations.length - 1
  trackStationCode?: string | null;
  nextStationCode?: string | null;
  locationLabel: string;
  status: string;
  delayMinutes?: number | null;
  platform?: string | null;
  timeLabel?: string | null;
  dataSource: 'CURRENT_LIVE' | 'LIVE_CACHE' | 'HUB_LIVE' | 'SCHEDULE_EST' | string;
}

export interface TrainCorridorPayload {
  trainNumber: string;
  trainName: string;
  trainType?: string | null;
  currentStationCode?: string | null;
  currentStationName?: string | null;
  focalHubCode?: string | null;
  focalHubName?: string | null;
  hubCacheHit: boolean;
  fetchedAtMs: number;
  stations: CorridorStation[];
  trains: CorridorTrain[];
}

interface TrainCorridorNearViewProps {
  trainNumber: string;
  centerStationCode?: string | null;
  journeyDate?: string;
}

const TOP_PAD = 60;
const BOTTOM_PAD = 60;
const SVG_WIDTH = 128;
const CENTER_X = SVG_WIDTH / 2;
const CARD_MIN_GAP = 86;
const CARD_TOP_MIN_Y = 48;

function format12h(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/am|pm/i.test(s)) return s.toUpperCase();
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2];
  if (Number.isNaN(h) || h < 0 || h > 23) return null;
  const period = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${min} ${period}`;
}

function categoryPillClass(badge: string): string {
  switch (badge) {
    case 'VB':
    case 'NB':
    case 'RAJ':
    case 'SHT':
    case 'DUR':
    case 'TEJ':
      return 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40';
    case 'MEMU':
    case 'DEMU':
    case 'EMU':
      return 'bg-orange-500/20 text-orange-200 border-orange-400/40';
    case 'SUF':
      return 'bg-amber-500/20 text-amber-200 border-amber-400/40';
    case 'PAS':
      return 'bg-slate-600/30 text-slate-200 border-slate-500/40';
    default:
      return 'bg-sky-500/20 text-sky-200 border-sky-400/40';
  }
}

function relationBadge(rel: string): { label: string; cls: string } {
  switch (rel) {
    case 'CURRENT':
      return { label: 'CURRENT', cls: 'bg-indigo-600 text-white border-indigo-400/50' };
    case 'AHEAD':
      return { label: 'AHEAD', cls: 'bg-sky-500/20 text-sky-200 border-sky-400/40' };
    case 'BEHIND':
      return { label: 'BEHIND', cls: 'bg-slate-700/80 text-slate-200 border-slate-500/40' };
    case 'CROSSING':
      return { label: 'CROSSING', cls: 'bg-rose-500/25 text-rose-200 border-rose-400/40' };
    case 'CROSSED':
      return { label: 'CROSSED', cls: 'bg-rose-950/60 text-rose-300/90 border-rose-700/40' };
    default:
      return { label: rel, cls: 'bg-slate-700 text-slate-200 border-slate-600' };
  }
}

function delaySummary(delayMinutes?: number | null): { text: string; cls: string } | null {
  if (delayMinutes == null) return null;
  if (delayMinutes === 0) return { text: 'On Time', cls: 'text-slate-400' };
  if (delayMinutes < 0) {
    return {
      text: `${formatDelayInHours(Math.abs(delayMinutes))} early`,
      cls: 'text-sky-300',
    };
  }
  return {
    text: `${formatDelayInHours(delayMinutes)} late`,
    cls: getDelayTextColorClass(delayMinutes),
  };
}

/**
 * Generates vertical sleeper-track coordinates so both stations and trains align accurately.
 * Lower corridorPos sits near the bottom; higher corridorPos moves UP toward destination.
 */
function buildSleeperYs(y1: number, y2: number, step = 9): number[] {
  const top = Math.min(y1, y2);
  const bot = Math.max(y1, y2);
  const out: number[] = [];
  for (let y = top + step; y < bot - 2; y += step) {
    out.push(y);
  }
  return out;
}

export default function TrainCorridorNearView({
  trainNumber,
  centerStationCode,
  journeyDate,
}: TrainCorridorNearViewProps) {
  const navigate = useNavigate();
  const [data, setData] = useState<TrainCorridorPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const currentCardRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledRef = useRef(false);

  const prevTrainNumberRef = useRef<string | null>(null);

  const loadCorridor = useCallback(
    async (isManual = false) => {
      const trainChanged = prevTrainNumberRef.current !== trainNumber;
      prevTrainNumberRef.current = trainNumber;
      if (isManual || !trainChanged) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await getTrainCorridor(
          trainNumber,
          centerStationCode || undefined,
          4,
          journeyDate || undefined
        );
        const payload = (res?.data?.data ?? res?.data ?? res) as TrainCorridorPayload;
        if (payload && Array.isArray(payload.stations)) {
          setData(payload);
        } else {
          setError('Corridor crossing data is temporarily unavailable.');
        }
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            'Unable to load nearby crossing trains right now. Please try again.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [trainNumber, centerStationCode, journeyDate]
  );

  useEffect(() => {
    hasAutoScrolledRef.current = false;
  }, [trainNumber]);

  useEffect(() => {
    loadCorridor(false);
  }, [loadCorridor]);

  const stations = data?.stations || [];
  const trains = data?.trains || [];

  // Distance-proportional Y coordinates (bottom -> top) with gentle sqrt scaling (88..200px per segment)
  const { stationYs, totalHeight, segKms } = useMemo(() => {
    if (stations.length === 0) {
      return { stationYs: [] as number[], totalHeight: 360, segKms: [] as number[] };
    }
    if (stations.length === 1) {
      return { stationYs: [180], totalHeight: 360, segKms: [] as number[] };
    }
    const gaps: number[] = [];
    const kms: number[] = [];
    for (let i = 0; i < stations.length - 1; i++) {
      const d = Math.max(0, (stations[i + 1].distanceKm || 0) - (stations[i].distanceKm || 0));
      kms.push(d);
      const px = d > 0 ? Math.round(Math.max(92, Math.min(200, 82 + Math.sqrt(d) * 14))) : 114;
      gaps.push(px);
    }
    // Index n-1 sits at TOP_PAD; index 0 sits at the bottom
    const ys = new Array<number>(stations.length).fill(TOP_PAD);
    for (let i = stations.length - 2; i >= 0; i--) {
      ys[i] = ys[i + 1] + gaps[i];
    }
    return {
      stationYs: ys,
      totalHeight: Math.max(360, ys[0] + BOTTOM_PAD),
      segKms: kms,
    };
  }, [stations]);

  const yForPos = useCallback(
    (pos: number) => {
      if (stationYs.length === 0) return totalHeight / 2;
      if (stationYs.length === 1) return stationYs[0];
      const clamped = Math.max(0, Math.min(stationYs.length - 1, pos));
      const lo = Math.floor(clamped);
      const hi = Math.min(stationYs.length - 1, lo + 1);
      const frac = clamped - lo;
      return stationYs[lo] + (stationYs[hi] - stationYs[lo]) * frac;
    },
    [stationYs, totalHeight]
  );

  // De-overlap left-side cards cleanly with BOTH top floor (never negative!) and dynamic bottom growth.
  // Also offset same-track overlapping pins sideways so two trains at the same station stay legible.
  const positionedTrains = useMemo(() => {
    const mainUpX = CENTER_X - 12;
    const mainDownX = CENTER_X + 12;
    const raw = trains
      .map((t) => {
        const trackY = yForPos(t.corridorPos);
        const isOpp = t.directionSign < 0;
        const basePinX = isOpp ? mainDownX : mainUpX;
        return { train: t, trackY, cardY: trackY, pinX: basePinX, pillShiftY: 0 };
      })
      .sort((a, b) => a.trackY - b.trackY);

    // Offset colliding arrow pins on the same side of the track (handles 2, 3+ trains cleanly)
    for (let i = 1; i < raw.length; i++) {
      const isOpp = raw[i].train.directionSign < 0;
      let lane = 0;
      for (let j = i - 1; j >= 0; j--) {
        const sameSide = (raw[j].train.directionSign < 0) === isOpp;
        if (sameSide && Math.abs(raw[i].trackY - raw[j].trackY) < 28) {
          lane++;
        }
      }
      if (lane > 0) {
        const cappedLane = Math.min(lane, 2);
        raw[i].pinX = isOpp ? mainDownX + cappedLane * 16 : mainUpX - cappedLane * 16;
        raw[i].pillShiftY = isOpp ? cappedLane * 12 : -cappedLane * 12;
      }
    }

    // Pass 1: push overlapping cards downward
    for (let i = 1; i < raw.length; i++) {
      if (raw[i].cardY - raw[i - 1].cardY < CARD_MIN_GAP) {
        raw[i].cardY = raw[i - 1].cardY + CARD_MIN_GAP;
      }
    }
    // Pass 2: pull slightly upward if trailing cards exceed totalHeight
    const maxAllowed = totalHeight - 48;
    if (raw.length > 0 && raw[raw.length - 1].cardY > maxAllowed) {
      raw[raw.length - 1].cardY = maxAllowed;
      for (let i = raw.length - 2; i >= 0; i--) {
        if (raw[i + 1].cardY - raw[i].cardY < CARD_MIN_GAP) {
          raw[i].cardY = raw[i + 1].cardY - CARD_MIN_GAP;
        }
      }
    }
    // Pass 3 (bug fix): enforce strict top floor so 10-12+ clustered cards NEVER clip above y=0
    if (raw.length > 0 && raw[0].cardY < CARD_TOP_MIN_Y) {
      raw[0].cardY = CARD_TOP_MIN_Y;
      for (let i = 1; i < raw.length; i++) {
        if (raw[i].cardY - raw[i - 1].cardY < CARD_MIN_GAP) {
          raw[i].cardY = raw[i - 1].cardY + CARD_MIN_GAP;
        }
      }
    }
    return raw;
  }, [trains, yForPos, totalHeight]);

  // Expand SVG height if de-overlapped cards need extra breathing room
  const effectiveHeight = useMemo(() => {
    if (positionedTrains.length === 0) return totalHeight;
    const lowestCard = Math.max(...positionedTrains.map((p) => p.cardY));
    return Math.max(totalHeight, lowestCard + 56);
  }, [positionedTrains, totalHeight]);

  useEffect(() => {
    if (!hasAutoScrolledRef.current && currentCardRef.current && stations.length > 0) {
      hasAutoScrolledRef.current = true;
      currentCardRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [stations.length, positionedTrains.length]);

  const counts = useMemo(() => {
    let ahead = 0, behind = 0, crossing = 0;
    for (const t of trains) {
      if (t.relation === 'AHEAD') ahead++;
      else if (t.relation === 'BEHIND') behind++;
      else if (t.relation === 'CROSSING' || t.relation === 'CROSSED') crossing++;
    }
    return { ahead, behind, crossing };
  }, [trains]);

  // Track layout helpers: mainline has 2 tracks (-12, +12). Stations with >2 platforms branch smoothly outward (up to 6 drawn loops).
  const trackXsForCount = (platformCount: number): number[] => {
    const visual = Math.max(2, Math.min(6, platformCount));
    if (visual === 2) return [CENTER_X - 12, CENTER_X + 12];
    const spacing = visual <= 4 ? 14 : 11;
    const half = ((visual - 1) * spacing) / 2;
    return Array.from({ length: visual }, (_, i) => CENTER_X - half + i * spacing);
  };

  if (loading && !data) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 flex flex-col items-center justify-center gap-3 text-slate-300">
        <RefreshCw className="w-6 h-6 animate-spin text-indigo-400" />
        <p className="text-sm font-medium">Loading live corridor & crossing trains…</p>
        <p className="text-xs text-slate-500">Uses cached hub live board + local corridor timetable (quota-safe)</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-slate-900 border border-amber-900/40 rounded-xl p-6 text-center space-y-3">
        <AlertCircle className="w-7 h-7 text-amber-400 mx-auto" />
        <p className="text-sm text-amber-200">{error}</p>
        <button
          onClick={() => loadCorridor(true)}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const mainUpX = CENTER_X - 12;
  const mainDownX = CENTER_X + 12;
  const lastUpdatedStr = data?.fetchedAtMs
    ? new Date(data.fetchedAtMs).toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).toUpperCase()
    : null;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      {/* Top Status Bar */}
      <div className="border-b border-slate-800 px-3 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 bg-slate-950/60">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-100">
            <Radio className="w-4 h-4 text-sky-400" />
            <span>Corridor &amp; Crossings</span>
          </div>
          {data?.focalHubCode && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">
              Hub: <strong className="text-slate-100">{data.focalHubName || data.focalHubCode}</strong> ({data.focalHubCode})
              {data.hubCacheHit ? ' • cached' : ' • live'}
            </span>
          )}
          {lastUpdatedStr && (
            <span className="text-[11px] text-slate-500">Updated {lastUpdatedStr}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 font-semibold">
            {counts.ahead} Ahead
          </span>
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300 font-semibold">
            {counts.crossing} Crossing
          </span>
          {counts.behind > 0 && (
            <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 font-semibold">
              {counts.behind} Behind
            </span>
          )}
          <button
            onClick={() => loadCorridor(true)}
            disabled={refreshing}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer disabled:opacity-60"
            title="Refresh corridor view (uses 5-min hub cache)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Compact Legend + Data Honesty Notice */}
      <div className="px-3 sm:px-5 py-2 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="text-sky-400">▲</span> Same dir (ahead/behind)</span>
          <span className="inline-flex items-center gap-1"><span className="text-rose-400">▼</span> Crossing (opposite)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-indigo-400 inline-block" /> Your train</span>
        </div>
        <span className="text-[10px] text-slate-500">
          <strong className="text-slate-300">LIVE</strong> = hub/cache telemetry · <strong className="text-slate-300">EST</strong> = timetable estimate
        </span>
      </div>

      {stations.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-400">
          <TrainFront className="w-7 h-7 mx-auto mb-2 text-slate-600" />
          No corridor stations loaded for this train yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div
            className="relative mx-auto min-w-[430px] sm:min-w-0 max-w-[780px] px-2 sm:px-4"
            style={{ height: effectiveHeight }}
          >
            {/* Left column: clickable train cards */}
            <div className="absolute left-2 sm:left-4 top-0 bottom-0 w-[162px] sm:w-[248px] z-20">
              {positionedTrains.map(({ train: t, cardY }) => {
                const isCurrent = t.relation === 'CURRENT';
                const rel = relationBadge(t.relation);
                const dInfo = delaySummary(t.delayMinutes);
                const time12 = format12h(t.timeLabel);
                const isEst = t.dataSource === 'SCHEDULE_EST';

                return (
                  <div
                    key={t.trainNumber}
                    ref={isCurrent ? currentCardRef : undefined}
                    onClick={() => {
                      if (!isCurrent) navigate(`/trains/${encodeURIComponent(t.trainNumber)}`);
                    }}
                    className={`absolute left-0 right-0 -translate-y-1/2 rounded-lg border px-2 py-1.5 transition-all ${
                      isCurrent
                        ? 'bg-indigo-950/90 border-indigo-400/70 shadow-lg shadow-indigo-500/20 ring-1 ring-indigo-400/40'
                        : 'bg-slate-950/95 border-slate-700/85 hover:border-sky-400/60 hover:bg-slate-900 cursor-pointer shadow-md'
                    }`}
                    style={{ top: cardY }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[9px] font-bold px-1 py-0.5 rounded border leading-none ${categoryPillClass(t.categoryBadge)}`}>
                        {t.categoryBadge}
                      </span>
                      <span className="text-[11px] sm:text-xs font-extrabold text-slate-100 tabular-nums">
                        {t.trainNumber}
                      </span>
                      {t.platform && (
                        <span className="ml-auto text-[9px] font-bold px-1 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 leading-none">
                          PF {t.platform}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] sm:text-[11px] font-medium text-slate-300 truncate mt-0.5">
                      {t.trainName}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      <span className={`text-[8px] sm:text-[9px] font-bold px-1 py-0.5 rounded border leading-none ${rel.cls}`}>
                        {rel.label}
                      </span>
                      {dInfo && (
                        <span className={`text-[9px] sm:text-[10px] font-semibold ${dInfo.cls}`}>
                          {dInfo.text}
                        </span>
                      )}
                      {!dInfo && time12 && (
                        <span className="text-[9px] text-slate-400">{time12}</span>
                      )}
                      <span
                        className={`ml-auto text-[8px] font-bold px-1 py-0.5 rounded leading-none ${
                          isEst
                            ? 'bg-slate-800 text-slate-400 border border-slate-700'
                            : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        }`}
                      >
                        {isEst ? 'EST' : 'LIVE'}
                      </span>
                    </div>
                    <div className="text-[9px] text-slate-400 truncate mt-0.5">
                      {t.locationLabel}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Center SVG schematic: vertical double-track mainline + dynamically expanded station loops */}
            <div
              className="absolute top-0 bottom-0 left-[172px] sm:left-[262px] z-10 pointer-events-none"
              style={{ width: SVG_WIDTH }}
            >
              <svg width={SVG_WIDTH} height={effectiveHeight} className="block overflow-visible">
                {/* Continuous mainline UP & DOWN rails with cross-ties */}
                {stations.length > 1 && (
                  <g>
                    {buildSleeperYs(yForPos(stations.length - 1), yForPos(0), 9).map((sy) => (
                      <g key={`sl-${sy}`} stroke="#334155" strokeWidth="1.2" opacity="0.65">
                        <line x1={mainUpX - 3.5} y1={sy} x2={mainUpX + 3.5} y2={sy} />
                        <line x1={mainDownX - 3.5} y1={sy} x2={mainDownX + 3.5} y2={sy} />
                      </g>
                    ))}
                    <line
                      x1={mainUpX}
                      y1={yForPos(stations.length - 1) - 18}
                      x2={mainUpX}
                      y2={yForPos(0) + 18}
                      stroke="#64748b"
                      strokeWidth="2.2"
                    />
                    <line
                      x1={mainDownX}
                      y1={yForPos(stations.length - 1) - 18}
                      x2={mainDownX}
                      y2={yForPos(0) + 18}
                      stroke="#64748b"
                      strokeWidth="2.2"
                    />
                  </g>
                )}

                {/* Per-station expanded loops (based on verified count or real observed PF assignments) */}
                {stations.map((s, idx) => {
                  const y = yForPos(idx);
                  const loopXs = trackXsForCount(s.platformCount);
                  const hasLoops = loopXs.length > 2;
                  return (
                    <g key={s.stationCode}>
                      {hasLoops &&
                        loopXs.map((lx, li) => {
                          if (Math.abs(lx - mainUpX) < 3 || Math.abs(lx - mainDownX) < 3) return null;
                          const anchorX = lx < CENTER_X ? mainUpX : mainDownX;
                          return (
                            <g key={`${s.stationCode}-lp-${li}`}>
                              {buildSleeperYs(y - 24, y + 24, 8).map((sy) => (
                                <line
                                  key={`lsl-${li}-${sy}`}
                                  x1={lx - 3}
                                  y1={sy}
                                  x2={lx + 3}
                                  y2={sy}
                                  stroke="#334155"
                                  strokeWidth="1"
                                  opacity="0.55"
                                />
                              ))}
                              <path
                                d={`M ${anchorX} ${y - 42} C ${anchorX} ${y - 32}, ${lx} ${y - 30}, ${lx} ${y - 22} L ${lx} ${y + 22} C ${lx} ${y + 30}, ${anchorX} ${y + 32}, ${anchorX} ${y + 42}`}
                                fill="none"
                                stroke={s.isCurrentLocation ? '#818cf8' : '#475569'}
                                strokeWidth="1.7"
                              />
                            </g>
                          );
                        })}

                      {/* Station center marker */}
                      {s.isCurrentLocation && (
                        <circle cx={CENTER_X} cy={y} r="11" fill="#6366f1" opacity="0.25" />
                      )}
                      <circle
                        cx={CENTER_X}
                        cy={y}
                        r={s.isCurrentTrainHalt ? 6.5 : 4.5}
                        fill="#0f172a"
                        stroke={s.isCurrentLocation ? '#a5b4fc' : s.isCurrentTrainHalt ? '#cbd5e1' : '#64748b'}
                        strokeWidth={s.isCurrentLocation ? 2.5 : 2}
                      />
                      <circle
                        cx={CENTER_X}
                        cy={y}
                        r={s.isCurrentTrainHalt ? 2.2 : 1.5}
                        fill={s.isCurrentLocation ? '#c7d2fe' : '#e2e8f0'}
                      />
                    </g>
                  );
                })}

                {/* Distance labels between consecutive stations */}
                {segKms.map((km, i) => {
                  if (km <= 0) return null;
                  const midY = (stationYs[i] + stationYs[i + 1]) / 2;
                  return (
                    <g key={`km-${i}`}>
                      <rect
                        x={CENTER_X - 18}
                        y={midY - 7}
                        width="36"
                        height="13"
                        rx="3"
                        fill="#020617"
                        opacity="0.82"
                      />
                      <text
                        x={CENTER_X}
                        y={midY + 2}
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize="7.5"
                        fontWeight="600"
                        fontFamily="ui-monospace, monospace"
                      >
                        {km >= 10 ? `${Math.round(km)}km` : `${km.toFixed(1)}km`}
                      </text>
                    </g>
                  );
                })}

                {/* Train connector lines + directional arrows */}
                {positionedTrains.map(({ train: t, trackY, cardY, pinX, pillShiftY }) => {
                  const isCurrent = t.relation === 'CURRENT';
                  const isOpp = t.directionSign < 0;
                  const fill = isCurrent ? '#818cf8' : isOpp ? '#f43f5e' : '#38bdf8';
                  const pillTopY = isOpp ? trackY + 9 + pillShiftY : trackY - 21 + pillShiftY;

                  return (
                    <g key={`pin-${t.trainNumber}`}>
                      {/* Dashed connector from left card to track pin */}
                      <line
                        x1={-4}
                        y1={cardY}
                        x2={pinX - (isCurrent ? 9 : 7)}
                        y2={trackY}
                        stroke={fill}
                        strokeWidth="1"
                        strokeDasharray="3 2"
                        opacity="0.55"
                      />
                      {/* Directional triangle pin */}
                      {isOpp ? (
                        <polygon
                          points={`${pinX},${trackY + 8} ${pinX - 6.5},${trackY - 5} ${pinX + 6.5},${trackY - 5}`}
                          fill={fill}
                          stroke="#020617"
                          strokeWidth="1.2"
                        />
                      ) : (
                        <polygon
                          points={`${pinX},${trackY - 8} ${pinX - 6.5},${trackY + 5} ${pinX + 6.5},${trackY + 5}`}
                          fill={fill}
                          stroke="#020617"
                          strokeWidth="1.2"
                        />
                      )}
                      {/* Mini train number pill */}
                      <rect
                        x={pinX - 18}
                        y={pillTopY}
                        width="36"
                        height="12"
                        rx="3"
                        fill={isCurrent ? '#312e81' : '#020617'}
                        stroke={fill}
                        strokeWidth="0.9"
                        opacity="0.95"
                      />
                      <text
                        x={pinX}
                        y={pillTopY + 9}
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize="7.5"
                        fontWeight="700"
                        fontFamily="ui-monospace, monospace"
                      >
                        {t.trainNumber}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Right column: station names, codes & verified/auto-expanded PF count badges */}
            <div className="absolute right-2 sm:right-4 top-0 bottom-0 left-[306px] sm:left-[396px] z-10">
              {stations.map((s, idx) => {
                const y = yForPos(idx);
                const t12 = format12h(s.actualOrExpectedTime || s.scheduledArrival || s.scheduledDeparture);
                return (
                  <div
                    key={`lbl-${s.stationCode}`}
                    className="absolute left-0 right-0 -translate-y-1/2 pr-1"
                    style={{ top: y }}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] sm:text-sm font-bold leading-tight truncate ${
                          s.isCurrentLocation
                            ? 'text-indigo-200'
                            : s.isCurrentTrainHalt
                            ? 'text-slate-100'
                            : 'text-slate-400'
                        }`}
                      >
                        {s.stationName}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                      <span className="text-[10px] font-mono text-slate-500">{s.stationCode}</span>
                      {s.platformSource === 'VERIFIED' && (
                        <span className="text-[9px] px-1 py-0.25 rounded bg-slate-800 border border-slate-700 text-slate-300 font-semibold">
                          {s.platformCount} PF
                        </span>
                      )}
                      {s.platformSource === 'EXPANDED' && (
                        <span
                          className="text-[9px] px-1 py-0.25 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-semibold"
                          title="Auto-expanded from live assigned platform"
                        >
                          {s.platformCount}+ PF
                        </span>
                      )}
                      {s.assignedPlatformForCurrent && (
                        <span className="text-[9px] px-1 py-0.25 rounded bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 font-semibold">
                          PF {s.assignedPlatformForCurrent}
                        </span>
                      )}
                      {t12 && (
                        <span className="text-[9px] text-slate-500">{t12}</span>
                      )}
                    </div>
                    {s.isCurrentLocation && (
                      <div className="text-[9px] font-extrabold tracking-wider text-indigo-400 uppercase mt-0.5">
                        Current Location
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {counts.ahead === 0 && counts.behind === 0 && counts.crossing === 0 && stations.length > 0 && !loading && (
        <div className="px-4 py-3 border-t border-slate-800 text-center text-xs text-slate-400 bg-slate-950/50">
          No other active trains detected in this ±4 station window right now. Try refreshing as the train approaches a junction.
        </div>
      )}
    </div>
  );
}
