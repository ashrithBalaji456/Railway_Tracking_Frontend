import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Train,
  TramFront,
  Search,
  MapPin,
  Clock,
  IndianRupee,
  ArrowRight,
  ArrowUpDown,
  ChevronDown,
  GitMerge,
  Ticket,
  Sparkles,
  RefreshCw,
  AlertCircle,
  Radio,
  Crosshair,
  Compass,
  Navigation,
  Bell,
  VolumeX,
  CheckCircle2,
  Play,
  Square,
  X,
} from 'lucide-react';
import api, {
  getLocalTrainCities,
  getLocalTrainsByCity,
  getLocalTrainsByStation,
} from '../services/api';
import { searchStationsFast, TOTAL_STATIONS_COUNT } from '../utils/stationSearchHelper';
import { formatClock12hWithDelay } from '../utils/liveStatusUtils';
import { getStationDisplayName } from '../utils/stationUtils';
import { METRO_SYSTEMS, type MetroCitySystem } from '../data/metroSystemsData';
import {
  findMetroRoutes,
  findNearestMetroStations,
  haversineKm,
  type MetroRouteOption,
  type NearestMetroStationHit,
} from '../utils/metroRouter';
import MetroNetworkMap, { type LiveMetroRiderMarker } from '../components/MetroNetworkMap';
import { ACTIVE_METRO_RIDE_STORAGE_KEY } from './MetroTrackingPage';
import { openGoogleMapsDirections, setCachedUserGps } from '../utils/googleMapsLinks';
import alarmAudioService from '../utils/alarmAudioService';
import { sendPhoneNotification } from '../utils/nativeAlarmBridge';
import DisruptionBadge from '../components/DisruptionBadge';
import { formatDurationInHours, formatCleanDisruptionMessage } from '../utils/liveStatusUtils';

interface SuburbanCityItem {
  city: string;
  networkName: string;
  zones: string;
  activeTrainsCount: number;
}

interface SuburbanTrainItem {
  trainNumber: string;
  trainName: string;
  city: string;
  lineTag: string;
  sourceStation?: string;
  destinationStation?: string;
  scheduledTime?: string;
  disruptionStatus?: string | null;
  disruptionMessage?: string | null;
  disruptionDate?: string | null;
}

function formatShortRakeDate(ymd?: string | null): string | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd.trim())) return null;
  const [y, m, d] = ymd.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dt);
}

const CITY_TERMINALS: Record<string, { code: string; name: string }> = {
  Mumbai: { code: 'CSMT', name: 'Mumbai CSMT' },
  Kolkata: { code: 'HWH', name: 'Howrah Jn' },
  Chennai: { code: 'MAS', name: 'Chennai Central' },
  Hyderabad: { code: 'SC', name: 'Secunderabad Jn' },
};

const PAN_INDIA_STATION_PICKS = [
  { code: 'SC', name: 'Secunderabad Jn' },
  { code: 'MCI', name: 'Mancherial' },
  { code: 'KZJ', name: 'Kazipet Jn' },
  { code: 'NDLS', name: 'New Delhi' },
  { code: 'PUNE', name: 'Pune Jn' },
  { code: 'SBC', name: 'KSR Bengaluru' },
  { code: 'BZA', name: 'Vijayawada Jn' },
  { code: 'LKO', name: 'Lucknow Jn' },
  { code: 'PNBE', name: 'Patna Jn' },
];

function getNowIstMinutes(): number {
  try {
    const nowStr = new Date().toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
    const [h, m] = nowStr.split(':').map(Number);
    if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
  } catch {
    // fallback
  }
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function parseHhMmToMinutes(t?: string): number | null {
  if (!t || !/^\d{1,2}:\d{2}/.test(t)) return null;
  const [h, m] = t.split(':').map((p) => parseInt(p, 10));
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function computeBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLambda = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const LocalAndMetroPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'suburban' | 'metro'>(() =>
    searchParams.get('tab') === 'metro' ? 'metro' : 'suburban'
  );
  const [localScope, setLocalScope] = useState<'station' | 'city'>('station');

  // Mode A: 1) Single-Station Timetable Search + 2) Source <-> Destination Route Search
  const [stationSearchInput, setStationSearchInput] = useState<string>('');
  const [stationDropdownList, setStationDropdownList] = useState<any[]>([]);
  const [showStationDropdown, setShowStationDropdown] = useState<boolean>(false);
  const [selectedStation, setSelectedStation] = useState<{ stationCode: string; stationName: string }>({
    stationCode: 'SC',
    stationName: 'Secunderabad Jn',
  });
  const stationPickerRef = useRef<HTMLDivElement>(null);

  const [betweenFromInput, setBetweenFromInput] = useState<string>('');
  const [betweenFromList, setBetweenFromList] = useState<any[]>([]);
  const [showBetweenFromDrop, setShowBetweenFromDrop] = useState<boolean>(false);
  const [betweenFromStation, setBetweenFromStation] = useState<{ stationCode: string; stationName: string } | null>(null);
  const betweenFromRef = useRef<HTMLDivElement>(null);

  const [betweenToInput, setBetweenToInput] = useState<string>('');
  const [betweenToList, setBetweenToList] = useState<any[]>([]);
  const [showBetweenToDrop, setShowBetweenToDrop] = useState<boolean>(false);
  const [betweenToStation, setBetweenToStation] = useState<{ stationCode: string; stationName: string } | null>(null);
  const betweenToRef = useRef<HTMLDivElement>(null);
  const [betweenOnlyLocal, setBetweenOnlyLocal] = useState<boolean>(false);

  // Mode B: Dedicated 4-City Suburban Directory
  const [cities, setCities] = useState<SuburbanCityItem[]>([
    { city: 'Hyderabad', networkName: 'Hyderabad MMTS', zones: 'SCR • SC • HYB • LPI', activeTrainsCount: 0 },
    { city: 'Mumbai', networkName: 'Mumbai Suburban Railway', zones: 'WR • CR • Harbour', activeTrainsCount: 0 },
    { city: 'Kolkata', networkName: 'Kolkata Suburban & Circular', zones: 'ER • SER', activeTrainsCount: 0 },
    { city: 'Chennai', networkName: 'Chennai Suburban & MRTS', zones: 'SR • MAS • MS', activeTrainsCount: 0 },
  ]);
  const [selectedLocalCity, setSelectedLocalCity] = useState<string>('Hyderabad');
  const [cityFilterQuery, setCityFilterQuery] = useState<string>('');

  // Local train list state + auto-scroll ref for upcoming time
  const [localTrains, setLocalTrains] = useState<SuburbanTrainItem[]>([]);
  const [localTotalCount, setLocalTotalCount] = useState<number>(0);
  const [localCacheHit, setLocalCacheHit] = useState<boolean>(false);
  const [localLoading, setLocalLoading] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const nextUpcomingRef = useRef<HTMLButtonElement | null>(null);

  // Metro Guide + Route Planner + GPS State
  const [selectedMetroId, setSelectedMetroId] = useState<string>('hyderabad');
  const [metroSearch, setMetroSearch] = useState<string>('');
  const [selectedLineId, setSelectedLineId] = useState<string>('ALL');
  const [expandedLineIds, setExpandedLineIds] = useState<Record<string, boolean>>({});

  const [metroGps, setMetroGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsDetecting, setGpsDetecting] = useState<boolean>(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [nearestMetros, setNearestMetros] = useState<NearestMetroStationHit[]>([]);

  const [metroFromStation, setMetroFromStation] = useState<string>('');
  const [metroToStation, setMetroToStation] = useState<string>('');
  const [metroFromDropOpen, setMetroFromDropOpen] = useState<boolean>(false);
  const [metroToDropOpen, setMetroToDropOpen] = useState<boolean>(false);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState<number>(0);
  const metroFromRef = useRef<HTMLDivElement>(null);
  const metroToRef = useRef<HTMLDivElement>(null);

  // Live Metro Ride Tracker State
  const [rideActive, setRideActive] = useState<boolean>(false);
  const [rideLegIndex, setRideLegIndex] = useState<number>(0);
  const [rideStopIndex, setRideStopIndex] = useState<number>(0);
  const [rideAlertBanner, setRideAlertBanner] = useState<{
    kind: 'exchange_soon' | 'exchange_now' | 'dest_soon' | 'dest_now';
    title: string;
    body: string;
  } | null>(null);
  const rideWatchIdRef = useRef<number | null>(null);
  const firedRideAlertsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (stationPickerRef.current && !stationPickerRef.current.contains(e.target as Node)) {
        setShowStationDropdown(false);
      }
      if (betweenFromRef.current && !betweenFromRef.current.contains(e.target as Node)) {
        setShowBetweenFromDrop(false);
      }
      if (betweenToRef.current && !betweenToRef.current.contains(e.target as Node)) {
        setShowBetweenToDrop(false);
      }
      if (metroFromRef.current && !metroFromRef.current.contains(e.target as Node)) {
        setMetroFromDropOpen(false);
      }
      if (metroToRef.current && !metroToRef.current.contains(e.target as Node)) {
        setMetroToDropOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    const q = stationSearchInput.trim();
    if (!q) {
      setStationDropdownList([]);
      return;
    }
    setStationDropdownList(searchStationsFast(q, 35));
  }, [stationSearchInput]);

  useEffect(() => {
    const q = betweenFromInput.trim();
    if (!q) {
      setBetweenFromList([]);
      return;
    }
    setBetweenFromList(searchStationsFast(q, 35));
  }, [betweenFromInput]);

  useEffect(() => {
    const q = betweenToInput.trim();
    if (!q) {
      setBetweenToList([]);
      return;
    }
    setBetweenToList(searchStationsFast(q, 35));
  }, [betweenToInput]);

  useEffect(() => {
    let active = true;
    getLocalTrainCities()
      .then((res) => {
        if (!active) return;
        const list = res?.data;
        if (Array.isArray(list) && list.length > 0) setCities(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isBetweenActive = Boolean(localScope === 'station' && betweenFromStation && betweenToStation);

  // Load Local / MEMU / DEMU / Passenger trains (either Between Source->Dest OR Single Station Timetable OR 4-City Directory)
  useEffect(() => {
    if (activeTab !== 'suburban') return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setLocalLoading(true);
      setLocalError(null);
      try {
        if (localScope === 'station' && betweenFromStation && betweenToStation) {
          const resp: any = await api.get(
            `/api/v1/journey/plan?source=${encodeURIComponent(betweenFromStation.stationCode)}&destination=${encodeURIComponent(betweenToStation.stationCode)}&nearby=false`
          );
          if (cancelled) return;
          const rawList = resp?.data || (Array.isArray(resp) ? resp : []);
          const directOnly = (Array.isArray(rawList) ? rawList : []).filter((j: any) => j.direct !== false && j.firstTrainNumber);
          const seenNums = new Set<string>();
          const mapped: SuburbanTrainItem[] = [];
          for (const j of directOnly) {
            const num = String(j.firstTrainNumber).trim();
            if (!num || seenNums.has(num)) continue;
            seenNums.add(num);
            const tName = String(j.firstTrainName || num).trim();
            const upperName = tName.toUpperCase();
            let tag = 'DIRECT';
            if (upperName.includes('MEMU') || num.startsWith('6')) tag = 'MEMU';
            else if (upperName.includes('DEMU') || num.startsWith('7')) tag = 'DEMU';
            else if (upperName.includes('MMTS')) tag = 'MMTS';
            else if (upperName.includes('EMU') || num.startsWith('4') || num.startsWith('9')) tag = 'LOCAL / EMU';
            else if (upperName.includes('PASS') || upperName.includes('EXP') && num.startsWith('5') || num.startsWith('5')) tag = 'PASSENGER';

            const dep = String(j.originDepartureTime || '').trim();
            const arr = String(j.destinationArrivalTime || '').trim();
            const formattedArr = arr ? formatClock12hWithDelay(arr, 0) : '';
            mapped.push({
              trainNumber: num,
              trainName: tName,
              city: `${betweenFromStation.stationCode} → ${betweenToStation.stationCode}`,
              lineTag: formattedArr ? `${tag} • Arr ${formattedArr}` : tag,
              sourceStation: `${j.originStationName || j.originStationCode} (${j.originStationCode})`,
              destinationStation: `${j.destinationStationName || j.destinationStationCode} (${j.destinationStationCode})`,
              scheduledTime: dep,
              disruptionStatus: j.firstTrainDisruptionStatus ?? null,
              disruptionMessage: j.firstTrainDisruptionMessage ?? null,
              disruptionDate: j.firstTrainJourneyDate ?? null,
            });
          }
          mapped.sort((a, b) => (parseHhMmToMinutes(a.scheduledTime) ?? 9999) - (parseHhMmToMinutes(b.scheduledTime) ?? 9999));
          setLocalTrains(mapped);
          setLocalTotalCount(mapped.length);
          setLocalCacheHit(false);
        } else {
          let res: any;
          if (localScope === 'station') {
            res = await getLocalTrainsByStation(
              selectedStation.stationCode,
              '',
              250
            );
          } else {
            res = await getLocalTrainsByCity(selectedLocalCity, cityFilterQuery, 200);
          }

          if (cancelled) return;
          const data = res?.data;
          setLocalTrains(Array.isArray(data?.trains) ? data.trains : []);
          setLocalTotalCount(Number(data?.totalCount || 0));
          setLocalCacheHit(Boolean(data?.cacheHit));
        }
      } catch (err: any) {
        if (cancelled) return;
        setLocalError(err?.message || 'Unable to load trains right now.');
      } finally {
        if (!cancelled) setLocalLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeTab,
    localScope,
    selectedStation.stationCode,
    betweenFromStation,
    betweenToStation,
    selectedLocalCity,
    cityFilterQuery,
  ]);

  const displayedLocalTrains = useMemo(() => {
    if (!isBetweenActive || !betweenOnlyLocal) return localTrains;
    return localTrains.filter((tr) =>
      /\b(MEMU|DEMU|EMU|MMTS|LOCAL|PASSENGER)\b/i.test(`${tr.lineTag} ${tr.trainName}`)
    );
  }, [isBetweenActive, betweenOnlyLocal, localTrains]);

  // Identify index of the NEXT upcoming train based on current IST time
  const nowMinutes = getNowIstMinutes();
  const nextUpcomingTrainNumber = useMemo(() => {
    let firstUpcoming: string | null = null;
    for (const tr of displayedLocalTrains) {
      const ds = String(tr.disruptionStatus || '').toUpperCase();
      if (ds.includes('CANCEL') && !ds.includes('PARTIAL')) continue;
      const m = parseHhMmToMinutes(tr.scheduledTime);
      if (m !== null && m >= nowMinutes) {
        firstUpcoming = tr.trainNumber;
        break;
      }
    }
    return firstUpcoming;
  }, [displayedLocalTrains, nowMinutes]);

  // Smooth auto-scroll to current time position when timed trains finish loading
  useEffect(() => {
    if (activeTab !== 'suburban' || localLoading || !nextUpcomingTrainNumber) return;
    const t = window.setTimeout(() => {
      nextUpcomingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 180);
    return () => window.clearTimeout(t);
  }, [activeTab, localLoading, nextUpcomingTrainNumber]);

  const activeMetroCity: MetroCitySystem = useMemo(() => {
    return METRO_SYSTEMS.find((c) => c.id === selectedMetroId) || METRO_SYSTEMS[0];
  }, [selectedMetroId]);

  useEffect(() => {
    setSelectedLineId('ALL');
    setMetroFromStation('');
    setMetroToStation('');
    setSelectedRouteIndex(0);
  }, [selectedMetroId]);

  // All unique station names in active Metro city for autocomplete
  const activeCityStationNames = useMemo(() => {
    const names = new Set<string>();
    activeMetroCity.lines.forEach((line) =>
      line.stops.forEach((stop) => names.add(stop.name))
    );
    return Array.from(names);
  }, [activeMetroCity]);

  const filteredMetroFromOptions = useMemo(() => {
    const q = metroFromStation.trim().toLowerCase();
    if (!q) return activeCityStationNames.slice(0, 12);
    return activeCityStationNames.filter((n) => n.toLowerCase().includes(q)).slice(0, 15);
  }, [activeCityStationNames, metroFromStation]);

  const filteredMetroToOptions = useMemo(() => {
    const q = metroToStation.trim().toLowerCase();
    if (!q) return activeCityStationNames.slice(0, 12);
    return activeCityStationNames.filter((n) => n.toLowerCase().includes(q)).slice(0, 15);
  }, [activeCityStationNames, metroToStation]);

  // Compute Metro route options whenever From & To match real stations in city
  const metroRoutes: MetroRouteOption[] = useMemo(() => {
    return findMetroRoutes(activeMetroCity, metroFromStation, metroToStation);
  }, [activeMetroCity, metroFromStation, metroToStation]);

  useEffect(() => {
    setSelectedRouteIndex(0);
  }, [metroFromStation, metroToStation]);

  const activeMetroRoute = metroRoutes[selectedRouteIndex] || metroRoutes[0] || null;

  // Detect nearest metro stations via Browser GPS (runs on button tap OR automatically if permission already granted)
  const detectNearestMetro = (silent = false) => {
    if (!navigator.geolocation) {
      if (!silent) setGpsMessage('GPS location is unavailable on this browser.');
      return;
    }
    setGpsDetecting(true);
    setGpsMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsDetecting(false);
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMetroGps(coords);
        setCachedUserGps(coords.lat, coords.lng);
        const hits = findNearestMetroStations(METRO_SYSTEMS, coords.lat, coords.lng, 60, 4);
        setNearestMetros(hits);
        if (hits.length > 0) {
          if (hits[0].cityId !== selectedMetroId) {
            setSelectedMetroId(hits[0].cityId);
          }
          setMetroFromStation((prev) => prev || hits[0].stop.name);
          setGpsMessage(
            `Found ${hits.length} nearby metro station(s) in ${hits[0].cityName}. Tap any highlighted station to set Source.`
          );
        } else {
          setGpsMessage('No metro station within 60 km of your current GPS location.');
        }
      },
      () => {
        setGpsDetecting(false);
        if (!silent) setGpsMessage('Allow location permission to auto-highlight nearby metro stations.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Auto-detect quietly when Metro tab opens if browser location permission is already granted
  useEffect(() => {
    if (activeTab !== 'metro' || metroGps) return;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((res) => {
          if (res.state === 'granted') {
            detectNearestMetro(true);
          }
        })
        .catch(() => {});
    }
  }, [activeTab, metroGps]);

  const handleMapStationClick = (stationName: string) => {
    if (rideActive) return;
    const clickedLower = stationName.trim().toLowerCase();
    const fromLower = metroFromStation.trim().toLowerCase();
    const toLower = metroToStation.trim().toLowerCase();

    // Clicking an already-selected source or destination deselects it
    if (fromLower && clickedLower === fromLower) {
      setMetroFromStation('');
      setMetroFromDropOpen(false);
      return;
    }
    if (toLower && clickedLower === toLower) {
      setMetroToStation('');
      setMetroToDropOpen(false);
      return;
    }

    if (!metroFromStation) {
      setMetroFromStation(stationName);
      setMetroFromDropOpen(false);
    } else {
      setMetroToStation(stationName);
      setMetroToDropOpen(false);
    }
  };

  // Lookup stop coordinates map for active metro city
  const activeCityCoordsMap = useMemo(() => {
    const map = new Map<string, { lat: number; lng: number }>();
    activeMetroCity.lines.forEach((line) =>
      line.stops.forEach((stop) => {
        if (typeof stop.lat === 'number' && typeof stop.lng === 'number') {
          map.set(stop.name.trim().toLowerCase(), { lat: stop.lat, lng: stop.lng });
        }
      })
    );
    return map;
  }, [activeMetroCity]);

  const dispatchRideNotification = (
    title: string,
    body: string,
    urgentAlarm = false,
    stationNameForAlarm?: string,
    platformForAlarm?: string
  ) => {
    window.dispatchEvent(
      new CustomEvent('rail-notification', {
        detail: { title, body, url: '/local-metro', timestamp: Date.now() },
      })
    );
    try {
      if ('vibrate' in navigator) {
        navigator.vibrate(urgentAlarm ? [250, 100, 250, 100, 350] : [180, 90, 180]);
      }
    } catch {
      // ignore vibration restriction
    }
    try {
      sendPhoneNotification(title, body, urgentAlarm ? 7801 : 7800);
    } catch {
      // ignore Notification fallback
    }
    if (urgentAlarm) {
      alarmAudioService.startContinuousAlarm({
        toneType: 'train_horn',
        trainNumber: 'METRO',
        trainName: `${activeMetroCity.city} Metro`,
        stationName: stationNameForAlarm || 'Interchange / Destination',
        platform: platformForAlarm,
      });
    }
  };

  const evaluateRideStepAlerts = (route: MetroRouteOption, legIdx: number, stopIdx: number) => {
    const leg = route.legs[legIdx];
    if (!leg) return;
    const lastIdx = leg.stopNames.length - 1;
    const ex = leg.interchangeNext;

    if (ex) {
      if (stopIdx === lastIdx - 1) {
        const key = `ex_soon_${legIdx}`;
        if (!firedRideAlertsRef.current.has(key)) {
          firedRideAlertsRef.current.add(key);
          const title = `Next stop: change line at ${ex.stationName}`;
          const body = `Get ready to get down at ${ex.stationName} and change to ${ex.toLine} (${ex.toPlatform}).`;
          setRideAlertBanner({ kind: 'exchange_soon', title, body });
          dispatchRideNotification(title, body, false);
        }
      } else if (stopIdx >= lastIdx) {
        const key = `ex_now_${legIdx}`;
        if (!firedRideAlertsRef.current.has(key)) {
          firedRideAlertsRef.current.add(key);
          const title = `Get down now at ${ex.stationName}`;
          const body = `Get down at ${ex.stationName} and walk ~${formatDurationInHours(ex.walkMinutes)} to ${ex.toLine} (${ex.toPlatform}, towards ${ex.toDirectionTerminal}).`;
          setRideAlertBanner({ kind: 'exchange_now', title, body });
          dispatchRideNotification(title, body, true, ex.stationName, ex.toPlatform);
        }
      }
    } else {
      if (stopIdx === lastIdx - 1) {
        const key = `dest_soon_${legIdx}`;
        if (!firedRideAlertsRef.current.has(key)) {
          firedRideAlertsRef.current.add(key);
          const title = `Next stop is ${leg.alightAt}`;
          const body = `Your stop ${leg.alightAt} is next. Get ready to get down.`;
          setRideAlertBanner({ kind: 'dest_soon', title, body });
          dispatchRideNotification(title, body, false);
        }
      } else if (stopIdx >= lastIdx) {
        const key = `dest_now_${legIdx}`;
        if (!firedRideAlertsRef.current.has(key)) {
          firedRideAlertsRef.current.add(key);
          const title = `You reached ${leg.alightAt}`;
          const body = `This is your last stop (${leg.alightAt}). Please get down here.`;
          setRideAlertBanner({ kind: 'dest_now', title, body });
          dispatchRideNotification(title, body, true, leg.alightAt);
        }
      }
    }
  };

  const stopLiveRideTracking = () => {
    if (rideWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(rideWatchIdRef.current);
      rideWatchIdRef.current = null;
    }
    alarmAudioService.stopAlarm();
    setRideActive(false);
    setRideAlertBanner(null);
  };

  // Snap live GPS updates onto forward stops along current leg
  useEffect(() => {
    if (!rideActive || !activeMetroRoute || !metroGps) return;
    const leg = activeMetroRoute.legs[rideLegIndex];
    if (!leg) return;

    let bestForwardIdx = rideStopIndex;
    let bestDist = Infinity;
    for (let i = rideStopIndex; i < leg.stopNames.length; i++) {
      const c = activeCityCoordsMap.get(leg.stopNames[i].toLowerCase());
      if (!c) continue;
      const d = haversineKm(metroGps.lat, metroGps.lng, c.lat, c.lng);
      if (d <= 0.45 && d < bestDist) {
        bestDist = d;
        bestForwardIdx = i;
      }
    }
    if (bestForwardIdx > rideStopIndex) {
      setRideStopIndex(bestForwardIdx);
    }
  }, [rideActive, activeMetroRoute, metroGps, rideLegIndex, rideStopIndex, activeCityCoordsMap]);

  // Evaluate interchange / destination alerts whenever ride stop changes
  useEffect(() => {
    if (!rideActive || !activeMetroRoute) return;
    evaluateRideStepAlerts(activeMetroRoute, rideLegIndex, rideStopIndex);
  }, [rideActive, activeMetroRoute, rideLegIndex, rideStopIndex]);

  // Corridor timer fallback (helps underground sections where GPS pauses)
  useEffect(() => {
    if (!rideActive || !activeMetroRoute) return;
    const leg = activeMetroRoute.legs[rideLegIndex];
    if (!leg || rideStopIndex >= leg.stopNames.length - 1) return;

    const timer = window.setInterval(() => {
      setRideStopIndex((prev) => (prev < leg.stopNames.length - 1 ? prev + 1 : prev));
    }, 125000); // ~2m 5s per metro station
    return () => window.clearInterval(timer);
  }, [rideActive, activeMetroRoute, rideLegIndex, rideStopIndex]);

  // Clean up GPS watch on unmount
  useEffect(() => {
    return () => {
      if (rideWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(rideWatchIdRef.current);
      }
      alarmAudioService.stopAlarm();
    };
  }, []);

  const advanceRideNextStop = () => {
    if (!activeMetroRoute) return;
    const leg = activeMetroRoute.legs[rideLegIndex];
    if (!leg) return;
    alarmAudioService.stopAlarm();

    if (rideStopIndex < leg.stopNames.length - 1) {
      setRideStopIndex((prev) => prev + 1);
    } else if (rideLegIndex < activeMetroRoute.legs.length - 1) {
      setRideLegIndex((prev) => prev + 1);
      setRideStopIndex(0);
      setRideAlertBanner(null);
    } else {
      stopLiveRideTracking();
    }
  };

  // Compute live moving arrow position & corridor bearing along track
  const liveRiderMarker: LiveMetroRiderMarker | null = useMemo(() => {
    if (!rideActive || !activeMetroRoute) return null;
    const leg = activeMetroRoute.legs[rideLegIndex];
    if (!leg) return null;

    const currName = leg.stopNames[rideStopIndex] || leg.boardAt;
    const nextName = leg.stopNames[Math.min(rideStopIndex + 1, leg.stopNames.length - 1)];
    const prevName = leg.stopNames[Math.max(rideStopIndex - 1, 0)];

    const currCoord = activeCityCoordsMap.get(currName.toLowerCase());
    const nextCoord = activeCityCoordsMap.get(nextName.toLowerCase());
    const prevCoord = activeCityCoordsMap.get(prevName.toLowerCase());

    const lat = currCoord?.lat ?? metroGps?.lat;
    const lng = currCoord?.lng ?? metroGps?.lng;
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;

    let bearingDeg = 0;
    if (currCoord && nextCoord && nextName !== currName) {
      bearingDeg = computeBearingDeg(currCoord.lat, currCoord.lng, nextCoord.lat, nextCoord.lng);
    } else if (prevCoord && currCoord && currName !== prevName) {
      bearingDeg = computeBearingDeg(prevCoord.lat, prevCoord.lng, currCoord.lat, currCoord.lng);
    }

    return {
      lat,
      lng,
      bearingDeg,
      label: `${currName} • ${leg.lineName} → ${leg.directionTerminal}`,
      colorHex: leg.colorHex,
    };
  }, [rideActive, activeMetroRoute, rideLegIndex, rideStopIndex, activeCityCoordsMap, metroGps]);

  const crossCityStationMatches = useMemo(() => {
    const q = metroSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: {
      cityId: string;
      cityName: string;
      lineName: string;
      colorHex: string;
      stopName: string;
      railStationCode?: string;
    }[] = [];

    for (const sys of METRO_SYSTEMS) {
      for (const line of sys.lines) {
        for (const stop of line.stops) {
          if (
            stop.name.toLowerCase().includes(q) ||
            sys.city.toLowerCase().includes(q) ||
            (stop.railStationCode && stop.railStationCode.toLowerCase().includes(q))
          ) {
            hits.push({
              cityId: sys.id,
              cityName: sys.city,
              lineName: line.name,
              colorHex: line.colorHex,
              stopName: stop.name,
              railStationCode: stop.railStationCode,
            });
          }
          if (hits.length >= 25) return hits;
        }
      }
    }
    return hits;
  }, [metroSearch]);

  const visibleMetroLines = useMemo(() => {
    const q = metroSearch.trim().toLowerCase();
    return activeMetroCity.lines.filter((line) => {
      if (selectedLineId !== 'ALL' && line.id !== selectedLineId) return false;
      if (!q) return true;
      return (
        line.name.toLowerCase().includes(q) ||
        line.corridor.toLowerCase().includes(q) ||
        line.stops.some((s) => s.name.toLowerCase().includes(q))
      );
    });
  }, [activeMetroCity, selectedLineId, metroSearch]);

  return (
    <div className="min-h-[calc(100vh-8.5rem)] w-full px-0 sm:px-6 py-3 sm:py-8 space-y-5 sm:space-y-6">
      {/* Header */}
      <header className="space-y-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-full mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            Pan-India Commuter &amp; Smart Metro Planner
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight">
            All-India Local, MEMU &amp; Metro Guide
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Timed local/MEMU station boards with auto-scroll to current time + interactive Metro map with GPS station detection &amp; platform interchange directions.
          </p>
        </div>

        {/* Main Tab Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-900 border border-slate-800 max-w-md">
          <button
            type="button"
            onClick={() => setActiveTab('suburban')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === 'suburban'
                ? 'bg-sky-600 text-white shadow-lg shadow-sky-600/25'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Train className="w-4 h-4" />
            All-India Local &amp; MEMU
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('metro')}
            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeTab === 'metro'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <TramFront className="w-4 h-4" />
            Metro Map &amp; Route Guide
          </button>
        </div>
      </header>

      {/* TAB 1: PAN-INDIA LOCAL / MEMU / DEMU / SUBURBAN TRAINS */}
      {activeTab === 'suburban' && (
        <section className="space-y-5">
          {/* Sub-mode Toggle */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLocalScope('station')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                localScope === 'station'
                  ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              Station Timetable + Auto-Scroll (10,794 Stations)
            </button>
            <button
              type="button"
              onClick={() => setLocalScope('city')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                localScope === 'city'
                  ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              City Local Directory (Mumbai / Kolkata / Chennai / MMTS)
            </button>
          </div>

          {localScope === 'station' ? (
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              {/* Section 1: 2 Search Bars for Source <-> Destination */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Find Trains Between Stations (Source ⇅ Destination)
                  </span>
                  {(betweenFromStation || betweenToStation) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBetweenFromStation(null);
                        setBetweenToStation(null);
                        setBetweenFromInput('');
                        setBetweenToInput('');
                        setBetweenOnlyLocal(false);
                      }}
                      className="text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
                    >
                      Clear Route
                    </button>
                  )}
                </div>

                <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                  {/* Bar 1: Source */}
                  <div ref={betweenFromRef} className="relative flex-1">
                    <div className="relative flex items-center bg-slate-950 border border-slate-800 focus-within:border-emerald-500 rounded-xl px-3.5 py-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0 mr-2.5" />
                      <input
                        type="text"
                        value={
                          betweenFromStation
                            ? `${betweenFromStation.stationName} (${betweenFromStation.stationCode})`
                            : betweenFromInput
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setBetweenFromStation(null);
                          setBetweenFromInput(val);
                          setShowBetweenFromDrop(val.trim().length > 0);
                        }}
                        onFocus={() => {
                          if (betweenFromStation) {
                            setBetweenFromStation(null);
                            setBetweenFromInput('');
                            setShowBetweenFromDrop(false);
                          } else if (betweenFromInput.trim().length > 0) {
                            setShowBetweenFromDrop(true);
                          }
                        }}
                        placeholder="From Station (Source, e.g. KZJ, SC)..."
                        className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
                      />
                      {(betweenFromStation || betweenFromInput) && (
                        <button
                          type="button"
                          onClick={() => {
                            setBetweenFromStation(null);
                            setBetweenFromInput('');
                            setBetweenFromList([]);
                            setShowBetweenFromDrop(false);
                          }}
                          className="text-slate-400 hover:text-white ml-1 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {showBetweenFromDrop && betweenFromList.length > 0 && !betweenFromStation && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-[#151c2c] border border-slate-700 rounded-xl shadow-2xl max-h-60 overflow-y-auto z-40 divide-y divide-white/5">
                        <div className="px-3.5 py-1.5 text-[10px] font-bold text-slate-400 bg-slate-950/90 sticky top-0 flex justify-between uppercase">
                          <span>Select From Station</span>
                          <span className="text-emerald-400 font-mono">
                            {betweenFromList.length} / {TOTAL_STATIONS_COUNT.toLocaleString()}
                          </span>
                        </div>
                        {betweenFromList.map((st) => (
                          <button
                            key={st.stationCode}
                            type="button"
                            onClick={() => {
                              setBetweenFromStation({
                                stationCode: st.stationCode,
                                stationName: st.stationName,
                              });
                              setBetweenFromInput('');
                              setShowBetweenFromDrop(false);
                            }}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-white/10 flex items-center justify-between text-xs cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono font-bold text-[10px] shrink-0">
                                {st.stationCode}
                              </span>
                              <span className="font-semibold text-white truncate">{st.stationName}</span>
                            </div>
                            {(st.district || st.state) && (
                              <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                                {[st.district, st.state].filter(Boolean).filter((x) => x !== '-').join(', ')}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Swap From <-> To */}
                  <button
                    type="button"
                    disabled={!betweenFromStation && !betweenToStation}
                    onClick={() => {
                      const prevF = betweenFromStation;
                      const prevT = betweenToStation;
                      setBetweenFromStation(prevT);
                      setBetweenToStation(prevF);
                      setBetweenFromInput('');
                      setBetweenToInput('');
                    }}
                    title="Swap From & To stations"
                    className="self-center w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-sky-300 flex items-center justify-center shrink-0 cursor-pointer transition"
                  >
                    <ArrowUpDown className="w-4 h-4" />
                  </button>

                  {/* Bar 2: Destination */}
                  <div ref={betweenToRef} className="relative flex-1">
                    <div className="relative flex items-center bg-slate-950 border border-slate-800 focus-within:border-sky-500 rounded-xl px-3.5 py-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shrink-0 mr-2.5" />
                      <input
                        type="text"
                        value={
                          betweenToStation
                            ? `${betweenToStation.stationName} (${betweenToStation.stationCode})`
                            : betweenToInput
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setBetweenToStation(null);
                          setBetweenToInput(val);
                          setShowBetweenToDrop(val.trim().length > 0);
                        }}
                        onFocus={() => {
                          if (betweenToStation) {
                            setBetweenToStation(null);
                            setBetweenToInput('');
                            setShowBetweenToDrop(false);
                          } else if (betweenToInput.trim().length > 0) {
                            setShowBetweenToDrop(true);
                          }
                        }}
                        placeholder="To Station (Destination, e.g. MCI, BPQ)..."
                        className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
                      />
                      {(betweenToStation || betweenToInput) && (
                        <button
                          type="button"
                          onClick={() => {
                            setBetweenToStation(null);
                            setBetweenToInput('');
                            setBetweenToList([]);
                            setShowBetweenToDrop(false);
                          }}
                          className="text-slate-400 hover:text-white ml-1 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {showBetweenToDrop && betweenToList.length > 0 && !betweenToStation && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-[#151c2c] border border-slate-700 rounded-xl shadow-2xl max-h-60 overflow-y-auto z-40 divide-y divide-white/5">
                        <div className="px-3.5 py-1.5 text-[10px] font-bold text-slate-400 bg-slate-950/90 sticky top-0 flex justify-between uppercase">
                          <span>Select To Station</span>
                          <span className="text-sky-400 font-mono">
                            {betweenToList.length} / {TOTAL_STATIONS_COUNT.toLocaleString()}
                          </span>
                        </div>
                        {betweenToList.map((st) => (
                          <button
                            key={st.stationCode}
                            type="button"
                            onClick={() => {
                              setBetweenToStation({
                                stationCode: st.stationCode,
                                stationName: st.stationName,
                              });
                              setBetweenToInput('');
                              setShowBetweenToDrop(false);
                            }}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-white/10 flex items-center justify-between text-xs cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono font-bold text-[10px] shrink-0">
                                {st.stationCode}
                              </span>
                              <span className="font-semibold text-white truncate">{st.stationName}</span>
                            </div>
                            {(st.district || st.state) && (
                              <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                                {[st.district, st.state].filter(Boolean).filter((x) => x !== '-').join(', ')}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 2: Bar 3 — Single-Station Local Timetable Search */}
              <div ref={stationPickerRef} className="relative pt-3 border-t border-slate-800/80 space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Or Search Single Station Timetable (Auto-Scrolls to Next Upcoming Time)
                </label>
                <div className="relative flex items-center bg-slate-950 border border-slate-800 focus-within:border-sky-500 rounded-xl px-3.5 py-2.5">
                  <MapPin className="w-4 h-4 text-sky-400 shrink-0 mr-2.5" />
                  <input
                    type="text"
                    value={stationSearchInput}
                    onChange={(e) => {
                      setStationSearchInput(e.target.value);
                      setShowStationDropdown(e.target.value.trim().length > 0);
                    }}
                    onFocus={() => {
                      if (stationSearchInput.trim().length > 0) setShowStationDropdown(true);
                    }}
                    placeholder={`Station Timetable: ${selectedStation.stationName} (${selectedStation.stationCode}) — type to change...`}
                    className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-slate-400 outline-none"
                  />
                  {stationSearchInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setStationSearchInput('');
                        setShowStationDropdown(false);
                      }}
                      className="text-slate-400 hover:text-white ml-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {showStationDropdown && stationDropdownList.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1.5 bg-[#151c2c] border border-slate-700 rounded-xl shadow-2xl max-h-60 overflow-y-auto z-40 divide-y divide-white/5">
                    <div className="px-3.5 py-1.5 text-[10px] font-bold text-slate-400 bg-slate-950/90 sticky top-0 flex justify-between uppercase">
                      <span>Matching Timetable Stations</span>
                      <span className="text-sky-400 font-mono">
                        {stationDropdownList.length} / {TOTAL_STATIONS_COUNT.toLocaleString()}
                      </span>
                    </div>
                    {stationDropdownList.map((st) => (
                      <button
                        key={st.stationCode}
                        type="button"
                        onClick={() => {
                          setSelectedStation({
                            stationCode: st.stationCode,
                            stationName: st.stationName,
                          });
                          setBetweenFromStation(null);
                          setBetweenToStation(null);
                          setBetweenFromInput('');
                          setBetweenToInput('');
                          setStationSearchInput('');
                          setShowStationDropdown(false);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-white/10 flex items-center justify-between text-xs cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono font-bold text-[10px] shrink-0">
                            {st.stationCode}
                          </span>
                          <span className="font-semibold text-white truncate">{st.stationName}</span>
                        </div>
                        {(st.district || st.state) && (
                          <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                            {[st.district, st.state].filter(Boolean).filter((x) => x !== '-').join(', ')}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick Commuter Hub Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {PAN_INDIA_STATION_PICKS.map((p) => {
                  const isSelected = !isBetweenActive && selectedStation.stationCode === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => {
                        setBetweenFromStation(null);
                        setBetweenToStation(null);
                        setBetweenFromInput('');
                        setBetweenToInput('');
                        setSelectedStation({ stationCode: p.code, stationName: p.name });
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition cursor-pointer ${
                        isSelected
                          ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {p.name} ({p.code})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-slate-800/80">
                {nextUpcomingTrainNumber && (
                  <button
                    type="button"
                    onClick={() =>
                      nextUpcomingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Jump to Next Now
                  </button>
                )}
                {isBetweenActive ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setBetweenOnlyLocal((v) => !v)}
                      className={`flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        betweenOnlyLocal
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      {betweenOnlyLocal ? 'Showing Local / MEMU Only' : 'Filter Local / MEMU Only'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/trains-between?source=${betweenFromStation!.stationCode}&destination=${betweenToStation!.stationCode}&nearby=true`
                        )
                      }
                      className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600/25 hover:bg-blue-600/40 border border-blue-400/50 text-xs font-bold text-blue-200 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      Open Full {betweenFromStation!.stationCode} → {betweenToStation!.stationCode} Planner
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate(`/stations?code=${selectedStation.stationCode}`)}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300 cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Full {selectedStation.stationCode} Board
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {cities.map((c) => {
                  const isSelected = selectedLocalCity.toLowerCase() === c.city.toLowerCase();
                  return (
                    <button
                      key={c.city}
                      type="button"
                      onClick={() => setSelectedLocalCity(c.city)}
                      className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                        isSelected
                          ? 'bg-sky-950/60 border-sky-400 shadow-lg shadow-sky-950/50'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-white">{c.city}</span>
                        {c.activeTrainsCount > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">
                            {c.activeTrainsCount.toLocaleString()}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-300 font-medium mt-1 truncate">
                        {c.networkName}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">{c.zones}</div>
                    </button>
                  );
                })}
              </div>

              {/* Honest explanation + 1-tap switch to timed departure board */}
              <div className="bg-amber-950/35 border border-amber-500/30 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="text-amber-200/90 leading-relaxed">
                  <strong className="text-amber-300">Note on Timings:</strong> RailRadar’s city local directory (<code>/v1/lookup/trains/local</code>) only lists train numbers &amp; names without timestamps. Tap a train for its full timetable, or view the timed station board below.
                </div>
                {CITY_TERMINALS[selectedLocalCity] && (
                  <button
                    type="button"
                    onClick={() => {
                      const hub = CITY_TERMINALS[selectedLocalCity];
                      setSelectedStation({ stationCode: hub.code, stationName: hub.name });
                      setLocalScope('station');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold whitespace-nowrap cursor-pointer shrink-0"
                  >
                    View Timed {CITY_TERMINALS[selectedLocalCity].code} Schedule →
                  </button>
                )}
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cityFilterQuery}
                    onChange={(e) => setCityFilterQuery(e.target.value)}
                    placeholder={`Search ${selectedLocalCity} local trains (e.g. Borivali, Lingampalli, Howrah, 47101)...`}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-1">
            <span>
              Showing <strong className="text-slate-100">{displayedLocalTrains.length}</strong> of{' '}
              <strong className="text-slate-100">{localTotalCount.toLocaleString()}</strong>{' '}
              {isBetweenActive
                ? `direct trains ${betweenFromStation!.stationCode} → ${betweenToStation!.stationCode}`
                : localScope === 'station'
                ? `local / MEMU / passenger trains at ${selectedStation.stationName} (${selectedStation.stationCode})`
                : `${selectedLocalCity} suburban locals`}
            </span>
            <span className="flex items-center gap-1.5">
              {localLoading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" /> Scanning...
                </>
              ) : localCacheHit ? (
                <span className="text-emerald-400 font-semibold">24h Cache Active (0 API calls)</span>
              ) : (
                <span>Synced via 24h cache</span>
              )}
            </span>
          </div>

          {localError && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{localError}</span>
            </div>
          )}

          {/* Local Trains Cards with Upcoming Time Auto-Scroll & Badges */}
          {displayedLocalTrains.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {displayedLocalTrains.map((tr) => {
                const mins = parseHhMmToMinutes(tr.scheduledTime);
                const isCancelledTrain = String(tr.disruptionStatus || '').toUpperCase().includes('CANCEL')
                  && !String(tr.disruptionStatus || '').toUpperCase().includes('PARTIAL');
                const isNextNow = !isCancelledTrain && tr.trainNumber === nextUpcomingTrainNumber;
                const isPast = !isCancelledTrain && mins !== null && mins < nowMinutes;

                return (
                  <button
                    key={`${tr.trainNumber}-${tr.city}`}
                    ref={isNextNow ? nextUpcomingRef : undefined}
                    type="button"
                    onClick={() => navigate(`/trains/${encodeURIComponent(tr.trainNumber)}`)}
                    className={`text-left flex items-center justify-between gap-3 p-4 rounded-2xl border transition cursor-pointer group ${
                      isNextNow
                        ? 'bg-emerald-950/45 border-emerald-400 ring-2 ring-emerald-500/25 shadow-lg shadow-emerald-950/50'
                        : isPast
                        ? 'bg-slate-900/50 border-slate-800/70 opacity-75 hover:opacity-100'
                        : 'bg-slate-900/90 hover:bg-slate-800/95 border-slate-800 hover:border-sky-500/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono">
                          {tr.trainNumber}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-emerald-300 border border-slate-700">
                          {tr.lineTag}
                        </span>
                        <DisruptionBadge status={tr.disruptionStatus} />
                        {tr.disruptionStatus && formatShortRakeDate(tr.disruptionDate) && (
                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-slate-300">
                            Rake: {formatShortRakeDate(tr.disruptionDate)}
                          </span>
                        )}
                        {tr.scheduledTime && (
                          <span
                            className={`text-xs font-extrabold flex items-center gap-1 px-2 py-0.5 rounded ${
                              isNextNow
                                ? 'bg-emerald-400 text-slate-950'
                                : isPast
                                ? 'bg-slate-800 text-slate-400'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            <Clock className="w-3 h-3" /> {formatClock12hWithDelay(tr.scheduledTime, 0)}
                            {isNextNow && ' • NEXT'}
                            {isPast && ' • Departed'}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-slate-100 group-hover:text-sky-300 mt-1.5 truncate">
                        {tr.trainName}
                      </div>
                      {(tr.sourceStation || tr.destinationStation) && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {getStationDisplayName(tr.sourceStation) || '—'} → {getStationDisplayName(tr.destinationStation) || '—'}
                        </div>
                      )}
                      {tr.disruptionStatus && tr.disruptionMessage && (
                        <div className="text-[10px] font-medium text-rose-300/90 mt-1 line-clamp-2 leading-snug">
                          {formatShortRakeDate(tr.disruptionDate) ? `[${formatShortRakeDate(tr.disruptionDate)} rake] ` : ''}
                          {formatCleanDisruptionMessage(tr.disruptionMessage)}
                        </div>
                      )}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-sky-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          ) : !localLoading ? (
            <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 text-center space-y-2.5">
              <p className="text-sm font-bold text-slate-200">
                {isBetweenActive
                  ? `No trains matched ${betweenFromStation!.stationCode} → ${betweenToStation!.stationCode}${betweenOnlyLocal ? ' (Local/MEMU filter ON)' : ''}.`
                  : 'No dedicated MEMU / DEMU / Local trains found for this station.'}
              </p>
              {localScope === 'station' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {isBetweenActive && betweenOnlyLocal && (
                    <button
                      type="button"
                      onClick={() => setBetweenOnlyLocal(false)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Show All {localTrains.length} Direct Trains
                    </button>
                  )}
                  {isBetweenActive ? (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/trains-between?source=${betweenFromStation!.stationCode}&destination=${betweenToStation!.stationCode}&nearby=true`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Check With Nearby Corridor Stations ({betweenFromStation!.stationCode} → {betweenToStation!.stationCode}) →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate(`/stations?code=${selectedStation.stationCode}`)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Open {selectedStation.stationName} ({selectedStation.stationCode}) Live Timetable →
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </section>
      )}

      {/* TAB 2: SMART METRO MAP + NEAREST GPS + MULTI-OPTION ROUTE PLANNER */}
      {activeTab === 'metro' && (
        <section className="space-y-5">
          {/* City Pills & GPS Detect Near Me Bar */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <Compass className="w-4 h-4 text-emerald-400" />
                  Interactive Metro Map, GPS &amp; Interchange Planner
                </h2>
                <p className="text-xs text-slate-400">
                  Auto-detect nearby stations (e.g. Secunderabad East / West), compare fewer-exchange vs fastest routes, and see exact interchange platforms.
                </p>
              </div>
              <button
                type="button"
                onClick={() => detectNearestMetro(false)}
                disabled={gpsDetecting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/25 shrink-0 cursor-pointer"
              >
                <Crosshair className={`w-4 h-4 ${gpsDetecting ? 'animate-spin' : ''}`} />
                {gpsDetecting ? 'Locating Near Me...' : 'Detect Nearest Metro Stations'}
              </button>
            </div>

            {gpsMessage && (
              <div className="text-xs text-emerald-200 bg-emerald-950/50 border border-emerald-500/35 rounded-xl px-3.5 py-2">
                {gpsMessage}
              </div>
            )}

            {/* Highlighted Nearest Metro Stations Cards (Tap any card to set Source!) */}
            {nearestMetros.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Nearest Metro Stations to Your Location (Tap to Set Source)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                  {nearestMetros.map((hit) => {
                    const isSource = metroFromStation.toLowerCase() === hit.stop.name.toLowerCase();
                    return (
                      <div
                        key={`${hit.lineId}-${hit.stop.name}`}
                        className={`text-left p-3 rounded-xl border transition flex flex-col justify-between gap-2 ${
                          isSource
                            ? 'bg-emerald-950/60 border-emerald-400 ring-1 ring-emerald-400/50'
                            : 'bg-slate-950 border-slate-800 hover:border-emerald-500/50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMetroId(hit.cityId);
                            setMetroFromStation(hit.stop.name);
                          }}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white truncate">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: hit.colorHex }}
                              />
                              {hit.stop.name}
                            </span>
                            <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                              {hit.distanceKm} km
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                            <span>{hit.lineName}</span>
                            <span>~{formatDurationInHours(hit.walkMinutes)} walk</span>
                          </div>
                        </button>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMetroId(hit.cityId);
                              setMetroFromStation(hit.stop.name);
                            }}
                            className="text-[10px] font-semibold text-slate-400 hover:text-emerald-300 cursor-pointer"
                          >
                            {isSource ? 'Selected From' : 'Tap to set From'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              openGoogleMapsDirections({
                                originLat: metroGps?.lat,
                                originLng: metroGps?.lng,
                                destLat: hit.stop.lat,
                                destLng: hit.stop.lng,
                                destLabel: `${hit.stop.name} Metro Station, ${hit.cityName}`,
                              });
                            }}
                            title={`Open Google Maps directions to ${hit.stop.name}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 text-[10px] font-bold cursor-pointer"
                          >
                            <Navigation className="w-2.5 h-2.5" />
                            <span>Maps</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* City Selector Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin pt-1">
              {METRO_SYSTEMS.map((sys) => {
                const active = sys.id === activeMetroCity.id;
                return (
                  <button
                    key={sys.id}
                    type="button"
                    onClick={() => setSelectedMetroId(sys.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {sys.city}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Metro Network Map */}
          <MetroNetworkMap
            city={activeMetroCity}
            userGps={metroGps}
            nearestStations={nearestMetros.filter((n) => n.cityId === activeMetroCity.id)}
            selectedSource={metroFromStation}
            selectedDest={metroToStation}
            activeRoute={activeMetroRoute}
            liveRider={liveRiderMarker}
            onSelectStation={handleMapStationClick}
          />

          {/* Live Ride Tracking Active HUD + Interchange/Destination Alert Banner */}
          {rideActive && activeMetroRoute && (
            <div className="bg-gradient-to-br from-slate-900 via-slate-950 to-indigo-950/60 border border-amber-400/50 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
                  </span>
                  <span className="text-xs sm:text-sm font-extrabold text-white">
                    Live Metro Ride Active • Leg {rideLegIndex + 1}/{activeMetroRoute.legs.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={stopLiveRideTracking}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  Deboarded • End Ride
                </button>
              </div>

              {rideAlertBanner && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                    rideAlertBanner.kind === 'exchange_now' || rideAlertBanner.kind === 'dest_now'
                      ? 'bg-rose-950/75 border-rose-400 text-rose-100'
                      : 'bg-amber-950/60 border-amber-400 text-amber-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-extrabold text-sm flex items-center gap-1.5 text-white">
                      <Bell className="w-4 h-4 text-amber-300 animate-bounce" />
                      {rideAlertBanner.title}
                    </div>
                    {alarmAudioService.isPlaying() && (
                      <button
                        type="button"
                        onClick={() => alarmAudioService.stopAlarm()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 font-bold text-[11px] cursor-pointer"
                      >
                        <VolumeX className="w-3.5 h-3.5" /> Mute Alert
                      </button>
                    )}
                  </div>
                  <p className="leading-relaxed">{rideAlertBanner.body}</p>
                </div>
              )}

              {(() => {
                const leg = activeMetroRoute.legs[rideLegIndex];
                if (!leg) return null;
                const currStop = leg.stopNames[rideStopIndex] || leg.boardAt;
                const stopsLeft = Math.max(0, leg.stopNames.length - 1 - rideStopIndex);
                const atEndOfLeg = stopsLeft === 0;

                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-900/90 border border-slate-800 rounded-xl p-3">
                      <div>
                        <div className="text-slate-400 text-[11px]">
                          Current Corridor: <strong className="text-white">{leg.lineName}</strong> ({leg.boardPlatform})
                        </div>
                        <div className="text-sm sm:text-base font-extrabold text-emerald-300 mt-0.5">
                          Now near: {currStop}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400">
                          {leg.interchangeNext ? `To Interchange (${leg.interchangeNext.stationName})` : `To Destination (${leg.alightAt})`}
                        </div>
                        <div className="text-sm font-extrabold text-amber-300">
                          {atEndOfLeg ? 'Arrived!' : `${stopsLeft} stop${stopsLeft > 1 ? 's' : ''} left (~${formatDurationInHours(Math.max(2, Math.round(stopsLeft * 2.2)))})`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!atEndOfLeg ? (
                        <button
                          type="button"
                          onClick={advanceRideNextStop}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                          Passed Station → Advance Next Stop
                        </button>
                      ) : leg.interchangeNext ? (
                        <button
                          type="button"
                          onClick={advanceRideNextStop}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Deboarded • Boarded {leg.interchangeNext.toLine} →
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={stopLiveRideTracking}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Done • Finish Ride &amp; Safe to Close
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Metro Route & Interchange Planner (From -> To) */}
          <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                <Navigation className="w-4 h-4" />
                {activeMetroCity.city} Metro Route &amp; Platform Planner
              </div>
              <span className="text-[11px] text-slate-400">Tap map pins or type stations</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2.5 items-center">
              {/* Source Station Input */}
              <div ref={metroFromRef} className="relative">
                <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 focus-within:border-emerald-400 rounded-xl px-3.5 py-3">
                  <span className="w-3 h-3 rounded-full border-2 border-emerald-400 bg-emerald-400/20 shrink-0" />
                  <input
                    type="text"
                    value={metroFromStation}
                    onChange={(e) => {
                      setMetroFromStation(e.target.value);
                      setMetroFromDropOpen(true);
                      setMetroToDropOpen(false);
                    }}
                    onFocus={() => {
                      setMetroFromDropOpen(true);
                      setMetroToDropOpen(false);
                    }}
                    placeholder="From Metro Station (e.g. Secunderabad East)..."
                    className="w-full bg-transparent text-xs sm:text-sm font-bold text-white placeholder-slate-500 outline-none"
                  />
                  {metroFromStation && (
                    <button
                      type="button"
                      onClick={() => setMetroFromStation('')}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {metroFromDropOpen && filteredMetroFromOptions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 bg-[#151c2c] border border-slate-700 rounded-xl shadow-2xl max-h-52 overflow-y-auto z-40 divide-y divide-white/5">
                    {filteredMetroFromOptions.map((stName) => (
                      <button
                        key={`from-${stName}`}
                        type="button"
                        onClick={() => {
                          setMetroFromStation(stName);
                          setMetroFromDropOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-white/10 text-xs font-semibold text-white cursor-pointer"
                      >
                        {stName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Swap Button */}
              <button
                type="button"
                onClick={() => {
                  const prevFrom = metroFromStation;
                  setMetroFromStation(metroToStation);
                  setMetroToStation(prevFrom);
                }}
                className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 flex items-center justify-center mx-auto cursor-pointer transition hover:rotate-180 duration-300"
                title="Swap Metro Stations"
              >
                <ArrowUpDown className="w-4 h-4" />
              </button>

              {/* Destination Station Input */}
              <div ref={metroToRef} className="relative">
                <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 focus-within:border-rose-400 rounded-xl px-3.5 py-3">
                  <span className="w-3 h-3 rounded-full border-2 border-rose-400 bg-rose-400/20 shrink-0" />
                  <input
                    type="text"
                    value={metroToStation}
                    onChange={(e) => {
                      setMetroToStation(e.target.value);
                      setMetroToDropOpen(true);
                      setMetroFromDropOpen(false);
                    }}
                    onFocus={() => {
                      setMetroToDropOpen(true);
                      setMetroFromDropOpen(false);
                    }}
                    placeholder="To Metro Station (e.g. Dilsukhnagar, Raidurg)..."
                    className="w-full bg-transparent text-xs sm:text-sm font-bold text-white placeholder-slate-500 outline-none"
                  />
                  {metroToStation && (
                    <button
                      type="button"
                      onClick={() => setMetroToStation('')}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {metroToDropOpen && filteredMetroToOptions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 bg-[#151c2c] border border-slate-700 rounded-xl shadow-2xl max-h-52 overflow-y-auto z-40 divide-y divide-white/5">
                    {filteredMetroToOptions.map((stName) => (
                      <button
                        key={`to-${stName}`}
                        type="button"
                        onClick={() => {
                          setMetroToStation(stName);
                          setMetroToDropOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-white/10 text-xs font-semibold text-white cursor-pointer"
                      >
                        {stName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Multiple Route Options (Fewer Exchanges vs Fastest vs Alternate) */}
            {metroRoutes.length > 0 ? (
              <div className="space-y-4 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {metroRoutes.map((opt, idx) => {
                    const isActive = idx === selectedRouteIndex;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedRouteIndex(idx)}
                        className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                          isActive
                            ? 'bg-sky-950/50 border-sky-400 ring-1 ring-sky-400/40 shadow-lg'
                            : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                              opt.badge === 'Fewest Exchanges & Fastest'
                                ? 'bg-gradient-to-r from-emerald-500/25 to-sky-500/25 text-emerald-200 border border-emerald-400/50'
                                : opt.badge === 'Fewest Exchanges'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : opt.badge === 'Fastest Route'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                            }`}
                          >
                            {opt.badge}
                          </span>
                          <span className="text-xs font-extrabold text-white">
                            ~{formatDurationInHours(opt.totalMinutes)}
                          </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-300 font-semibold flex items-center justify-between">
                          <span>
                            {opt.exchanges === 0
                              ? 'Direct (0 exchanges)'
                              : `${opt.exchanges} exchange${opt.exchanges > 1 ? 's' : ''}`}
                          </span>
                          <span>
                            {opt.totalStops} stops • ~₹{opt.estimatedFareInr}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Route Step-by-Step Platform & Interchange Directions */}
                {activeMetroRoute && (
                  <div className="space-y-3 bg-slate-950/80 border border-slate-800 rounded-2xl p-4">
                    <div className="text-xs font-bold text-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Turn-by-Turn Journey ({activeMetroRoute.badge} • ~{formatDurationInHours(activeMetroRoute.totalMinutes)})
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-emerald-400">Est. Fare ₹{activeMetroRoute.estimatedFareInr}</span>
                        {(() => {
                          const boardCoord = activeCityCoordsMap.get(metroFromStation.toLowerCase());
                          const cityRefLat = boardCoord?.lat ?? activeMetroCity.centerLat;
                          const cityRefLng = boardCoord?.lng ?? activeMetroCity.centerLng;
                          const awayKm =
                            metroGps && typeof cityRefLat === 'number' && typeof cityRefLng === 'number'
                              ? Math.round(haversineKm(metroGps.lat, metroGps.lng, cityRefLat, cityRefLng))
                              : null;
                          const isFarAway = awayKm !== null && awayKm > 15;

                          const launchTracker = (simulate: boolean) => {
                            const payload = {
                              cityId: activeMetroCity.id,
                              route: activeMetroRoute,
                              fromStation: metroFromStation,
                              toStation: metroToStation,
                              startedAt: Date.now(),
                              simulate,
                            };
                            try {
                              sessionStorage.setItem(
                                ACTIVE_METRO_RIDE_STORAGE_KEY,
                                JSON.stringify(payload)
                              );
                            } catch {
                              // Ignore storage errors
                            }
                            navigate('/metro/track', { state: payload });
                          };

                          return (
                            <>
                              {isFarAway && (
                                <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-bold">
                                  ~{awayKm} km away
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => launchTracker(isFarAway)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-extrabold text-xs cursor-pointer shadow-md ${
                                  isFarAway
                                    ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-cyan-500/20'
                                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/20'
                                }`}
                              >
                                <Play className="w-3.5 h-3.5" />
                                {isFarAway ? 'Preview & Simulate' : 'Track My Train'}
                              </button>
                              {!isFarAway && (
                                <button
                                  type="button"
                                  onClick={() => launchTracker(true)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 font-bold text-xs cursor-pointer"
                                  title="Test moving Metro train without boarding"
                                >
                                  Simulate
                                </button>
                              )}
                              {isFarAway && (
                                <button
                                  type="button"
                                  onClick={() => launchTracker(false)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
                                >
                                  Open Live View
                                </button>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {activeMetroRoute.legs.map((leg, legIdx) => (
                      <div key={`${leg.lineId}-${legIdx}`} className="space-y-2.5">
                        <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className="inline-flex items-center gap-2 text-xs font-extrabold text-white px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800"
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: leg.colorHex }}
                              />
                              {leg.lineName}
                            </span>
                            <span className="text-[11px] text-slate-300 font-semibold">
                              {leg.stopsCount} stops • ~{formatDurationInHours(leg.legMinutes)}
                            </span>
                          </div>

                          <div className="text-xs text-slate-200">
                            Board at <strong className="text-emerald-300">{leg.boardAt}</strong>
                            {leg.boardPlatform?.startsWith('Towards ')
                              ? <> · <strong className="text-amber-300">{leg.boardPlatform.replace(/\s*—\s*check station board$/i, ' (check station board)')}</strong></>
                              : <> on <strong className="text-amber-300">{leg.boardPlatform}</strong></>}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {leg.stopNames.join(' → ')}
                          </div>
                          <div className="text-xs text-slate-200">
                            Alight at <strong className="text-sky-300">{leg.alightAt}</strong>
                          </div>
                        </div>

                        {leg.interchangeNext && (
                          <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 text-xs space-y-1">
                            <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
                              <GitMerge className="w-3.5 h-3.5" />
                              Interchange at {leg.interchangeNext.stationName} (~{formatDurationInHours(leg.interchangeNext.walkMinutes)} walk)
                            </div>
                            <p className="text-amber-100/90 leading-relaxed">
                              {leg.interchangeNext.instruction}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : metroFromStation && metroToStation && metroFromStation.toLowerCase() !== metroToStation.toLowerCase() ? (
              <div className="text-xs text-slate-400 bg-slate-950 border border-slate-800 rounded-xl p-3">
                Select exact station names from the dropdown or click station circles on the map to compute route options and platform transfers.
              </div>
            ) : null}
          </div>

          {/* Search All Metro Cities & Stations */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={metroSearch}
                onChange={(e) => setMetroSearch(e.target.value)}
                placeholder="Search any Metro city, line, or station across India (e.g. Ameerpet, Rajiv Chowk, Howrah, Majestic)..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none"
              />
            </div>

            {crossCityStationMatches.length > 0 && (
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 divide-y divide-slate-800/80">
                {crossCityStationMatches.map((m, idx) => (
                  <button
                    key={`${m.cityId}-${m.stopName}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedMetroId(m.cityId);
                      setMetroSearch('');
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-900 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: m.colorHex }}
                      />
                      <span className="font-bold text-white truncate">{m.stopName}</span>
                      <span className="text-slate-400 truncate">
                        • {m.cityName} ({m.lineName})
                      </span>
                    </div>
                    {m.railStationCode && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 shrink-0">
                        IR: {m.railStationCode}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* City Summary & Corridor Sequence Explorer */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  {activeMetroCity.state} • Offline Guide (0 API Calls)
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                  {activeMetroCity.city} Metro Corridors
                </h3>
                <p className="text-xs text-slate-400">{activeMetroCity.operator}</p>
              </div>
              {activeMetroCity.railHubCode && (
                <button
                  type="button"
                  onClick={() => navigate(`/stations?code=${activeMetroCity.railHubCode}`)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Main Rail Hub: {activeMetroCity.railHubCode}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-slate-400 flex items-center gap-1 text-[11px]">
                  <IndianRupee className="w-3.5 h-3.5 text-amber-400" /> Typical Fare Range
                </div>
                <div className="font-bold text-white mt-1">{activeMetroCity.fareRange}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-slate-400 flex items-center gap-1 text-[11px]">
                  <Ticket className="w-3.5 h-3.5 text-sky-400" /> Official Ticketing / NCMC
                </div>
                <div className="font-bold text-white mt-1 truncate">{activeMetroCity.ticketApps}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-slate-400 flex items-center gap-1 text-[11px]">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" /> Corridors
                </div>
                <div className="font-bold text-white mt-1">{activeMetroCity.lines.length} active lines</div>
              </div>
            </div>

            {activeMetroCity.lines.length > 1 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedLineId('ALL')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                    selectedLineId === 'ALL'
                      ? 'bg-slate-100 text-slate-950 border-white'
                      : 'bg-slate-950 text-slate-300 border-slate-800'
                  }`}
                >
                  All Lines
                </button>
                {activeMetroCity.lines.map((line) => (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => setSelectedLineId(line.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                      selectedLineId === line.id
                        ? 'bg-slate-800 text-white border-slate-500'
                        : 'bg-slate-950 text-slate-300 border-slate-800'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: line.colorHex }}
                    />
                    {line.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            {visibleMetroLines.map((line) => {
              const isExpanded =
                Boolean(expandedLineIds[line.id]) || metroSearch.trim().length >= 2;
              const startStopName = line.stops[0]?.name ?? '';
              const endStopName = line.stops[line.stops.length - 1]?.name ?? '';

              return (
                <div
                  key={line.id}
                  className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden transition-colors hover:border-slate-700"
                >
                  {/* Compact Summary Header with Smooth Drop-Down Arrow */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedLineIds((prev) => ({
                        ...prev,
                        [line.id]: !prev[line.id],
                      }))
                    }
                    className="w-full p-3.5 sm:p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className="w-2.5 h-9 rounded-full shrink-0"
                        style={{ backgroundColor: line.colorHex }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm sm:text-base font-extrabold text-white truncate">
                            {line.name}
                          </h4>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
                            {line.stops.length} stations
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {startStopName} ↔ {endStopName} · Every {line.frequency}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 w-8 h-8 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-300">
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-300 ${
                          isExpanded ? 'rotate-180 text-emerald-400' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {/* Smooth Accordion Body with Full Line Info & All Stations */}
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="px-3.5 sm:px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-300 font-medium">{line.corridor}</span>
                          <div className="flex flex-wrap gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
                              {line.lengthKm}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-amber-300 font-semibold">
                              {line.firstTrain} – {line.lastTrain}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {line.stops.map((stop, idx) => (
                            <div
                              key={`${line.id}-${stop.name}-${idx}`}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs ${
                                stop.isInterchange
                                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200 font-bold'
                                  : 'bg-slate-950 border-slate-800 text-slate-200'
                              }`}
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: line.colorHex }}
                              />
                              <button
                                type="button"
                                onClick={() => handleMapStationClick(stop.name)}
                                className="hover:underline cursor-pointer"
                                title="Click to select as Metro From/To station"
                              >
                                {stop.name}
                              </button>
                              {stop.isInterchange && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300">
                                  <GitMerge className="w-2.5 h-2.5" />
                                  {stop.interchangeLines?.join(' / ')}
                                </span>
                              )}
                              {stop.railStationCode && (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/stations?code=${stop.railStationCode}`)}
                                  title={`Open ${stop.railStationCode} Railway Station Board`}
                                  className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 border border-sky-500/30 cursor-pointer"
                                >
                                  IR:{stop.railStationCode}
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

export default LocalAndMetroPage;
