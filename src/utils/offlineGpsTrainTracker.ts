import { getStationCoordsSync } from './staticDataLoader';
import { haversineKm } from './metroRouter';

const OFFLINE_ROUTE_PREFIX = 'rt_offline_train_v1_';
const OFFLINE_INDEX_KEY = 'rt_offline_train_index_v1';
const MAX_CACHED_TRAINS = 12;

export interface EnrichedRouteStation {
  sequenceNumber: number;
  stationCode: string;
  stationName: string;
  arrivalTime?: string | null;
  departureTime?: string | null;
  arrivalDay?: number;
  departureDay?: number;
  haltMinutes?: number;
  stopType?: string;
  isHalt?: boolean;
  platform?: string | null;
  distance?: number;
  latitude?: number | null;
  longitude?: number | null;
  coordsSource?: 'api' | 'catalog' | 'interpolated' | 'none';
  [key: string]: any;
}

export interface ObservedStationTiming {
  arrivedAtMs?: number;
  arrivedAtTime?: string; // "HH:mm"
  departedAtMs?: number;
  departedAtTime?: string; // "HH:mm"
  pendingArrMs?: number;
  pendingDepMs?: number;
}

export interface GpsMotionState {
  lastRawLat?: number;
  lastRawLng?: number;
  lastFixMs?: number;
  smoothedSpeedKmph?: number;
  lastConfirmedStationCode?: string;
}

export interface GpsRouteSnapResult {
  latitude: number;
  longitude: number;
  snappedLat: number;
  snappedLng: number;
  rawUserLat: number;
  rawUserLng: number;
  distanceFromTrackKm: number;
  isOffTrack: boolean;
  bearingDeg: number;
  speedKmph: number;
  interpolatedDistanceKm: number;
  routeProgress: number;
  segmentIndex: number;
  segmentProgress: number;
  segmentStartCode: string;
  segmentEndCode: string;
  currentStation: EnrichedRouteStation;
  nextStation: EnrichedRouteStation;
  isAtStation: boolean;
  estimatedDelayMinutes: number;
  lastLocationInfo: string;
  liveStatus: any;
}

function hasValidCoord(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001)
  );
}

export function computeTrackBearing(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const rLat1 = (lat1 * Math.PI) / 180;
  const rLat2 = (lat2 * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(rLat2);
  const x =
    Math.cos(rLat1) * Math.sin(rLat2) -
    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Enriches every station in a train route with real coordinates using:
 * 1) Backend API coordinates
 * 2) Local 8,705-station catalog (stationCoordinates.json)
 * 3) Proportional linear interpolation between neighboring known stations
 */
export function resolveRouteStationsWithCoords(
  rawStations: any[]
): EnrichedRouteStation[] {
  if (!Array.isArray(rawStations) || rawStations.length === 0) return [];

  const list: EnrichedRouteStation[] = rawStations.map((st, idx) => {
    const code = String(st?.stationCode || '').trim().toUpperCase();
    if (hasValidCoord(st?.latitude, st?.longitude)) {
      return {
        ...st,
        sequenceNumber: st?.sequenceNumber ?? idx + 1,
        stationCode: code,
        latitude: Number(st.latitude),
        longitude: Number(st.longitude),
        coordsSource: 'api' as const,
      };
    }

    const cat = code ? getStationCoordsSync()?.[code] : undefined;
    if (cat && hasValidCoord(cat[0], cat[1])) {
      return {
        ...st,
        sequenceNumber: st?.sequenceNumber ?? idx + 1,
        stationCode: code,
        latitude: Number(cat[0]),
        longitude: Number(cat[1]),
        coordsSource: 'catalog' as const,
      };
    }

    return {
      ...st,
      sequenceNumber: st?.sequenceNumber ?? idx + 1,
      stationCode: code,
      latitude: null,
      longitude: null,
      coordsSource: 'none' as const,
    };
  });

  // Collect indices that have known coordinates
  const knownIndices: number[] = [];
  list.forEach((st, idx) => {
    if (hasValidCoord(st.latitude, st.longitude)) {
      knownIndices.push(idx);
    }
  });

  if (knownIndices.length >= 2) {
    for (let k = 0; k < knownIndices.length - 1; k++) {
      const iStart = knownIndices[k];
      const iEnd = knownIndices[k + 1];
      if (iEnd - iStart <= 1) continue;

      const sA = list[iStart];
      const sB = list[iEnd];
      const dA = typeof sA.distance === 'number' ? sA.distance : iStart;
      const dB = typeof sB.distance === 'number' ? sB.distance : iEnd;
      const span = dB > dA ? dB - dA : iEnd - iStart;

      for (let m = iStart + 1; m < iEnd; m++) {
        const cur = list[m];
        const dM = typeof cur.distance === 'number' && dB > dA ? cur.distance - dA : m - iStart;
        const frac = Math.min(1, Math.max(0, span > 0 ? dM / span : (m - iStart) / (iEnd - iStart)));
        list[m] = {
          ...cur,
          latitude: Number(((sA.latitude as number) + ((sB.latitude as number) - (sA.latitude as number)) * frac).toFixed(5)),
          longitude: Number(((sA.longitude as number) + ((sB.longitude as number) - (sA.longitude as number)) * frac).toFixed(5)),
          coordsSource: 'interpolated',
        };
      }
    }
  }

  return list;
}

export function saveOfflineTrainSnapshot(
  trainNumber: string,
  train: any,
  route: any
): void {
  const num = trainNumber.trim();
  if (!num || !route?.stations?.length) return;
  try {
    const resolvedRoute = {
      ...route,
      stations: resolveRouteStationsWithCoords(route.stations),
    };
    const payload = {
      train,
      route: resolvedRoute,
      savedAt: Date.now(),
    };
    localStorage.setItem(`${OFFLINE_ROUTE_PREFIX}${num}`, JSON.stringify(payload));

    const rawIdx = localStorage.getItem(OFFLINE_INDEX_KEY);
    const list: string[] = rawIdx ? JSON.parse(rawIdx) : [];
    const nextList = [num, ...list.filter((id) => id !== num)];
    while (nextList.length > MAX_CACHED_TRAINS) {
      const removed = nextList.pop();
      if (removed) localStorage.removeItem(`${OFFLINE_ROUTE_PREFIX}${removed}`);
    }
    localStorage.setItem(OFFLINE_INDEX_KEY, JSON.stringify(nextList));
  } catch {
    // Ignore quota limits
  }
}

export function loadOfflineTrainSnapshot(
  trainNumber: string
): { train: any; route: any; savedAt: number } | null {
  const num = trainNumber.trim();
  if (!num) return null;
  try {
    const raw = localStorage.getItem(`${OFFLINE_ROUTE_PREFIX}${num}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.route?.stations?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseHhMm(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.includes('T') ? raw.split('T')[1].slice(0, 5) : raw.trim().slice(0, 5);
  const parts = clean.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatOffsetTime(hhmm?: string | null, addMin = 0): string | undefined {
  const base = parseHhMm(hhmm);
  if (base == null) return undefined;
  const total = ((base + Math.round(addMin)) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function toHhMm24(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hh = String(parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10) % 24).padStart(2, '0');
  const mm = String(parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10)).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Snaps raw phone GPS coordinates onto the nearest route segment and synthesizes
 * full offline LiveTrainStatus + ETA/delay estimates with ZERO network calls.
 * Preserves actual observed station arrival/departure times so halt durations stay exact (e.g. 5m halt even if schedule is 1m).
 */
export function snapGpsToTrainRoute(
  stationsInput: EnrichedRouteStation[],
  userLat: number,
  userLng: number,
  speedMps?: number | null,
  headingDeg?: number | null,
  nowDate: Date = new Date(),
  observedTimings?: Record<string, ObservedStationTiming>,
  motionState?: GpsMotionState
): GpsRouteSnapResult | null {
  const stations = stationsInput.filter((s) => hasValidCoord(s.latitude, s.longitude));
  if (stations.length === 0) return null;

  const nowMs = nowDate.getTime();
  const nowHhMm = toHhMm24(nowDate);

  // Compute reliable speed: prefer Doppler chip speed, fall back to smoothed haversine delta
  // when Android reports null or 0 during slow starts (< 7 km/h).
  const chipSpeedKmph =
    typeof speedMps === 'number' && Number.isFinite(speedMps) && speedMps >= 0
      ? speedMps * 3.6
      : null;

  let deltaSpeedKmph: number | null = null;
  if (
    motionState &&
    typeof motionState.lastRawLat === 'number' &&
    typeof motionState.lastRawLng === 'number' &&
    typeof motionState.lastFixMs === 'number'
  ) {
    const dtSec = (nowMs - motionState.lastFixMs) / 1000;
    if (dtSec >= 0.8 && dtSec <= 30) {
      const movedKm = haversineKm(motionState.lastRawLat, motionState.lastRawLng, userLat, userLng);
      // Ignore tiny GPS noise (< 4m) and impossible single-fix jumps (> 45m/s ≈ 162 km/h)
      if (movedKm >= 0.004 && movedKm / dtSec <= 0.045) {
        deltaSpeedKmph = (movedKm / dtSec) * 3600;
      } else if (movedKm < 0.004 && dtSec >= 3) {
        deltaSpeedKmph = 0;
      }
    }
  }

  let rawSpeedKmph = 0;
  if (chipSpeedKmph != null && chipSpeedKmph >= 1.5) {
    rawSpeedKmph = chipSpeedKmph;
  } else if (deltaSpeedKmph != null && deltaSpeedKmph > 0) {
    rawSpeedKmph = deltaSpeedKmph;
  } else if (chipSpeedKmph != null) {
    rawSpeedKmph = chipSpeedKmph;
  }

  let speedKmph = Math.round(Math.min(165, Math.max(0, rawSpeedKmph)));
  if (motionState) {
    if (rawSpeedKmph === 0 && (chipSpeedKmph == null || chipSpeedKmph === 0) && deltaSpeedKmph === 0) {
      speedKmph = 0;
    } else if (typeof motionState.smoothedSpeedKmph === 'number' && rawSpeedKmph > 0) {
      speedKmph = Math.round(motionState.smoothedSpeedKmph * 0.3 + rawSpeedKmph * 0.7);
    }
    motionState.lastRawLat = userLat;
    motionState.lastRawLng = userLng;
    motionState.lastFixMs = nowMs;
    motionState.smoothedSpeedKmph = speedKmph;
  }

  let bestSegIdx = 0;
  let bestT = 0;
  let bestDistKm = Infinity;
  let snappedLat = stations[0].latitude as number;
  let snappedLng = stations[0].longitude as number;

  if (stations.length === 1) {
    bestDistKm = haversineKm(userLat, userLng, snappedLat, snappedLng);
  } else {
    for (let i = 0; i < stations.length - 1; i++) {
      const a = stations[i];
      const b = stations[i + 1];
      const latA = a.latitude as number;
      const lngA = a.longitude as number;
      const latB = b.latitude as number;
      const lngB = b.longitude as number;

      const cosLat = Math.cos(((latA + latB) * 0.5 * Math.PI) / 180);
      const ax = lngA * cosLat;
      const ay = latA;
      const bx = lngB * cosLat;
      const by = latB;
      const px = userLng * cosLat;
      const py = userLat;

      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 1e-10 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;

      const projLat = latA + t * (latB - latA);
      const projLng = lngA + t * (lngB - lngA);
      const d = haversineKm(userLat, userLng, projLat, projLng);
      if (d < bestDistKm) {
        bestDistKm = d;
        bestSegIdx = i;
        bestT = t;
        snappedLat = projLat;
        snappedLng = projLng;
      }
    }
  }

  const segA = stations[bestSegIdx];
  const segB = stations[Math.min(stations.length - 1, bestSegIdx + 1)];
  const distToA = haversineKm(userLat, userLng, segA.latitude as number, segA.longitude as number);
  const distToB = haversineKm(userLat, userLng, segB.latitude as number, segB.longitude as number);
  const segACode = (segA.stationCode || '').toUpperCase();
  const segBCode = (segB.stationCode || '').toUpperCase();
  const obsA = observedTimings && segACode ? observedTimings[segACode] : undefined;
  const obsB = observedTimings && segBCode ? observedTimings[segBCode] : undefined;

  // Determine whether the train is genuinely inside a station zone (platform/loop ≈ 0.9 km)
  const inZoneA = distToA <= 0.9;
  const inZoneB = distToB <= 0.9 && distToB <= distToA;
  const isStoppedSpeed = speedKmph <= 5;
  const isDepartingSpeed = speedKmph >= 6;

  // Check departure state from segA if previously stopped there
  let isAtStation = false;
  let currentStation = segA;
  let currentIndex = bestSegIdx;

  // Prefer segB as current station when genuinely inside B's platform or stopped at B
  if (inZoneB && (isStoppedSpeed || distToB <= 0.35 || bestT >= 0.92)) {
    currentStation = segB;
    currentIndex = Math.min(stations.length - 1, bestSegIdx + 1);
    const prevObs = obsB;
    if (prevObs?.departedAtMs) {
      isAtStation = false;
    } else if (isStoppedSpeed) {
      isAtStation = true;
    } else {
      isAtStation = false;
    }
  } else if (inZoneA) {
    currentStation = segA;
    currentIndex = bestSegIdx;
    if (obsA?.departedAtMs) {
      isAtStation = false;
    } else if (obsA?.arrivedAtMs) {
      // Release AT_STATION lock immediately when train starts moving (>= 6 km/h) or leaves 0.65 km
      isAtStation = !(isDepartingSpeed || distToA > 0.65);
    } else if (isStoppedSpeed) {
      isAtStation = true;
    } else {
      isAtStation = false;
    }
  } else {
    currentStation = segA;
    currentIndex = bestSegIdx;
    isAtStation = false;
  }

  // Record confirmed arrival/departure with hysteresis so high-speed pass-by never locks wrong times
  if (observedTimings) {
    const curCode = (currentStation.stationCode || '').toUpperCase();
    const curDist = currentStation === segB ? distToB : distToA;
    if (curCode && isAtStation && curDist <= 0.9 && isStoppedSpeed) {
      const existing = observedTimings[curCode] || {};
      if (!existing.arrivedAtMs) {
        const isDefinitiveStop = speedKmph <= 1;
        const pendingSince = existing.pendingArrMs ?? nowMs;
        if (isDefinitiveStop || nowMs - pendingSince >= 4000) {
          observedTimings[curCode] = {
            ...existing,
            arrivedAtMs: nowMs,
            arrivedAtTime: nowHhMm,
            pendingArrMs: undefined,
          };
        } else if (!existing.pendingArrMs) {
          observedTimings[curCode] = {
            ...existing,
            pendingArrMs: nowMs,
          };
        }
      }
    } else if (curCode && observedTimings[curCode]?.pendingArrMs && speedKmph >= 6) {
      observedTimings[curCode] = {
        ...observedTimings[curCode],
        pendingArrMs: undefined,
      };
    }

    // Confirm departure from segA once stopped train accelerates (>= 6 km/h or moved > 0.35 km at >= 3 km/h)
    // OR once train has clearly left segA's zone (> 0.9 km past pin)
    if (segACode) {
      const existingA = observedTimings[segACode] || {};
      const segAIsHalt = segA.isHalt !== false;
      const movedOutAfterStop =
        Boolean(existingA.arrivedAtMs) &&
        (isDepartingSpeed || (distToA > 0.35 && speedKmph >= 3) || distToA > 0.9);
      const passedNonStop = !segAIsHalt && (distToA > 0.25 || bestT > 0.1);
      const clearedZoneWithoutStop =
        segAIsHalt && !existingA.arrivedAtMs && distToA > 0.9 && bestT > 0.12;

      if (!existingA.departedAtMs && (movedOutAfterStop || passedNonStop || clearedZoneWithoutStop)) {
        const immediateDep = distToA > 0.9 || speedKmph >= 8 || passedNonStop;
        const pendingDepSince = existingA.pendingDepMs ?? nowMs;
        if (immediateDep || nowMs - pendingDepSince >= 3000) {
          observedTimings[segACode] = {
            ...existingA,
            departedAtMs: nowMs,
            departedAtTime: nowHhMm,
            pendingDepMs: undefined,
          };
          if (currentStation === segA) {
            isAtStation = false;
          }
        } else {
          if (!existingA.pendingDepMs) {
            observedTimings[segACode] = {
              ...existingA,
              pendingDepMs: nowMs,
            };
          }
          if (currentStation === segA && existingA.arrivedAtMs) {
            isAtStation = true;
          }
        }
      }
    }
  }

  // If train is still entering segA (unstopped halt within 0.9 km, approaching at moving speed),
  // keep visual segment anchored on the previous segment so the icon rolls INTO segA smoothly
  // instead of falsely flipping segA to DEPARTED before the train stops.
  const latestObsA = observedTimings && segACode ? observedTimings[segACode] : undefined;
  const approachingUnstoppedSegA =
    bestSegIdx > 0 &&
    segA.isHalt !== false &&
    !latestObsA?.arrivedAtMs &&
    !latestObsA?.departedAtMs &&
    distToA <= 0.9 &&
    !isAtStation;

  const visualSegIdx = approachingUnstoppedSegA ? bestSegIdx - 1 : bestSegIdx;
  const visualSegA = stations[visualSegIdx];
  const visualSegB = stations[Math.min(stations.length - 1, visualSegIdx + 1)];
  const visualSegProgress = approachingUnstoppedSegA ? 0.96 : bestT;

  const nextStation = approachingUnstoppedSegA
    ? segA
    : stations[Math.min(stations.length - 1, currentIndex + 1)];

  const dA = typeof segA.distance === 'number' ? segA.distance : 0;
  const dB =
    typeof segB.distance === 'number'
      ? segB.distance
      : dA + haversineKm(segA.latitude as number, segA.longitude as number, segB.latitude as number, segB.longitude as number);
  const interpolatedDistanceKm = Math.round((dA + bestT * Math.max(0, dB - dA)) * 10) / 10;

  const totalDist =
    typeof stations[stations.length - 1].distance === 'number' &&
    (stations[stations.length - 1].distance as number) > 0
      ? (stations[stations.length - 1].distance as number)
      : Math.max(1, interpolatedDistanceKm);
  const routeProgress = Math.min(1, Math.max(0, interpolatedDistanceKm / totalDist));

  const segBearing =
    bestSegIdx < stations.length - 1
      ? computeTrackBearing(segA.latitude as number, segA.longitude as number, segB.latitude as number, segB.longitude as number)
      : 0;
  const bearingDeg =
    speedKmph >= 8 && typeof headingDeg === 'number' && Number.isFinite(headingDeg)
      ? headingDeg
      : segBearing;

  // Estimate schedule deviation (delay) offline using clock vs scheduled segment time
  let estimatedDelayMinutes = 0;
  const schedAMin = parseHhMm(segA.departureTime || segA.arrivalTime);
  const schedBMin = parseHhMm(segB.arrivalTime || segB.departureTime);
  if (schedAMin != null) {
    const interpSched =
      schedBMin != null && schedBMin >= schedAMin
        ? schedAMin + bestT * (schedBMin - schedAMin)
        : schedAMin;
    const nowParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(nowDate);
    const nowMin = (parseInt(nowParts.find((p) => p.type === 'hour')?.value || '0', 10) % 24) * 60 +
      parseInt(nowParts.find((p) => p.type === 'minute')?.value || '0', 10);
    let delta = Math.round(nowMin - interpSched);
    if (delta < -720) delta += 1440;
    if (delta > 720) delta -= 1440;
    if (delta > 0 && delta < 480) estimatedDelayMinutes = delta;
  }

  const kmToNext = Math.max(0, Math.round(distToB * 10) / 10);
  const lastLocationInfo = isAtStation
    ? `At ${currentStation.stationName} (${currentStation.stationCode})`
    : approachingUnstoppedSegA
      ? `Approaching ${segA.stationName} (${segA.stationCode})`
      : `Between ${segA.stationCode} & ${segB.stationCode} (${kmToNext} km to ${segB.stationCode})`;

  // Track exact confirmed station count boundary so unstopped approaching stations stay UPCOMING
  const visualStartSeq = visualSegA?.sequenceNumber ?? 0;

  const synthStations = stationsInput.map((st, idx) => {
    const codeKey = (st.stationCode || '').toUpperCase();
    const obs = observedTimings ? observedTimings[codeKey] : undefined;
    const isCur = codeKey === (currentStation.stationCode || '').toUpperCase();
    const isBeforeVisual = approachingUnstoppedSegA
      ? st.sequenceNumber <= visualStartSeq
      : st.sequenceNumber < currentStation.sequenceNumber || idx < currentIndex;

    let status = 'UPCOMING';
    if (obs?.departedAtMs) {
      status = 'DEPARTED';
    } else if (isCur && isAtStation) {
      status = 'AT_STATION';
    } else if (approachingUnstoppedSegA && codeKey === segACode) {
      status = 'UPCOMING';
    } else if (isCur && !isAtStation) {
      status = (st.isHalt !== false && !obs?.arrivedAtMs && distToA <= 0.9) ? 'UPCOMING' : 'DEPARTED';
    } else if (isBeforeVisual) {
      status = 'DEPARTED';
    }

    const baseArr = st.arrivalTime || st.departureTime;
    const baseDep = st.departureTime || st.arrivalTime;

    // Never fabricate fake/future Act: times in GPS mode — show only genuinely observed GPS timestamps
    const actualArrival = obs?.arrivedAtTime;
    const actualDeparture = obs?.departedAtTime;

    let observedHaltMinutes: number | undefined;
    if (obs?.arrivedAtMs && obs?.departedAtMs) {
      observedHaltMinutes = Math.max(0, Math.round((obs.departedAtMs - obs.arrivedAtMs) / 60000));
    } else if (obs?.arrivedAtMs && isCur && isAtStation) {
      observedHaltMinutes = Math.max(0, Math.round((nowMs - obs.arrivedAtMs) / 60000));
    }

    return {
      stationCode: st.stationCode,
      stationName: st.stationName,
      delayMinutes: estimatedDelayMinutes,
      status,
      isPredicted: status === 'UPCOMING',
      expectedArrival: !actualArrival ? formatOffsetTime(baseArr, estimatedDelayMinutes) : undefined,
      expectedDeparture: !actualDeparture ? formatOffsetTime(baseDep, estimatedDelayMinutes) : undefined,
      actualArrival,
      actualDeparture,
      observedHaltMinutes,
      distance: st.distance,
    };
  });

  const liveStatus = {
    sourceMode: 'OFFLINE_GPS',
    latitude: snappedLat,
    longitude: snappedLng,
    speed: speedKmph,
    delayMinutes: estimatedDelayMinutes,
    currentStationCode: isAtStation ? currentStation.stationCode : visualSegA.stationCode,
    currentStationName: isAtStation ? currentStation.stationName : visualSegA.stationName,
    nextStationCode: nextStation.stationCode,
    nextStationName: nextStation.stationName,
    currentDistanceKm: interpolatedDistanceKm,
    routeProgress,
    runStatus: isAtStation ? 'AT_STATION' : 'RUNNING',
    lastLocationInfo,
    lastUpdatedAt: nowDate.toISOString(),
    stations: synthStations,
  };

  return {
    latitude: snappedLat,
    longitude: snappedLng,
    snappedLat,
    snappedLng,
    rawUserLat: userLat,
    rawUserLng: userLng,
    distanceFromTrackKm: Math.round(bestDistKm * 100) / 100,
    isOffTrack: bestDistKm > 25,
    bearingDeg,
    speedKmph,
    interpolatedDistanceKm,
    routeProgress,
    segmentIndex: visualSegIdx,
    segmentProgress: visualSegProgress,
    segmentStartCode: (isAtStation ? currentStation.stationCode : visualSegA.stationCode || '').toUpperCase(),
    segmentEndCode: (isAtStation ? nextStation.stationCode : visualSegB.stationCode || '').toUpperCase(),
    currentStation: isAtStation ? currentStation : visualSegA,
    nextStation,
    isAtStation,
    estimatedDelayMinutes,
    lastLocationInfo,
    liveStatus,
  };
}
