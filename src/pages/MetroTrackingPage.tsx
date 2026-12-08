import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  Bus,
  CheckCircle2,
  Compass,
  Gauge,
  LocateFixed,
  MapPin,
  Navigation,
  Repeat,
  SkipForward,
  Square,
  Train,
  TrainFront,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { METRO_SYSTEMS } from '../data/metroSystemsData';
import type { MetroRouteOption } from '../utils/metroRouter';
import { haversineKm, snapGpsToMetroRoute } from '../utils/metroRouter';
import {
  loadNearbyConnectionsForRoute,
  type RouteNearbyConnections,
} from '../utils/metroNearbyTransit';
import MetroNetworkMap, { type LiveMetroRiderMarker } from '../components/MetroNetworkMap';
import {
  ensureNativeLocationPermission,
  getNativeGpsLocation,
  isNativeApp,
  requestNativeNotificationPermission,
  sendPhoneNotification,
  startNativeGpsWatch,
  startNativeMetroTracking,
  stopNativeGpsWatch,
  stopNativeMetroTracking,
  syncNativeMetroProgress,
} from '../utils/nativeAlarmBridge';

export const ACTIVE_METRO_RIDE_STORAGE_KEY = 'rt_active_metro_ride_v1';

export interface ActiveMetroRidePayload {
  cityId: string;
  route: MetroRouteOption;
  fromStation: string;
  toStation: string;
  startedAt?: number;
}

const STATION_ROW_HEIGHT_BASE_PX = 76;
const STATION_ROW_HEIGHT_WITH_NEARBY_PX = 104;

function playMetroAlertChime(urgent = false) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = urgent ? [784, 987.77, 1174.66, 987.77] : [587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = urgent ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      const startAt = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(urgent ? 0.24 : 0.16, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.24);
    });
  } catch {
    // Audio playback optional if blocked by browser policy
  }

  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(urgent ? [220, 110, 260, 110, 260] : [180, 90, 180]);
    }
  } catch {
    // Vibration optional
  }
}

function loadSavedMetroRide(stateData: unknown): ActiveMetroRidePayload | null {
  if (stateData && typeof stateData === 'object' && 'route' in stateData && 'cityId' in stateData) {
    const candidate = stateData as ActiveMetroRidePayload;
    try {
      sessionStorage.setItem(ACTIVE_METRO_RIDE_STORAGE_KEY, JSON.stringify(candidate));
    } catch {
      // Ignore storage quota errors
    }
    return candidate;
  }

  try {
    const raw = sessionStorage.getItem(ACTIVE_METRO_RIDE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveMetroRidePayload;
    if (parsed && parsed.route && parsed.cityId) return parsed;
  } catch {
    // Ignore invalid JSON
  }
  return null;
}

export default function MetroTrackingPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const [trip] = useState<ActiveMetroRidePayload | null>(() => loadSavedMetroRide(location.state));
  const city = useMemo(
    () => (trip ? METRO_SYSTEMS.find((c) => c.id === trip.cityId) || null : null),
    [trip]
  );

  // Fast station -> GPS lookup for active city
  const coordsMap = useMemo(() => {
    const map = new Map<string, { lat: number; lng: number }>();
    if (!city) return map;
    for (const line of city.lines) {
      for (const stop of line.stops) {
        if (typeof stop.lat === 'number' && typeof stop.lng === 'number') {
          map.set(stop.name.trim().toLowerCase(), { lat: stop.lat, lng: stop.lng });
        }
      }
    }
    return map;
  }, [city]);

  const [legIndex, setLegIndex] = useState(0);
  const [stopIndex, setStopIndex] = useState(0);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [segmentProgress, setSegmentProgress] = useState(0);

  const [rawGps, setRawGps] = useState<{ lat: number; lng: number } | null>(null);
  const [snappedPos, setSnappedPos] = useState<{ lat: number; lng: number; bearingDeg: number } | null>(null);
  const [speedKmph, setSpeedKmph] = useState<number>(0);
  const [gpsStatus, setGpsStatus] = useState<'searching' | 'live' | 'manual'>('searching');
  const [remainingLegKm, setRemainingLegKm] = useState<number | null>(null);

  const [soundMuted, setSoundMuted] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [showNearbyTransit, setShowNearbyTransit] = useState(true);
  const [nearbyConnections, setNearbyConnections] = useState<RouteNearbyConnections | null>(null);
  const [alertBanner, setAlertBanner] = useState<{
    title: string;
    message: string;
    tone: 'amber' | 'emerald' | 'sky';
  } | null>(null);

  const firedAlertKeysRef = useRef<Set<string>>(new Set());
  const prevGpsSampleRef = useRef<{ lat: number; lng: number; timeMs: number } | null>(null);
  const legIndexRef = useRef(0);
  const stopIndexRef = useRef(0);
  legIndexRef.current = legIndex;
  stopIndexRef.current = stopIndex;

  const route = trip?.route ?? null;
  const activeLeg = route ? route.legs[Math.min(legIndex, route.legs.length - 1)] : null;
  const totalStopsInActiveLeg = activeLeg?.stopNames.length ?? 0;

  // Dispatch simple-English alerts both inside the app AND to the Android status bar
  const notifyPassenger = useCallback(
    (
      key: string,
      title: string,
      message: string,
      tone: 'amber' | 'emerald' | 'sky',
      urgent = false
    ) => {
      if (firedAlertKeysRef.current.has(key)) return;
      firedAlertKeysRef.current.add(key);

      setAlertBanner({ title, message, tone });

      if (!soundMuted) {
        playMetroAlertChime(urgent);
      }

      // In-app toast popup (works immediately in app & web)
      window.dispatchEvent(
        new CustomEvent('rail-notification', {
          detail: {
            id: `metro-${key}-${Date.now()}`,
            title,
            body: message,
            url: '/metro/track',
            isUrgent: urgent,
          },
        })
      );

      // Android phone notification tray
      if (alertsEnabled) {
        const phoneId = 8200 + (firedAlertKeysRef.current.size % 100);
        void sendPhoneNotification(title, message, phoneId);
      }
      if (isNativeApp()) {
        let offset = 0;
        if (route) {
          for (let i = 0; i < legIndexRef.current && i < route.legs.length; i++) {
            offset += route.legs[i].stopNames.length;
          }
        }
        void syncNativeMetroProgress(offset + stopIndexRef.current, key);
      }
    },
    [alertsEnabled, route, soundMuted]
  );

  // Initialize starting marker coordinate from first boarding stop + send start confirmation
  useEffect(() => {
    if (!route || !activeLeg || !trip) return;
    const firstCoord = coordsMap.get(activeLeg.stopNames[0].trim().toLowerCase());
    if (firstCoord && !snappedPos) {
      let bearing = 0;
      if (activeLeg.stopNames.length > 1) {
        const secondCoord = coordsMap.get(activeLeg.stopNames[1].trim().toLowerCase());
        if (secondCoord) {
          const snapInit = snapGpsToMetroRoute(coordsMap, activeLeg, firstCoord.lat, firstCoord.lng, 0);
          if (snapInit) bearing = snapInit.bearingDeg;
        }
      }
      setSnappedPos({ lat: firstCoord.lat, lng: firstCoord.lng, bearingDeg: bearing });
    }

    notifyPassenger(
      'ride-started',
      'Metro tracking started',
      `On ${activeLeg.lineName} to ${trip.toStation}. We will remind you 1 stop before you need to get down.`,
      'sky',
      false
    );
    // Only run once when page loads with trip
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load nearby Indian Railway stations (offline) + Bus Stops (OSM Overpass + offline hubs) beside route
  useEffect(() => {
    if (!city || !route) return;
    let active = true;
    void loadNearbyConnectionsForRoute(city, route).then((res) => {
      if (active) setNearbyConnections(res);
    });
    return () => {
      active = false;
    };
  }, [city, route]);

  // Evaluate 1-station-before interchange/destination and arrival alerts whenever progress changes
  const evaluateStationAlerts = useCallback(
    (currLegIdx: number, currStopIdx: number) => {
      if (!route || !alertsEnabled) return;
      const leg = route.legs[currLegIdx];
      if (!leg) return;

      const stopsLeftInLeg = Math.max(0, leg.stopNames.length - 1 - currStopIdx);
      const isLastLeg = currLegIdx >= route.legs.length - 1;

      let flatIdx = currStopIdx;
      for (let i = 0; i < currLegIdx && i < route.legs.length; i++) {
        flatIdx += route.legs[i].stopNames.length;
      }

      if (stopsLeftInLeg === 1 && leg.interchangeNext) {
        notifyPassenger(
          `pre-interchange-${flatIdx}`,
          `Next stop: change line at ${leg.alightAt}`,
          `Your current station is ${leg.stopNames[currStopIdx]}. Next station is ${leg.alightAt} — get down there and change to ${leg.interchangeNext.toLine}.`,
          'amber',
          true
        );
      } else if (stopsLeftInLeg === 0 && leg.interchangeNext) {
        notifyPassenger(
          `at-interchange-${flatIdx}`,
          `Get down now — ${leg.alightAt}`,
          `You are at ${leg.alightAt}. Get down here and walk ${leg.interchangeNext.walkMinutes} mins to ${leg.interchangeNext.toLine} (${leg.interchangeNext.toPlatform}).`,
          'amber',
          true
        );
      } else if (stopsLeftInLeg === 1 && isLastLeg) {
        notifyPassenger(
          `pre-dest-${flatIdx}`,
          `Next station is your last stop`,
          `Your current station is ${leg.stopNames[currStopIdx]}. Next stop is ${leg.alightAt} — get ready to get down.`,
          'amber',
          true
        );
      } else if (stopsLeftInLeg === 0 && isLastLeg) {
        notifyPassenger(
          `at-dest-${flatIdx}`,
          `You reached ${leg.alightAt}`,
          `This is your final station. Please get down here.`,
          'emerald',
          true
        );
      }
    },
    [alertsEnabled, notifyPassenger, route]
  );

  // Process any fresh GPS reading continuously along the active route polyline
  const handleGpsSample = useCallback(
    (lat: number, lng: number, reportedSpeedMs: number | null | undefined, timestampMs: number) => {
      if (!route) return;
      const currLegIdx = legIndexRef.current;
      const leg = route.legs[currLegIdx];
      if (!leg) return;

      setRawGps({ lat, lng });
      setGpsStatus('live');

      // Compute smooth speed in km/h (prefer GPS chip speed, fallback to haversine delta)
      if (typeof reportedSpeedMs === 'number' && !Number.isNaN(reportedSpeedMs) && reportedSpeedMs >= 0) {
        const kmh = Math.round(reportedSpeedMs * 3.6);
        setSpeedKmph((prev) => Math.round(prev * 0.35 + Math.min(110, kmh) * 0.65));
      } else if (prevGpsSampleRef.current) {
        const dtHours = (timestampMs - prevGpsSampleRef.current.timeMs) / 3600000;
        if (dtHours > 0.00025) {
          const distKm = haversineKm(
            prevGpsSampleRef.current.lat,
            prevGpsSampleRef.current.lng,
            lat,
            lng
          );
          const derived = distKm / dtHours;
          if (derived <= 115) {
            setSpeedKmph((prev) => Math.round(prev * 0.4 + Math.max(0, derived) * 0.6));
          }
        }
      }
      prevGpsSampleRef.current = { lat, lng, timeMs: timestampMs };

      // Snap continuously onto current leg segments
      const snap = snapGpsToMetroRoute(coordsMap, leg, lat, lng, stopIndexRef.current);
      if (snap) {
        setSnappedPos({
          lat: snap.snappedLat,
          lng: snap.snappedLng,
          bearingDeg: snap.bearingDeg,
        });
        setSegmentIndex(snap.segmentIndex);
        setSegmentProgress(snap.segmentProgress);
        setRemainingLegKm(snap.remainingLegKm);

        const nextStopIdx = Math.max(stopIndexRef.current, snap.activeStopIndex);
        if (nextStopIdx !== stopIndexRef.current) {
          setStopIndex(nextStopIdx);
          evaluateStationAlerts(currLegIdx, nextStopIdx);
        }

        // Auto-advance onto next leg ONLY after user walks near the next leg's corridor
        if (snap.activeStopIndex >= leg.stopNames.length - 1 && currLegIdx < route.legs.length - 1) {
          const nextLeg = route.legs[currLegIdx + 1];
          const nextBoardCoord = coordsMap.get(nextLeg.stopNames[0].trim().toLowerCase());
          const nextSecondCoord = nextLeg.stopNames[1]
            ? coordsMap.get(nextLeg.stopNames[1].trim().toLowerCase())
            : null;
          if (nextBoardCoord && nextSecondCoord) {
            const distToNextSecond = haversineKm(lat, lng, nextSecondCoord.lat, nextSecondCoord.lng);
            const distToBoard = haversineKm(lat, lng, nextBoardCoord.lat, nextBoardCoord.lng);
            if (distToNextSecond < distToBoard && distToNextSecond < 1.2) {
              const updatedLeg = currLegIdx + 1;
              setLegIndex(updatedLeg);
              setStopIndex(0);
              setSegmentIndex(0);
              setSegmentProgress(0);
              evaluateStationAlerts(updatedLeg, 0);
            }
          }
        }
      }
    },
    [coordsMap, evaluateStationAlerts, route]
  );

  // Compute flat index across all legs to sync with background MetroTrackingService
  const getFlatStopIndex = useCallback(
    (lIdx: number, sIdx: number) => {
      if (!route) return 0;
      let offset = 0;
      for (let i = 0; i < lIdx && i < route.legs.length; i++) {
        offset += route.legs[i].stopNames.length;
      }
      return offset + sIdx;
    },
    [route]
  );

  // Start persistent native Android Foreground Location service once for background/closed-app alerts
  useEffect(() => {
    if (!route || !city || !trip || !isNativeApp()) return;
    let active = true;

    const bootService = async () => {
      await requestNativeNotificationPermission();
      const locGranted = await ensureNativeLocationPermission();
      if (!active || !locGranted) return;

      const flatStops: Array<Record<string, unknown>> = [];
      route.legs.forEach((leg, lIdx) => {
        const isLastLeg = lIdx >= route.legs.length - 1;
        leg.stopNames.forEach((name, sIdx) => {
          const coord = coordsMap.get(name.trim().toLowerCase());
          const isOneBeforeInterchange =
            Boolean(leg.interchangeNext) && sIdx === leg.stopNames.length - 2;
          const isAtInterchange =
            Boolean(leg.interchangeNext) && sIdx >= leg.stopNames.length - 1;
          const isOneBeforeDest = isLastLeg && sIdx === leg.stopNames.length - 2;
          const isFinalStop = isLastLeg && sIdx >= leg.stopNames.length - 1;
          flatStops.push({
            name,
            lat: coord?.lat,
            lng: coord?.lng,
            isOneBeforeInterchange,
            isAtInterchange,
            isOneBeforeDest,
            isFinalStop,
            nextStopName: leg.alightAt,
            interchangeToLine: leg.interchangeNext?.toLine ?? '',
            interchangeToPlatform: leg.interchangeNext?.toPlatform ?? '',
            walkMinutes: leg.interchangeNext?.walkMinutes ?? 3,
          });
        });
      });

      void startNativeMetroTracking(
        {
          city: city.city,
          fromStation: trip.fromStation,
          toStation: trip.toStation,
          stops: flatStops,
        },
        getFlatStopIndex(legIndexRef.current, stopIndexRef.current)
      );
    };

    void bootService();
    return () => {
      active = false;
    };
  }, [city, coordsMap, getFlatStopIndex, route, trip]);

  // High-frequency live GPS listener for smooth in-app map & timeline updates
  useEffect(() => {
    if (!route) return;
    let cancelled = false;
    let webWatchId: number | null = null;
    let nativePollTimer: ReturnType<typeof setInterval> | null = null;

    const startTracking = async () => {
      await requestNativeNotificationPermission();
      await ensureNativeLocationPermission();

      if (isNativeApp()) {
        await startNativeGpsWatch();
        nativePollTimer = setInterval(async () => {
          if (cancelled) return;
          const nativeLoc = await getNativeGpsLocation();
          if (
            nativeLoc?.hasFix &&
            typeof nativeLoc.latitude === 'number' &&
            typeof nativeLoc.longitude === 'number'
          ) {
            handleGpsSample(
              nativeLoc.latitude,
              nativeLoc.longitude,
              nativeLoc.speed ?? null,
              Date.now()
            );
          }
        }, 1200);
      }

      if ('geolocation' in navigator) {
        webWatchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (cancelled) return;
            handleGpsSample(
              pos.coords.latitude,
              pos.coords.longitude,
              pos.coords.speed,
              pos.timestamp || Date.now()
            );
          },
          () => {
            if (!cancelled) {
              setGpsStatus((prev) => (prev === 'searching' ? 'manual' : prev));
            }
          },
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
        );
      }
    };

    void startTracking();

    return () => {
      cancelled = true;
      if (webWatchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(webWatchId);
      }
      if (nativePollTimer) clearInterval(nativePollTimer);
      if (isNativeApp()) void stopNativeGpsWatch();
    };
  }, [handleGpsSample, route]);

  // Manual step forward fallback for deep underground tunnels without GPS signal
  const handleManualNextStop = () => {
    if (!route || !activeLeg) return;
    if (stopIndex < activeLeg.stopNames.length - 1) {
      const nextStop = stopIndex + 1;
      setStopIndex(nextStop);
      setSegmentIndex(nextStop);
      setSegmentProgress(0);
      setGpsStatus('manual');
      const stopCoord = coordsMap.get(activeLeg.stopNames[nextStop].trim().toLowerCase());
      if (stopCoord) {
        setSnappedPos((prev) => ({
          lat: stopCoord.lat,
          lng: stopCoord.lng,
          bearingDeg: prev?.bearingDeg ?? 0,
        }));
      }
      evaluateStationAlerts(legIndex, nextStop);
      if (isNativeApp()) void syncNativeMetroProgress(getFlatStopIndex(legIndex, nextStop));
    } else if (legIndex < route.legs.length - 1) {
      const nextLegIdx = legIndex + 1;
      const nextLeg = route.legs[nextLegIdx];
      setLegIndex(nextLegIdx);
      setStopIndex(0);
      setSegmentIndex(0);
      setSegmentProgress(0);
      const startCoord = coordsMap.get(nextLeg.stopNames[0].trim().toLowerCase());
      if (startCoord) {
        setSnappedPos((prev) => ({
          lat: startCoord.lat,
          lng: startCoord.lng,
          bearingDeg: prev?.bearingDeg ?? 0,
        }));
      }
      notifyPassenger(
        `boarded-leg-${nextLegIdx}`,
        `Changed to ${nextLeg.lineName}`,
        `Now tracking ${nextLeg.lineName} towards ${nextLeg.directionTerminal}.`,
        'sky',
        false
      );
      evaluateStationAlerts(nextLegIdx, 0);
      if (isNativeApp()) void syncNativeMetroProgress(getFlatStopIndex(nextLegIdx, 0));
    }
  };

  const handleEndTrip = () => {
    try {
      sessionStorage.removeItem(ACTIVE_METRO_RIDE_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    if (isNativeApp()) {
      void stopNativeGpsWatch();
      void stopNativeMetroTracking();
    }
    navigate('/local-metro?tab=metro');
  };

  // Compute Current Station, Next Station, Next Action, and Remaining Totals
  const currentStationName = activeLeg
    ? activeLeg.stopNames[Math.min(stopIndex, activeLeg.stopNames.length - 1)]
    : '';
  const hasNextStopInLeg = activeLeg ? stopIndex < activeLeg.stopNames.length - 1 : false;
  const nextStationName = activeLeg
    ? hasNextStopInLeg
      ? activeLeg.stopNames[stopIndex + 1]
      : activeLeg.interchangeNext
        ? `Change to ${activeLeg.interchangeNext.toLine}`
        : 'Final stop reached'
    : '';

  const isOneBeforeInterchange =
    Boolean(activeLeg?.interchangeNext) && activeLeg !== null && stopIndex === activeLeg.stopNames.length - 2;
  const isAtInterchange =
    Boolean(activeLeg?.interchangeNext) && activeLeg !== null && stopIndex >= activeLeg.stopNames.length - 1;
  const isFinalLeg = route ? legIndex >= route.legs.length - 1 : true;
  const isOneBeforeDest =
    isFinalLeg && activeLeg !== null && stopIndex === activeLeg.stopNames.length - 2;
  const isAtDest =
    isFinalLeg && activeLeg !== null && stopIndex >= activeLeg.stopNames.length - 1;

  const stopsRemainingTotal = useMemo(() => {
    if (!route) return 0;
    let rem = Math.max(0, (route.legs[legIndex]?.stopNames.length ?? 1) - 1 - stopIndex);
    for (let i = legIndex + 1; i < route.legs.length; i++) {
      rem += Math.max(0, route.legs[i].stopNames.length - 1);
    }
    return rem;
  }, [legIndex, route, stopIndex]);

  const totalRemainingKm = useMemo(() => {
    if (!route) return 0;
    let total = remainingLegKm ?? Math.max(0, (totalStopsInActiveLeg - 1 - stopIndex) * 1.15);
    for (let i = legIndex + 1; i < route.legs.length; i++) {
      total += Math.max(1, (route.legs[i].stopNames.length - 1) * 1.15);
    }
    return Math.round(total * 10) / 10;
  }, [legIndex, remainingLegKm, route, stopIndex, totalStopsInActiveLeg]);

  const estimatedMinutesLeft = Math.max(
    0,
    stopsRemainingTotal === 0 ? 0 : Math.round(stopsRemainingTotal * 2.2)
  );

  const liveRiderMarker: LiveMetroRiderMarker | null = useMemo(() => {
    if (!snappedPos || !activeLeg) return null;
    return {
      lat: snappedPos.lat,
      lng: snappedPos.lng,
      bearingDeg: snappedPos.bearingDeg,
      label: `${currentStationName} • ${speedKmph} km/h`,
      colorHex: activeLeg.colorHex,
    };
  }, [activeLeg, currentStationName, snappedPos, speedKmph]);

  if (!trip || !city || !route || !activeLeg) {
    return (
      <div className="min-h-screen bg-[#070b14] text-white flex flex-col items-center justify-center px-6 text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
          <TrainFront className="w-7 h-7 text-cyan-400" />
        </div>
        <h1 className="text-lg font-extrabold">No Metro trip is active</h1>
        <p className="text-sm text-slate-400 max-w-sm">
          Choose your starting station and destination on the Metro page, then tap Track My Train to open live tracking.
        </p>
        <button
          type="button"
          onClick={() => navigate('/local-metro?tab=metro')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-sm cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Go to Metro Route Finder
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060a13] text-slate-100 pb-36">
      {/* Top Fixed App Header */}
      <header className="sticky top-0 z-40 bg-[#080e1c]/95 backdrop-blur-md border-b border-slate-800/90 px-3 sm:px-5 py-2.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/local-metro?tab=metro')}
              aria-label="Back to Metro finder"
              className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-slate-500 text-slate-200 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeLeg.colorHex }}
                />
                <h1 className="text-sm sm:text-base font-extrabold text-white truncate">
                  {city.city} Metro · {activeLeg.lineName}
                </h1>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {trip.fromStation} → {trip.toStation}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                gpsStatus === 'live'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : gpsStatus === 'searching'
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
            >
              <LocateFixed className={`w-3 h-3 ${gpsStatus === 'live' ? 'animate-pulse' : ''}`} />
              {gpsStatus === 'live' ? 'Live GPS' : gpsStatus === 'searching' ? 'Finding GPS' : 'Manual'}
            </span>

            <button
              type="button"
              onClick={() => setSoundMuted((v) => !v)}
              title={soundMuted ? 'Unmute sound' : 'Mute sound'}
              className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white cursor-pointer"
            >
              {soundMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>

            <button
              type="button"
              onClick={() => setAlertsEnabled((v) => !v)}
              title={alertsEnabled ? 'Stop reminder alerts on' : 'Stop reminder alerts off'}
              className={`p-2 rounded-xl border cursor-pointer ${
                alertsEnabled
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-slate-900 border-slate-700/80 text-slate-500'
              }`}
            >
              {alertsEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-3 sm:px-5 pt-3 space-y-3.5">
        {/* Alert Banner for 1-Stop Before Interchange / Destination & Arrival */}
        {alertBanner && (
          <div
            className={`rounded-2xl border p-3.5 flex items-start justify-between gap-3 shadow-lg ${
              alertBanner.tone === 'amber'
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-100'
                : alertBanner.tone === 'emerald'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-100'
                  : 'bg-sky-500/15 border-sky-400/40 text-sky-100'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Bell className="w-5 h-5 shrink-0 mt-0.5 text-amber-300 animate-bounce" />
              <div className="min-w-0">
                <div className="text-sm font-extrabold">{alertBanner.title}</div>
                <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{alertBanner.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAlertBanner(null)}
              className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900/70 border border-white/15 hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              OK
            </button>
          </div>
        )}

        {/* Top Small Cards: Current Station  --->  Next Station (with clear arrow + get-down instruction) */}
        <section aria-label="Current and next station">
          <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
            {/* Current Station Card */}
            <div className="rounded-2xl bg-slate-900/95 border border-slate-800 p-3 flex flex-col justify-between shadow-md">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-400">
                  Current Station
                </span>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: activeLeg.colorHex }}
                />
              </div>
              <div className="mt-1 text-sm sm:text-base font-extrabold text-white leading-tight line-clamp-2">
                {currentStationName}
              </div>
              <div className="mt-1.5 text-[11px] text-slate-400 truncate">
                Towards {activeLeg.directionTerminal}
              </div>
            </div>

            {/* Center Directional Arrow */}
            <div className="flex flex-col items-center justify-center px-1">
              <div className="w-8 h-8 rounded-full bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center shadow-[0_0_12px_rgba(34,211,238,0.25)]">
                <ArrowRight className="w-4 h-4 text-cyan-300" />
              </div>
              <span className="text-[10px] font-bold text-slate-400 mt-1">
                {stopsRemainingTotal} left
              </span>
            </div>

            {/* Next Station Card */}
            <div
              className={`rounded-2xl border p-3 flex flex-col justify-between shadow-md ${
                isAtDest || isOneBeforeDest || isAtInterchange || isOneBeforeInterchange
                  ? 'bg-amber-950/35 border-amber-500/50'
                  : 'bg-slate-900/95 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wider ${
                    isOneBeforeInterchange || isOneBeforeDest || isAtInterchange || isAtDest
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                  }`}
                >
                  {hasNextStopInLeg ? 'Next Station' : activeLeg.interchangeNext ? 'Change Line Here' : 'Last Stop'}
                </span>
              </div>

              <div className="mt-1 text-sm sm:text-base font-extrabold text-white leading-tight line-clamp-2">
                {nextStationName}
              </div>

              <div className="mt-1.5 text-[11px] font-bold leading-tight">
                {isAtDest ? (
                  <span className="text-emerald-300">Get down here (destination)</span>
                ) : isAtInterchange && activeLeg.interchangeNext ? (
                  <span className="text-amber-300">
                    Get down &amp; walk to {activeLeg.interchangeNext.toLine}
                  </span>
                ) : isOneBeforeDest ? (
                  <span className="text-amber-300">Get ready to get down next stop</span>
                ) : isOneBeforeInterchange && activeLeg.interchangeNext ? (
                  <span className="text-amber-300">
                    Get down next to change line
                  </span>
                ) : (
                  <span className="text-slate-400 font-medium">Stay on this train</span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Top Compact Live Mini-Map with smoothly gliding arrow */}
        <section className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 shadow-lg">
          <div className="px-3.5 py-2 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
              <Compass className="w-3.5 h-3.5 text-cyan-400" />
              Live Route Map
            </span>
            <span className="text-[11px] text-slate-400">
              {totalRemainingKm > 0 ? `${totalRemainingKm} km left` : 'Arrived'} · ~{estimatedMinutesLeft} min
            </span>
          </div>
          <MetroNetworkMap
            city={city}
            userGps={rawGps}
            nearestStations={[]}
            selectedSource={trip.fromStation}
            selectedDest={trip.toStation}
            activeRoute={route}
            liveRider={liveRiderMarker}
            compact
            nearbyConnections={
              showNearbyTransit && nearbyConnections
                ? {
                    railStations: nearbyConnections.allRailStations,
                    busStops: nearbyConnections.allBusStops,
                  }
                : null
            }
            onSelectRailStation={(code) => navigate(`/stations?code=${code}`)}
            onSelectStation={() => {}}
          />
          {nearbyConnections &&
            (nearbyConnections.allRailStations.length > 0 || nearbyConnections.allBusStops.length > 0) && (
              <div className="px-3.5 py-1.5 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-3 text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3.5 h-3.5 rounded bg-sky-600 text-white text-[9px] font-black inline-flex items-center justify-center">
                      R
                    </span>
                    {nearbyConnections.allRailStations.length} Railway Station
                    {nearbyConnections.allRailStations.length === 1 ? '' : 's'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3.5 h-3.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black inline-flex items-center justify-center">
                      B
                    </span>
                    {nearbyConnections.allBusStops.length} Bus Stop
                    {nearbyConnections.allBusStops.length === 1 ? '' : 's'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNearbyTransit((v) => !v)}
                  className={`px-2 py-0.5 rounded-md border font-bold cursor-pointer ${
                    showNearbyTransit
                      ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {showNearbyTransit ? 'Hide Nearby' : 'Show Bus & Rail'}
                </button>
              </div>
            )}
        </section>

        {/* Railway-Style Vertical Metro Route Timeline with Smoothly Moving Train Icon */}
        <section className="rounded-2xl border border-slate-800 bg-[#0b1220] p-3.5 sm:p-4 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <TrainFront className="w-4 h-4 text-cyan-400" />
                All Stations On Your Route ({route.totalStops + 1} stops)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Train icon slides smoothly as you move · Bus stops &amp; railway links shown beside stations
              </p>
            </div>
            <button
              type="button"
              onClick={handleManualNextStop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5 text-cyan-400" />
              {hasNextStopInLeg ? 'Next Stop (Tunnel)' : legIndex < route.legs.length - 1 ? 'Board Next Line' : 'Arrived'}
            </button>
          </div>

          {route.legs.map((leg, lIdx) => {
            const isPastLeg = lIdx < legIndex;
            const isCurrentLeg = lIdx === legIndex;
            const totalStopsInLeg = leg.stopNames.length;
            const rowHeightPx = showNearbyTransit
              ? STATION_ROW_HEIGHT_WITH_NEARBY_PX
              : STATION_ROW_HEIGHT_BASE_PX;

            // Continuous train vertical offset inside the current leg timeline
            const clampedSeg = Math.max(0, Math.min(totalStopsInLeg - 1, isCurrentLeg ? segmentIndex : 0));
            const smoothFrac = isCurrentLeg && clampedSeg < totalStopsInLeg - 1 ? segmentProgress : 0;
            const continuousStopPos = isCurrentLeg
              ? Math.max(stopIndex, clampedSeg + smoothFrac)
              : isPastLeg
                ? totalStopsInLeg - 1
                : 0;
            const trainTopPx = continuousStopPos * rowHeightPx + rowHeightPx / 2 - 18;

            return (
              <div key={`${leg.lineId}-${lIdx}`} className="space-y-3">
                {/* Leg Header Pill */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900/90 border border-slate-800 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: leg.colorHex }}
                    />
                    <span className="text-xs font-extrabold text-white">{leg.lineName}</span>
                    <span className="text-[11px] text-slate-400">
                      Towards {leg.directionTerminal}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-semibold">
                      {leg.boardPlatform}
                    </span>
                    <span className="text-slate-400">{leg.stopsCount} stops</span>
                  </div>
                </div>

                {/* Vertical Station List with Continuous Line + Sliding Train Marker */}
                <div className="relative pl-12 pr-1">
                  {/* Continuous Background Vertical Line */}
                  {totalStopsInLeg > 1 && (
                    <div
                      className="absolute left-[22px] w-1.5 rounded-full opacity-30"
                      style={{
                        top: `${rowHeightPx / 2}px`,
                        height: `${(totalStopsInLeg - 1) * rowHeightPx}px`,
                        backgroundColor: leg.colorHex,
                      }}
                    />
                  )}

                  {/* Completed Track Glow Fill (Smoothly grows as train moves) */}
                  {totalStopsInLeg > 1 && (isPastLeg || isCurrentLeg) && (
                    <div
                      className="absolute left-[22px] w-1.5 rounded-full shadow-[0_0_10px_rgba(34,211,238,0.5)]"
                      style={{
                        top: `${rowHeightPx / 2}px`,
                        height: `${Math.max(0, continuousStopPos) * rowHeightPx}px`,
                        backgroundColor: leg.colorHex,
                        transition: 'height 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    />
                  )}

                  {/* Smoothly Gliding Railway-Style Metro Train Bubble */}
                  {isCurrentLeg && (
                    <div
                      className="absolute left-[5px] z-20 w-9 h-9 rounded-full flex items-center justify-center shadow-[0_0_18px_rgba(34,211,238,0.75)] border-2 border-white pointer-events-none"
                      style={{
                        top: `${trainTopPx}px`,
                        backgroundColor: leg.colorHex,
                        transition: 'top 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    >
                      <TrainFront className="w-4 h-4 text-white" />
                      <span
                        className="absolute inset-0 rounded-full animate-ping opacity-35"
                        style={{ backgroundColor: leg.colorHex }}
                      />
                    </div>
                  )}

                  {/* Station Nodes */}
                  {leg.stopNames.map((stopName, sIdx) => {
                    const isFirst = sIdx === 0;
                    const isLast = sIdx === totalStopsInLeg - 1;
                    const isPassed = isPastLeg || (isCurrentLeg && sIdx < stopIndex);
                    const isCurrentStop = isCurrentLeg && sIdx === stopIndex;
                    const isNextStop = isCurrentLeg && sIdx === stopIndex + 1;
                    const isInterchangeStop = isLast && Boolean(leg.interchangeNext);
                    const isFinalStop = isLast && lIdx === route.legs.length - 1;
                    const stopConn = showNearbyTransit
                      ? nearbyConnections?.byMetroStop[stopName.trim().toLowerCase()]
                      : undefined;

                    return (
                      <div
                        key={`${stopName}-${sIdx}`}
                        className="relative flex items-center justify-between gap-2 border-b border-slate-800/40 last:border-b-0"
                        style={{ height: `${rowHeightPx}px` }}
                      >
                        {/* Station Dot on Vertical Line */}
                        <div
                          className={`absolute -left-[33px] z-10 flex items-center justify-center rounded-full border-2 transition-all ${
                            isCurrentStop
                              ? 'w-4 h-4 bg-white border-cyan-400 scale-110'
                              : isPassed
                                ? 'w-3.5 h-3.5 bg-emerald-400 border-slate-950'
                                : isFinalStop || isInterchangeStop
                                  ? 'w-4 h-4 bg-amber-400 border-slate-950'
                                  : 'w-3 h-3 bg-slate-900 border-slate-400'
                          }`}
                        />

                        {/* Station Name + Helper Tag + Nearby Bus & Railway Pills */}
                        <div className="min-w-0 flex-1 pr-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-sm font-bold truncate ${
                                isCurrentStop
                                  ? 'text-cyan-300 font-extrabold'
                                  : isPassed
                                    ? 'text-slate-400'
                                    : isFinalStop || isInterchangeStop
                                      ? 'text-amber-300 font-extrabold'
                                      : 'text-slate-100'
                              }`}
                            >
                              {stopName}
                            </span>

                            {isCurrentStop && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                                YOU ARE HERE
                              </span>
                            )}
                            {isNextStop && !isInterchangeStop && !isFinalStop && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                                NEXT STOP
                              </span>
                            )}
                            {isInterchangeStop && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                                CHANGE TRAIN
                              </span>
                            )}
                            {isFinalStop && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                                GET DOWN HERE
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {isFirst
                              ? `Board here (${leg.boardPlatform})`
                              : isInterchangeStop
                                ? `Get down here to change to ${leg.interchangeNext?.toLine}`
                                : isFinalStop
                                  ? 'Your destination station'
                                  : isPassed
                                    ? 'Crossed'
                                    : isNextStop
                                      ? 'Next stop coming up'
                                      : `Stop ${sIdx + 1} of ${totalStopsInLeg}`}
                          </div>

                          {stopConn &&
                            (stopConn.railStations.length > 0 || stopConn.busStops.length > 0) && (
                              <div className="flex items-center gap-1.5 mt-1.5 overflow-x-auto no-scrollbar">
                                {stopConn.railStations.slice(0, 1).map((rail) => (
                                  <button
                                    key={rail.code}
                                    type="button"
                                    onClick={() => navigate(`/stations?code=${rail.code}`)}
                                    title={`View ${rail.name} (${rail.code}) trains`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/30 border border-sky-500/35 text-sky-300 text-[10px] font-bold shrink-0 cursor-pointer"
                                  >
                                    <Train className="w-2.5 h-2.5" />
                                    <span>
                                      {rail.name} ({rail.code}) · {rail.distanceM}m
                                    </span>
                                  </button>
                                ))}
                                {stopConn.busStops.slice(0, 1).map((bus) => (
                                  <span
                                    key={bus.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10px] font-semibold shrink-0"
                                  >
                                    <Bus className="w-2.5 h-2.5 text-amber-400" />
                                    <span className="truncate max-w-[175px]">
                                      {bus.name} · {bus.distanceM}m
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}
                        </div>

                        {/* Status Icon Right */}
                        <div className="shrink-0">
                          {isPassed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          ) : isCurrentStop ? (
                            <Navigation className="w-4 h-4 text-cyan-400 animate-pulse" />
                          ) : isFinalStop ? (
                            <MapPin className="w-4 h-4 text-emerald-400" />
                          ) : isInterchangeStop ? (
                            <Repeat className="w-4 h-4 text-amber-400" />
                          ) : (
                            <span className="text-[11px] text-slate-500 font-mono">
                              #{sIdx + 1}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Interchange Transfer Step Card between legs */}
                {leg.interchangeNext && (
                  <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 p-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <Repeat className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-extrabold text-amber-200">
                          Change train at {leg.interchangeNext.stationName}
                        </div>
                        <p className="text-[11px] text-amber-100/80 mt-0.5">
                          Get down from {leg.interchangeNext.fromLine} ({leg.interchangeNext.fromPlatform}), walk ~
                          {leg.interchangeNext.walkMinutes} mins to {leg.interchangeNext.toLine} (
                          {leg.interchangeNext.toPlatform}) towards {leg.interchangeNext.toDirectionTerminal}.
                        </p>
                      </div>
                    </div>
                    {isCurrentLeg && stopIndex >= totalStopsInLeg - 1 && lIdx < route.legs.length - 1 && (
                      <button
                        type="button"
                        onClick={handleManualNextStop}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer shrink-0"
                      >
                        I Boarded {leg.interchangeNext.toLine} →
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </main>

      {/* Bottom Sticky Speed & Journey Dock (styled after Railway TrainDetails bottom bar) */}
      <footer className="fixed bottom-0 inset-x-0 z-40 bg-[#080d19]/95 backdrop-blur-lg border-t border-slate-800/90 px-3 sm:px-5 py-2.5 shadow-[0_-8px_24px_rgba(0,0,0,0.45)]">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2.5">
          {/* Speed & Remaining Info */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 shrink-0">
              <Gauge className="w-4 h-4" />
              <span className="text-sm font-extrabold tabular-nums">{speedKmph}</span>
              <span className="text-[10px] font-bold uppercase text-cyan-200/80">km/h</span>
            </div>

            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                {stopsRemainingTotal === 0
                  ? 'Reached Destination'
                  : `${stopsRemainingTotal} stop${stopsRemainingTotal === 1 ? '' : 's'} left`}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {totalRemainingKm > 0 ? `${totalRemainingKm} km · ` : ''}
                {estimatedMinutesLeft > 0 ? `~${estimatedMinutesLeft} min` : 'Get down here'}
              </div>
            </div>
          </div>

          {/* End Ride Button */}
          <button
            type="button"
            onClick={handleEndTrip}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs cursor-pointer shrink-0 shadow-md"
          >
            <Square className="w-3.5 h-3.5" />
            End Trip
          </button>
        </div>
      </footer>
    </div>
  );
}
