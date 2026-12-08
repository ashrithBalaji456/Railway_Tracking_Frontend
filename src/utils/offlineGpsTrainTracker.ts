import stationCoordinates from '../data/stationCoordinates.json';
import { haversineKm } from './metroRouter';

const coordsMap = stationCoordinates as unknown as Record<string, [number, number]>;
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

    const cat = code ? coordsMap[code] : undefined;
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
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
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
  observedTimings?: Record<string, ObservedStationTiming>
): GpsRouteSnapResult | null {
  const stations = stationsInput.filter((s) => hasValidCoord(s.latitude, s.longitude));
  if (stations.length === 0) return null;

  const speedKmph =
    typeof speedMps === 'number' && Number.isFinite(speedMps) && speedMps >= 0
      ? Math.round(speedMps * 3.6)
      : 0;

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

  const nearB = bestT >= 0.85 || (distToB < 1.5 && distToB <= distToA);
  const nearA = bestT <= 0.15 || distToA < 1.5;
  const currentStation = nearB ? segB : segA;
  const currentIndex = nearB ? Math.min(stations.length - 1, bestSegIdx + 1) : bestSegIdx;
  const nextStation = stations[Math.min(stations.length - 1, currentIndex + 1)];
  const isAtStation =
    (nearA || nearB) && (speedKmph <= 8 || Math.min(distToA, distToB) <= 1.0);

  const dA = typeof segA.distance === 'number' ? segA.distance : 0;
  const dB = typeof segB.distance === 'number' ? segB.distance : dA + haversineKm(segA.latitude as number, segA.longitude as number, segB.latitude as number, segB.longitude as number);
  const interpolatedDistanceKm = Math.round((dA + bestT * Math.max(0, dB - dA)) * 10) / 10;

  const totalDist = typeof stations[stations.length - 1].distance === 'number' && (stations[stations.length - 1].distance as number) > 0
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
    const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
    let delta = Math.round(nowMin - interpSched);
    if (delta < -720) delta += 1440;
    if (delta > 720) delta -= 1440;
    if (delta > 0 && delta < 480) estimatedDelayMinutes = delta;
  }

  const kmToNext = Math.max(0, Math.round(distToB * 10) / 10);
  const lastLocationInfo = isAtStation
    ? `At ${currentStation.stationName} (${currentStation.stationCode})`
    : `Between ${segA.stationCode} & ${segB.stationCode} (${kmToNext} km to ${segB.stationCode})`;

  // Record & preserve exact observed GPS arrival/departure times at stations
  const nowMs = nowDate.getTime();
  const nowHhMm = toHhMm24(nowDate);
  if (observedTimings) {
    const curCode = currentStation.stationCode?.toUpperCase();
    if (isAtStation && curCode) {
      const existing = observedTimings[curCode] || {};
      if (!existing.arrivedAtMs) {
        observedTimings[curCode] = {
          ...existing,
          arrivedAtMs: nowMs,
          arrivedAtTime: nowHhMm,
        };
      }
    }

    const segACode = segA.stationCode?.toUpperCase();
    const movedPastSegA =
      segACode &&
      !isAtStation &&
      (distToA > 0.85 || (speedKmph >= 10 && bestT > 0.14));
    if (movedPastSegA && segACode) {
      const existingA = observedTimings[segACode] || {};
      if (!existingA.departedAtMs) {
        observedTimings[segACode] = {
          ...existingA,
          departedAtMs: nowMs,
          departedAtTime: nowHhMm,
        };
      }
    }
  }

  const synthStations = stationsInput.map((st, idx) => {
    const seqMatch = st.sequenceNumber <= currentStation.sequenceNumber;
    const isCur = st.stationCode === currentStation.stationCode;
    const codeKey = (st.stationCode || '').toUpperCase();
    const obs = observedTimings ? observedTimings[codeKey] : undefined;

    let status = 'UPCOMING';
    if (isCur) {
      status = isAtStation ? 'AT_STATION' : 'DEPARTED';
    } else if (seqMatch || idx < currentIndex) {
      status = 'DEPARTED';
    }
    const baseArr = st.arrivalTime || st.departureTime;
    const baseDep = st.departureTime || st.arrivalTime;

    const actualArrival =
      obs?.arrivedAtTime ||
      (isCur && isAtStation ? formatOffsetTime(baseArr, estimatedDelayMinutes) : undefined);
    const actualDeparture =
      obs?.departedAtTime ||
      (isCur && !isAtStation ? formatOffsetTime(baseDep, estimatedDelayMinutes) : undefined);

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
      expectedArrival: status === 'UPCOMING' ? formatOffsetTime(baseArr, estimatedDelayMinutes) : undefined,
      expectedDeparture: status === 'UPCOMING' ? formatOffsetTime(baseDep, estimatedDelayMinutes) : undefined,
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
    currentStationCode: currentStation.stationCode,
    currentStationName: currentStation.stationName,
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
    segmentIndex: bestSegIdx,
    segmentProgress: bestT,
    segmentStartCode: (segA.stationCode || '').toUpperCase(),
    segmentEndCode: (segB.stationCode || '').toUpperCase(),
    currentStation,
    nextStation,
    isAtStation,
    estimatedDelayMinutes,
    lastLocationInfo,
    liveStatus,
  };
}
