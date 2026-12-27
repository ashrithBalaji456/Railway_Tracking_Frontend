import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Radio, AlertCircle, TrainFront } from 'lucide-react';
import { getTrainCorridor } from '../services/api';
import { formatDelayInHours, getDelayTextColorClass } from '../utils/liveStatusUtils';

export interface CorridorSegment {
  fromCode: string;
  toCode: string;
  trackCount: number; // 1, 2, 3, or 4
  trackSource: 'OSM' | 'LIVE_EXPANDED' | 'AUTO' | string;
}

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
  dataSource: 'CURRENT_LIVE' | 'GPS_LIVE' | 'LIVE_CACHE' | 'HUB_LIVE' | 'SCHEDULE_EST' | string;
}

export interface CorridorGpsOverride {
  segmentStartCode: string;
  segmentEndCode: string;
  segmentProgress: number; // 0 .. 1
  isAtStation: boolean;
  speedKmph: number;
  estimatedDelayMinutes?: number | null;
  locationLabel?: string | null;
}

export interface CorridorBranchTrain {
  trainNumber: string;
  trainName: string;
  categoryBadge: string;
  branchDirection: 'INBOUND' | 'OUTBOUND' | string;
  stationCode: string;
  stationName: string;
  locationLabel: string;
  status: string;
  delayMinutes?: number | null;
  platform?: string | null;
  timeLabel?: string | null;
  dataSource: string;
  mergeEtaNote?: string | null;
}

export interface CorridorBranch {
  junctionCode: string;
  branchLabel: string;
  side: 'LEFT' | 'RIGHT' | string;
  towardStationCode: string;
  trains: CorridorBranchTrain[];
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
  segments?: CorridorSegment[];
  branches?: CorridorBranch[];
}

export type CorridorInactiveReason =
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NOT_STARTED'
  | 'FUTURE_DATE'
  | 'RESCHEDULED_WAITING'
  | 'SHORT_ORIGIN_WAITING'
  | 'DIVERTED';

interface TrainCorridorNearViewProps {
  trainNumber: string;
  centerStationCode?: string | null;
  journeyDate?: string;
  inactiveReason?: CorridorInactiveReason | null;
  destinationLabel?: string | null;
  inactiveDetail?: string | null;
  gpsOverride?: CorridorGpsOverride | null;
}

const TOP_PAD = 66;
const BOTTOM_PAD = 66;
const SVG_WIDTH = 152;
const CENTER_X = 62;
const CARD_MIN_GAP = 104;
const CARD_TOP_MIN_Y = 54;
const LOOP_HALF = 20;     // Straight platform rail inside every station: y - 20 .. y + 20
const THROAT_LEN = 26;    // Smooth turnout S-curve zone: y ± 20 .. y ± 46

/** Surjective smooth turnout matching: guarantees EVERY rail on both sides connects with ZERO dead ends. */
function buildTurnoutPairs(fromXs: number[], toXs: number[]): Array<[number, number]> {
  const seen = new Set<string>();
  const pairs: Array<[number, number]> = [];
  const push = (a: number, b: number) => {
    const k = `${a.toFixed(1)}->${b.toFixed(1)}`;
    if (!seen.has(k)) {
      seen.add(k);
      pairs.push([a, b]);
    }
  };
  for (const fx of fromXs) push(fx, nearestX(fx, toXs));
  for (const tx of toXs) push(nearestX(tx, fromXs), tx);
  return pairs;
}

/** Exact X coordinates for 1, 2, 3, or 4 physical block-section rails. */
function segmentTrackXs(trackCount: number): number[] {
  const n = Math.max(1, Math.min(4, Math.round(trackCount || 2)));
  if (n === 1) return [CENTER_X];
  if (n === 2) return [CENTER_X - 12, CENTER_X + 12];
  if (n === 3) return [CENTER_X - 20, CENTER_X, CENTER_X + 20];
  return [CENTER_X - 24, CENTER_X - 8, CENTER_X + 8, CENTER_X + 24];
}

/** Exact X coordinates for station loops (always >= 2 so crossings happen inside single-line stations). */
function stationLoopXs(platformCount: number): number[] {
  const visual = Math.max(2, Math.min(6, Math.round(platformCount || 2)));
  if (visual === 2) return [CENTER_X - 12, CENTER_X + 12];
  const spacing = visual <= 4 ? 14 : 11;
  const half = ((visual - 1) * spacing) / 2;
  return Array.from({ length: visual }, (_, i) => CENTER_X - half + i * spacing);
}

function nearestX(target: number, candidates: number[]): number {
  let best = candidates[0];
  let bestD = Math.abs(candidates[0] - target);
  for (let i = 1; i < candidates.length; i++) {
    const d = Math.abs(candidates[i] - target);
    if (d < bestD) {
      bestD = d;
      best = candidates[i];
    }
  }
  return best;
}

function format12h(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const prefixMatch = s.match(/^(Exp\s+|Sch\s+|Act\s+)/i);
  const prefix = prefixMatch ? `${prefixMatch[1].trim()} ` : '';
  const body = prefixMatch ? s.slice(prefixMatch[0].length).trim() : s;
  if (/am|pm/i.test(body)) return `${prefix}${body.toUpperCase()}`;
  const m = body.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2];
  if (Number.isNaN(h) || h < 0 || h > 23) return null;
  const period = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${prefix}${h}:${min} ${period}`;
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
    case 'MMTS':
    case 'SUB':
      return 'bg-teal-500/20 text-teal-200 border-teal-400/40';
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
    return { text: `${formatDelayInHours(Math.abs(delayMinutes))} early`, cls: 'text-sky-300' };
  }
  return { text: `${formatDelayInHours(delayMinutes)} late`, cls: getDelayTextColorClass(delayMinutes) };
}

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
  inactiveReason = null,
  destinationLabel,
  inactiveDetail = null,
  gpsOverride = null,
}: TrainCorridorNearViewProps) {
  const navigate = useNavigate();
  const [data, setData] = useState<TrainCorridorPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(1);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const currentCardRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledRef = useRef(false);
  const prevTrainNumberRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const centerCodeRef = useRef<string | undefined>(centerStationCode || undefined);
  const fetchedCenterCodeRef = useRef<string>('');
  const lastEdgeAttemptRef = useRef<string>('');
  const isGpsMode = Boolean(gpsOverride?.segmentStartCode);

  centerCodeRef.current = centerStationCode || undefined;

  const loadCorridor = useCallback(
    async (isManual = false, explicitCenter?: string) => {
      const reqId = ++loadSeqRef.current;
      if (inactiveReason) {
        setLoading(false);
        setRefreshing(false);
        setError('');
        setData(null);
        return;
      }
      const targetCenter = (explicitCenter ?? centerCodeRef.current ?? '').trim().toUpperCase() || undefined;
      const trainChanged = prevTrainNumberRef.current !== trainNumber;
      prevTrainNumberRef.current = trainNumber;
      if (isManual || !trainChanged) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await getTrainCorridor(
          trainNumber,
          targetCenter,
          5,
          journeyDate || undefined
        );
        if (reqId !== loadSeqRef.current) return;
        const payload = (res?.data?.data ?? res?.data ?? res) as TrainCorridorPayload;
        if (payload && Array.isArray(payload.stations)) {
          fetchedCenterCodeRef.current =
            (targetCenter || payload.currentStationCode || '').trim().toUpperCase();
          setData(payload);
        } else {
          setError('Corridor crossing data is temporarily unavailable.');
        }
      } catch (err: any) {
        if (reqId !== loadSeqRef.current) return;
        setError(
          err?.response?.data?.message ||
            'Unable to load nearby crossing trains right now. Please try again.'
        );
      } finally {
        if (reqId === loadSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [trainNumber, journeyDate, inactiveReason]
  );

  useEffect(() => {
    hasAutoScrolledRef.current = false;
    fetchedCenterCodeRef.current = '';
    lastEdgeAttemptRef.current = '';
  }, [trainNumber]);

  useEffect(() => {
    loadCorridor(false, centerCodeRef.current);
  }, [loadCorridor]);

  // Slide the ±5 station window forward only when needed:
  // - Outside GPS mode: fetch whenever centerStationCode changes (existing behavior)
  // - In GPS mode: keep 0 extra calls while >= 2 stops remain ahead & behind inside the loaded window;
  //   silently refresh once per edge stop (<= 1 stop from edge) or if train jumps outside the window.
  useEffect(() => {
    if (inactiveReason) return;
    const normCenter = (centerStationCode || '').trim().toUpperCase();
    if (!normCenter || normCenter === fetchedCenterCodeRef.current) return;

    if (!isGpsMode) {
      loadCorridor(false, normCenter);
      return;
    }

    const loadedStations = data?.stations || [];
    if (loadedStations.length === 0) return;
    // Duplicate-station safe: stay quiet if ANY occurrence of normCenter lies inside the comfort zone
    const insideComfortZone = loadedStations.some(
      (s, i) =>
        (s.stationCode || '').trim().toUpperCase() === normCenter &&
        i >= 2 &&
        i <= loadedStations.length - 3
    );
    if (insideComfortZone) return;

    if (lastEdgeAttemptRef.current === normCenter) return;
    lastEdgeAttemptRef.current = normCenter;
    loadCorridor(false, normCenter);
  }, [centerStationCode, isGpsMode, data?.stations, inactiveReason, loadCorridor]);

  const rawStations = data?.stations || [];
  const rawTrains = data?.trains || [];

  // Overlay live onboard GPS position directly onto the loaded corridor (0 network calls, 60fps glide)
  const { stations, trains, gpsSynced } = useMemo(() => {
    if (!gpsOverride?.segmentStartCode || rawStations.length === 0) {
      return { stations: rawStations, trains: rawTrains, gpsSynced: false };
    }
    const startCode = gpsOverride.segmentStartCode.trim().toUpperCase();
    const endCode = (gpsOverride.segmentEndCode || '').trim().toUpperCase();
    const ownCurr = rawTrains.find((t) => t.relation === 'CURRENT');
    const approxPos = ownCurr ? ownCurr.corridorPos : rawStations.findIndex((s) => s.isCurrentLocation);
    let startIdx = -1;
    let bestStartDist = Infinity;
    for (let i = 0; i < rawStations.length; i++) {
      if ((rawStations[i].stationCode || '').trim().toUpperCase() !== startCode) continue;
      const dist = approxPos >= 0 ? Math.abs(i - approxPos) : i;
      if (dist < bestStartDist) {
        bestStartDist = dist;
        startIdx = i;
      }
    }
    if (startIdx < 0) {
      return { stations: rawStations, trains: rawTrains, gpsSynced: false };
    }
    const endIdxRaw = endCode
      ? rawStations.findIndex((s, i) => i > startIdx && (s.stationCode || '').trim().toUpperCase() === endCode)
      : -1;
    const endIdx = endIdxRaw > startIdx ? endIdxRaw : -1;
    const progress = Math.max(0, Math.min(1, Number.isFinite(gpsOverride.segmentProgress) ? gpsOverride.segmentProgress : 0));
    const continuousPos =
      endIdx > startIdx ? startIdx + progress * (endIdx - startIdx) : startIdx;
    const clampedPos = Math.max(0, Math.min(rawStations.length - 1, continuousPos));
    const snappedAtEnd = gpsOverride.isAtStation && endIdx > startIdx && progress >= 0.92;
    const activeStationIdx = snappedAtEnd ? endIdx : startIdx;

    const updatedStations = rawStations.map((s, idx) => ({
      ...s,
      isCurrentLocation: idx === activeStationIdx,
    }));

    const fromName = (rawStations[startIdx]?.stationName || startCode).toUpperCase();
    const toName = endIdx >= 0 ? (rawStations[endIdx]?.stationName || endCode).toUpperCase() : '';
    const gpsLocationLabel = gpsOverride.isAtStation
      ? `At ${rawStations[activeStationIdx]?.stationName || startCode}`.toUpperCase()
      : toName
      ? `${fromName} – ${toName}`
      : `At ${fromName}`;
    const gpsStatus = gpsOverride.isAtStation ? 'AT_STATION' : 'DEPARTED';
    const gpsDelay =
      typeof gpsOverride.estimatedDelayMinutes === 'number' && Number.isFinite(gpsOverride.estimatedDelayMinutes)
        ? Math.round(gpsOverride.estimatedDelayMinutes)
        : undefined;

    let foundOwn = false;
    const updatedTrains = rawTrains.map((t) => {
      if (t.relation === 'CURRENT') {
        foundOwn = true;
        return {
          ...t,
          corridorPos: clampedPos,
          trackStationCode: rawStations[activeStationIdx]?.stationCode || startCode,
          nextStationCode: endIdx >= 0 ? rawStations[endIdx]?.stationCode : t.nextStationCode,
          locationLabel: gpsLocationLabel,
          status: gpsStatus,
          delayMinutes: gpsDelay !== undefined ? gpsDelay : t.delayMinutes,
          dataSource: 'GPS_LIVE',
        };
      }
      // Keep Ahead/Behind and Crossing/Crossed badges accurate as GPS passes a train
      const isOpp = t.directionSign < 0;
      const newRel = isOpp
        ? t.corridorPos >= clampedPos
          ? 'CROSSING'
          : 'CROSSED'
        : t.corridorPos >= clampedPos - 0.02
        ? 'AHEAD'
        : 'BEHIND';
      return newRel !== t.relation ? { ...t, relation: newRel } : t;
    });

    if (!foundOwn) {
      updatedTrains.push({
        trainNumber: data?.trainNumber || trainNumber,
        trainName: data?.trainName || `Train ${trainNumber}`,
        trainType: data?.trainType || null,
        categoryBadge: 'TRN',
        relation: 'CURRENT',
        directionSign: 1,
        corridorPos: clampedPos,
        trackStationCode: rawStations[activeStationIdx]?.stationCode || startCode,
        nextStationCode: endIdx >= 0 ? rawStations[endIdx]?.stationCode : null,
        locationLabel: gpsLocationLabel,
        status: gpsStatus,
        delayMinutes: gpsDelay ?? null,
        platform: null,
        timeLabel: null,
        dataSource: 'GPS_LIVE',
      });
    }

    return { stations: updatedStations, trains: updatedTrains, gpsSynced: true };
  }, [rawStations, rawTrains, gpsOverride, data?.trainNumber, data?.trainName, data?.trainType, trainNumber]);
  const segments = useMemo<CorridorSegment[]>(() => {
    if (data?.segments && data.segments.length === Math.max(0, stations.length - 1)) {
      return data.segments;
    }
    const fallback: CorridorSegment[] = [];
    for (let i = 0; i < stations.length - 1; i++) {
      fallback.push({
        fromCode: stations[i].stationCode,
        toCode: stations[i + 1].stationCode,
        trackCount: 2,
        trackSource: 'AUTO',
      });
    }
    return fallback;
  }, [data?.segments, stations]);

  const branches = data?.branches || [];
  const hasLeftBranch = useMemo(() => branches.some((b) => b.side === 'LEFT'), [branches]);
  const hasRightBranch = useMemo(() => branches.some((b) => b.side === 'RIGHT'), [branches]);
  const hasLeftActive = useMemo(() => branches.some((b) => b.side === 'LEFT' && (b.trains?.length || 0) > 0), [branches]);
  const hasRightActive = useMemo(() => branches.some((b) => b.side === 'RIGHT' && (b.trains?.length || 0) > 0), [branches]);
  const rightBranchJunctionSet = useMemo(
    () => new Set(branches.filter((b) => b.side === 'RIGHT').map((b) => b.junctionCode.trim().toUpperCase())),
    [branches]
  );
  const leftBranchJunctionSet = useMemo(
    () => new Set(branches.filter((b) => b.side === 'LEFT').map((b) => b.junctionCode.trim().toUpperCase())),
    [branches]
  );

  // Grow straight platform blocks taller ONLY at heavily crowded hubs (>= 5 trains at one station)
  // so every arrow sits cleanly inside straight platform rails without spilling onto turnout throats.
  const loopHalves = useMemo(() => {
    const countsByIdx = new Array<number>(stations.length).fill(0);
    for (const t of trains) {
      const idx = Math.max(0, Math.min(stations.length - 1, Math.round(t.corridorPos)));
      if (Math.abs(t.corridorPos - idx) <= 0.16) countsByIdx[idx]++;
    }
    return countsByIdx.map((cnt) => (cnt >= 5 ? Math.min(48, LOOP_HALF + (cnt - 4) * 5) : LOOP_HALF));
  }, [stations.length, trains]);

  // Distance-proportional Y coordinates (bottom -> top) with gentle sqrt scaling + extra height for crowded platforms
  const { stationYs, totalHeight, segKms } = useMemo(() => {
    if (stations.length === 0) return { stationYs: [] as number[], totalHeight: 360, segKms: [] as number[] };
    if (stations.length === 1) return { stationYs: [180], totalHeight: 360, segKms: [] as number[] };
    const gaps: number[] = [];
    const kms: number[] = [];
    for (let i = 0; i < stations.length - 1; i++) {
      const d = Math.max(0, (stations[i + 1].distanceKm || 0) - (stations[i].distanceKm || 0));
      kms.push(d);
      const baseGap = d > 0 ? Math.round(Math.max(114, Math.min(204, 96 + Math.sqrt(d) * 14))) : 124;
      const extraLoop = ((loopHalves[i] ?? LOOP_HALF) - LOOP_HALF) + ((loopHalves[i + 1] ?? LOOP_HALF) - LOOP_HALF);
      gaps.push(baseGap + extraLoop);
    }
    const topPad = Math.max(TOP_PAD, (loopHalves[stations.length - 1] ?? LOOP_HALF) + THROAT_LEN + 20);
    const botPad = Math.max(BOTTOM_PAD, (loopHalves[0] ?? LOOP_HALF) + THROAT_LEN + 28);
    const ys = new Array<number>(stations.length).fill(topPad);
    for (let i = stations.length - 2; i >= 0; i--) {
      ys[i] = ys[i + 1] + gaps[i];
    }
    return { stationYs: ys, totalHeight: Math.max(360, ys[0] + botPad), segKms: kms };
  }, [stations, loopHalves]);

  const yForPos = useCallback(
    (pos: number) => {
      if (stationYs.length === 0) return totalHeight / 2;
      if (stationYs.length === 1) return stationYs[0];
      const clamped = Math.max(0, Math.min(stationYs.length - 1, pos));
      const lo = Math.floor(clamped);
      const hi = Math.min(stationYs.length - 1, lo + 1);
      return stationYs[lo] + (stationYs[hi] - stationYs[lo]) * (clamped - lo);
    },
    [stationYs, totalHeight]
  );

  // Rail-snapped arrow pins (EVERY pin lands directly on a real drawn mainline/loop rail!)
  // + collision-free pill placement + 3-pass card de-overlapping with strict top floor.
  const positionedTrains = useMemo(() => {
    const raw = trains
      .map((t) => {
        const trackY = yForPos(t.corridorPos);
        const isOpp = t.directionSign < 0;
        const nearestIdx = Math.max(0, Math.min(stations.length - 1, Math.round(t.corridorPos)));
        const atStation = Math.abs(t.corridorPos - nearestIdx) <= 0.16;

        let railCandidates: number[];
        if (atStation) {
          railCandidates = stationLoopXs(stations[nearestIdx]?.platformCount ?? 2);
        } else {
          const segIdx = Math.max(0, Math.min(segments.length - 1, Math.floor(t.corridorPos)));
          railCandidates = segmentTrackXs(segments[segIdx]?.trackCount ?? 2);
        }

        const dirPool =
          railCandidates.length === 1
            ? railCandidates
            : isOpp
            ? railCandidates.filter((x) => x >= CENTER_X)
            : railCandidates.filter((x) => x <= CENTER_X);
        const activePool = dirPool.length > 0 ? dirPool : railCandidates;

        // If at a station with a real assigned platform inside drawn loop count, prefer that lane first
        let preferredX = isOpp ? activePool[activePool.length - 1] : activePool[0];
        const nearestStation = stations[nearestIdx];
        const pfMatchesStation =
          !t.trackStationCode ||
          !nearestStation?.stationCode ||
          t.trackStationCode.trim().toUpperCase() === nearestStation.stationCode.trim().toUpperCase();
        if (atStation && t.platform && pfMatchesStation) {
          const pfNum = parseInt(String(t.platform).replace(/\D/g, ''), 10);
          if (!Number.isNaN(pfNum) && pfNum >= 1 && pfNum <= railCandidates.length) {
            preferredX = railCandidates[pfNum - 1];
          }
        }

        return {
          train: t,
          trackY,
          cardY: trackY,
          pinX: preferredX,
          railPool: railCandidates,
          dirPool: activePool,
          pillX: preferredX,
          pillTopY: isOpp ? trackY + 9 : trackY - 21,
        };
      })
      .sort((a, b) => a.trackY - b.trackY);

    // Snap overlapping pins onto free REAL drawn rails (never floating off-rail!)
    // Prioritize CURRENT train first so your own pin & pill never get pushed off-spot or grazed at crowded hubs.
    const placementOrder = [...raw].sort((a, b) => {
      const aCur = a.train.relation === 'CURRENT' ? 0 : 1;
      const bCur = b.train.relation === 'CURRENT' ? 0 : 1;
      if (aCur !== bCur) return aCur - bCur;
      return a.trackY - b.trackY;
    });
    const usedPins: Array<{ x: number; y: number }> = [];
    for (const item of placementOrder) {
      const nearestIdx = Math.max(0, Math.min(stations.length - 1, Math.round(item.train.corridorPos)));
      const atSt = Math.abs(item.train.corridorPos - nearestIdx) <= 0.16;
      const halfBlock = atSt ? Math.max(LOOP_HALF - 4, (loopHalves[nearestIdx] ?? LOOP_HALF) - 6) : 56;
      const stationCenterY = stationYs[nearestIdx] ?? item.trackY;
      const collides = (cx: number, cy: number) =>
        usedPins.some((u) => Math.abs(u.x - cx) < 9 && Math.abs(u.y - cy) < 20);

      if (collides(item.pinX, item.trackY)) {
        const freeDir = item.dirPool.find((rx) => !collides(rx, item.trackY));
        const freeAny = item.railPool.find((rx) => !collides(rx, item.trackY));
        if (freeDir !== undefined) {
          item.pinX = freeDir;
        } else if (freeAny !== undefined) {
          item.pinX = freeAny;
        } else {
          // Spread excess crowded trains longitudinally along free rails, staying inside taller crowded platform rails
          for (let step = 1; step <= 12; step++) {
            const dy = (step % 2 === 1 ? -1 : 1) * Math.ceil(step / 2) * 16;
            const cy = atSt
              ? Math.max(stationCenterY - halfBlock, Math.min(stationCenterY + halfBlock, item.trackY + dy))
              : Math.max(24, Math.min(totalHeight - 24, item.trackY + dy));
            const freeSpread = item.dirPool.find((rx) => !collides(rx, cy)) ?? item.railPool.find((rx) => !collides(rx, cy));
            if (freeSpread !== undefined) {
              item.pinX = freeSpread;
              item.trackY = cy;
              break;
            }
          }
        }
      }
      usedPins.push({ x: item.pinX, y: item.trackY });
    }

    // De-overlap mini train-number pills in 2D with generous 42x16 clearance, avoiding right-side km/station text
    // AND active branch turnout throats at junctions like HWH/BZA/KZJ!
    const kmLabelYs: number[] = [];
    for (let i = 0; i < stations.length - 1; i++) {
      kmLabelYs.push((stationYs[i] + stationYs[i + 1]) / 2);
    }
    const placedPills: Array<{ x: number; y: number }> = [];
    for (const item of placementOrder) {
      const isOpp = item.train.directionSign < 0;
      const nearestIdx = Math.max(0, Math.min(stations.length - 1, Math.round(item.train.corridorPos)));
      const nearStCode = (stations[nearestIdx]?.stationCode || '').trim().toUpperCase();
      const nearRightBranch = Math.abs(item.train.corridorPos - nearestIdx) <= 0.35 && rightBranchJunctionSet.has(nearStCode);
      const nearLeftBranch = Math.abs(item.train.corridorPos - nearestIdx) <= 0.35 && leftBranchJunctionSet.has(nearStCode);
      const basePy = isOpp ? item.trackY + 10 : item.trackY - 22;
      const ySteps = isOpp
        ? [0, 17, 34, -34, 51, -51, 68, -68, 85, -85, 102, -102, 119]
        : [0, -17, -34, 34, -51, 51, -68, 68, -85, 85, -102, 102, -119];
      const xOffsets = nearRightBranch
        ? [0, -40, -76]
        : nearLeftBranch
        ? [0, 38, -36]
        : [0, -40, 38, -76, 62];

      let chosenX = Math.max(20, Math.min(nearRightBranch ? 84 : 96, item.pinX));
      let chosenY = Math.max(6, basePy);
      let placed = false;
      for (const dy of ySteps) {
        const candY = basePy + dy;
        if (candY < 6 || candY > Math.max(totalHeight - 12, item.trackY + 130)) continue;
        const nearRightLabel =
          kmLabelYs.some((ky) => Math.abs(candY + 6 - ky) < 12) ||
          stationYs.some((sy) => Math.abs(candY + 6 - sy) < 14);
        for (const dx of xOffsets) {
          const candX = Math.max(20, Math.min(nearRightBranch ? 86 : SVG_WIDTH - 20, item.pinX + dx));
          // Keep pills away from the right-shoulder km/station text column (x >= 100)
          if (nearRightLabel && candX + 18 > 96) continue;
          const hit = placedPills.some((p) => Math.abs(p.x - candX) < 42 && Math.abs(p.y - candY) < 16);
          if (!hit) {
            chosenX = candX;
            chosenY = candY;
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (!placed) {
        // Fallback grid inside safe bounds so 12+ clustered pills never pile on (chosenX, 6)
        const idx = placedPills.length;
        const laneX = nearRightBranch ? [22, 62][idx % 2] : [22, 62, 100][idx % 3];
        const cols = nearRightBranch ? 2 : 3;
        const rowShift = Math.floor(idx / cols) * 16 * (isOpp ? 1 : -1);
        chosenX = laneX;
        chosenY = Math.max(6, Math.min(totalHeight + 100, basePy + rowShift));
      }
      item.pillX = chosenX;
      item.pillTopY = chosenY;
      placedPills.push({ x: chosenX, y: chosenY });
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
    // Pass 3: strict top floor so 10-12+ clustered cards NEVER clip above y=0
    if (raw.length > 0 && raw[0].cardY < CARD_TOP_MIN_Y) {
      raw[0].cardY = CARD_TOP_MIN_Y;
      for (let i = 1; i < raw.length; i++) {
        if (raw[i].cardY - raw[i - 1].cardY < CARD_MIN_GAP) {
          raw[i].cardY = raw[i - 1].cardY + CARD_MIN_GAP;
        }
      }
    }
    return raw;
  }, [trains, yForPos, stations, segments, totalHeight, loopHalves, stationYs, rightBranchJunctionSet, leftBranchJunctionSet]);

  const effectiveHeight = useMemo(() => {
    if (positionedTrains.length === 0) return totalHeight;
    const lowestCard = Math.max(...positionedTrains.map((p) => p.cardY));
    // Extra 128px bottom clearance so the last card always scrolls above the floating status bar
    return Math.max(totalHeight + 64, lowestCard + 128);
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

  const hasOsmTracks = useMemo(() => segments.some((s) => s.trackSource === 'OSM'), [segments]);
  const leftWing = hasLeftActive ? 166 : hasLeftBranch ? 88 : 0;
  const rightWing = hasRightActive ? 166 : hasRightBranch ? 88 : 0;
  const totalSvgWidth = SVG_WIDTH + leftWing + rightWing;
  const totalWingExtra = leftWing + rightWing;
  const totalBranchTrains = useMemo(
    () => branches.reduce((acc, b) => acc + (b.trains?.length || 0), 0),
    [branches]
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchStartDistRef.current = Math.hypot(dx, dy);
        pinchStartZoomRef.current = zoom;
      }
    },
    [zoom]
  );

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current && pinchStartDistRef.current > 12) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const next = Math.max(0.75, Math.min(2.0, pinchStartZoomRef.current * (dist / pinchStartDistRef.current)));
      setZoom(Math.round(next * 20) / 20);
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    pinchStartDistRef.current = null;
  }, []);

  if (inactiveReason) {
    const destText = destinationLabel || 'its destination';
    let title = `This rake has already reached ${destText}`;
    let subtitle =
      "Near / Crossings is only available for active or running trains, so past or completed rakes aren't shown next to current live traffic.";
    let accentCls = 'text-slate-100';
    let iconCls = 'text-slate-400';

    if (inactiveReason === 'CANCELLED') {
      title = 'This train run is cancelled';
      subtitle = 'Near / Crossings is only shown for active or scheduled running trains.';
      accentCls = 'text-rose-200';
      iconCls = 'text-rose-400';
    } else if (inactiveReason === 'FUTURE_DATE') {
      title = inactiveDetail || 'This rake starts on a future date';
      subtitle = 'Near / Crossings activates automatically 15 min before departure on its journey day.';
      accentCls = 'text-sky-200';
      iconCls = 'text-sky-400';
    } else if (inactiveReason === 'RESCHEDULED_WAITING') {
      title = inactiveDetail || 'Rescheduled — waiting to depart from origin';
      subtitle = 'Near / Crossings activates automatically 15 min before its revised departure time.';
      accentCls = 'text-amber-200';
      iconCls = 'text-amber-400';
    } else if (inactiveReason === 'SHORT_ORIGIN_WAITING') {
      title = inactiveDetail || 'Partially cancelled before new starting station';
      subtitle = 'Near / Crossings activates automatically 15 min before departure from its updated origin.';
      accentCls = 'text-amber-200';
      iconCls = 'text-amber-400';
    } else if (inactiveReason === 'NOT_STARTED') {
      title = inactiveDetail || 'This train has not started yet';
      subtitle = 'Near / Crossings activates automatically 15 min before departure from origin.';
      accentCls = 'text-sky-200';
      iconCls = 'text-sky-400';
    } else if (inactiveReason === 'DIVERTED') {
      title = inactiveDetail || 'Train is currently on a diverted route';
      subtitle = 'Near / Crossings resumes automatically once the train rejoins its regular route.';
      accentCls = 'text-amber-200';
      iconCls = 'text-amber-400';
    } else if (inactiveReason === 'COMPLETED' && inactiveDetail) {
      title = inactiveDetail;
    }

    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-2.5">
        <TrainFront className={`w-8 h-8 mx-auto ${iconCls}`} />
        <p className={`text-sm font-bold ${accentCls}`}>{title}</p>
        <p className="text-xs text-slate-400 max-w-md mx-auto">{subtitle}</p>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 flex flex-col items-center justify-center gap-3 text-slate-300">
        <RefreshCw className="w-6 h-6 animate-spin text-indigo-400" />
        <p className="text-sm font-medium">Loading live corridor & crossing trains…</p>
        <p className="text-xs text-slate-500">Uses cached hub live board + local corridor timetable + OSM track counts</p>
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

  const lastUpdatedStr = data?.fetchedAtMs
    ? new Date(data.fetchedAtMs)
        .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
        .toUpperCase()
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
              {data.focalHubName?.includes(' + ') ? (
                <>
                  Boards: <strong className="text-slate-100">{data.focalHubName}</strong>
                </>
              ) : (
                <>
                  Hub: <strong className="text-slate-100">{data.focalHubName || data.focalHubCode}</strong> ({data.focalHubCode})
                </>
              )}
              {data.hubCacheHit ? ' • cached' : ' • live'}
            </span>
          )}
          {gpsSynced && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 font-bold">
              GPS Live
            </span>
          )}
          {hasOsmTracks && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-semibold">
              OSM Track Lines
            </span>
          )}
          {lastUpdatedStr && <span className="text-[11px] text-slate-500">Updated {lastUpdatedStr}</span>}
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
            onClick={() => loadCorridor(true, centerCodeRef.current)}
            disabled={refreshing}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer disabled:opacity-60"
            title="Refresh corridor view (uses 5-min hub cache)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Compact Legend + Zoom controls */}
      <div className="px-3 sm:px-5 py-2 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="text-sky-400">▲</span> Same dir</span>
          <span className="inline-flex items-center gap-1"><span className="text-rose-400">▼</span> Crossing</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-indigo-400 inline-block" /> Your train</span>
          {totalBranchTrains > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
              <span>⑂</span> {totalBranchTrains} branch
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] text-slate-500 hidden sm:inline">
            <strong className="text-slate-300">GPS</strong> = phone · <strong className="text-slate-300">LIVE</strong> = exact train · <strong className="text-slate-300">AT STN</strong> = board · <strong className="text-slate-300">EST</strong> = timetable
          </span>
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950/70 px-1 py-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
              className="w-5 h-5 rounded text-slate-300 hover:bg-slate-800 font-bold text-xs cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-1.5 text-[10px] font-mono text-slate-300 hover:text-white cursor-pointer"
              title="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.0, Math.round((z + 0.25) * 100) / 100))}
              className="w-5 h-5 rounded text-slate-300 hover:bg-slate-800 font-bold text-xs cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {totalBranchTrains > 0 && (
        <div className="px-3 sm:px-5 py-2 border-b border-slate-800/80 bg-amber-950/15 flex items-center gap-2 overflow-x-auto">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 shrink-0">
            Junction Branches:
          </span>
          {branches.map((br) =>
            br.trains.map((bt) => {
              const dInfo = delaySummary(bt.delayMinutes);
              return (
                <button
                  key={`${br.junctionCode}-${br.side}-${br.towardStationCode}-${bt.trainNumber}`}
                  type="button"
                  onClick={() => navigate(`/trains/${encodeURIComponent(bt.trainNumber)}`)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-950/90 border border-amber-500/35 hover:border-amber-400/70 text-[10px] text-slate-200 cursor-pointer"
                  title={`${bt.trainName} (${br.branchLabel}) — ${bt.locationLabel}`}
                >
                  <span className="text-amber-300 font-bold">
                    {bt.branchDirection === 'INBOUND' ? '→' : '←'} {br.junctionCode}
                  </span>
                  <span className="font-mono font-bold text-slate-100">{bt.trainNumber}</span>
                  <span className="text-amber-200/80 truncate max-w-[90px]">{br.branchLabel}</span>
                  <span className="text-slate-400 truncate max-w-[100px]">{bt.stationName}</span>
                  {bt.mergeEtaNote && (
                    <span className="text-cyan-300 font-semibold whitespace-nowrap">{bt.mergeEtaNote}</span>
                  )}
                  {dInfo && <span className={`font-semibold ${dInfo.cls}`}>{dInfo.text}</span>}
                  <span className="px-1 py-0.25 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold text-[8px]">
                    LIVE
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {error && data && (
        <div className="px-3 sm:px-5 py-1.5 border-b border-amber-500/30 bg-amber-950/30 text-[11px] text-amber-200 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span>{gpsSynced ? 'Signal lost — showing live GPS position on last loaded tracks.' : error}</span>
        </div>
      )}

      {stations.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-400 space-y-1.5">
          <TrainFront className="w-7 h-7 mx-auto mb-2 text-slate-600" />
          <p className="font-semibold text-slate-200">
            {data?.currentStationName
              ? `This rake is not currently running (last at ${data.currentStationName}).`
              : 'No active corridor traffic available for this rake.'}
          </p>
          <p className="text-xs text-slate-500">
            Near / Crossings is only shown while a train is active or about to start.
          </p>
        </div>
      ) : (
        <div
          className="overflow-auto"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
        >
          <div
            className="mx-auto"
            style={{
              width: zoom !== 1 ? `${(388 + totalWingExtra) * zoom}px` : undefined,
              height: effectiveHeight * zoom,
              minWidth: `${(388 + totalWingExtra) * zoom}px`,
            }}
          >
          <div
            className="relative mx-auto sm:min-w-0 px-1.5 sm:px-4"
            style={{
              height: effectiveHeight,
              minWidth: `${388 + totalWingExtra}px`,
              maxWidth: `${820 + totalWingExtra}px`,
              ['--wing-extra' as any]: `${totalWingExtra}px`,
              transform: zoom !== 1 ? `scale(${zoom})` : undefined,
              transformOrigin: 'top left',
            }}
          >
            {/* Left column: clickable train cards */}
            <div className="absolute left-1.5 sm:left-4 top-0 bottom-0 w-[130px] sm:w-[248px] z-20">
              {positionedTrains.map(({ train: t, cardY }) => {
                const isCurrent = t.relation === 'CURRENT';
                const rel = relationBadge(t.relation);
                const dInfo = delaySummary(t.delayMinutes);
                const time12 = format12h(t.timeLabel);
                const isEst = t.dataSource === 'SCHEDULE_EST';
                const isBoardOnly = t.dataSource === 'HUB_LIVE';
                const isGps = t.dataSource === 'GPS_LIVE';
                const sourceLabel = isGps ? 'GPS' : isEst ? 'EST' : isBoardOnly ? 'AT STN' : 'LIVE';

                return (
                  <div
                    key={t.trainNumber}
                    ref={isCurrent ? currentCardRef : undefined}
                    onClick={() => {
                      if (!isCurrent) navigate(`/trains/${encodeURIComponent(t.trainNumber)}`);
                    }}
                    className={`absolute left-0 right-0 -translate-y-1/2 rounded-lg border px-2 py-2 min-h-[84px] flex flex-col justify-center animate-fade-in ${
                      isCurrent
                        ? 'bg-indigo-950/90 border-indigo-400/70 shadow-lg shadow-indigo-500/20 ring-1 ring-indigo-400/40'
                        : 'bg-slate-950/95 border-slate-700/85 hover:border-sky-400/60 hover:bg-slate-900 cursor-pointer shadow-md'
                    }`}
                    style={{
                      top: cardY,
                      transition: 'top 650ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms ease, background-color 150ms ease',
                    }}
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
                    <div className="text-[10px] sm:text-[11px] font-medium text-slate-300 truncate mt-0.5 leading-tight">
                      {t.trainName}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      <span className={`text-[8px] sm:text-[9px] font-bold px-1 py-0.5 rounded border leading-none ${rel.cls}`}>
                        {rel.label}
                      </span>
                      {dInfo && <span className={`text-[9px] sm:text-[10px] font-semibold leading-tight ${dInfo.cls}`}>{dInfo.text}</span>}
                      {!dInfo && time12 && <span className="text-[9px] text-slate-400 leading-tight">{time12}</span>}
                      <span
                        className={`ml-auto text-[8px] font-bold px-1 py-0.5 rounded leading-none ${
                          isGps
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                            : isEst
                            ? 'bg-slate-800 text-slate-400 border border-slate-700'
                            : isBoardOnly
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        }`}
                      >
                        {sourceLabel}
                      </span>
                    </div>
                    <div className="text-[9px] text-slate-400 truncate mt-1 leading-tight">{t.locationLabel}</div>
                  </div>
                );
              })}
            </div>

            {/* Center SVG schematic: 1:1 scale; expands smoothly with left/right wings ONLY when junction branches exist */}
            <div
              className="absolute top-0 bottom-0 left-[136px] sm:left-[262px] z-10 pointer-events-none"
              style={{ width: totalSvgWidth }}
            >
              <svg
                viewBox={`${-leftWing} 0 ${totalSvgWidth} ${effectiveHeight}`}
                width={totalSvgWidth}
                height={effectiveHeight}
                className="h-full block overflow-visible"
                style={{ width: totalSvgWidth }}
              >
                {/* 1. Continuous open-section rails (strictly between turnout throats yTop+46 .. yBot-46) */}
                {segments.map((seg, i) => {
                  const yBot = stationYs[i];       // lower station on screen
                  const yTop = stationYs[i + 1];   // upper station on screen
                  const segXs = segmentTrackXs(seg.trackCount);
                  const straightTop = yTop + (loopHalves[i + 1] ?? LOOP_HALF) + THROAT_LEN;
                  const straightBot = yBot - (loopHalves[i] ?? LOOP_HALF) - THROAT_LEN;
                  const railColor =
                    seg.trackSource === 'OSM' && seg.trackCount >= 3 ? '#7dd3fc' : '#7b91ab';
                  const midY = (yBot + yTop) / 2;
                  const km = segKms[i] || 0;

                  return (
                    <g key={`seg-${i}-${seg.fromCode}-${seg.toCode}`}>
                      {straightBot > straightTop &&
                        buildSleeperYs(straightTop, straightBot, 9).map((sy) => (
                          <g key={`sl-${i}-${sy}`} stroke="#334155" strokeWidth="1.15" opacity="0.62">
                            {segXs.map((rx, ri) => (
                              <line key={`t-${ri}`} x1={rx - 3.4} y1={sy} x2={rx + 3.4} y2={sy} />
                            ))}
                          </g>
                        ))}
                      {segXs.map((rx, ri) => (
                        <line
                          key={`rail-${i}-${ri}`}
                          x1={rx}
                          y1={straightTop}
                          x2={rx}
                          y2={straightBot}
                          stroke={railColor}
                          strokeWidth={seg.trackCount === 1 ? 2.4 : 2.0}
                          strokeLinecap="round"
                        />
                      ))}

                      {/* Clear right-shoulder km distance label (track count shown visually by actual rails) */}
                      {km > 0 && (
                        <text
                          x={100}
                          y={midY + 3}
                          fill="#94a3b8"
                          fontSize="8"
                          fontWeight="600"
                          fontFamily="ui-monospace, monospace"
                        >
                          {km >= 10 ? `${Math.round(km)}km` : `${km.toFixed(1)}km`}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* 2. Continuous station turnout throats (top & bottom) + straight platform loop rails */}
                {stations.map((s, idx) => {
                  const y = stationYs[idx];
                  const loopXs = stationLoopXs(s.platformCount);
                  const stLoopHalf = loopHalves[idx] ?? LOOP_HALF;
                  const loopTopY = y - stLoopHalf;
                  const loopBotY = y + stLoopHalf;

                  // Upper segment sits between idx and idx+1 (screen above)
                  const hasUpper = idx < segments.length;
                  const upperSeg = hasUpper ? segments[idx] : null;
                  const upperSegXs = upperSeg ? segmentTrackXs(upperSeg.trackCount) : [CENTER_X - 12, CENTER_X + 12];
                  const upperThroatY = loopTopY - THROAT_LEN;
                  const upperPairs = buildTurnoutPairs(upperSegXs, loopXs);
                  const upperCol = upperSeg && upperSeg.trackSource === 'OSM' && upperSeg.trackCount >= 3 ? '#7dd3fc' : '#7b91ab';

                  // Lower segment sits between idx-1 and idx (screen below)
                  const hasLower = idx > 0;
                  const lowerSeg = hasLower ? segments[idx - 1] : null;
                  const lowerSegXs = lowerSeg ? segmentTrackXs(lowerSeg.trackCount) : [CENTER_X - 12, CENTER_X + 12];
                  const lowerThroatY = loopBotY + THROAT_LEN;
                  const lowerPairs = buildTurnoutPairs(loopXs, lowerSegXs);
                  const lowerCol = lowerSeg && lowerSeg.trackSource === 'OSM' && lowerSeg.trackCount >= 3 ? '#7dd3fc' : '#7b91ab';

                  return (
                    <g key={`${s.stationCode}-${idx}`}>
                      {/* Top turnout throat: every upper rail smoothly splits/merges into loopTopY (ZERO stubs!) */}
                      {upperPairs.map(([ux, lx], pi) => {
                        const midY = (upperThroatY + loopTopY) / 2;
                        const isStraight = Math.abs(ux - lx) < 0.5;
                        const strokeCol =
                          upperSeg && upperSeg.trackSource === 'OSM' && upperSeg.trackCount >= 3 && Math.abs(ux - lx) < 16
                            ? '#7dd3fc'
                            : upperCol;
                        return (
                          <path
                            key={`ut-${s.stationCode}-${idx}-${pi}`}
                            d={
                              isStraight
                                ? `M ${ux} ${upperThroatY} L ${lx} ${loopTopY}`
                                : `M ${ux} ${upperThroatY} C ${ux} ${midY}, ${lx} ${midY}, ${lx} ${loopTopY}`
                            }
                            fill="none"
                            stroke={strokeCol}
                            strokeWidth="2.0"
                            strokeLinecap="round"
                          />
                        );
                      })}

                      {/* Bottom turnout throat: every station loop smoothly merges/splits into lowerThroatY (ZERO stubs!) */}
                      {lowerPairs.map(([lx, dx], pi) => {
                        const midY = (loopBotY + lowerThroatY) / 2;
                        const isStraight = Math.abs(lx - dx) < 0.5;
                        const strokeCol =
                          lowerSeg && lowerSeg.trackSource === 'OSM' && lowerSeg.trackCount >= 3 && Math.abs(lx - dx) < 16
                            ? '#7dd3fc'
                            : lowerCol;
                        return (
                          <path
                            key={`lt-${s.stationCode}-${idx}-${pi}`}
                            d={
                              isStraight
                                ? `M ${lx} ${loopBotY} L ${dx} ${lowerThroatY}`
                                : `M ${lx} ${loopBotY} C ${lx} ${midY}, ${dx} ${midY}, ${dx} ${lowerThroatY}`
                            }
                            fill="none"
                            stroke={strokeCol}
                            strokeWidth="2.0"
                            strokeLinecap="round"
                          />
                        );
                      })}

                      {/* Platform sleepers + straight continuous platform rails (loopTopY .. loopBotY) */}
                      {loopXs.map((lx, li) => (
                        <g key={`${s.stationCode}-${idx}-lp-${li}`}>
                          {buildSleeperYs(loopTopY, loopBotY, 8).map((sy) => (
                            <line
                              key={`lsl-${li}-${sy}`}
                              x1={lx - 2.9}
                              y1={sy}
                              x2={lx + 2.9}
                              y2={sy}
                              stroke="#334155"
                              strokeWidth="1.05"
                              opacity="0.58"
                            />
                          ))}
                          <line
                            x1={lx}
                            y1={loopTopY}
                            x2={lx}
                            y2={loopBotY}
                            stroke={s.isCurrentLocation ? '#a5b4fc' : '#7b91ab'}
                            strokeWidth="2.0"
                            strokeLinecap="round"
                          />
                        </g>
                      ))}

                      {/* Station center marker */}
                      {s.isCurrentLocation && <circle cx={CENTER_X} cy={y} r="11" fill="#6366f1" opacity="0.28" />}
                      <circle
                        cx={CENTER_X}
                        cy={y}
                        r={s.isCurrentTrainHalt ? 6.2 : 4.4}
                        fill="#0f172a"
                        stroke={s.isCurrentLocation ? '#a5b4fc' : s.isCurrentTrainHalt ? '#cbd5e1' : '#94a3b8'}
                        strokeWidth={s.isCurrentLocation ? 2.4 : 2}
                      />
                      <circle
                        cx={CENTER_X}
                        cy={y}
                        r={s.isCurrentTrainHalt ? 2.1 : 1.5}
                        fill={s.isCurrentLocation ? '#c7d2fe' : '#e2e8f0'}
                      />
                    </g>
                  );
                })}

                {/* 2b. Real steel-rail cubic Bezier junction turnouts merging tangentially into main line + wired branch cards */}
                {(() => {
                  const sideGroups = new Map<string, CorridorBranch[]>();
                  for (const br of branches) {
                    const sk = `${br.junctionCode.trim().toUpperCase()}::${br.side}`;
                    const arr = sideGroups.get(sk) || [];
                    arr.push(br);
                    sideGroups.set(sk, arr);
                  }
                  const rendered: Array<{ br: CorridorBranch; fanIdx: number; fanCount: number }> = [];
                  for (const br of branches) {
                    const sk = `${br.junctionCode.trim().toUpperCase()}::${br.side}`;
                    const arr = sideGroups.get(sk) || [br];
                    rendered.push({ br, fanIdx: arr.indexOf(br), fanCount: arr.length });
                  }
                  const evalCubic = (
                    t: number,
                    sx: number, sy: number,
                    c1x: number, c1y: number,
                    c2x: number, c2y: number,
                    ex: number, ey: number
                  ) => {
                    const it = 1 - t;
                    const x = it * it * it * sx + 3 * it * it * t * c1x + 3 * it * t * t * c2x + t * t * t * ex;
                    const y = it * it * it * sy + 3 * it * it * t * c1y + 3 * it * t * t * c2y + t * t * t * ey;
                    const tx = 3 * it * it * (c1x - sx) + 6 * it * t * (c2x - c1x) + 3 * t * t * (ex - c2x);
                    const ty = 3 * it * it * (c1y - sy) + 6 * it * t * (c2y - c1y) + 3 * t * t * (ey - c2y);
                    const len = Math.hypot(tx, ty) || 1;
                    return { x, y, nx: -ty / len, ny: tx / len, ux: tx / len, uy: ty / len };
                  };
                  const buildPath = (pts: Array<{ x: number; y: number }>) =>
                    pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

                  return rendered.map(({ br, fanIdx, fanCount }) => {
                    const targetJCode = br.junctionCode.trim().toUpperCase();
                    const curStationIdx = stations.findIndex((st) => st.isCurrentLocation);
                    let jIdx = -1;
                    let bestJDist = Infinity;
                    for (let si = 0; si < stations.length; si++) {
                      if (stations[si].stationCode.trim().toUpperCase() !== targetJCode) continue;
                      const d = curStationIdx >= 0 ? Math.abs(si - curStationIdx) : si;
                      if (d < bestJDist) {
                        bestJDist = d;
                        jIdx = si;
                      }
                    }
                    if (jIdx < 0) return null;
                    const jStation = stations[jIdx];
                    const jy = stationYs[jIdx];
                    const loopXs = stationLoopXs(jStation.platformCount);
                    const isLeft = br.side === 'LEFT';
                    // Snap turnout directly onto the junction's REAL outer platform rail and depart vertically (tangential merge!)
                    const startX = isLeft ? loopXs[0] : loopXs[loopXs.length - 1];
                    const endX = isLeft ? -leftWing + 20 : SVG_WIDTH + rightWing - 20;
                    const fanOffsets =
                      fanCount === 1
                        ? [-46]
                        : fanCount === 2
                          ? [-54, 54]
                          : [-68, 0, 68];
                    const endOffsetY = fanOffsets[Math.min(fanIdx, fanOffsets.length - 1)];
                    const startOffsetY = endOffsetY === 0 ? 0 : endOffsetY < 0 ? -4 : 4;
                    const startY = jy + startOffsetY;
                    const endY = jy + endOffsetY;
                    const dirOut = isLeft ? -1 : 1;
                    // Smooth S-curve turnout: vertical tangent leaving main rail -> graceful sweep to outer branch station
                    const c1x = startX;
                    const c1y = endOffsetY === 0 ? jy - 10 : jy + (endOffsetY < 0 ? -28 : 28);
                    const c2x = startX + dirOut * 42;
                    const c2y = endY;

                    const hasActiveTrains = (br.trains?.length || 0) > 0;
                    const railStroke = hasActiveTrains ? '#93c5fd' : '#64748b';
                    const railOffset = 2.0;
                    const leftRailCoords: Array<{ x: number; y: number }> = [];
                    const rightRailCoords: Array<{ x: number; y: number }> = [];
                    const sleepers: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
                    const steps = 28;
                    for (let k = 0; k <= steps; k++) {
                      const pt = evalCubic(k / steps, startX, startY, c1x, c1y, c2x, c2y, endX, endY);
                      leftRailCoords.push({ x: pt.x + pt.nx * railOffset, y: pt.y + pt.ny * railOffset });
                      rightRailCoords.push({ x: pt.x - pt.nx * railOffset, y: pt.y - pt.ny * railOffset });
                      if (k >= 2 && k < steps && k % 2 === 0) {
                        sleepers.push({
                          x1: pt.x + pt.nx * 4.4,
                          y1: pt.y + pt.ny * 4.4,
                          x2: pt.x - pt.nx * 4.4,
                          y2: pt.y - pt.ny * 4.4,
                        });
                      }
                    }

                    const labelAnchor = isLeft ? 'start' : 'end';
                    const labelX = isLeft ? -leftWing + 6 : SVG_WIDTH + rightWing - 6;
                    // Place branch direction label on the opposite side of the rail from stacked cards so it never touches arrows
                    const labelY = Math.max(12, Math.min(effectiveHeight - 6, endOffsetY > 0 ? endY - 10 : endY + 14));
                    const shortBranchLabel =
                      br.branchLabel.length > 20
                        ? br.branchLabel.replace(/\s+side$/i, '').slice(0, 19) + '…'
                        : br.branchLabel;
                    const visibleTrains = hasActiveTrains ? br.trains.slice(0, 3) : [];
                    const cardHeights = visibleTrains.map((bt) => (bt.mergeEtaNote ? 74 : 62));
                    const cardGap = 4;
                    const estCardHeight = cardHeights.reduce((acc, h) => acc + h, 0) + Math.max(0, visibleTrains.length - 1) * cardGap;
                    const cardX = isLeft ? -leftWing + 6 : SVG_WIDTH + 6;
                    const cardW = Math.max(112, (isLeft ? leftWing : rightWing) - 12);
                    const cardY = Math.max(
                      8,
                      Math.min(
                        effectiveHeight - Math.max(66, estCardHeight) - 6,
                        endOffsetY > 0 ? endY + 20 : endY - Math.max(66, estCardHeight) - 18
                      )
                    );
                    const arrowPts = visibleTrains.map((_, bi) => {
                      const tFrac = visibleTrains.length === 1 ? 0.58 : (0.36 + bi * 0.22);
                      return evalCubic(Math.min(0.84, tFrac), startX, startY, c1x, c1y, c2x, c2y, endX, endY);
                    });

                    return (
                      <g key={`br-${br.junctionCode}-${br.side}-${br.towardStationCode}`}>
                        {/* Cross-tie wooden sleepers along smooth curved branch track */}
                        {sleepers.map((sl, si) => (
                          <line
                            key={`bsl-${si}`}
                            x1={sl.x1}
                            y1={sl.y1}
                            x2={sl.x2}
                            y2={sl.y2}
                            stroke="#334155"
                            strokeWidth="1.15"
                            opacity="0.65"
                          />
                        ))}
                        {/* Smooth continuous steel double rails merging tangentially into main line */}
                        <path
                          d={buildPath(leftRailCoords)}
                          fill="none"
                          stroke={railStroke}
                          strokeWidth={hasActiveTrains ? '1.55' : '1.35'}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d={buildPath(rightRailCoords)}
                          fill="none"
                          stroke={railStroke}
                          strokeWidth={hasActiveTrains ? '1.55' : '1.35'}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />

                        {/* Branch station node circle at outer spur end */}
                        <circle
                          cx={endX}
                          cy={endY}
                          r={hasActiveTrains ? 4.4 : 3.6}
                          fill="#0f172a"
                          stroke={hasActiveTrains ? '#93c5fd' : '#64748b'}
                          strokeWidth="1.7"
                        />
                        <circle
                          cx={endX}
                          cy={endY}
                          r={1.4}
                          fill={hasActiveTrains ? '#e0f2fe' : '#94a3b8'}
                        />
                        <text
                          x={labelX}
                          y={labelY}
                          textAnchor={labelAnchor}
                          fill={hasActiveTrains ? '#bae6fd' : '#94a3b8'}
                          fontSize="7.4"
                          fontWeight="700"
                        >
                          <title>{br.branchLabel}</title>
                          {shortBranchLabel}
                        </text>

                        {/* Dashed connector lines wiring EACH branch card straight to its arrow on the rail */}
                        {visibleTrains.map((bt, bi) => {
                          const pt = arrowPts[bi];
                          const towardJ = bt.branchDirection === 'INBOUND';
                          const fillCol = towardJ ? '#38bdf8' : '#f43f5e';
                          const topOffset = cardHeights.slice(0, bi).reduce((a, h) => a + h + cardGap, 0);
                          const cardEdgeY = endOffsetY > 0 ? cardY + topOffset : cardY + topOffset + cardHeights[bi];
                          const cardEdgeX = Math.max(cardX + 10, Math.min(cardX + cardW - 10, pt.x));
                          return (
                            <g key={`bc-link-${bt.trainNumber}`}>
                              <line
                                x1={cardEdgeX}
                                y1={cardEdgeY}
                                x2={pt.x}
                                y2={pt.y}
                                stroke={fillCol}
                                strokeWidth="1.1"
                                strokeDasharray="3 2"
                                opacity="0.72"
                              />
                              <circle cx={cardEdgeX} cy={cardEdgeY} r="1.9" fill={fillCol} opacity="0.9" />
                            </g>
                          );
                        })}

                        {/* Directional train arrows placed cleanly on the branch rails */}
                        {visibleTrains.map((bt, bi) => {
                          const pt = arrowPts[bi];
                          const towardJ = bt.branchDirection === 'INBOUND';
                          const dirSignX = towardJ ? -pt.ux : pt.ux;
                          const dirSignY = towardJ ? -pt.uy : pt.uy;
                          const fillCol = towardJ ? '#38bdf8' : '#f43f5e';
                          const angleDeg = (Math.atan2(dirSignY, dirSignX) * 180) / Math.PI;
                          return (
                            <g
                              key={`bt-${bt.trainNumber}`}
                              className="pointer-events-auto cursor-pointer"
                              onClick={() => navigate(`/trains/${encodeURIComponent(bt.trainNumber)}`)}
                              transform={`translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}
                            >
                              <polygon
                                points="6.5,0 -4.5,-4.5 -4.5,4.5"
                                fill={fillCol}
                                stroke="#020617"
                                strokeWidth="1"
                              />
                            </g>
                          );
                        })}

                        {/* Full clickable branch train card stack (matches main corridor cards: badge, PF, delay, location & merge ETA) */}
                        {visibleTrains.length > 0 && (
                          <foreignObject
                            x={cardX}
                            y={cardY}
                            width={cardW}
                            height={Math.max(66, estCardHeight)}
                            className="pointer-events-auto overflow-visible"
                          >
                            <div className="flex flex-col gap-1">
                              {visibleTrains.map((bt) => {
                                const btDelay = delaySummary(bt.delayMinutes);
                                const btTime12 = format12h(bt.timeLabel);
                                const inbound = bt.branchDirection === 'INBOUND';
                                return (
                                  <button
                                    key={`bc-${bt.trainNumber}`}
                                    type="button"
                                    onClick={() => navigate(`/trains/${encodeURIComponent(bt.trainNumber)}`)}
                                    className="w-full text-left rounded-lg border border-slate-700/90 bg-slate-950/95 hover:border-sky-400/70 hover:bg-slate-900 px-1.5 py-1.5 shadow-md cursor-pointer leading-tight"
                                    title={`${bt.trainName} (${br.branchLabel}) — ${bt.locationLabel}`}
                                  >
                                    <div className="flex items-center gap-1">
                                      <span className={`text-[7px] font-bold px-1 py-0.25 rounded border leading-none ${categoryPillClass(bt.categoryBadge)}`}>
                                        {bt.categoryBadge}
                                      </span>
                                      <span className="text-[9.5px] font-mono font-extrabold text-slate-100 tabular-nums">
                                        {bt.trainNumber}
                                      </span>
                                      {bt.platform && (
                                        <span className="ml-auto text-[7px] font-bold px-1 py-0.25 rounded bg-slate-800 border border-slate-700 text-slate-300 leading-none">
                                          PF {bt.platform}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[8px] font-medium text-slate-300 truncate mt-0.5">
                                      {bt.trainName}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                      <span
                                        className={`text-[7px] font-bold px-1 py-0.25 rounded border leading-none ${
                                          inbound
                                            ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                                            : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                                        }`}
                                      >
                                        {inbound ? `→${br.junctionCode}` : `←${br.junctionCode}`}
                                      </span>
                                      {btDelay && (
                                        <span className={`text-[7.5px] font-semibold leading-tight ${btDelay.cls}`}>
                                          {btDelay.text}
                                        </span>
                                      )}
                                      {!btDelay && btTime12 && (
                                        <span className="text-[7.5px] text-slate-400 leading-tight">{btTime12}</span>
                                      )}
                                      <span className="ml-auto text-[6.5px] font-bold px-1 py-0.25 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 leading-none">
                                        LIVE
                                      </span>
                                    </div>
                                    <div className="text-[7px] text-slate-400 truncate mt-0.5">
                                      {bt.locationLabel || bt.stationName}
                                    </div>
                                    {bt.mergeEtaNote && (
                                      <div className="text-[7px] text-cyan-300 font-semibold truncate mt-0.5">
                                        {bt.mergeEtaNote}
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </foreignObject>
                        )}
                      </g>
                    );
                  });
                })()}

                {/* Connector lines, rail-snapped directional arrows & collision-free pills */}
                {positionedTrains.map(({ train: t, trackY, cardY, pinX, pillX, pillTopY }) => {
                  const isCurrent = t.relation === 'CURRENT';
                  const isOpp = t.directionSign < 0;
                  const fill = isCurrent ? '#818cf8' : isOpp ? '#f43f5e' : '#38bdf8';

                  return (
                    <g key={`pin-${t.trainNumber}`}>
                      <line
                        x1={-4 - leftWing}
                        y1={cardY}
                        x2={pinX - (isCurrent ? 8 : 6.5)}
                        y2={trackY}
                        stroke={fill}
                        strokeWidth="1"
                        strokeDasharray="3 2"
                        opacity="0.38"
                        style={{
                          transition: 'x2 650ms cubic-bezier(0.22, 1, 0.36, 1), y1 650ms cubic-bezier(0.22, 1, 0.36, 1), y2 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      />
                      {Math.hypot(pillX - pinX, pillTopY + 6 - trackY) > 22 && (
                        <line
                          x1={pinX}
                          y1={trackY}
                          x2={pillX}
                          y2={pillTopY + 6}
                          stroke={fill}
                          strokeWidth="0.7"
                          strokeDasharray="2 1.5"
                          opacity="0.48"
                          style={{
                            transition: 'x1 650ms cubic-bezier(0.22, 1, 0.36, 1), y1 650ms cubic-bezier(0.22, 1, 0.36, 1), x2 650ms cubic-bezier(0.22, 1, 0.36, 1), y2 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        />
                      )}
                      <g
                        style={{
                          transform: `translate(${pinX}px, ${trackY}px)`,
                          transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        {isOpp ? (
                          <polygon
                            points="0,8 -6.2,-4.5 6.2,-4.5"
                            fill={fill}
                            stroke="#020617"
                            strokeWidth="1.2"
                          />
                        ) : (
                          <polygon
                            points="0,-8 -6.2,4.5 6.2,4.5"
                            fill={fill}
                            stroke="#020617"
                            strokeWidth="1.2"
                          />
                        )}
                      </g>
                      <g
                        style={{
                          transform: `translate(${pillX}px, ${pillTopY}px)`,
                          transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        <rect
                          x={-18}
                          y={0}
                          width="36"
                          height="12"
                          rx="3"
                          fill={isCurrent ? '#312e81' : '#020617'}
                          stroke={fill}
                          strokeWidth="0.9"
                          opacity="0.97"
                        />
                        <text
                          x={0}
                          y={9}
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize="7.5"
                          fontWeight="700"
                          fontFamily="ui-monospace, monospace"
                        >
                          {t.trainNumber}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Right column: station labels */}
            <div className="absolute right-1.5 sm:right-4 top-0 bottom-0 left-[calc(290px+var(--wing-extra,0px))] sm:left-[calc(414px+var(--wing-extra,0px))] z-10">
              {stations.map((s, idx) => {
                const y = stationYs[idx];
                const t12 = format12h(s.actualOrExpectedTime || s.scheduledArrival || s.scheduledDeparture);
                const ownTrain = trains.find((tr) => tr.relation === 'CURRENT');
                const currentIdx = stations.findIndex((st) => st.isCurrentLocation);
                const isOwnDeparted =
                  ownTrain != null &&
                  (ownTrain.status === 'DEPARTED' || (currentIdx >= 0 && ownTrain.corridorPos - currentIdx >= 0.15));
                const isApproaching =
                  isOwnDeparted && currentIdx >= 0 && idx === currentIdx + 1 && ownTrain != null && ownTrain.corridorPos >= currentIdx + 0.65;
                return (
                  <div
                    key={`lbl-${s.stationCode}-${idx}`}
                    className="absolute left-0 right-0 -translate-y-1/2 pr-1 animate-fade-in"
                    style={{ top: y, transition: 'top 500ms ease-out' }}
                  >
                    <div
                      className={`text-[11px] sm:text-sm font-bold leading-tight truncate ${
                        s.isCurrentLocation
                          ? 'text-indigo-200'
                          : s.isCurrentTrainHalt
                          ? 'text-slate-100'
                          : 'text-slate-400'
                      }`}
                    >
                      {s.stationName}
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
                      {t12 && <span className="text-[9px] text-slate-500">{t12}</span>}
                    </div>
                    {s.isCurrentLocation && (
                      <div className={`text-[9px] font-extrabold tracking-wider uppercase mt-0.5 ${isOwnDeparted ? 'text-sky-400' : 'text-indigo-400'}`}>
                        {isOwnDeparted ? 'Last Passed' : 'Current Location'}
                      </div>
                    )}
                    {!s.isCurrentLocation && isApproaching && (
                      <div className="text-[9px] font-extrabold tracking-wider text-indigo-400 uppercase mt-0.5">
                        Approaching
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          </div>
        </div>
      )}

      {counts.ahead === 0 && counts.behind === 0 && counts.crossing === 0 && stations.length > 0 && !loading && (
        <div className="px-4 py-3 border-t border-slate-800 text-center text-xs text-slate-400 bg-slate-950/50">
          No other active trains detected in this nearby corridor window right now. Try refreshing as the train approaches a junction.
        </div>
      )}
    </div>
  );
}
