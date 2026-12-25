import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlarmClock,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  Bus,
  CheckCircle2,
  Clock,
  Compass,
  Gauge,
  LocateFixed,
  MapPin,
  Navigation,
  Pause,
  Play,
  Repeat,
  SkipForward,
  Square,
  Train,
  TrainFront,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { METRO_SYSTEMS } from '../data/metroSystemsData';
import type { MetroRouteOption } from '../utils/metroRouter';
import { haversineKm, snapGpsToMetroRoute } from '../utils/metroRouter';
import {
  loadNearbyConnectionsForRoute,
  type RouteNearbyConnections,
} from '../utils/metroNearbyTransit';
import { openGoogleMapsDirections, setCachedUserGps } from '../utils/googleMapsLinks';
import { alarmAudioService } from '../utils/alarmAudioService';
import MetroNetworkMap, { type LiveMetroRiderMarker } from '../components/MetroNetworkMap';
import {
  ensureNativeLocationPermission,
  getNativeGpsLocation,
  getNativeMetroState,
  isNativeApp,
  requestNativeNotificationPermission,
  sendPhoneNotification,
  startNativeGpsWatch,
  startNativeMetroTracking,
  stopNativeGpsWatch,
  stopNativeMetroTracking,
  syncNativeMetroProgress,
} from '../utils/nativeAlarmBridge';
import { formatDurationInHours } from '../utils/liveStatusUtils';

export const ACTIVE_METRO_RIDE_STORAGE_KEY = 'rt_active_metro_ride_v1';

export interface ActiveMetroRidePayload {
  cityId: string;
  route: MetroRouteOption;
  fromStation: string;
  toStation: string;
  startedAt?: number;
  simulate?: boolean;
}

const STATION_ROW_HEIGHT_BASE_PX = 82;
const STATION_ROW_HEIGHT_WITH_NEARBY_PX = 118;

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
  const [gpsStatus, setGpsStatus] = useState<'searching' | 'live' | 'away' | 'manual'>('searching');
  const [distanceAwayKm, setDistanceAwayKm] = useState<number | null>(null);
  const [isSimulating, setIsSimulating] = useState<boolean>(() => Boolean(trip?.simulate));
  const [remainingLegKm, setRemainingLegKm] = useState<number | null>(null);

  const [soundMuted, setSoundMuted] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [wakeAlarmEnabled, setWakeAlarmEnabled] = useState(true);
  const [wakeTriggerMode, setWakeTriggerMode] = useState<'ON_LEAVE_PREV' | 'AT_PREV_STOP'>('ON_LEAVE_PREV');
  const [simSpeed, setSimSpeed] = useState<0.5 | 1 | 2>(1);
  const [showNearbyTransit, setShowNearbyTransit] = useState(true);
  const [nearbyConnections, setNearbyConnections] = useState<RouteNearbyConnections | null>(null);
  const [bottomSheetExpanded, setBottomSheetExpanded] = useState(false);
  const [sheetDragProgress, setSheetDragProgress] = useState<number | null>(null);
  const [clockTickMs, setClockTickMs] = useState(() => Date.now());
  const [alertBanner, setAlertBanner] = useState<{
    title: string;
    message: string;
    tone: 'amber' | 'emerald' | 'sky';
  } | null>(null);

  const bottomSheetDragYRef = useRef<number | null>(null);
  const sheetDragStartTimeRef = useRef<number>(0);
  const sheetDidDragRef = useRef<boolean>(false);
  const activeMetroStopRef = useRef<HTMLDivElement | null>(null);
  const firedAlertKeysRef = useRef<Set<string>>(new Set());
  const firedWakeKeysRef = useRef<Set<string>>(new Set());
  const prevGpsSampleRef = useRef<{ lat: number; lng: number; timeMs: number } | null>(null);
  const nativeBgStartedRef = useRef(false);
  const isSimulatingRef = useRef(isSimulating);
  isSimulatingRef.current = isSimulating;
  const wakeAlarmEnabledRef = useRef(wakeAlarmEnabled);
  wakeAlarmEnabledRef.current = wakeAlarmEnabled;
  const wakeTriggerModeRef = useRef(wakeTriggerMode);
  wakeTriggerModeRef.current = wakeTriggerMode;
  const simSpeedRef = useRef(simSpeed);
  simSpeedRef.current = simSpeed;
  const soundMutedRef = useRef(soundMuted);
  soundMutedRef.current = soundMuted;
  const gpsStatusRef = useRef(gpsStatus);
  gpsStatusRef.current = gpsStatus;
  const legIndexRef = useRef(0);
  const stopIndexRef = useRef(0);
  legIndexRef.current = legIndex;
  stopIndexRef.current = stopIndex;

  const route = trip?.route ?? null;
  const activeLeg = route ? route.legs[Math.min(legIndex, route.legs.length - 1)] : null;
  const totalStopsInActiveLeg = activeLeg?.stopNames.length ?? 0;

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

  // Convert flat index from native MetroTrackingService back to { legIdx, stopIdx }
  const flatToLegStop = useCallback(
    (flatIdx: number) => {
      if (!route || route.legs.length === 0) return { legIdx: 0, stopIdx: 0 };
      let remaining = Math.max(0, flatIdx);
      for (let i = 0; i < route.legs.length; i++) {
        const len = route.legs[i].stopNames.length;
        if (remaining < len) {
          return { legIdx: i, stopIdx: remaining };
        }
        remaining -= len;
      }
      const lastLegIdx = route.legs.length - 1;
      return {
        legIdx: lastLegIdx,
        stopIdx: Math.max(0, route.legs[lastLegIdx].stopNames.length - 1),
      };
    },
    [route]
  );

  // Build flat stops metadata payload shared between live background GPS and lock-screen Demo Simulation
  const buildFlatStops = useCallback(() => {
    const flatStops: Array<Record<string, unknown>> = [];
    if (!route) return flatStops;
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
    return flatStops;
  }, [coordsMap, route]);

  // Trigger full-screen continuous Metro wake-up alarm (works for BOTH Interchanges & Final Destination)
  const triggerMetroWakeAlarm = useCallback(
    (
      currLegIdx: number,
      targetStopIdxInLeg: number,
      kind: 'interchange' | 'destination',
      etaMinutes = 1
    ) => {
      if (!route || !city || !wakeAlarmEnabledRef.current || soundMuted) return;
      const leg = route.legs[currLegIdx];
      if (!leg) return;

      const targetFlatIdx = getFlatStopIndex(currLegIdx, targetStopIdxInLeg);
      const wakeKey = `wake-${targetFlatIdx}`;
      if (firedWakeKeysRef.current.has(wakeKey)) return;
      firedWakeKeysRef.current.add(wakeKey);

      const targetStationName = leg.stopNames[targetStopIdxInLeg] ?? leg.alightAt;
      const displayLine =
        kind === 'interchange' && leg.interchangeNext
          ? `Get down at ${targetStationName} -> ${leg.interchangeNext.toLine}`
          : `Final Stop: ${targetStationName}`;

      void alarmAudioService.startContinuousAlarm({
        trainNumber: `${city.city} Metro`,
        trainName: displayLine,
        stationName: targetStationName,
        stationCode: 'METRO',
        platform:
          kind === 'interchange' && leg.interchangeNext
            ? leg.interchangeNext.toPlatform
            : 'Destination',
        distanceKm: 0.4,
        etaMinutes,
      });

      // Mark dedupe key on Android background MetroTrackingService for live rides so it won't double-ring
      if (isNativeApp() && !isSimulatingRef.current) {
        const flatCurrIdx = getFlatStopIndex(currLegIdx, stopIndexRef.current);
        void syncNativeMetroProgress(
          flatCurrIdx,
          wakeKey,
          wakeAlarmEnabledRef.current,
          wakeTriggerModeRef.current
        );
      }
    },
    [city, getFlatStopIndex, route, soundMuted]
  );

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
      if (isNativeApp() && !isSimulatingRef.current) {
        let offset = 0;
        if (route) {
          for (let i = 0; i < legIndexRef.current && i < route.legs.length; i++) {
            offset += route.legs[i].stopNames.length;
          }
        }
        void syncNativeMetroProgress(
          offset + stopIndexRef.current,
          key,
          wakeAlarmEnabledRef.current,
          wakeTriggerModeRef.current
        );
      }
    },
    [alertsEnabled, route, soundMuted]
  );

  // Initialize starting marker coordinate from first boarding stop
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

    if (trip.simulate) {
      notifyPassenger(
        'ride-started',
        'Demo ride simulation started',
        `Simulating ${activeLeg.lineName} from ${trip.fromStation} to ${trip.toStation}. Alerts will pop 1 stop before line changes & arrival.`,
        'sky',
        false
      );
    }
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
      if (!route || (!alertsEnabled && !wakeAlarmEnabledRef.current)) return;
      const leg = route.legs[currLegIdx];
      if (!leg) return;

      const stopsLeftInLeg = Math.max(0, leg.stopNames.length - 1 - currStopIdx);
      const isLastLeg = currLegIdx >= route.legs.length - 1;

      let flatIdx = currStopIdx;
      for (let i = 0; i < currLegIdx && i < route.legs.length; i++) {
        flatIdx += route.legs[i].stopNames.length;
      }

      if (stopsLeftInLeg === 1 && leg.interchangeNext) {
        if (alertsEnabled) {
          notifyPassenger(
            `pre-interchange-${flatIdx}`,
            `Next stop: change line at ${leg.alightAt}`,
            `Your current station is ${leg.stopNames[currStopIdx]}. Next station is ${leg.alightAt} — get down there and change to ${leg.interchangeNext.toLine}.`,
            'amber',
            true
          );
        }
        if (wakeTriggerModeRef.current === 'AT_PREV_STOP') {
          triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'interchange', 2);
        }
      } else if (stopsLeftInLeg === 0 && leg.interchangeNext) {
        if (alertsEnabled) {
          notifyPassenger(
            `at-interchange-${flatIdx}`,
            `Get down now — ${leg.alightAt}`,
            `You are at ${leg.alightAt}. Get down here and walk ${formatDurationInHours(leg.interchangeNext.walkMinutes)} to ${leg.interchangeNext.toLine} (${leg.interchangeNext.toPlatform}).`,
            'amber',
            true
          );
        }
        triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'interchange', 0);
      } else if (stopsLeftInLeg === 1 && isLastLeg) {
        if (alertsEnabled) {
          notifyPassenger(
            `pre-dest-${flatIdx}`,
            `Next station is your last stop`,
            `Your current station is ${leg.stopNames[currStopIdx]}. Next stop is ${leg.alightAt} — get ready to get down.`,
            'amber',
            true
          );
        }
        if (wakeTriggerModeRef.current === 'AT_PREV_STOP') {
          triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'destination', 2);
        }
      } else if (stopsLeftInLeg === 0 && isLastLeg) {
        if (alertsEnabled) {
          notifyPassenger(
            `at-dest-${flatIdx}`,
            `You reached ${leg.alightAt}`,
            `This is your final station. Please get down here.`,
            'emerald',
            true
          );
        }
        triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'destination', 0);
      }
    },
    [alertsEnabled, notifyPassenger, route, triggerMetroWakeAlarm]
  );

  // Helper to launch native Android background location service only when actually near this Metro city
  const startAndroidBgService = useCallback(async () => {
    if (!route || !city || !trip || !isNativeApp() || nativeBgStartedRef.current) return;
    await requestNativeNotificationPermission();
    const locGranted = await ensureNativeLocationPermission();
    if (!locGranted) return;
    nativeBgStartedRef.current = true;

    const flatStops = buildFlatStops();
    const flatIdx = getFlatStopIndex(legIndexRef.current, stopIndexRef.current);

    void startNativeMetroTracking(
      {
        city: city.city,
        fromStation: trip.fromStation,
        toStation: trip.toStation,
        stops: flatStops,
      },
      flatIdx,
      wakeAlarmEnabledRef.current && !soundMutedRef.current,
      wakeTriggerModeRef.current
    );
  }, [buildFlatStops, city, getFlatStopIndex, route, trip]);

  // Process any fresh GPS reading continuously along the active route polyline
  const handleGpsSample = useCallback(
    (lat: number, lng: number, reportedSpeedMs: number | null | undefined, timestampMs: number) => {
      if (!route || !city || !trip) return;
      if (isSimulatingRef.current) return;
      const currLegIdx = legIndexRef.current;
      const leg = route.legs[currLegIdx];
      if (!leg) return;

      setRawGps({ lat, lng });
      setCachedUserGps(lat, lng);

      // Snap continuously onto current leg segments
      const snap = snapGpsToMetroRoute(coordsMap, leg, lat, lng, stopIndexRef.current);
      if (snap) {
        // Guard: if passenger is > 2 km away from this Metro line (e.g. checking Hyd Metro from Mancherial)
        if (snap.distanceFromLineKm > 2.0) {
          setGpsStatus('away');
          setDistanceAwayKm(Math.round(snap.distanceFromLineKm));
          setSpeedKmph(0);
          prevGpsSampleRef.current = { lat, lng, timeMs: timestampMs };
          return;
        }

        setDistanceAwayKm(null);
        setGpsStatus('live');

        // Start native background service once user is genuinely within Metro corridor
        if (isNativeApp() && !nativeBgStartedRef.current) {
          void startAndroidBgService();
        }

        notifyPassenger(
          'ride-started',
          'Metro tracking started',
          `On ${leg.lineName} to ${trip.toStation}. We will remind you 1 stop before you need to get down.`,
          'sky',
          false
        );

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

        // Fire continuous Wake-Up Alarm on departure from previous stop (~25% along final segment before Interchange or Final Destination)
        const isLastSegmentOfLeg = snap.segmentIndex === leg.stopNames.length - 2;
        const isLastLeg = currLegIdx >= route.legs.length - 1;
        if (
          wakeAlarmEnabledRef.current &&
          wakeTriggerModeRef.current === 'ON_LEAVE_PREV' &&
          isLastSegmentOfLeg &&
          snap.segmentProgress >= 0.25
        ) {
          if (leg.interchangeNext) {
            triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'interchange', 1);
          } else if (isLastLeg) {
            triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'destination', 1);
          }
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
    [city, coordsMap, evaluateStationAlerts, notifyPassenger, route, startAndroidBgService, triggerMetroWakeAlarm, trip]
  );

  // Smooth Simulation / Preview loop (runs natively inside MetroTrackingService on Android so it rings even when screen is locked)
  const simProgressRef = useRef(0);
  useEffect(() => {
    if (!isSimulating || !route) return;
    simProgressRef.current = segmentProgress;

    if (isNativeApp()) {
      let cancelled = false;
      let pollTimer: number | null = null;
      let lastBannerKey = '';

      const updatePositionForSim = (currLIdx: number, currSIdx: number, t: number) => {
        const leg = route.legs[currLIdx];
        if (!leg) return;
        const aName = leg.stopNames[currSIdx];
        const bName = leg.stopNames[currSIdx + 1];
        if (aName && bName) {
          const aCoord = coordsMap.get(aName.trim().toLowerCase());
          const bCoord = coordsMap.get(bName.trim().toLowerCase());
          if (aCoord && bCoord) {
            const iLat = aCoord.lat + t * (bCoord.lat - aCoord.lat);
            const iLng = aCoord.lng + t * (bCoord.lng - aCoord.lng);
            const snap = snapGpsToMetroRoute(coordsMap, leg, iLat, iLng, currSIdx);
            if (snap) {
              setSnappedPos({
                lat: snap.snappedLat,
                lng: snap.snappedLng,
                bearingDeg: snap.bearingDeg,
              });
              setRemainingLegKm(snap.remainingLegKm);
            } else {
              setSnappedPos((prev) => ({
                lat: iLat,
                lng: iLng,
                bearingDeg: prev?.bearingDeg ?? 0,
              }));
            }
          }
        } else if (aName) {
          const sc = coordsMap.get(aName.trim().toLowerCase());
          if (sc) {
            setSnappedPos((prev) => ({
              lat: sc.lat,
              lng: sc.lng,
              bearingDeg: prev?.bearingDeg ?? 0,
            }));
          }
        }
        const curveSpeed = t > 0 ? Math.round(14 + Math.sin(t * Math.PI) * 26) : 0;
        setSpeedKmph(curveSpeed);
      };

      const updateUiBannerFromStop = (currLIdx: number, currSIdx: number) => {
        const leg = route.legs[currLIdx];
        if (!leg || !alertsEnabled) return;
        const stopsLeftInLeg = Math.max(0, leg.stopNames.length - 1 - currSIdx);
        const isLastLeg = currLIdx >= route.legs.length - 1;
        const key = `${currLIdx}-${currSIdx}`;
        if (key === lastBannerKey) return;
        lastBannerKey = key;

        if (stopsLeftInLeg === 1 && leg.interchangeNext) {
          setAlertBanner({
            title: `Next stop: change line at ${leg.alightAt}`,
            message: `Your current station is ${leg.stopNames[currSIdx]}. Next station is ${leg.alightAt} — get down there and change to ${leg.interchangeNext.toLine}.`,
            tone: 'amber',
          });
        } else if (stopsLeftInLeg === 0 && leg.interchangeNext) {
          setAlertBanner({
            title: `Get down now — ${leg.alightAt}`,
            message: `You are at ${leg.alightAt}. Get down here and walk ${formatDurationInHours(leg.interchangeNext.walkMinutes)} to ${leg.interchangeNext.toLine} (${leg.interchangeNext.toPlatform}).`,
            tone: 'amber',
          });
        } else if (stopsLeftInLeg === 1 && isLastLeg) {
          setAlertBanner({
            title: `Next station is your last stop`,
            message: `Your current station is ${leg.stopNames[currSIdx]}. Next stop is ${leg.alightAt} — get ready to get down.`,
            tone: 'amber',
          });
        } else if (stopsLeftInLeg === 0 && isLastLeg) {
          setAlertBanner({
            title: `You reached ${leg.alightAt}`,
            message: `This is your final station. Please get down here.`,
            tone: 'emerald',
          });
        } else if (currLIdx > 0 && currSIdx === 0) {
          setAlertBanner({
            title: `Changed to ${leg.lineName}`,
            message: `Now on ${leg.lineName} towards ${leg.directionTerminal}.`,
            tone: 'sky',
          });
        }
      };

      void (async () => {
        await requestNativeNotificationPermission();
        if (cancelled || !city || !trip) return;

        const flatStops = buildFlatStops();
        const startFlatIdx = getFlatStopIndex(legIndexRef.current, stopIndexRef.current);
        await startNativeMetroTracking(
          {
            city: city.city,
            fromStation: trip.fromStation,
            toStation: trip.toStation,
            stops: flatStops,
          },
          startFlatIdx,
          wakeAlarmEnabledRef.current && !soundMutedRef.current,
          wakeTriggerModeRef.current,
          {
            simMode: true,
            simSpeed: simSpeedRef.current,
            simProgress: simProgressRef.current,
            preserveFiredKeys: startFlatIdx > 0 || simProgressRef.current > 0,
          }
        );

        if (cancelled) {
          if (gpsStatusRef.current !== 'live') void stopNativeMetroTracking();
          return;
        }

        pollTimer = window.setInterval(async () => {
          if (cancelled) return;
          const st = await getNativeMetroState();
          if (cancelled || !st) return;

          const { legIdx: nextL, stopIdx: nextS } = flatToLegStop(st.currentIndex);
          const t = Math.max(0, Math.min(1, st.simProgress));
          simProgressRef.current = t;
          setLegIndex(nextL);
          setStopIndex(nextS);
          setSegmentIndex(nextS);
          setSegmentProgress(t);
          updatePositionForSim(nextL, nextS, t);
          updateUiBannerFromStop(nextL, nextS);

          if (st.simMode && !st.simActive) {
            setSpeedKmph(0);
            setIsSimulating(false);
          }
        }, 180);
      })();

      return () => {
        cancelled = true;
        if (pollTimer !== null) window.clearInterval(pollTimer);
        if (gpsStatusRef.current !== 'live') {
          void stopNativeMetroTracking();
        }
      };
    }

    const timer = window.setInterval(() => {
      const currLegIdx = legIndexRef.current;
      const leg = route.legs[currLegIdx];
      if (!leg) {
        setIsSimulating(false);
        return;
      }

      const currStopIdx = stopIndexRef.current;
      if (currStopIdx >= leg.stopNames.length - 1) {
        if (currLegIdx < route.legs.length - 1) {
          const nextLegIdx = currLegIdx + 1;
          const nextLeg = route.legs[nextLegIdx];
          setLegIndex(nextLegIdx);
          setStopIndex(0);
          setSegmentIndex(0);
          simProgressRef.current = 0;
          setSegmentProgress(0);
          const sc = coordsMap.get(nextLeg.stopNames[0].trim().toLowerCase());
          if (sc) {
            setSnappedPos((prev) => ({
              lat: sc.lat,
              lng: sc.lng,
              bearingDeg: prev?.bearingDeg ?? 0,
            }));
          }
          notifyPassenger(
            `boarded-leg-${nextLegIdx}`,
            `Changed to ${nextLeg.lineName}`,
            `Now on ${nextLeg.lineName} towards ${nextLeg.directionTerminal}.`,
            'sky',
            false
          );
          evaluateStationAlerts(nextLegIdx, 0);
        } else {
          setSpeedKmph(0);
          setIsSimulating(false);
        }
        return;
      }

      const step = 0.065 * simSpeedRef.current;
      simProgressRef.current = Math.min(1, simProgressRef.current + step);
      const t = simProgressRef.current;

      // Fire continuous Wake-Up Alarm on departure from previous stop before Interchange or Final Destination
      const isLastSegmentOfLeg = currStopIdx === leg.stopNames.length - 2;
      const isLastLeg = currLegIdx >= route.legs.length - 1;
      if (
        wakeAlarmEnabledRef.current &&
        wakeTriggerModeRef.current === 'ON_LEAVE_PREV' &&
        isLastSegmentOfLeg &&
        t >= 0.25
      ) {
        if (leg.interchangeNext) {
          triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'interchange', 1);
        } else if (isLastLeg) {
          triggerMetroWakeAlarm(currLegIdx, leg.stopNames.length - 1, 'destination', 1);
        }
      }
      const aName = leg.stopNames[currStopIdx];
      const bName = leg.stopNames[currStopIdx + 1];
      const aCoord = coordsMap.get(aName.trim().toLowerCase());
      const bCoord = coordsMap.get(bName.trim().toLowerCase());

      if (aCoord && bCoord) {
        const iLat = aCoord.lat + t * (bCoord.lat - aCoord.lat);
        const iLng = aCoord.lng + t * (bCoord.lng - aCoord.lng);
        const snap = snapGpsToMetroRoute(coordsMap, leg, iLat, iLng, currStopIdx);
        if (snap) {
          setSnappedPos({
            lat: snap.snappedLat,
            lng: snap.snappedLng,
            bearingDeg: snap.bearingDeg,
          });
          setRemainingLegKm(snap.remainingLegKm);
        } else {
          setSnappedPos((prev) => ({
            lat: iLat,
            lng: iLng,
            bearingDeg: prev?.bearingDeg ?? 0,
          }));
        }
      }

      // Realistic Metro cruise speed curve (slower departing/stopping, 38 km/h mid-segment)
      const curveSpeed = Math.round(14 + Math.sin(t * Math.PI) * 26);
      setSpeedKmph(curveSpeed);
      setSegmentIndex(currStopIdx);
      setSegmentProgress(t);

      if (t >= 0.99) {
        const arrivedStop = currStopIdx + 1;
        setStopIndex(arrivedStop);
        setSegmentIndex(arrivedStop);
        simProgressRef.current = 0;
        setSegmentProgress(0);
        evaluateStationAlerts(currLegIdx, arrivedStop);
      }
    }, 180);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSimulating, route, coordsMap]);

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

    // Sync native MetroTrackingService firedKeys & stop progress whenever user returns to app
    const syncFromNative = async () => {
      if (!isNativeApp() || isSimulatingRef.current) return;
      const st = await getNativeMetroState();
      if (cancelled || !st || !st.active || st.simMode) return;
      if (st.firedKeys) {
        for (const k of st.firedKeys.split(',')) {
          const clean = k.trim();
          if (clean) {
            if (clean.startsWith('wake-')) firedWakeKeysRef.current.add(clean);
            else firedAlertKeysRef.current.add(clean);
          }
        }
      }
      const { legIdx: nativeL, stopIdx: nativeS } = flatToLegStop(st.currentIndex);
      if (nativeL > legIndexRef.current || (nativeL === legIndexRef.current && nativeS > stopIndexRef.current)) {
        setLegIndex(nativeL);
        setStopIndex(nativeS);
        setSegmentIndex(nativeS);
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'visible') void syncFromNative();
    };
    void syncFromNative();
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisChange);
      if (webWatchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(webWatchId);
      }
      if (nativePollTimer) clearInterval(nativePollTimer);
      if (isNativeApp()) void stopNativeGpsWatch();
    };
  }, [flatToLegStop, handleGpsSample, route]);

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

  const totalTripStops = useMemo(() => {
    if (!route) return 0;
    return route.legs.reduce((sum, leg) => sum + Math.max(0, leg.stopNames.length - 1), 0);
  }, [route]);

  const progressPct = useMemo(() => {
    if (totalTripStops <= 0) return 100;
    const partial = hasNextStopInLeg ? segmentProgress : 0;
    const covered = Math.max(0, totalTripStops - stopsRemainingTotal + partial);
    return Math.min(100, Math.max(0, (covered / totalTripStops) * 100));
  }, [hasNextStopInLeg, segmentProgress, stopsRemainingTotal, totalTripStops]);

  const totalRemainingKm = useMemo(() => {
    if (!route) return 0;
    let total = remainingLegKm ?? Math.max(0, (totalStopsInActiveLeg - 1 - stopIndex) * 1.15);
    for (let i = legIndex + 1; i < route.legs.length; i++) {
      total += Math.max(1, (route.legs[i].stopNames.length - 1) * 1.15);
    }
    return Math.round(total * 10) / 10;
  }, [legIndex, remainingLegKm, route, stopIndex, totalStopsInActiveLeg]);

  const totalTripKm = useMemo(() => {
    if (!route) return 0;
    let sum = 0;
    for (let l = 0; l < route.legs.length; l++) {
      const leg = route.legs[l];
      let legDist = 0;
      for (let i = 0; i < leg.stopNames.length - 1; i++) {
        const a = coordsMap.get(leg.stopNames[i].trim().toLowerCase());
        const b = coordsMap.get(leg.stopNames[i + 1].trim().toLowerCase());
        legDist += a && b ? haversineKm(a.lat, a.lng, b.lat, b.lng) : 1.15;
      }
      sum += legDist;
    }
    return Math.max(totalRemainingKm, Math.round(sum * 10) / 10);
  }, [coordsMap, route, totalRemainingKm]);

  const coveredKm = Math.max(0, Math.round((totalTripKm - totalRemainingKm) * 10) / 10);

  // Remaining interchanges along the user's trip (+5 to +7 min walk & next-train wait per transfer)
  const upcomingInterchanges = useMemo(() => {
    if (!route) return [] as { station: string; penaltyMins: number }[];
    const items: { station: string; penaltyMins: number }[] = [];
    for (let i = legIndex; i < route.legs.length - 1; i++) {
      const ex = route.legs[i]?.interchangeNext;
      if (ex) {
        const clampedPenalty = Math.max(5, Math.min(7, Math.round((ex.walkMinutes || 3) + 3)));
        items.push({ station: ex.stationName, penaltyMins: clampedPenalty });
      }
    }
    return items;
  }, [legIndex, route]);

  const interchangeExtraMinutes = upcomingInterchanges.reduce((sum, x) => sum + x.penaltyMins, 0);

  // Dynamic travel ETA factoring live speed (when moving) + stop dwells + +5..7 min per interchange
  const dynamicMinutesLeft = useMemo(() => {
    if (stopsRemainingTotal === 0 && upcomingInterchanges.length === 0) return 0;
    const effectiveSpeedKmph =
      speedKmph >= 15 ? Math.max(24, Math.min(52, speedKmph)) : 31;
    const travelMins = totalRemainingKm > 0 ? (totalRemainingKm / effectiveSpeedKmph) * 60 : 0;
    const dwellMins = stopsRemainingTotal * 0.45;
    const rawRide = travelMins > 0 ? Math.max(travelMins + dwellMins, stopsRemainingTotal * 1.4) : stopsRemainingTotal * 2.1;
    return Math.max(1, Math.round(rawRide + interchangeExtraMinutes));
  }, [interchangeExtraMinutes, speedKmph, stopsRemainingTotal, totalRemainingKm, upcomingInterchanges.length]);

  const estimatedArrivalTimeStr = useMemo(() => {
    const target = new Date(clockTickMs + dynamicMinutesLeft * 60000);
    return target.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }, [clockTickMs, dynamicMinutesLeft]);

  // Keep clock ETA fresh every 15s & inform RailAiWidget of expanded/collapsed bottom sheet state
  useEffect(() => {
    const t = window.setInterval(() => setClockTickMs(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('train-live-bar:state', {
        detail: {
          visible: true,
          mode: bottomSheetExpanded ? 'expanded' : 'collapsed',
        },
      })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent('train-live-bar:state', {
          detail: { visible: false, mode: 'hidden' },
        })
      );
    };
  }, [bottomSheetExpanded]);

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
    <div className="min-h-screen bg-[#060a13] text-slate-100 pb-48">
      {/* Top Fixed App Header (with status-bar safe padding on Android edge-to-edge) */}
      <header className="sticky top-0 z-40 bg-[#080e1c] border-b border-slate-800/90 px-3 sm:px-5 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top,0px))]">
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
                isSimulating
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : gpsStatus === 'live'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : gpsStatus === 'away'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : gpsStatus === 'searching'
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                        : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
            >
              <LocateFixed className={`w-3 h-3 ${gpsStatus === 'live' || isSimulating ? 'animate-pulse' : ''}`} />
              {isSimulating
                ? 'Demo Sim'
                : gpsStatus === 'live'
                  ? 'Live GPS'
                  : gpsStatus === 'away' && distanceAwayKm !== null
                    ? `${distanceAwayKm} km away`
                    : gpsStatus === 'searching'
                      ? 'Finding GPS'
                      : 'Manual'}
            </span>

            <button
              type="button"
              onClick={() => {
                if (!isSimulating && gpsStatus === 'away') {
                  firedWakeKeysRef.current.clear();
                  firedAlertKeysRef.current.clear();
                  simProgressRef.current = 0;
                  setLegIndex(0);
                  setStopIndex(0);
                  setSegmentIndex(0);
                  setSegmentProgress(0);
                }
                setIsSimulating((v) => !v);
              }}
              title={isSimulating ? 'Pause test ride' : 'Simulate moving train'}
              className={`p-2 rounded-xl border cursor-pointer ${
                isSimulating
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900 border-slate-700/80 text-cyan-300 hover:text-white'
              }`}
            >
              {isSimulating ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                const nextMuted = !soundMuted;
                setSoundMuted(nextMuted);
                if (isNativeApp()) {
                  void syncNativeMetroProgress(
                    -1,
                    undefined,
                    wakeAlarmEnabledRef.current && !nextMuted,
                    wakeTriggerModeRef.current,
                    { simSpeed: simSpeedRef.current }
                  );
                }
              }}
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
        {/* Metro Wake Alarm Mode + Simulation Speed Controls */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/85 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !wakeAlarmEnabled;
                setWakeAlarmEnabled(next);
                if (isNativeApp()) {
                  void syncNativeMetroProgress(
                    -1,
                    undefined,
                    next && !soundMutedRef.current,
                    wakeTriggerModeRef.current,
                    { simSpeed: simSpeedRef.current }
                  );
                }
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
                wakeAlarmEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                  : 'bg-slate-800/80 border-slate-700 text-slate-400'
              }`}
            >
              <AlarmClock className="w-3.5 h-3.5" />
              Wake Alarm: {wakeAlarmEnabled ? 'ON' : 'OFF'}
            </button>

            {wakeAlarmEnabled && (
              <div className="inline-flex items-center rounded-xl bg-slate-950/80 border border-slate-800 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setWakeTriggerMode('ON_LEAVE_PREV');
                    if (isNativeApp()) {
                      void syncNativeMetroProgress(
                        -1,
                        undefined,
                        wakeAlarmEnabledRef.current && !soundMutedRef.current,
                        'ON_LEAVE_PREV',
                        { simSpeed: simSpeedRef.current }
                      );
                    }
                  }}
                  title="Ring loudly once train departs previous stop (for Interchanges & Final Stop)"
                  className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                    wakeTriggerMode === 'ON_LEAVE_PREV'
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Leave Prev Stop
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWakeTriggerMode('AT_PREV_STOP');
                    if (isNativeApp()) {
                      void syncNativeMetroProgress(
                        -1,
                        undefined,
                        wakeAlarmEnabledRef.current && !soundMutedRef.current,
                        'AT_PREV_STOP',
                        { simSpeed: simSpeedRef.current }
                      );
                    }
                  }}
                  title="Ring 1 stop early at previous station"
                  className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                    wakeTriggerMode === 'AT_PREV_STOP'
                      ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  1 Stop Early
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400">Sim Speed:</span>
            <div className="inline-flex items-center rounded-xl bg-slate-950/80 border border-slate-800 p-0.5 text-[11px] font-bold">
              {([0.5, 1, 2] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => {
                    setSimSpeed(spd);
                    if (isNativeApp()) {
                      void syncNativeMetroProgress(
                        -1,
                        undefined,
                        wakeAlarmEnabledRef.current && !soundMutedRef.current,
                        wakeTriggerModeRef.current,
                        { simSpeed: spd }
                      );
                    }
                  }}
                  className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                    simSpeed === spd
                      ? 'bg-cyan-500 text-slate-950 font-extrabold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Honest Far-From-City GPS Explanation + Instant Demo Ride Button */}
        {gpsStatus === 'away' && distanceAwayKm !== null && !isSimulating && (
          <div className="rounded-2xl border border-amber-500/45 bg-amber-950/35 p-3.5 space-y-2.5 shadow-lg">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-amber-200">
                  You are ~{distanceAwayKm} km away from {city.city} Metro
                </div>
                <p className="text-xs text-amber-100/85 mt-1 leading-relaxed">
                  Unlike Indian Railways, Metro trains do not have a public live GPS feed — live tracking follows your phone GPS once you board inside {city.city} (within 2 km of the line).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  firedWakeKeysRef.current.clear();
                  firedAlertKeysRef.current.clear();
                  simProgressRef.current = 0;
                  setLegIndex(0);
                  setStopIndex(0);
                  setSegmentIndex(0);
                  setSegmentProgress(0);
                  setIsSimulating(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs cursor-pointer shadow-md"
              >
                <Play className="w-3.5 h-3.5" />
                Simulate Moving Ride (Preview)
              </button>
              <span className="text-[11px] text-amber-200/80">
                Or tap Next Stop below to step through stations manually.
              </span>
            </div>
          </div>
        )}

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
              {totalRemainingKm > 0 ? `${totalRemainingKm} km left` : 'Arrived'} · ~{formatDurationInHours(dynamicMinutesLeft)}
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

                {/* Vertical Station List with Exact-Center Line, Dots & Sliding Train Marker */}
                <div className="relative">
                  {/* Continuous Background Vertical Line (Exact center at x=24px) */}
                  {totalStopsInLeg > 1 && (
                    <div
                      className="absolute left-[24px] -translate-x-1/2 w-[5px] rounded-full opacity-30 pointer-events-none"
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
                      className="absolute left-[24px] -translate-x-1/2 w-[5px] rounded-full shadow-[0_0_12px_rgba(34,211,238,0.55)] pointer-events-none"
                      style={{
                        top: `${rowHeightPx / 2}px`,
                        height: `${Math.max(0, continuousStopPos) * rowHeightPx}px`,
                        backgroundColor: leg.colorHex,
                        transition: 'height 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    />
                  )}

                  {/* Smoothly Gliding Railway-Style Metro Train Bubble (Exact center at x=24px) */}
                  {isCurrentLeg && (
                    <div
                      className="absolute left-[24px] -translate-x-1/2 z-20 w-9 h-9 rounded-full flex items-center justify-center shadow-[0_0_18px_rgba(34,211,238,0.75)] border-2 border-white pointer-events-none"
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
                    const isDepartedFromCurrent =
                      isCurrentLeg &&
                      hasNextStopInLeg &&
                      (segmentProgress > 0.15 || (speedKmph >= 10 && segmentProgress > 0.08));
                    const isPassed =
                      isPastLeg ||
                      (isCurrentLeg && (sIdx < stopIndex || (sIdx === stopIndex && isDepartedFromCurrent)));
                    const isCurrentStop = isCurrentLeg && sIdx === stopIndex && !isDepartedFromCurrent;
                    const isNextStop = isCurrentLeg && sIdx === stopIndex + 1;
                    const isInterchangeStop = isLast && Boolean(leg.interchangeNext);
                    const isFinalStop = isLast && lIdx === route.legs.length - 1;
                    const stopConn = showNearbyTransit
                      ? nearbyConnections?.byMetroStop[stopName.trim().toLowerCase()]
                      : undefined;

                    return (
                      <div
                        key={`${stopName}-${sIdx}`}
                        ref={isCurrentStop ? activeMetroStopRef : undefined}
                        className="relative flex items-center gap-1.5 border-b border-slate-800/40 last:border-b-0 pr-1"
                        style={{ height: `${rowHeightPx}px` }}
                      >
                        {/* Dedicated 48px Track Column: Dots sit strictly dead-center at x=24px */}
                        <div className="w-[48px] shrink-0 h-full flex items-center justify-center relative z-10">
                          <div
                            className={`rounded-full border-2 transition-all ${
                              isCurrentStop
                                ? 'w-4 h-4 bg-white border-cyan-400 scale-110'
                                : isPassed
                                  ? 'w-3.5 h-3.5 bg-emerald-400 border-slate-950'
                                  : isFinalStop || isInterchangeStop
                                    ? 'w-4 h-4 bg-amber-400 border-slate-950'
                                    : 'w-3 h-3 bg-slate-900 border-slate-300'
                            }`}
                          />
                        </div>

                        {/* Station Name + Helper Tag + Nearby Bus & Railway Pills */}
                        <div className="min-w-0 flex-1 pr-1">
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
                            {isInterchangeStop
                              ? `Get down here to change to ${leg.interchangeNext?.toLine}`
                              : isFinalStop
                                ? 'Your destination station'
                                : isPassed
                                  ? 'Crossed'
                                  : isFirst
                                    ? `Board here (${leg.boardPlatform})`
                                    : isNextStop
                                      ? (isDepartedFromCurrent ? 'Approaching next stop' : 'Next stop coming up')
                                      : `Stop ${sIdx + 1} of ${totalStopsInLeg}`}
                          </div>

                          {stopConn &&
                            (stopConn.railStations.length > 0 || stopConn.busStops.length > 0) && (
                              <div className="flex items-center gap-1.5 mt-1.5 overflow-x-auto no-scrollbar pb-0.5">
                                {stopConn.railStations.map((rail) => (
                                  <div
                                    key={rail.code}
                                    className="inline-flex items-center rounded-md bg-sky-500/15 border border-sky-400/45 overflow-hidden shrink-0"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/stations?code=${rail.code}`)}
                                      title={`View ${rail.name} (${rail.code}) trains`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 hover:bg-sky-500/30 text-sky-200 text-[10px] font-bold cursor-pointer"
                                    >
                                      <Train className="w-2.5 h-2.5 shrink-0" />
                                      <span className="whitespace-nowrap">
                                        {rail.name} ({rail.code}) · {rail.distanceM}m
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openGoogleMapsDirections({
                                          originLat: rawGps?.lat,
                                          originLng: rawGps?.lng,
                                          destLat: rail.lat,
                                          destLng: rail.lng,
                                          destLabel: `${rail.name} Railway Station (${rail.code})`,
                                        })
                                      }
                                      title={`Google Maps directions to ${rail.name} (${rail.code})`}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-emerald-500/20 hover:bg-emerald-500/35 border-l border-sky-400/35 text-emerald-200 text-[10px] font-extrabold cursor-pointer"
                                    >
                                      <Navigation className="w-2.5 h-2.5" />
                                      <span>Maps</span>
                                    </button>
                                  </div>
                                ))}
                                {stopConn.busStops.map((bus) => (
                                  <button
                                    key={bus.id}
                                    type="button"
                                    onClick={() =>
                                      openGoogleMapsDirections({
                                        originLat: rawGps?.lat,
                                        originLng: rawGps?.lng,
                                        destLat: bus.lat,
                                        destLng: bus.lng,
                                        destLabel: `${bus.name} Bus Stop, ${city?.city || ''}`,
                                      })
                                    }
                                    title={`Google Maps directions to ${bus.name}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-[10px] font-semibold cursor-pointer shrink-0 transition"
                                  >
                                    <Bus className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                                    <span className="whitespace-nowrap">
                                      {bus.name} · {bus.distanceM}m
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 pl-1 border-l border-amber-400/35 text-emerald-300 font-extrabold">
                                      <Navigation className="w-2.5 h-2.5" />
                                      <span>Maps</span>
                                    </span>
                                  </button>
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
                          {leg.interchangeNext.toPlatform})
                          {/towards/i.test(leg.interchangeNext.toPlatform)
                            ? ''
                            : ` towards ${leg.interchangeNext.toDirectionTerminal}`}
                          .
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

      {/* Larger Railway-Style Draggable Bottom Sheet with Progress, Dynamic ETA & Interchange Buffer */}
      {(() => {
        const SHEET_DRAG_PX = 180;
        const SHEET_EXPANDED_MAX_PX = 350;
        const activeProgress =
          sheetDragProgress !== null ? sheetDragProgress : bottomSheetExpanded ? 1 : 0;

        const isBlockedDragTarget = (target: EventTarget | null) =>
          target instanceof HTMLElement && Boolean(target.closest('[data-no-sheet-drag="true"]'));

        const beginSheetDrag = (clientY: number, target: EventTarget | null) => {
          if (isBlockedDragTarget(target)) return;
          bottomSheetDragYRef.current = clientY;
          sheetDragStartTimeRef.current = Date.now();
          sheetDidDragRef.current = false;
        };

        const moveSheetDrag = (clientY: number) => {
          const startY = bottomSheetDragYRef.current;
          if (startY == null) return;
          const deltaY = clientY - startY;
          if (Math.abs(deltaY) > 6) {
            sheetDidDragRef.current = true;
          }
          if (!sheetDidDragRef.current) return;
          const base = bottomSheetExpanded ? 1 : 0;
          const next = Math.max(0, Math.min(1, base + -deltaY / SHEET_DRAG_PX));
          setSheetDragProgress(next);
        };

        const finishSheetDrag = (clientY?: number) => {
          const startY = bottomSheetDragYRef.current;
          bottomSheetDragYRef.current = null;
          if (startY == null) {
            setSheetDragProgress(null);
            return;
          }
          if (sheetDidDragRef.current && clientY != null) {
            const deltaY = clientY - startY;
            const dt = Date.now() - sheetDragStartTimeRef.current;
            const base = bottomSheetExpanded ? 1 : 0;
            const finalProgress = Math.max(0, Math.min(1, base + -deltaY / SHEET_DRAG_PX));
            if (dt < 260 && Math.abs(deltaY) > 20) {
              setBottomSheetExpanded(deltaY < 0);
            } else {
              setBottomSheetExpanded(
                bottomSheetExpanded ? finalProgress > 0.78 : finalProgress >= 0.22
              );
            }
          }
          setSheetDragProgress(null);
          setTimeout(() => {
            sheetDidDragRef.current = false;
          }, 80);
        };

        const handleSheetTapToggle = () => {
          if (sheetDidDragRef.current) return;
          setBottomSheetExpanded((v) => !v);
        };

        return (
          <div
            onTouchStart={(e) => {
              const y = e.touches[0]?.clientY;
              if (y != null) beginSheetDrag(y, e.target);
            }}
            onTouchMove={(e) => {
              const y = e.touches[0]?.clientY;
              if (y != null) moveSheetDrag(y);
            }}
            onTouchEnd={(e) => finishSheetDrag(e.changedTouches[0]?.clientY)}
            onTouchCancel={() => finishSheetDrag()}
            onMouseDown={(e) => beginSheetDrag(e.clientY, e.target)}
            onMouseMove={(e) => {
              if (bottomSheetDragYRef.current != null) moveSheetDrag(e.clientY);
            }}
            onMouseUp={(e) => finishSheetDrag(e.clientY)}
            onMouseLeave={(e) => {
              if (bottomSheetDragYRef.current != null) finishSheetDrag(e.clientY);
            }}
            className="liquid-glass fixed bottom-[max(0.65rem,env(safe-area-inset-bottom,0.65rem))] left-1/2 -translate-x-1/2 max-w-lg w-[95%] rounded-2xl shadow-2xl border border-white/15 z-[45] overflow-hidden select-none touch-none overscroll-contain transition-[box-shadow,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          >
            {/* Drag Handle Pill */}
            <button
              type="button"
              onClick={handleSheetTapToggle}
              aria-label={bottomSheetExpanded ? 'Collapse trip progress' : 'Expand trip progress'}
              className="w-full pt-2.5 pb-1.5 flex flex-col items-center justify-center cursor-grab active:cursor-grabbing hover:bg-white/5 transition"
              title="Drag up or tap to see live Metro progress"
            >
              <span className="w-14 h-1.5 rounded-full bg-slate-300/75" />
            </button>

            {/* Larger Always-Visible Collapsed Bar */}
            <div className="px-4 pb-3.5 pt-0.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleSheetTapToggle}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="text-base sm:text-lg font-extrabold text-emerald-300 truncate leading-snug">
                  {stopsRemainingTotal === 0
                    ? `Reached ${trip.toStation}`
                    : `${stopsRemainingTotal} stop${stopsRemainingTotal === 1 ? '' : 's'} left · Reach ~${estimatedArrivalTimeStr}`}
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/95 border border-cyan-500/40 text-cyan-300 text-xs font-extrabold tabular-nums">
                    <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{speedKmph} km/h</span>
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                      interchangeExtraMinutes > 0
                        ? 'bg-amber-500/20 border border-amber-400/40 text-amber-200'
                        : 'bg-emerald-600/90 text-white'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {dynamicMinutesLeft > 0 ? `~${formatDurationInHours(dynamicMinutesLeft)}` : 'Here'}
                      {interchangeExtraMinutes > 0 ? ` (+${formatDurationInHours(interchangeExtraMinutes)} change)` : ''}
                    </span>
                  </span>

                  {totalRemainingKm > 0 && (
                    <span className="inline-flex items-center px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-700/80 text-slate-200 text-xs font-bold">
                      {totalRemainingKm} km
                    </span>
                  )}
                </div>
              </button>

              {/* End Trip Button */}
              <button
                type="button"
                data-no-sheet-drag="true"
                onClick={handleEndTrip}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs sm:text-sm cursor-pointer shrink-0 shadow-lg"
              >
                <Square className="w-3.5 h-3.5" />
                End Trip
              </button>
            </div>

            {/* Revealed Expanded Journey Progress Card (mirrors Railway TrainDetails drawer) */}
            <div
              aria-hidden={activeProgress === 0}
              style={{
                maxHeight: `${Math.round(activeProgress * SHEET_EXPANDED_MAX_PX)}px`,
                opacity: activeProgress,
              }}
              className={`overflow-hidden ${
                sheetDragProgress !== null
                  ? ''
                  : 'transition-[max-height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
              } ${activeProgress === 0 ? 'pointer-events-none' : ''}`}
            >
              <div className="px-4 pb-4 pt-1 space-y-2.5 border-t border-white/10">
                <div className="bg-slate-950/85 border border-slate-800/90 rounded-2xl p-3 space-y-2.5">
                  {/* Origin & Destination Names */}
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-slate-100">
                    <span className="truncate">{trip.fromStation}</span>
                    <span className="truncate text-right">{trip.toStation}</span>
                  </div>

                  {/* Glowing Progress Track + Train Marker */}
                  <div className="relative h-5 flex items-center">
                    <div className="w-full h-2 rounded-full bg-rose-950/70 border border-white/10 overflow-visible relative">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400 shadow-[0_0_14px_rgba(34,211,238,0.8)] transition-all duration-500"
                        style={{ width: `${progressPct}%` }}
                      />
                      <span className="w-2.5 h-2.5 rounded-full bg-white border border-slate-900 absolute left-0 top-1/2 -translate-y-1/2" />
                      <span className="w-2.5 h-2.5 rounded-full bg-white border border-slate-900 absolute right-0 top-1/2 -translate-y-1/2" />
                    </div>
                    <div
                      className="w-6 h-6 rounded-full bg-cyan-500 border-2 border-white shadow-[0_0_14px_rgba(34,211,238,0.9)] flex items-center justify-center absolute top-1/2 -translate-y-1/2 -translate-x-1/2 transition-all duration-500 z-10"
                      style={{ left: `${Math.min(96, Math.max(4, progressPct))}%` }}
                    >
                      <TrainFront className="w-3.5 h-3.5 text-white" />
                    </div>
                  </div>

                  {/* Distance Covered / Speed / Progress % / Distance Left & ETA Clock */}
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <div className="text-left">
                      <div className="text-slate-100 font-extrabold">Now · {currentStationName}</div>
                      <div className="text-[10px] text-cyan-300 font-semibold">
                        {coveredKm} km covered
                      </div>
                    </div>

                    <div className="px-2.5 py-1 rounded-full bg-slate-900 border border-cyan-500/40 text-cyan-300 text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap">
                      <Zap className="w-3 h-3 text-amber-400" />
                      <span>{speedKmph} km/h</span>
                      <span className="text-slate-500">•</span>
                      <span>{Math.round(progressPct)}%</span>
                    </div>

                    <div className="text-right">
                      <div className="text-emerald-300 font-extrabold">
                        Reach ~{estimatedArrivalTimeStr}
                      </div>
                      <div className="text-[10px] text-amber-300 font-semibold">
                        {totalRemainingKm} km left ({dynamicMinutesLeft}m)
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Interchange Penalty Breakdown (+5 to +7 min per line change remaining) */}
                  {upcomingInterchanges.length > 0 && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-amber-200 font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <Repeat className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>
                          Includes +{interchangeExtraMinutes} min for {upcomingInterchanges.length} line change
                          {upcomingInterchanges.length > 1 ? 's' : ''} (walk &amp; train wait)
                        </span>
                      </span>
                    </div>
                  )}

                  {/* Next Stop Card */}
                  <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Next Stop
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-slate-100 truncate mt-0.5">
                        {nextStationName}
                      </div>
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-amber-300 shrink-0">
                      {stopsRemainingTotal} stop{stopsRemainingTotal === 1 ? '' : 's'} left
                    </div>
                  </div>
                </div>

                {/* Quick Utility Actions */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-no-sheet-drag="true"
                    onClick={() =>
                      activeMetroStopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                    className="flex-1 py-2 px-3 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/30 text-cyan-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <TrainFront className="w-3.5 h-3.5" />
                    <span>Center on Train</span>
                  </button>
                  <button
                    type="button"
                    data-no-sheet-drag="true"
                    onClick={handleManualNextStop}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <SkipForward className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{hasNextStopInLeg ? 'Next Stop' : 'Board Next Line'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
