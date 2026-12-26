import { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Search, Train, Building2, Clock, AlertTriangle, ArrowRight, Heart, CalendarDays, ArrowLeft, Utensils, Sparkles, MapPin, BookOpen, RotateCw, Check, Navigation, ExternalLink, ChevronRight } from 'lucide-react';
import api from '../services/api';
import { stationService } from '../services/stationService';
import { searchHistoryService } from '../services/searchHistoryService';
import RecentSearchesBar from '../components/RecentSearchesBar';
import RecentSearchesDropdown from '../components/RecentSearchesDropdown';
import { getStationDisplayName } from '../utils/stationUtils';
import { getStationGastronomy, STATION_GASTRONOMY } from '../data/stationGastronomy';
import { STATION_AMENITIES, type StationAmenity, getStationAmenitiesForStation, getStationCategoryDetails } from '../data/stationAmenities';
import { getDepartedWindowInfo, formatDelayInHours, formatDurationInHours, formatClock12hWithDelay, getDelayTextColorClass, getDelayBadgeClasses, computeClockDiffMins, formatCleanDisruptionMessage } from '../utils/liveStatusUtils';
import { useModalBackGesture } from '../utils/modalBackGesture';
import { X, Mail, Send, MessageSquare } from 'lucide-react';
import whatsappShareService from '../utils/whatsappShareService';
import { getStationCategory, getStationCoords } from '../utils/stationClusters';
import { searchStationsFast, mergeAndRankStationResults } from '../utils/stationSearchHelper';
import { openGoogleMapsDirections, primeUserGpsLocation } from '../utils/googleMapsLinks';
import RakeTypeBadge from '../components/RakeTypeBadge';
import DisruptionBadge from '../components/DisruptionBadge';

interface CachedTimetable {
  station: any;
  trains: any[];
  timestamp: number;
}

interface CachedLiveBoard {
  data: any;
  timestamp: number;
}

const LIVE_BOARD_TTL_MS = 5 * 60 * 1000; // 5 minutes
const TIMETABLE_TTL_MS = 30 * 60 * 1000;  // 30 minutes
const WEATHER_TTL_MS = 15 * 60 * 1000;    // 15 minutes
const FAVORITES_TTL_MS = 5 * 60 * 1000;   // 5 minutes

const stationTimetableCache = new Map<string, CachedTimetable>();
const stationLiveBoardCache = new Map<string, CachedLiveBoard>();
const stationWeatherCache = new Map<string, { data: any; timestamp: number }>();
const stationScrollCache = new Map<string, number>();
let cachedFavoritesEntry: { token: string; map: Map<string, number>; timestamp: number } | null = null;
const inFlightTimetable = new Map<string, Promise<any>>();
const inFlightLiveBoard = new Map<string, Promise<any>>();

function readSessionCache<T>(map: Map<string, T>, storagePrefix: string, key: string): T | undefined {
  const mem = map.get(key);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(`${storagePrefix}${key}`);
    if (raw) {
      const parsed = JSON.parse(raw) as T;
      map.set(key, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return undefined;
}

function writeSessionCache<T>(map: Map<string, T>, storagePrefix: string, key: string, value: T): void {
  map.set(key, value);
  try {
    sessionStorage.setItem(`${storagePrefix}${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

type BoardMode = 'SCHEDULED' | 'LIVE' | 'FOOD' | 'FACILITIES';

function parseBoardModeParam(raw: string | null): BoardMode {
  const upper = (raw || '').trim().toUpperCase();
  if (upper === 'LIVE' || upper === 'FOOD' || upper === 'FACILITIES' || upper === 'SCHEDULED') {
    return upper;
  }
  return 'SCHEDULED';
}

function parseLiveHoursParam(raw: string | null): number {
  const n = Number(raw);
  return [2, 4, 6, 8].includes(n) ? n : 4;
}

export default function StationExplorer() {
  const [searchParams, setSearchParams] = useSearchParams();
  const stationCodeParam = searchParams.get('code') || '';
  const modeParam = searchParams.get('mode');
  const hoursParam = searchParams.get('hours');

  const [stationQuery, setStationQuery] = useState('');
  const [stationsList, setStationsList] = useState<any[]>([]);
  const [selectedStation, setSelectedStation] = useState<any>(null);
  const [showStationDrop, setShowStationDrop] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const [boardMode, setBoardMode] = useState<BoardMode>(() => parseBoardModeParam(modeParam));
  const [selectedAmenityModal, setSelectedAmenityModal] = useState<StationAmenity | null>(null);

  const resolvedStationCategory = getStationCategory(
    selectedStation?.stationCode,
    selectedStation?.newCategory || selectedStation?.category
  );
  const stationAmenitiesList = getStationAmenitiesForStation(selectedStation?.stationCode, resolvedStationCategory);
  const stationCatDetails = getStationCategoryDetails(selectedStation?.stationCode || resolvedStationCategory);

  useEffect(() => {
    if (selectedStation?.stationCode) {
      primeUserGpsLocation();
    }
  }, [selectedStation?.stationCode]);
  const [amenityFilter, setAmenityFilter] = useState<string>('ALL');
  const [weather, setWeather] = useState<{ temperature: number; windspeed: number; weathercode: number } | null>(null);
  const [selectedGastronomyCode, setSelectedGastronomyCode] = useState<string | null>(null);
  const [liveHours, setLiveHours] = useState<number>(() => parseLiveHoursParam(hoursParam));
  const [showDepartedOnLive, setShowDepartedOnLive] = useState(true);
  const latestRequestedHoursRef = useRef<number>(parseLiveHoursParam(hoursParam));
  const liveRequestSeqRef = useRef<number>(0);
  const [liveData, setLiveData] = useState<any>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [lastUpdatedLive, setLastUpdatedLive] = useState<Date | null>(null);
  const [refreshCooldown, setRefreshCooldown] = useState<number>(0);
  const [isBackgroundRefreshing, setIsBackgroundRefreshing] = useState(false);
  const [individualLoading, setIndividualLoading] = useState<Record<string, boolean>>({});

  // Email Station Live Board State
  const [showEmailModal, setShowEmailModal] = useState(false);

  useModalBackGesture(Boolean(selectedAmenityModal), () => setSelectedAmenityModal(null));
  useModalBackGesture(showEmailModal, () => {
    setShowEmailModal(false);
    setEmailStatus(null);
  });

  // Keep boardMode & liveHours synced with URL query params across browser/Android Back transitions
  useEffect(() => {
    const parsedMode = parseBoardModeParam(modeParam);
    const parsedHours = parseLiveHoursParam(hoursParam);
    setBoardMode((prev) => (prev !== parsedMode ? parsedMode : prev));
    setLiveHours((prev) => (prev !== parsedHours ? parsedHours : prev));
    latestRequestedHoursRef.current = parsedHours;
  }, [modeParam, hoursParam]);

  const switchBoardMode = (nextMode: BoardMode) => {
    setBoardMode(nextMode);
    if (stationCodeParam) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('code', stationCodeParam.trim().toUpperCase());
      nextParams.set('mode', nextMode);
      if (nextMode === 'LIVE') {
        nextParams.set('hours', String(liveHours));
      } else {
        nextParams.delete('hours');
      }
      setSearchParams(nextParams, { replace: true });
    }
  };

  const switchLiveHours = (hours: number) => {
    if (liveHours === hours) return;
    setLiveData(null);
    setLiveLoading(true);
    setLiveHours(hours);
    latestRequestedHoursRef.current = hours;
    if (stationCodeParam) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('code', stationCodeParam.trim().toUpperCase());
      nextParams.set('mode', 'LIVE');
      nextParams.set('hours', String(hours));
      setSearchParams(nextParams, { replace: true });
    }
  };
  const [emailAddress, setEmailAddress] = useState<string>(localStorage.getItem('email') || '');
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [whatsappPhone, setWhatsappPhone] = useState<string>('');

  const handleSendBoardEmail = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedStation?.stationCode) return;
    if (!emailAddress.trim() || !emailAddress.includes('@')) {
      setEmailStatus({ type: 'error', message: 'Please enter a valid recipient email address.' });
      return;
    }

    try {
      setEmailSending(true);
      setEmailStatus(null);
      const res: any = await api.post(`/api/stations/${selectedStation.stationCode}/live/email`, {
        email: emailAddress.trim(),
        hours: liveHours
      });
      setEmailStatus({
        type: 'success',
        message: res.message || `Live board snapshot for ${selectedStation.stationName} (${selectedStation.stationCode}) sent to ${emailAddress}!`
      });
    } catch (err: any) {
      setEmailStatus({
        type: 'error',
        message: err.response?.data?.message || err.message || 'Failed to dispatch station board email.'
      });
    } finally {
      setEmailSending(false);
    }
  };

  const [trains, setTrains] = useState<any[]>([]);
  // Fetch Live Station Weather via Open-Meteo (with 15m cache to avoid extra calls on Back)
  useEffect(() => {
    if (!selectedStation?.latitude || !selectedStation?.longitude) {
      setWeather(null);
      return;
    }
    const codeKey = (selectedStation.stationCode || '').trim().toUpperCase();
    const cachedW = codeKey ? stationWeatherCache.get(codeKey) : undefined;
    if (cachedW && Date.now() - cachedW.timestamp < WEATHER_TTL_MS) {
      setWeather(cachedW.data);
      return;
    }

    let isMounted = true;
    const fetchWeather = async () => {
      try {
        const lat = selectedStation.latitude;
        const lon = selectedStation.longitude;
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`);
        if (res.ok && isMounted) {
          const data = await res.json();
          if (data?.current_weather) {
            setWeather(data.current_weather);
            if (codeKey) {
              stationWeatherCache.set(codeKey, { data: data.current_weather, timestamp: Date.now() });
            }
          }
        }
      } catch (err) {
        console.warn('Station weather fetch error', err);
      }
    };
    fetchWeather();
    return () => { isMounted = false; };
  }, [selectedStation]);

  const getWeatherDisplay = (code?: number) => {
    if (code === undefined || code === null) return { condition: 'Pleasant Weather', emoji: '🌤️' };
    if (code === 0) return { condition: 'Clear Sky', emoji: '☀️' };
    if (code >= 1 && code <= 3) return { condition: 'Partly Cloudy', emoji: '⛅' };
    if (code === 45 || code === 48) return { condition: 'Foggy (Speed Capped)', emoji: '🌫️' };
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { condition: 'Rain Showers', emoji: '🌧️' };
    if (code >= 71 && code <= 77) return { condition: 'Snowfall', emoji: '❄️' };
    if (code >= 95) return { condition: 'Thunderstorm', emoji: '⛈️' };
    return { condition: 'Moderate', emoji: '🌤️' };
  };

  const [filterType, setFilterType] = useState('ALL'); // ALL, STOPPING, NON_STOP
  const [dayFilter, setDayFilter] = useState('ALL_DAYS');
  const [loading, setLoading] = useState(Boolean(stationCodeParam));
  const [error, setError] = useState('');

  const navigate = useNavigate();
  const dayOptions = [
    { value: 'ALL_DAYS', label: 'All Days' },
    { value: 'YESTERDAY', label: 'Yesterday' },
    { value: 'TODAY', label: 'Today' },
    { value: 'TOMORROW', label: 'Tomorrow' },
    { value: 'MON', label: 'Mon' },
    { value: 'TUE', label: 'Tue' },
    { value: 'WED', label: 'Wed' },
    { value: 'THU', label: 'Thu' },
    { value: 'FRI', label: 'Fri' },
    { value: 'SAT', label: 'Sat' },
    { value: 'SUN', label: 'Sun' },
  ];

  const weekdayCodes = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  const getRelativeDayCode = (offset: number) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const [y, m, d] = today.split('-').map(Number);
    const shifted = new Date(Date.UTC(y, m - 1, d + offset));
    return weekdayCodes[shifted.getUTCDay()];
  };

  const selectedDayCode = () => {
    if (dayFilter === 'ALL_DAYS') return null;
    if (dayFilter === 'YESTERDAY') return getRelativeDayCode(-1);
    if (dayFilter === 'TODAY') return getRelativeDayCode(0);
    if (dayFilter === 'TOMORROW') return getRelativeDayCode(1);
    return dayFilter.toLowerCase();
  };

  const getShiftedDay = (day: string, offset: number): string => {
    const index = weekdayCodes.indexOf(day.toLowerCase());
    if (index === -1) return day;
    const newIndex = (index + offset) % 7;
    return weekdayCodes[newIndex < 0 ? newIndex + 7 : newIndex];
  };

  const parseRunningDays = (runningDays: string | undefined) => {
    if (!runningDays) return [];
    return runningDays
      .split(',')
      .map((day) => day.trim().slice(0, 3).toLowerCase())
      .filter(Boolean);
  };

  const formatDelay = (minutes: number | null | undefined) => {
    if (minutes === null || minutes === undefined) return 'Scheduled';
    if (minutes < 0) return `Before Time (${formatDelayInHours(Math.abs(minutes))} early)`;
    if (minutes === 0) return 'On Time';
    return `Delayed by ${formatDelayInHours(minutes)}`;
  };

  const istDateIso = (offsetDays = 0): string => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    if (offsetDays === 0) return today;
    const [y, m, d] = today.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
  };

  const shiftIsoDate = (iso: string, offsetDays: number): string => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
  };

  const formatShortDayMonth = (iso: string): string => {
    try {
      return new Date(`${iso}T00:00:00+05:30`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        timeZone: 'Asia/Kolkata',
      });
    } catch {
      return iso;
    }
  };

  const weekdayOfIso = (iso: string): string => {
    const [y, m, d] = iso.split('-').map(Number);
    return weekdayCodes[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  };

  const getTimetableDisruptionMeta = (t: any) => {
    if (!t?.disruptionStatus) {
      return { show: false, badgeDate: null as string | null, note: null as string | null };
    }
    const rawStart = String(t.disruptionStartDate || '').trim().slice(0, 10);
    const originDateIso = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : null;
    if (!originDateIso) {
      const legacyShow = dayFilter === 'ALL_DAYS' || dayFilter === 'TODAY' || selectedDayCode() === getRelativeDayCode(0);
      return { show: legacyShow, badgeDate: null, note: null };
    }
    const refDay = t.scheduledArrival
      ? (t.arrivalDay || t.departureDay || 1)
      : (t.departureDay || t.arrivalDay || 1);
    const dayOffset = refDay > 1 ? refDay - 1 : 0;
    const stationDateIso = shiftIsoDate(originDateIso, dayOffset);
    const todayIso = istDateIso(0);

    let show = false;
    if (dayFilter === 'ALL_DAYS') {
      show = true;
    } else if (dayFilter === 'YESTERDAY') {
      show = stationDateIso === shiftIsoDate(todayIso, -1);
    } else if (dayFilter === 'TODAY') {
      show = stationDateIso === todayIso;
    } else if (dayFilter === 'TOMORROW') {
      show = stationDateIso === shiftIsoDate(todayIso, 1);
    } else {
      const minIso = shiftIsoDate(todayIso, -1);
      const maxIso = shiftIsoDate(todayIso, 6);
      show = stationDateIso >= minIso && stationDateIso <= maxIso && weekdayOfIso(stationDateIso) === dayFilter.toLowerCase();
    }

    const originShort = formatShortDayMonth(originDateIso);
    const stationShort = formatShortDayMonth(stationDateIso);
    const rawClock = t.scheduledArrival || t.scheduledDeparture;
    const time12 = rawClock ? formatClock12hWithDelay(rawClock, 0) : '';
    const stCode = selectedStation?.stationCode || stationCodeParam?.trim().toUpperCase() || 'station';
    const note = dayOffset > 0
      ? `Starts ${originShort} • ${t.isHalt ? 'arrives' : 'passes'} ${stCode} ${stationShort}${time12 ? ` (${time12})` : ''}`
      : `Effective ${originShort}`;
    return { show, badgeDate: stationShort, note };
  };

  const dayCode = selectedDayCode();
  const filteredTrains = dayCode
    ? trains.filter((train) => {
      const refDay = train.scheduledArrival
        ? (train.arrivalDay || train.departureDay || 1)
        : (train.departureDay || train.arrivalDay || 1);
      const offset = refDay > 1 ? refDay - 1 : 0;
      const originDays = parseRunningDays(train.runningDays);
      const arrivalDays = originDays.map((d) => getShiftedDay(d, offset));
      return arrivalDays.includes(dayCode);
    })
    : trains;

  const [isFavorite, setIsFavorite] = useState(false);
  const [favoriteId, setFavoriteId] = useState<number | null>(null);

  // Check if station is favorited on load (with 5m cache to avoid extra API calls on Back)
  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (!token || !stationCodeParam) {
      setIsFavorite(false);
      setFavoriteId(null);
      return;
    }

    const cleanCode = stationCodeParam.trim().toLowerCase();
    if (
      cachedFavoritesEntry &&
      cachedFavoritesEntry.token === token &&
      Date.now() - cachedFavoritesEntry.timestamp < FAVORITES_TTL_MS
    ) {
      const favId = cachedFavoritesEntry.map.get(cleanCode);
      setIsFavorite(favId !== undefined);
      setFavoriteId(favId ?? null);
      return;
    }

    const checkFavorite = async () => {
      try {
        const response: any = await api.get('/api/v1/favorites');
        if (response.success && response.data) {
          const favMap = new Map<string, number>();
          for (const f of response.data) {
            if (f.favoriteType === 'STATION' && f.itemCode) {
              favMap.set(String(f.itemCode).trim().toLowerCase(), f.id);
            }
          }
          cachedFavoritesEntry = { token, map: favMap, timestamp: Date.now() };
          const favId = favMap.get(cleanCode);
          setIsFavorite(favId !== undefined);
          setFavoriteId(favId ?? null);
        }
      } catch (err) {
        console.error('Error checking favorite status', err);
      }
    };

    checkFavorite();
  }, [stationCodeParam]);

  // Restore scroll position when returning to a cached station board
  useEffect(() => {
    if (!stationCodeParam) return;
    const scrollKey = `${stationCodeParam.trim().toUpperCase()}_${boardMode}`;
    const savedY = stationScrollCache.get(scrollKey);
    if (savedY !== undefined && savedY > 0) {
      stationScrollCache.delete(scrollKey);
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      });
    }
  }, [stationCodeParam, boardMode, liveData, trains.length]);

  const handleToggleFavorite = async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      navigate('/login');
      return;
    }

    try {
      if (isFavorite && favoriteId) {
        const response: any = await api.delete(`/api/v1/favorites/${favoriteId}`);
        if (response.success) {
          setIsFavorite(false);
          setFavoriteId(null);
          cachedFavoritesEntry?.map.delete(selectedStation.stationCode.trim().toLowerCase());
        }
      } else {
        const response: any = await api.post('/api/v1/favorites/station', {
          itemCode: selectedStation.stationCode,
          itemName: selectedStation.stationName,
        });
        if (response.success && response.data) {
          setIsFavorite(true);
          setFavoriteId(response.data.id);
          cachedFavoritesEntry?.map.set(selectedStation.stationCode.trim().toLowerCase(), response.data.id);
        }
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update bookmark');
    }
  };

  // Debounced Station Search with stale-request guard & exact-match ranking
  useEffect(() => {
    let cancelled = false;
    const trimmed = stationQuery.trim();
    if (trimmed.length < 2) {
      setStationsList([]);
      return;
    }

    setStationsList(searchStationsFast(trimmed, 25));

    const delayDebounce = setTimeout(async () => {
      try {
        const response: any = await api.get(`/api/v1/stations?query=${encodeURIComponent(trimmed)}`);
        if (cancelled) return;
        if (response.success && response.data) {
          setStationsList(mergeAndRankStationResults(response.data, trimmed, 25));
        }
      } catch (err) {
        if (!cancelled) console.error('Error fetching stations', err);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(delayDebounce);
    };
  }, [stationQuery]);

  // Load Station Details and Trains (Cache-First + In-Flight Deduplication)
  useEffect(() => {
    if (!stationCodeParam) return;
    const cleanCode = stationCodeParam.trim().toUpperCase();
    const cacheKey = `${cleanCode}_${filterType}`;
    const cached = readSessionCache(stationTimetableCache, 'rt_st_tt_', cacheKey);
    const isFresh = cached && (Date.now() - cached.timestamp < TIMETABLE_TTL_MS);

    if (isFresh) {
      setSelectedStation(cached.station);
      setTrains(cached.trains);
      setLoading(false);
      setError('');
      return;
    }

    if (cached) {
      setSelectedStation(cached.station);
      setTrains(cached.trains);
      setLoading(false);
    }

    const fetchStationData = async () => {
      const hasCached = !!cached;
      if (!hasCached) {
        setLoading(true);
      }
      setError('');

      try {
        // 1. Fetch station metadata immediately so station header and tabs render right away
        const stationPromise = api.get(`/api/v1/stations/${cleanCode}`).then((res: any) => {
          if (res && res.success && res.data) {
            setSelectedStation(res.data);
            searchHistoryService.addSearch({
              type: 'STATION',
              code: res.data.stationCode,
              title: res.data.stationName,
              subtitle: [res.data.district, res.data.state].filter(Boolean).filter((x: string) => x !== '-').join(', '),
            });
            return res.data;
          }
          return null;
        }).catch((err: any) => {
          console.warn('Failed to load station details', err);
          return null;
        });

        // 2. Fetch timetable trains concurrently with deduplication
        let reqPromise = inFlightTimetable.get(cacheKey);
        if (!reqPromise) {
          reqPromise = stationService.getStationTrains(cleanCode, filterType, false);
          inFlightTimetable.set(cacheKey, reqPromise);
        }

        const [stData, boardResponse]: any = await Promise.all([stationPromise, reqPromise]);
        const finalSt = stData || selectedStation;

        if (boardResponse && boardResponse.success && boardResponse.data) {
          setTrains(boardResponse.data);
          writeSessionCache(stationTimetableCache, 'rt_st_tt_', cacheKey, {
            station: finalSt,
            trains: boardResponse.data,
            timestamp: Date.now()
          });
        }
      } catch (err: any) {
        if (!hasCached) {
          setError(err.message || 'Failed to load station information');
        }
      } finally {
        inFlightTimetable.delete(cacheKey);
        setLoading(false);
      }
    };

    fetchStationData();
  }, [stationCodeParam, filterType]);

  // Click outside to close station dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowStationDrop(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchLiveBoard = async (targetHours: number, showSpinner = false, forceRefresh = false) => {
    if (!stationCodeParam) return;
    const cleanCode = stationCodeParam.trim().toUpperCase();
    const currentSeq = ++liveRequestSeqRef.current;
    const cacheKey = `${cleanCode}_${targetHours}`;
    const cached = readSessionCache(stationLiveBoardCache, 'rt_st_lb_', cacheKey);
    const now = Date.now();

    if (cached && (now - cached.timestamp < LIVE_BOARD_TTL_MS) && !forceRefresh) {
      if (targetHours === latestRequestedHoursRef.current && cleanCode === (stationCodeParam || '').trim().toUpperCase()) {
        setLiveData(cached.data);
        setLastUpdatedLive(new Date(cached.timestamp));
        setLiveLoading(false);
        setLiveError('');
      }
      return;
    }

    if (cached && !forceRefresh) {
      if (targetHours === latestRequestedHoursRef.current && cleanCode === (stationCodeParam || '').trim().toUpperCase()) {
        setLiveData(cached.data);
        setLastUpdatedLive(new Date(cached.timestamp));
      }
      showSpinner = false;
    }

    if (targetHours === latestRequestedHoursRef.current) {
      if (showSpinner) {
        setLiveLoading(true);
        setLiveError('');
      } else {
        setIsBackgroundRefreshing(true);
      }
    }

    try {
      let reqPromise = inFlightLiveBoard.get(cacheKey);
      if (!reqPromise || forceRefresh) {
        reqPromise = stationService.getLiveStationBoard(cleanCode, targetHours, forceRefresh);
        inFlightLiveBoard.set(cacheKey, reqPromise);
      }

      const response: any = await reqPromise;
      if (response && response.success && response.data) {
        const updateTime = new Date();
        writeSessionCache(stationLiveBoardCache, 'rt_st_lb_', cacheKey, {
          data: response.data,
          timestamp: updateTime.getTime()
        });

        // Strict request sequence and parameters isolation: reject obsolete responses
        if (currentSeq === liveRequestSeqRef.current && 
            targetHours === latestRequestedHoursRef.current &&
            cleanCode === (stationCodeParam || '').trim().toUpperCase()) {
          setLiveData(response.data);
          setLastUpdatedLive(updateTime);
          setLiveError('');
        }
      }
    } catch (err: any) {
      if (!cached && currentSeq === liveRequestSeqRef.current && targetHours === latestRequestedHoursRef.current) {
        setLiveError(err.message || 'Unable to load the live station board. Please try again.');
      }
    } finally {
      inFlightLiveBoard.delete(cacheKey);
      if (currentSeq === liveRequestSeqRef.current && targetHours === latestRequestedHoursRef.current) {
        if (showSpinner) {
          setLiveLoading(false);
        }
        setIsBackgroundRefreshing(false);
      }
    }
  };

  // 30-second cooldown timer for manual refresh
  useEffect(() => {
    if (refreshCooldown <= 0) return;
    const timer = setInterval(() => {
      setRefreshCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [refreshCooldown]);

  const handleManualRefresh = () => {
    if (liveLoading || isBackgroundRefreshing) return;
    fetchLiveBoard(liveHours, false, true);
  };

  const handleCheckSingleTrainLive = async (trainNumber: string) => {
    setIndividualLoading((prev) => ({ ...prev, [trainNumber]: true }));
    try {
      const targetTrain = liveData?.trains?.find((t: any) => t.trainNumber === trainNumber);
      const journeyParam = targetTrain?.journeyDate ? `?journeyDate=${encodeURIComponent(targetTrain.journeyDate)}` : '';
      const res: any = await api.get(`/api/v1/trains/${trainNumber}/live${journeyParam}`);
      if (res.success && res.data) {
        const live = res.data;
        const cleanStationCode = (stationCodeParam || '').trim().toUpperCase();
        const routeList = live.stations || live.route || [];
        const routeItem = routeList.find((r: any) => 
          (r.stationCode || r.station_code || '').trim().toUpperCase() === cleanStationCode
        );

        if (routeItem && liveData && liveData.trains) {
          const updatedTrains = liveData.trains.map((t: any) => {
            if (t.trainNumber !== trainNumber) return t;
            let status = t.liveStatus || 'SCHEDULED';
            const sStatus = (routeItem.status || '').toLowerCase();
            const actDep = routeItem.actualDeparture || routeItem.actual_departure;
            const actArr = routeItem.actualArrival || routeItem.actual_arrival;

            if (actDep || sStatus.includes('depart')) {
              status = 'DEPARTED';
            } else if (actArr || sStatus.includes('at-station') || sStatus.includes('at_station') || sStatus.includes('arriv')) {
              status = 'AT_STATION';
            } else if (sStatus.includes('upcoming') || sStatus.includes('approach') || live.currentStationCode === cleanStationCode || live.nextStationCode === cleanStationCode) {
              status = 'UPCOMING';
            }
            return {
              ...t,
              liveStatus: status,
              actualArrival: actArr || t.actualArrival,
              actualDeparture: actDep || t.actualDeparture,
              expectedArrival: routeItem.expectedArrival || routeItem.expected_arrival || t.expectedArrival,
              expectedDeparture: routeItem.expectedDeparture || routeItem.expected_departure || t.expectedDeparture,
              delayMinutes: routeItem.delayMinutes ?? routeItem.delay_minutes ?? live.delayMinutes ?? t.delayMinutes,
              platform: routeItem.platform || t.platform
            };
          });
          setLiveData({ ...liveData, trains: updatedTrains });
        }
      }
    } catch (e) {
      console.warn('Failed to fetch individual train live status', e);
    } finally {
      setIndividualLoading((prev) => ({ ...prev, [trainNumber]: false }));
    }
  };

  useEffect(() => {
    if (boardMode !== 'LIVE' || !stationCodeParam) return;
    latestRequestedHoursRef.current = liveHours;
    const cleanCode = stationCodeParam.trim().toUpperCase();
    const cacheKey = `${cleanCode}_${liveHours}`;
    const cached = stationLiveBoardCache.get(cacheKey);
    const isFresh = cached && (Date.now() - cached.timestamp < LIVE_BOARD_TTL_MS);

    if (isFresh) {
      setLiveData(cached.data);
      setLastUpdatedLive(new Date(cached.timestamp));
      setLiveLoading(false);
      setLiveError('');
    } else {
      if (liveData && liveData.window && liveData.window.hours !== liveHours) {
        setLiveData(null); // Clear mismatched window data immediately to avoid stale display
      }
      fetchLiveBoard(liveHours, true, false);
    }
  }, [stationCodeParam, boardMode, liveHours]);

  const handleStationSelect = (code: string, itemData?: any) => {
    const cleanCode = code.toUpperCase();
    const match = itemData || stationsList.find((s) => s.stationCode.toUpperCase() === cleanCode) || selectedStation;

    searchHistoryService.addSearch({
      type: 'STATION',
      code: cleanCode,
      title: match?.stationName ? match.stationName : `Station ${cleanCode}`,
      subtitle: match ? [match.district, match.state].filter(Boolean).filter((x: string) => x !== '-').join(', ') : undefined,
    });

    const nextParams: Record<string, string> = { code: cleanCode, mode: boardMode };
    if (boardMode === 'LIVE') nextParams.hours = String(liveHours);
    setSearchParams(nextParams);
    setStationQuery('');
    setStationsList([]);
    setShowStationDrop(false);
  };

  const formatEndpointLabel = (endpoint: { name?: string; code?: string } | null | undefined) => {
    const rawName = (endpoint?.name || '').trim();
    const rawCode = (endpoint?.code || '').trim();
    if (!rawName) return rawCode;
    if (!rawCode) return rawName;
    if (rawName.toLowerCase() === rawCode.toLowerCase()) return rawName;
    if (rawName.toLowerCase().endsWith(`(${rawCode.toLowerCase()})`)) return rawName;
    if (rawCode.includes('(') && rawName.includes('(')) return rawName;
    if (rawCode.includes('(')) return rawCode;
    return `${rawName} (${rawCode})`;
  };

  const renderLiveStatusBadge = (trainOrStatus: any) => {
    let s = typeof trainOrStatus === 'string' ? trainOrStatus : (trainOrStatus?.liveStatus || 'SCHEDULED');
    const actDep = typeof trainOrStatus === 'object' && trainOrStatus !== null ? trainOrStatus.actualDeparture : null;
    const actArr = typeof trainOrStatus === 'object' && trainOrStatus !== null ? trainOrStatus.actualArrival : null;
    const isPassThrough = typeof trainOrStatus === 'object' && trainOrStatus !== null && trainOrStatus.passType === 'PASS_THROUGH';
    const disStatus = typeof trainOrStatus === 'object' && trainOrStatus !== null ? trainOrStatus.disruptionStatus : null;

    if (disStatus && String(disStatus).toUpperCase().includes('CANCEL') && !String(disStatus).toUpperCase().includes('PARTIAL')) {
      return <DisruptionBadge status={disStatus} size="sm" />;
    }

    let norm = (s || '').toUpperCase().replace('_', ' ');
    const isDepartedStatus = norm === 'DEPARTED';

    // Check confirmed actual departure for 20-minute recently departed / passed window
    if (isDepartedStatus && actDep && typeof actDep === 'string' && actDep.trim() !== '') {
      const depWindow = getDepartedWindowInfo(actDep, 20);
      if (isPassThrough) {
        return (
          <span className="inline-flex items-center text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/50 uppercase tracking-wide shadow-sm">
            <Check className="h-3 w-3 mr-1 text-indigo-300" />
            PASSED{depWindow.isWithinWindow && depWindow.formattedElapsed ? ` • ${depWindow.formattedElapsed}` : ''}
          </span>
        );
      }
      if (depWindow.isWithinWindow) {
        return (
          <span className="inline-flex items-center text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-red-950/75 text-red-300 border border-red-500/50 uppercase tracking-wide">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500 mr-1.5 animate-pulse"></span>
            DEPARTED{depWindow.formattedElapsed ? ` • ${depWindow.formattedElapsed}` : ''}
          </span>
        );
      }
      return (
        <span className="inline-flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-900/80 text-slate-400 border border-slate-700/60 uppercase tracking-wide">
          <Check className="h-3 w-3 mr-1 text-slate-400" />
          DEPARTED
        </span>
      );
    }

    if (actArr && typeof actArr === 'string' && actArr.trim() !== '' && !isDepartedStatus) {
      s = 'ARRIVED';
      norm = 'ARRIVED';
    }

    if (norm === 'ARRIVED' || norm === 'AT STATION') {
      const arrWindow = actArr ? getDepartedWindowInfo(actArr, 180) : null;
      const haltElapsed = arrWindow && arrWindow.elapsedMinutes !== null && arrWindow.elapsedMinutes >= 0
        ? formatDurationInHours(arrWindow.elapsedMinutes)
        : null;
      if (isPassThrough) {
        return (
          <span className="inline-flex items-center text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-500/50 uppercase tracking-wide shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 mr-1.5 animate-pulse"></span>
            HALTED (NON-STOP){haltElapsed ? ` • ${haltElapsed}` : ''}
          </span>
        );
      }
      return (
        <span className="inline-flex items-center text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 uppercase tracking-wide shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 mr-1.5 animate-pulse"></span>
          AT STATION{haltElapsed ? ` • ${haltElapsed}` : ''}
        </span>
      );
    }
    if (norm === 'DEPARTED') {
      if (isPassThrough) {
        return (
          <span className="inline-flex items-center text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/50 uppercase tracking-wide shadow-sm">
            <Check className="h-3 w-3 mr-1 text-indigo-300" />
            PASSED
          </span>
        );
      }
      return (
        <span className="inline-flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-900/80 text-slate-400 border border-slate-700/60 uppercase tracking-wide">
          <Check className="h-3 w-3 mr-1 text-slate-400" />
          DEPARTED
        </span>
      );
    }
    if (norm === 'UPCOMING') {
      return (
        <span className="inline-flex items-center text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-sky-950/70 text-sky-300 border border-sky-500/40 uppercase tracking-wide shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400 mr-1.5 animate-pulse"></span>
          UPCOMING
        </span>
      );
    }
    if (norm === 'SCHEDULED' || norm === 'NOT STARTED') {
      return (
        <span className="inline-flex items-center text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-900 text-slate-300 border border-slate-700 uppercase tracking-wide">
          SCHEDULED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-950/40 text-amber-300 border border-amber-800/40 uppercase tracking-wide">
        STATUS UNAVAILABLE
      </span>
    );
  };


  const formatTrainClassLabel = (rawType?: string | null, trainName?: string | null, trainNumber?: string | null) => {
    const up = String(rawType || '').trim().toUpperCase();
    const nameUp = String(trainName || '').trim().toUpperCase();
    const combined = `${up} ${nameUp}`;
    if (combined.includes('VANDE BHARAT') || combined.includes('VANDE_BHARAT')) return 'VANDE BHARAT';
    if (combined.includes('NAMO BHARAT')) return 'NAMO BHARAT';
    if (combined.includes('AMRIT BHARAT')) return 'AMRIT BHARAT';
    if (combined.includes('RAJDHANI')) return 'RAJDHANI';
    if (combined.includes('SHATABDI')) return 'SHATABDI';
    if (combined.includes('DURONTO')) return 'DURONTO';
    if (combined.includes('TEJAS')) return 'TEJAS';
    if (combined.includes('HUMSAFAR')) return 'HUMSAFAR';
    if (up === 'MEMU' || /\bMEMU\b/.test(nameUp)) return 'MEMU';
    if (up === 'DEMU' || /\bDEMU\b/.test(nameUp)) return 'DEMU';
    if (up === 'EMU' || /\bEMU\b/.test(nameUp)) return 'EMU';
    if (up.includes('SUPERFAST') || up === 'SF') return 'SUPERFAST';
    if (up.includes('MAIL')) return 'MAIL/EXPRESS';
    if (up.includes('ORDINARY')) return 'ORDINARY';
    if (up.includes('PASSENGER') || up === 'PASS') return 'ORDINARY';
    if (up.includes('SPECIAL') || (trainNumber && trainNumber.trim().startsWith('0'))) return 'SPECIAL';
    if (up) return up.replace(/_/g, ' ');
    return trainNumber && /^[567]/.test(trainNumber.trim()) ? 'ORDINARY' : 'EXPRESS';
  };

  const handleOpenLiveTrainFromBoard = (t: any) => {
    if (stationCodeParam) {
      stationScrollCache.set(`${stationCodeParam.trim().toUpperCase()}_${boardMode}`, window.scrollY);
    }
    let dateStr = t.journeyDate;
    if (!dateStr) {
      const dayOffset = (t.arrivalDay && t.arrivalDay > 1) ? t.arrivalDay - 1 : 0;
      const now = new Date();
      const istToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
      const [y, m, d] = istToday.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - dayOffset));
      dateStr = dt.toISOString().slice(0, 10);
    }
    const params = new URLSearchParams();
    if (dateStr) params.set('journeyDate', dateStr);
    if (selectedStation?.stationCode) params.set('station', selectedStation.stationCode);
    const qs = params.toString();
    navigate(`/trains/${t.trainNumber}${qs ? `?${qs}` : ''}`);
  };

  const formatWindowHeading = (window: any) => {
    if (!window) return '';
    try {
      if (window.fromDateTime && window.toDateTime) {
        const fromD = new Date(window.fromDateTime);
        const toD = new Date(window.toDateTime);
        if (!isNaN(fromD.getTime()) && !isNaN(toD.getTime())) {
          const fromStr = fromD.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric' }) + ', ' +
            fromD.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
          const toStr = toD.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric' }) + ', ' +
            toD.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
          return `${fromStr} – ${toStr} (${window.hours || 4}h)`;
        }
      }
    } catch {}
    if (window.from && window.to) {
      const today = new Date();
      const fromStr = today.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric' }) + ', ' + window.from;
      const isNextDay = window.from > window.to;
      const toDate = isNextDay ? new Date(today.getTime() + 86400000) : today;
      const toStr = toDate.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric' }) + ', ' + window.to;
      return `${fromStr} – ${toStr} (${window.hours || 4}h)`;
    }
    return '';
  };

  return (
    <div className="w-full px-0 sm:px-4 py-2 sm:py-6 space-y-3 sm:space-y-6">
      {/* Back to previous page button */}
      <div className="flex items-center justify-between px-2 sm:px-0">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center space-x-2 text-slate-400 hover:text-slate-200 transition-colors text-xs sm:text-sm font-semibold cursor-pointer bg-slate-900/40 border border-slate-800/80 px-3 py-1.5 rounded-lg hover:bg-slate-900"
        >
          <ArrowLeft className="h-4 w-4 text-indigo-400" />
          <span>Back to Previous Page</span>
        </button>
      </div>

      {/* Search Header */}
      <div className="bg-slate-900 border-y sm:border border-slate-800 p-3.5 sm:p-6 rounded-none sm:rounded-xl shadow-lg">
        <h2 className="text-xl font-bold text-slate-100 mb-4 flex items-center space-x-2">
          <Building2 className="h-5 w-5 text-indigo-400" />
          <span>Select Station to Explore</span>
        </h2>
        <div ref={searchContainerRef} className="relative max-w-lg">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-500">
            <Search className="h-5 w-5" />
          </span>
          <input
            type="text"
            value={stationQuery}
            onChange={(e) => {
              setStationQuery(e.target.value);
              setShowStationDrop(true);
            }}
            onFocus={() => setShowStationDrop(true)}
            className="bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-lg w-full pl-10 pr-3 py-2.5 text-slate-200 outline-none transition-all placeholder:text-slate-650 text-sm"
            placeholder="Search by Station Code or Name (e.g. BZA, NDLS)"
          />

          {/* Autocomplete Dropdown */}
          {showStationDrop && stationsList.length > 0 && (
            <div className="absolute left-0 right-0 mt-2 bg-[#1c212e] border border-white/10 rounded-xl shadow-2xl max-h-72 overflow-y-auto z-20 backdrop-blur-xl divide-y divide-white/5 animate-fade-in">
              {stationsList.map((s) => (
                <button
                  key={s.stationCode}
                  type="button"
                  onClick={() => handleStationSelect(s.stationCode, s)}
                  className="w-full text-left px-4 py-2.5 hover:bg-white/10 hover:text-sky-300 flex items-center justify-between text-xs transition-all duration-150 cursor-pointer"
                >
                  <div className="flex items-center space-x-3 min-w-0 pr-2">
                    <span className="bg-sky-500/20 text-sky-300 border border-sky-500/35 px-2 py-0.5 rounded text-[11px] font-bold tracking-wider uppercase shrink-0 min-w-[54px] text-center font-mono">{s.stationCode}</span>
                    <div className="flex flex-col min-w-0 text-left">
                      <span className="text-slate-100 font-semibold text-xs truncate">{s.stationName}</span>
                      <span className="text-[11px] text-slate-400 truncate">
                        {[s.district, s.state].filter(Boolean).filter((x: string) => x !== '-').join(', ')}
                      </span>
                    </div>
                  </div>
                  {(() => {
                    const catLabel = getStationCategory(s.stationCode, s.newCategory);
                    return catLabel && catLabel !== '-' ? (
                      <span className="text-[10px] text-slate-400 bg-slate-900 border border-slate-700/60 px-2 py-0.5 rounded shrink-0">
                        {catLabel}
                      </span>
                    ) : null;
                  })()}
                </button>
              ))}
            </div>
          )}

          {/* Recent Searches Dropdown when input is empty & focused */}
          <RecentSearchesDropdown
            type="STATION"
            limit={5}
            isOpen={showStationDrop && stationQuery.trim().length === 0}
            onSelect={(code, item) => handleStationSelect(code, { stationName: item.title, district: item.subtitle })}
          />
        </div>

        {/* Recent Searches Chips below search bar (Last 5) */}
        <RecentSearchesBar
          type="STATION"
          limit={5}
          onSelect={(code, item) => handleStationSelect(code, { stationName: item.title, district: item.subtitle })}
        />
      </div>

      {error && (
        <div className="bg-red-950/40 border border-red-800/60 p-4 rounded-xl flex items-center space-x-2 text-red-300 text-sm">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {selectedStation ? (
        <div className="space-y-6">
          {/* Station Metadata Card */}
          <div className="bg-slate-900 border-y sm:border border-slate-800 p-4 sm:p-6 rounded-none sm:rounded-xl shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-100 tracking-tight break-words">{selectedStation.stationName}</h1>
                  <span className="bg-indigo-900/60 border border-indigo-750 text-indigo-400 px-2.5 py-0.5 rounded text-sm font-bold uppercase shrink-0">{selectedStation.stationCode}</span>
                </div>

                <button
                  onClick={handleToggleFavorite}
                  className={`border p-1.5 rounded-lg transition-colors cursor-pointer ${isFavorite
                      ? 'bg-red-950/20 border-red-900/30 text-red-500 hover:bg-slate-950'
                      : 'bg-slate-950 hover:bg-slate-850 border-slate-800 text-slate-400 hover:text-red-400'
                    }`}
                >
                  <Heart className={`h-4.5 w-4.5 ${isFavorite ? 'fill-red-500' : ''}`} />
                </button>
              </div>
              <p className="text-sm text-slate-450 mt-1">
                {[selectedStation.district, selectedStation.state].filter(Boolean).filter(x => x !== '-').join(', ') || selectedStation.city}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
                {selectedStation.zone && (
                  <span className="bg-slate-800/80 border border-slate-700/60 text-indigo-300 px-2 py-0.5 rounded font-mono">
                    Zone: {selectedStation.zone}
                  </span>
                )}
                {selectedStation.division && (
                  <span className="bg-slate-800/80 border border-slate-700/60 text-sky-300 px-2 py-0.5 rounded font-mono">
                    Div: {selectedStation.division}
                  </span>
                )}
                {resolvedStationCategory && resolvedStationCategory !== '-' && (
                  <span className="bg-emerald-950/40 border border-emerald-800/40 text-emerald-300 px-2 py-0.5 rounded font-semibold">
                    Cat: {resolvedStationCategory}
                  </span>
                )}
                {selectedStation.oldCategory && selectedStation.oldCategory !== '-' && (
                  <span className="bg-slate-800/50 border border-slate-700/40 text-slate-400 px-2 py-0.5 rounded">
                    Old Cat: {selectedStation.oldCategory}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 border-t md:border-t-0 md:border-l border-slate-800 pt-3 md:pt-0 md:pl-6">
              {weather ? (
                <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-850">
                  <span className="text-2xl">{getWeatherDisplay(weather.weathercode).emoji}</span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-black text-white">{Math.round(weather.temperature)}°C</span>
                      <span className="text-[10px] font-bold text-slate-300">{getWeatherDisplay(weather.weathercode).condition}</span>
                    </div>
                    <span className="text-[9px] text-slate-500 block">Wind: {weather.windspeed} km/h • Station Outdoor</span>
                  </div>
                </div>
              ) : null}
              {(() => {
                const fallbackCoords = getStationCoords(selectedStation.stationCode);
                const stLat = selectedStation.latitude || fallbackCoords?.lat;
                const stLng = selectedStation.longitude || fallbackCoords?.lng;
                return (
                  <div className="flex items-center gap-3 text-xs text-slate-550">
                    <div className="space-y-1">
                      <p>Latitude: <span className="text-slate-350">{stLat ? `${stLat}° N` : 'N/A'}</span></p>
                      <p>Longitude: <span className="text-slate-350">{stLng ? `${stLng}° E` : 'N/A'}</span></p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openGoogleMapsDirections({
                          destLat: stLat,
                          destLng: stLng,
                          destLabel: `${selectedStation.stationName || selectedStation.stationCode} Railway Station (${selectedStation.stationCode}), India`,
                        })
                      }
                      title={`Open Google Maps directions to ${selectedStation.stationName || selectedStation.stationCode}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 text-xs font-extrabold cursor-pointer transition active:scale-95 shrink-0"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Maps</span>
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>


          {/* Filters & Board List */}
          <div className="bg-slate-900 border-y sm:border border-slate-800 rounded-none sm:rounded-xl overflow-hidden shadow-lg">
            {/* Board Mode Switcher */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 border-b border-slate-800 bg-slate-950/70 p-2">
              <button
                onClick={() => switchBoardMode('SCHEDULED')}
                className={`min-w-0 px-2.5 py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm font-bold tracking-wide transition-all border-b-2 cursor-pointer flex items-center justify-between gap-1.5 ${boardMode === 'SCHEDULED'
                    ? 'border-indigo-500 text-indigo-400 bg-indigo-950/20'
                    : 'border-transparent text-slate-450 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
              >
                <span className="truncate">
                  <span className="sm:hidden">📅 Timetable</span>
                  <span className="hidden sm:inline">📅 Scheduled Timetable</span>
                </span>
                {!loading && trains.length > 0 && (
                  <span className={`text-[11px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ${boardMode === 'SCHEDULED'
                      ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40'
                      : 'bg-slate-800 text-slate-400'
                    }`}>
                    {filteredTrains.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => switchBoardMode('LIVE')}
                className={`min-w-0 px-2.5 py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm font-bold tracking-wide transition-all border-b-2 cursor-pointer flex items-center justify-between gap-1.5 ${boardMode === 'LIVE'
                    ? 'border-indigo-500 text-indigo-400 bg-indigo-950/20'
                    : 'border-transparent text-slate-450 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
              >
                <span className="truncate">
                  <span className="sm:hidden">⚡ Live Board</span>
                  <span className="hidden sm:inline">⚡ Live Station Board</span>
                </span>
                {!liveLoading && liveData?.trains && liveData.trains.length > 0 && liveData.window?.hours === liveHours && (
                  <span className={`text-[11px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ${boardMode === 'LIVE'
                      ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40'
                      : 'bg-slate-800 text-slate-400'
                    }`}>
                    {liveData.trains.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => switchBoardMode('FOOD')}
                className={`min-w-0 px-2.5 py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm font-bold tracking-wide transition-all border-b-2 cursor-pointer flex items-center justify-between gap-1.5 ${boardMode === 'FOOD'
                    ? 'border-amber-500 text-amber-400 bg-amber-950/20'
                    : 'border-transparent text-slate-450 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
              >
                <span className="truncate">
                  <span className="sm:hidden">🍲 Food</span>
                  <span className="hidden sm:inline">🍲 Flavors &amp; Food</span>
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                  Specialty
                </span>
              </button>
              <button
                onClick={() => switchBoardMode('FACILITIES')}
                className={`min-w-0 px-2.5 py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm font-bold tracking-wide transition-all border-b-2 cursor-pointer flex items-center justify-between gap-1.5 ${boardMode === 'FACILITIES'
                    ? 'border-emerald-500 text-emerald-400 bg-emerald-950/20'
                    : 'border-transparent text-slate-450 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
              >
                <span className="truncate">
                  <span className="sm:hidden">🏢 Facilities</span>
                  <span className="hidden sm:inline">🏢 Station Facilities</span>
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                  {stationAmenitiesList.length}
                </span>
              </button>
            </div>

            {boardMode === 'SCHEDULED' ? (
              <>
                {/* Platform Amenities Quick Bar alongside Timetable */}
                <div className="bg-slate-950/80 border-b border-slate-800 p-2.5 sm:p-3 px-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-400 font-bold text-xs flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> Station Amenities:
                    </span>
                    <span className="text-slate-400 text-[10px] hidden md:inline">Key platform facilities available here:</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {stationAmenitiesList.slice(0, 8).map((am) => (
                      <button
                        key={am.id}
                        type="button"
                        onClick={() => setSelectedAmenityModal(am)}
                        className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-850 border border-slate-800 hover:border-emerald-500/50 text-[10px] font-bold text-slate-300 hover:text-white transition cursor-pointer flex items-center gap-1 active:scale-95"
                        title={am.title}
                      >
                        <span>{am.emoji}</span>
                        <span>{am.badge}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => switchBoardMode('FACILITIES')}
                      className="text-[10px] font-bold text-indigo-400 hover:underline px-1.5 py-0.5"
                    >
                      All Facilities →
                    </button>
                  </div>
                </div>

                {/* Filter Tabs */}
                <div className="border-b border-slate-800 bg-slate-950/50 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      {['ALL', 'STOPPING', 'NON_STOP'].map((type) => (
                        <button
                          key={type}
                          onClick={() => setFilterType(type)}
                          className={`flex-1 md:flex-initial px-5 py-2 rounded-lg text-sm font-semibold tracking-wide transition-all cursor-pointer ${filterType === type
                              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10'
                              : 'text-slate-400 hover:text-slate-200 bg-slate-900/60 border border-slate-800/80 hover:bg-slate-850'
                            }`}
                        >
                          {type === 'ALL' && 'All Trains'}
                          {type === 'STOPPING' && 'Halting / Stopping'}
                          {type === 'NON_STOP' && 'Pass-Through (Non-Stop)'}
                        </button>
                      ))}
                    </div>

                    {/* Prominent Train Count Badge */}
                    {!loading && trains.length > 0 && (
                      <div className="flex items-center gap-2 px-3.5 py-1.5 bg-indigo-950/40 border border-indigo-500/30 rounded-lg text-xs shrink-0 shadow-sm">
                        <Train className="h-4 w-4 text-indigo-400" />
                        <span className="text-slate-200 font-medium">
                          Train Count: <span className="text-indigo-300 font-bold text-sm">{filteredTrains.length}</span>
                          {dayFilter !== 'ALL_DAYS' && (
                            <span className="text-slate-400 text-[11px] ml-1">
                              (of {trains.length} total)
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1">
                    <CalendarDays className="h-4 w-4 text-slate-500 shrink-0 ml-1" />
                    {dayOptions.map((day) => (
                      <button
                        key={day.value}
                        onClick={() => setDayFilter(day.value)}
                        className={`shrink-0 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${dayFilter === day.value
                            ? 'bg-slate-200 text-slate-950 font-bold'
                            : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-100'
                          }`}
                      >
                        {day.label}
                      </button>
                    ))}
                  </div>

                  {dayFilter !== 'ALL_DAYS' && !loading && (
                    <div className="text-xs text-slate-400 flex items-center gap-1.5 px-1 pt-0.5">
                      <span>Showing <strong className="text-indigo-400">{filteredTrains.length}</strong> trains running on <strong className="text-slate-200">{dayOptions.find(d => d.value === dayFilter)?.label}</strong></span>
                    </div>
                  )}
                </div>

                {/* List */}
                {loading ? (
                  <div className="text-center py-16 text-slate-500">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500 mx-auto mb-4" />
                    <p>Loading train board...</p>
                  </div>
                ) : filteredTrains.length > 0 ? (
                  <div className="p-2.5 sm:p-4 space-y-3 bg-slate-950/60">
                    {filteredTrains.map((t, index) => {
                      const disMeta = getTimetableDisruptionMeta(t);
                      const disUpper = String(t.disruptionStatus || '').toUpperCase();
                      const isResched = disUpper.includes('RESCHED');
                      return (
                      <div
                        key={`${t.trainNumber || 'train'}-${index}`}
                        className={`rounded-xl p-3.5 sm:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-all shadow-md ring-1 ring-white/[0.04] border ${
                          !t.isHalt
                            ? 'bg-slate-900/95 border-sky-500/35 hover:border-sky-400/60'
                            : 'bg-slate-900/90 border-slate-700/80 hover:border-slate-600'
                        }`}
                      >
                        {/* Train Info */}
                        <div className="space-y-1.5">
                          <div className="flex items-center flex-wrap gap-2">
                            <span className="font-bold text-indigo-400">{t.trainNumber}</span>
                            <h4 className="font-bold text-slate-100">{t.trainName}</h4>
                            <RakeTypeBadge rakeType={t.rakeType} size="xs" />
                            {disMeta.show && (
                              <>
                                <DisruptionBadge status={t.disruptionStatus} />
                                {disMeta.badgeDate && (
                                  <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                    isResched
                                      ? 'bg-amber-950/50 text-amber-300 border-amber-500/35'
                                      : 'bg-rose-950/50 text-rose-300 border-rose-500/35'
                                  }`}>
                                    {disMeta.badgeDate}
                                  </span>
                                )}
                              </>
                            )}
                            <span className="text-xs text-slate-550">({t.trainType})</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                            <span className="font-semibold">{getStationDisplayName(t.sourceStation)}</span>
                            <ArrowRight className="h-3 w-3 text-slate-600" />
                            <span className="font-semibold">{getStationDisplayName(t.destinationStation)}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            {parseRunningDays(t.runningDays).length === 7 ? (
                              <span className="text-[10px] font-bold bg-indigo-950/45 text-indigo-400 border border-indigo-500/20 px-2 py-0.5 rounded-md uppercase tracking-wider">
                                Daily
                              </span>
                            ) : parseRunningDays(t.runningDays).length === 0 ? (
                              <span className="text-[10px] font-semibold bg-slate-800 text-slate-500 px-2 py-0.5 rounded-md uppercase tracking-wider">
                                Runs: --
                              </span>
                            ) : (
                              parseRunningDays(t.runningDays).map((day) => (
                                <span key={day} className="text-[10px] font-extrabold bg-indigo-950/45 text-indigo-300 border border-indigo-500/20 px-2 py-0.5 rounded-md uppercase tracking-wide">
                                  {day}
                                </span>
                              ))
                            )}
                          </div>
                          {disMeta.show && t.disruptionStatus && (t.disruptionMessage || disMeta.note) && (
                            <p className={`text-[11px] font-medium mt-1 leading-snug ${isResched ? 'text-amber-300/90' : 'text-rose-300/90'}`}>
                              {disMeta.note ? <span className="font-semibold">{disMeta.note}</span> : null}
                              {disMeta.note && t.disruptionMessage ? ' — ' : ''}
                              {t.disruptionMessage ? formatCleanDisruptionMessage(t.disruptionMessage) : ''}
                            </p>
                          )}
                        </div>

                        {/* Passage Timings & Badge */}
                        <div className="flex items-center justify-between sm:justify-end gap-6">
                          <div className="space-y-1 text-left sm:text-right">
                            <div className="flex items-center space-x-1.5 text-sm text-slate-300">
                              <Clock className="h-4 w-4 text-slate-500" />
                              <span>
                                {t.isHalt ? (
                                  <>
                                    {t.scheduledArrival && t.scheduledDeparture ? (
                                      <>Arr: <span className="font-semibold text-slate-200">{formatClock12hWithDelay(t.scheduledArrival, 0)}</span> | Dep: <span className="font-semibold text-slate-200">{formatClock12hWithDelay(t.scheduledDeparture, 0)}</span></>
                                    ) : t.scheduledDeparture ? (
                                      <>Dep: <span className="font-semibold text-slate-200">{formatClock12hWithDelay(t.scheduledDeparture, 0)}</span> <span className="text-slate-300 text-xs font-semibold">(Originates)</span></>
                                    ) : (
                                      <>Arr: <span className="font-semibold text-slate-200">{formatClock12hWithDelay(t.scheduledArrival, 0)}</span> <span className="text-slate-300 text-xs font-semibold">(Terminates)</span></>
                                    )}
                                  </>
                                ) : (
                                  <>Scheduled Pass: <span className="font-semibold text-sky-200">{formatClock12hWithDelay(t.scheduledArrival || t.scheduledDeparture, 0)}</span></>
                                )}
                              </span>
                            </div>
                            {t.delayMinutes !== null && t.delayMinutes !== undefined && t.delayMinutes !== 0 ? (
                              <span className={`text-xs font-semibold ${getDelayTextColorClass(t.delayMinutes)}`}>
                                {formatDelay(t.delayMinutes)}
                              </span>
                            ) : t.delayMinutes === 0 ? (
                              <span className="text-xs text-slate-300">On Time</span>
                            ) : (
                              <span className="text-xs text-slate-400">Scheduled</span>
                            )}
                          </div>

                          {/* Highlight ONLY Passes Through; keep stopping trains clean */}
                          <div className="flex items-center space-x-3">
                            {!t.isHalt && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-sky-500/15 border border-sky-400/45 text-sky-300 uppercase tracking-wide">
                                Passes Through
                              </span>
                            )}

                            <button
                              onClick={() => {
                                if (stationCodeParam) {
                                  stationScrollCache.set(`${stationCodeParam.trim().toUpperCase()}_${boardMode}`, window.scrollY);
                                }
                                const stn = selectedStation?.stationCode;
                                const q = stn ? `?station=${encodeURIComponent(stn)}` : '';
                                navigate(`/trains/${t.trainNumber}${q}`);
                              }}
                              className="bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                            >
                              View Route
                            </button>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-16 text-slate-550">
                    <Train className="h-10 w-10 mx-auto mb-3 opacity-30 text-indigo-400" />
                    <p className="text-sm">No trains found for the selected stop type and running-day filter.</p>
                  </div>
                )}
              </>
            ) : boardMode === 'LIVE' ? (
              <>
                {/* Live Board Window Selector & Refresh */}
                <div className="border-b border-slate-800 bg-slate-950/40 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
                      <h3 className="font-bold text-slate-200">Trains Arriving / Passing Through</h3>
                      {!liveLoading && liveData?.trains && liveData.window?.hours === liveHours && (() => {
                        const allLive = liveData.trains;
                        const atStationCount = allLive.filter((tr: any) => tr.liveStatus === 'AT_STATION' || tr.liveStatus === 'ARRIVED').length;
                        const departedCount = allLive.filter((tr: any) => tr.liveStatus === 'DEPARTED').length;
                        const disruptedCount = allLive.filter((tr: any) => Boolean(tr.disruptionStatus)).length;
                        return (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-indigo-950/60 text-indigo-300 border border-indigo-500/30">
                              {allLive.length} {allLive.length === 1 ? 'Train' : 'Trains'}
                            </span>
                            {atStationCount > 0 && (
                              <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-emerald-950/60 text-emerald-300 border border-emerald-500/30">
                                {atStationCount} At Station
                              </span>
                            )}
                            {disruptedCount > 0 && (
                              <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-rose-950/70 text-rose-300 border border-rose-500/40">
                                {disruptedCount} Disrupted
                              </span>
                            )}
                            {departedCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setShowDepartedOnLive((prev) => !prev)}
                                className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border transition-all cursor-pointer ${
                                  showDepartedOnLive
                                    ? 'bg-red-950/60 text-red-300 border-red-500/40 hover:bg-red-900/50'
                                    : 'bg-slate-900/70 text-slate-400 border-slate-700/60 hover:text-slate-200'
                                }`}
                                title="Toggle recently departed trains (last 20 mins)"
                              >
                                {showDepartedOnLive ? `Departed (0h 20m): ${departedCount}` : `Show Departed (${departedCount})`}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex items-center space-x-3 text-xs text-slate-500 flex-wrap">
                      {!liveLoading && liveData && liveData.window && liveData.window.hours === liveHours && (
                        <span>Window: {formatWindowHeading(liveData.window)}</span>
                      )}
                      {!liveLoading && lastUpdatedLive && liveData?.window?.hours === liveHours && (
                        <span className="text-slate-450">• Last updated {lastUpdatedLive.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase())}</span>
                      )}
                      {isBackgroundRefreshing && (
                        <span className="text-indigo-400 font-semibold flex items-center gap-1 animate-pulse">
                          <RotateCw className="h-3 w-3 animate-spin" /> Updating...
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 flex-wrap gap-y-2">
                    {/* Manual Refresh Button */}
                    <button
                      onClick={handleManualRefresh}
                      disabled={liveLoading || isBackgroundRefreshing}
                      className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                        liveLoading || isBackgroundRefreshing
                          ? 'bg-slate-900/60 border-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-indigo-950/60 hover:bg-indigo-900/60 border-indigo-500/40 text-indigo-300 hover:text-indigo-200 shadow-sm'
                      }`}
                      title="Refresh board with latest live tracking"
                    >
                      <RotateCw className={`h-3.5 w-3.5 ${(liveLoading || isBackgroundRefreshing) ? 'animate-spin text-indigo-400' : ''}`} />
                      <span>{liveLoading || isBackgroundRefreshing ? 'Updating...' : 'Refresh Board'}</span>
                    </button>

                    {/* Email Live Board Snapshot Button */}
                    <button
                      onClick={() => setShowEmailModal(true)}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-purple-500/40 bg-purple-950/50 hover:bg-purple-900/60 text-purple-200 hover:text-white shadow-sm transition-all cursor-pointer"
                      title="Email this real-time timetable snapshot to your inbox"
                    >
                      <Mail className="h-3.5 w-3.5 text-purple-400" />
                      <span>Email Board</span>
                    </button>

                    {/* Share to WhatsApp Button */}
                    <button
                      onClick={() => {
                        if (!selectedStation) return;
                        whatsappShareService.shareStationLiveBoard({
                          stationCode: selectedStation.stationCode,
                          stationName: selectedStation.stationName,
                          windowHours: liveHours,
                          trains: liveData?.trains || []
                        });
                      }}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-500/40 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-200 hover:text-white shadow-sm transition-all cursor-pointer"
                      title="Share live station timetable snapshot to WhatsApp"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
                      <span>WhatsApp</span>
                    </button>

                    <div className="flex items-center space-x-2">
                      <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider shrink-0">Window:</span>
                      <div className="flex bg-slate-900 border border-slate-800 p-1 rounded-lg">
                        {[2, 4, 6, 8].map((hours) => (
                          <button
                            key={hours}
                            onClick={() => switchLiveHours(hours)}
                            className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${liveHours === hours
                                ? 'bg-indigo-600 text-white shadow-md'
                                : 'text-slate-400 hover:text-slate-205'
                              }`}
                          >
                            {hours}h
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Board List */}
                {liveLoading ? (
                  <div className="text-center py-16 text-slate-500">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500 mx-auto mb-4" />
                    <p>Loading live station board...</p>
                  </div>
                ) : liveError ? (
                  <div className="text-center py-16 px-4 space-y-4">
                    <AlertTriangle className="h-10 w-10 text-red-500 mx-auto opacity-80" />
                    <p className="text-sm text-slate-450">{liveError}</p>
                    <button
                      onClick={() => fetchLiveBoard(liveHours, true)}
                      className="bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Retry Loading
                    </button>
                  </div>
                ) : liveData && liveData.trains && liveData.trains.length > 0 ? (
                  <div className="p-2.5 sm:p-4 space-y-3 bg-slate-950/60">
                    {liveData.trains
                      .filter((t: any) => showDepartedOnLive || t.liveStatus !== 'DEPARTED')
                      .map((t: any, idx: number) => {
                      const disUpper = String(t.disruptionStatus || '').toUpperCase();
                      const isFullCancelled = disUpper.includes('CANCEL') && !disUpper.includes('PARTIAL');
                      const showNonCancelDisruption = Boolean(t.disruptionStatus && !isFullCancelled);
                      const isStopping = t.passType === 'STOPPING';
                      const delayValRaw = isFullCancelled ? null : t.delayMinutes;
                      const derivedDiffFromClock = isFullCancelled
                        ? null
                        : (t.actualArrival && t.scheduledArrival ? computeClockDiffMins(t.scheduledArrival, t.actualArrival) : null) ??
                          (t.actualDeparture && t.scheduledDeparture ? computeClockDiffMins(t.scheduledDeparture, t.actualDeparture) : null) ??
                          (t.expectedArrival && t.scheduledArrival ? computeClockDiffMins(t.scheduledArrival, t.expectedArrival) : null);

                      const nowIstHHmm = new Intl.DateTimeFormat('en-GB', {
                        timeZone: 'Asia/Kolkata',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      }).format(new Date());
                      const isAtStationNow = !isFullCancelled && (t.liveStatus === 'AT_STATION' || t.liveStatus === 'ARRIVED');
                      const liveEarlyAtStationDiff =
                        isAtStationNow && !t.actualArrival && t.scheduledArrival && (delayValRaw == null || delayValRaw <= 0)
                          ? computeClockDiffMins(t.scheduledArrival, nowIstHHmm)
                          : null;
                      const arrivedBeforeTimeNoAct = liveEarlyAtStationDiff != null && liveEarlyAtStationDiff < 0 && liveEarlyAtStationDiff >= -120;

                      const delayVal = isFullCancelled
                        ? null
                        : delayValRaw != null && delayValRaw !== 0
                          ? delayValRaw
                          : derivedDiffFromClock != null && derivedDiffFromClock !== 0
                            ? derivedDiffFromClock
                            : arrivedBeforeTimeNoAct
                              ? liveEarlyAtStationDiff
                              : delayValRaw;

                      const formattedDelay = formatDelay(delayVal);
                      const expectedTimeStr = t.expectedArrival || t.expectedDeparture;
                      const scheduledPassageTime = t.scheduledArrival || t.scheduledDeparture || '';

                      const expPass24 = delayVal != null && delayVal !== 0 && scheduledPassageTime
                        ? formatClock12hWithDelay(scheduledPassageTime, delayVal)
                        : (expectedTimeStr ? formatClock12hWithDelay(expectedTimeStr, 0) : formatClock12hWithDelay(scheduledPassageTime, 0));

                      let dateBadge: string | null = null;
                      if (expectedTimeStr) {
                        try {
                          const d = new Date(expectedTimeStr);
                          if (!isNaN(d.getTime())) {
                            const now = new Date();
                            const dIST = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
                            const nowIST = now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
                            if (dIST !== nowIST && d.getTime() > now.getTime()) {
                              dateBadge = 'Tomorrow';
                            }
                          }
                        } catch {}
                      }
                      if (!dateBadge && scheduledPassageTime) {
                        const cleanT = scheduledPassageTime.substring(0, 5);
                        const curH = parseInt(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date()), 10);
                        const trH = parseInt(cleanT.split(':')[0], 10);
                        if (!isNaN(trH) && !isNaN(curH) && curH >= 18 && trH < 6) {
                          dateBadge = 'Tomorrow';
                        }
                      }

                      const istTodayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
                      const hasPriorDayOrigin = Boolean(t.journeyDate && t.journeyDate < istTodayIso);
                      const priorDayShort = hasPriorDayOrigin
                        ? new Date(`${t.journeyDate}T00:00:00+05:30`).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' })
                        : null;

                      const trainClassLabel = formatTrainClassLabel(t.trainType, t.trainName, t.trainNumber);
                      const runDaysParsed = parseRunningDays(t.runningDays);
                      const runDaysText = runDaysParsed.length === 7
                        ? 'Daily'
                        : runDaysParsed.length === 0
                        ? null
                        : runDaysParsed.join(', ');

                      const schArr12 = t.scheduledArrival ? formatClock12hWithDelay(t.scheduledArrival, 0) : null;
                      const schDep12 = t.scheduledDeparture ? formatClock12hWithDelay(t.scheduledDeparture, 0) : null;
                      const effArr12 = isFullCancelled
                        ? schArr12
                        : t.actualArrival
                          ? formatClock12hWithDelay(t.actualArrival, 0)
                          : arrivedBeforeTimeNoAct
                            ? formatClock12hWithDelay(nowIstHHmm, 0)
                            : (t.scheduledArrival && delayVal != null && delayVal !== 0
                                ? formatClock12hWithDelay(t.scheduledArrival, delayVal)
                                : (t.expectedArrival ? formatClock12hWithDelay(t.expectedArrival, 0) : schArr12));
                      const effDep12 = isFullCancelled
                        ? schDep12
                        : t.actualDeparture
                          ? formatClock12hWithDelay(t.actualDeparture, 0)
                          : (t.scheduledDeparture && delayVal != null && delayVal !== 0
                              ? formatClock12hWithDelay(t.scheduledDeparture, delayVal)
                              : (t.expectedDeparture ? formatClock12hWithDelay(t.expectedDeparture, 0) : schDep12));

                      const schPass12 = scheduledPassageTime ? formatClock12hWithDelay(scheduledPassageTime, 0) : '--';
                      const actPassRaw = isFullCancelled ? null : (t.actualDeparture || t.actualArrival);
                      const effPass12 = isFullCancelled ? schPass12 : (actPassRaw ? formatClock12hWithDelay(actPassRaw, 0) : expPass24);
                      const isPassHaltedUnexpected = !isFullCancelled && !isStopping && (t.liveStatus === 'AT_STATION' || t.liveStatus === 'ARRIVED');
                      const isDeparted = !isFullCancelled && t.liveStatus === 'DEPARTED';
                      const hasDelayBadge = !isFullCancelled && ((delayVal !== null && delayVal !== undefined && t.liveStatus !== 'SCHEDULED') || arrivedBeforeTimeNoAct);
                      const delayColorCls = getDelayTextColorClass(delayVal);
                      const delayBadgeCls = getDelayBadgeClasses(delayVal);

                      return (
                        <div
                          key={`${t.trainNumber}-${idx}`}
                          onClick={() => handleOpenLiveTrainFromBoard(t)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenLiveTrainFromBoard(t);
                            }
                          }}
                          title={`Track live route & status for Train ${t.trainNumber}`}
                          className={`group rounded-xl px-3.5 py-3.5 sm:p-4.5 cursor-pointer transition-all animate-fade-in border shadow-md ring-1 ring-white/[0.04] ${
                            isFullCancelled
                              ? 'border-rose-500/50 bg-rose-950/15 hover:bg-rose-950/25'
                              : !isStopping
                              ? 'border-sky-500/35 bg-slate-900/95 hover:border-sky-400/60'
                              : 'border-slate-700/80 bg-slate-900/90 hover:border-slate-600'
                          }`}
                        >
                          {/* Row 1: Identity, Rake Type, Train Class & Tap Affordance */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center flex-wrap gap-1.5">
                                <span className="font-mono font-extrabold text-indigo-300 text-sm tracking-wide">
                                  {t.trainNumber}
                                </span>
                                <h4 className="font-bold text-slate-100 text-sm sm:text-base leading-snug truncate max-w-[220px] sm:max-w-none">
                                  {t.trainName}
                                </h4>
                                <RakeTypeBadge rakeType={t.rakeType} size="xs" />
                                <span className="text-[10px] bg-slate-800/90 text-slate-300 px-1.5 py-0.5 rounded uppercase font-semibold border border-slate-700/80 tracking-wide">
                                  {trainClassLabel}
                                </span>
                              </div>

                              {/* Row 2: Route, Running Days & Multi-Day Origin Date */}
                              <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-slate-400 mt-1">
                                <span className="font-medium text-slate-300 break-words leading-snug">{formatEndpointLabel(t.source)}</span>
                                <ArrowRight className="h-3 w-3 text-slate-600 shrink-0" />
                                <span className="font-medium text-slate-300 break-words leading-snug">{formatEndpointLabel(t.destination)}</span>
                                {runDaysText && (
                                  <>
                                    <span className="text-slate-600">•</span>
                                    <span className="text-slate-400 font-semibold">{runDaysText}</span>
                                  </>
                                )}
                                {priorDayShort && (
                                  <span className="text-[10px] font-semibold bg-indigo-950/60 text-indigo-300 border border-indigo-500/25 px-1.5 py-0.5 rounded">
                                    Started {priorDayShort}
                                  </span>
                                )}
                              </div>
                            </div>

                            <ChevronRight className="h-4 w-4 text-slate-600 group-hover:text-slate-300 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                          </div>

                          {/* Row 3: Highlight ONLY Passes Through / Halted Non-Stop / Passed + Live Status & Disruptions */}
                          <div className="mt-2.5 flex items-center flex-wrap gap-1.5">
                            {isPassHaltedUnexpected ? (
                              <span className="inline-flex items-center text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/50">
                                Halted (Non-Stop)
                              </span>
                            ) : !isStopping ? (
                              <span className="inline-flex items-center text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/45">
                                Passes Through
                              </span>
                            ) : null}

                            {renderLiveStatusBadge(t)}

                            {showNonCancelDisruption && (
                              <DisruptionBadge status={t.disruptionStatus} size="sm" />
                            )}

                            {dateBadge && (
                              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-950/50 text-amber-300 border border-amber-600/30">
                                {dateBadge}
                              </span>
                            )}
                          </div>

                          {t.disruptionStatus && t.disruptionMessage && (
                            <p className={`mt-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium leading-snug ${
                              disUpper.includes('RESCHED')
                                ? 'bg-amber-950/30 border-amber-500/30 text-amber-200'
                                : 'bg-rose-950/30 border-rose-500/30 text-rose-200'
                            }`}>
                              {formatCleanDisruptionMessage(t.disruptionMessage)}
                            </p>
                          )}

                          {/* Row 4: Structured Timings (12h AM/PM), Delay Pill & Platform */}
                          <div className="mt-2.5 pt-2.5 border-t border-slate-800/60 flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              {isStopping ? (
                                <div className="space-y-0.5 text-xs">
                                  {schArr12 && (
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-[11px] font-semibold text-slate-500 w-7">Arr</span>
                                      <span className="text-slate-400 font-medium">{schArr12}</span>
                                      {!isFullCancelled && (t.actualArrival || arrivedBeforeTimeNoAct || (effArr12 && effArr12 !== schArr12)) && (
                                        <>
                                          <span className="text-slate-600">→</span>
                                          <span className={`font-bold ${
                                            delayVal != null && delayVal < 0
                                              ? 'text-sky-300'
                                              : delayVal != null && delayVal >= 120
                                                ? 'text-rose-300'
                                                : delayVal != null && delayVal > 0
                                                  ? 'text-amber-300'
                                                  : 'text-slate-100'
                                          }`}>
                                            {effArr12}
                                          </span>
                                          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                                            {t.actualArrival || arrivedBeforeTimeNoAct ? 'Act' : 'Exp'}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  )}
                                  {schDep12 && (
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-[11px] font-semibold text-slate-500 w-7">Dep</span>
                                      <span className="text-slate-400 font-medium">{schDep12}</span>
                                      {!isFullCancelled && (t.actualDeparture || (effDep12 && effDep12 !== schDep12)) && (
                                        <>
                                          <span className="text-slate-600">→</span>
                                          <span className={`font-bold ${
                                            delayVal != null && delayVal < 0
                                              ? 'text-sky-300'
                                              : delayVal != null && delayVal >= 120
                                                ? 'text-rose-300'
                                                : delayVal != null && delayVal > 0
                                                  ? 'text-amber-300'
                                                  : 'text-slate-100'
                                          }`}>
                                            {effDep12}
                                          </span>
                                          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                                            {t.actualDeparture ? 'Act' : 'Exp'}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 flex-wrap text-xs">
                                  <span className={`text-[11px] font-bold uppercase tracking-wide ${
                                    isDeparted
                                      ? 'px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/45'
                                      : 'text-sky-300'
                                  }`}>
                                    {isDeparted ? 'Passed' : isPassHaltedUnexpected ? 'Halted' : delayVal > 0 ? 'Exp Pass' : 'Pass'}
                                  </span>
                                  <span className={`font-bold text-sm ${delayColorCls}`}>
                                    {effPass12}
                                  </span>
                                  {(effPass12 !== schPass12 || (delayVal != null && delayVal !== 0)) && (
                                    <span className="text-[11px] text-slate-400">
                                      (Sch {schPass12}
                                      {t.disruptionStatus === 'RESCHEDULED' && String(t.liveStatus || '').toUpperCase() === 'SCHEDULED'
                                        ? ' • origin, check live'
                                        : ''}
                                      )
                                    </span>
                                  )}
                                </div>
                              )}

                              {hasDelayBadge && (
                                <div className="pt-0.5">
                                  <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded border ${delayBadgeCls}`}>
                                    {t.disruptionStatus === 'RESCHEDULED' && delayVal > 0
                                      ? (String(t.liveStatus || '').toUpperCase() === 'SCHEDULED'
                                        ? `${formattedDelay.replace('Delayed by', 'Rescheduled by')} (origin • check live)`
                                        : formattedDelay.replace('Delayed by', 'Rescheduled by'))
                                      : arrivedBeforeTimeNoAct && !t.actualArrival && (delayValRaw == null || delayValRaw >= 0)
                                        ? `Arrived Before Time (${formatDelayInHours(Math.abs(delayVal || 1))} early)`
                                        : formattedDelay}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {(t.liveStatus === 'SCHEDULED' || !t.liveStatus || t.liveStatus === 'STATUS_UNAVAILABLE') && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCheckSingleTrainLive(t.trainNumber);
                                  }}
                                  disabled={individualLoading[t.trainNumber]}
                                  className="text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-indigo-300 border border-indigo-500/35 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                                  title="Check live status for this train"
                                >
                                  {individualLoading[t.trainNumber] ? 'Checking...' : 'Check Live'}
                                </button>
                              )}

                              {!isFullCancelled && t.platform && t.platform !== '—' && t.platform.trim() !== '' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-700/80 bg-slate-950/90 text-[11px]">
                                  <span className="text-slate-400 font-semibold">PF</span>
                                  <span className="text-slate-100 font-extrabold">{t.platform}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-16 text-slate-550">
                    <Train className="h-10 w-10 mx-auto mb-3 opacity-30 text-indigo-400" />
                    <p className="text-sm">No trains found in the next {liveHours} hours.</p>
                  </div>
                )}
              </>
            ) : boardMode === 'FOOD' ? (
              /* Station Food & Delicacies Section */
              (() => {
                const activeFood = getStationGastronomy(
                    selectedGastronomyCode || selectedStation?.stationCode,
                    selectedStation?.state,
                    selectedStation?.district
                  );

                const handleAskFoodAi = () => {
                  const prompt = `What are the most famous local food specialties, platform refreshment stalls, and travel snacks to try at ${activeFood.stationName} (${selectedStation?.stationCode || activeFood.stationCodes[0]})?`;
                  window.dispatchEvent(new CustomEvent('rail-ai:open', { detail: { prompt } }));
                };

                return (
                  <div className="p-4 sm:p-6 space-y-6">
                    {/* Featured Delicacy Banner */}
                    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/30 border border-amber-500/30 shadow-xl">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 sm:p-6 items-center">
                        <div className="lg:col-span-5 relative group overflow-hidden rounded-xl border border-slate-700/60 shadow-lg">
                          <img
                            src={activeFood.imageUrl}
                            alt={activeFood.delicacyTitle}
                            referrerPolicy="no-referrer"
                            className="w-full h-56 sm:h-64 object-cover group-hover:scale-105 transition-transform duration-500"
                            loading="lazy"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = '/images/gastronomy/ratlam_sev.jpg';
                            }}
                          />
                          <div className="absolute top-3 left-3">
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wide bg-amber-500 text-slate-950 shadow-md">
                              {activeFood.highlightTag}
                            </span>
                          </div>
                          <div className="absolute bottom-2 right-2 text-[10px] text-slate-300 bg-black/70 backdrop-blur-sm px-2 py-0.5 rounded">
                            Verified Authentic IRCTC Food
                          </div>
                        </div>

                        <div className="lg:col-span-7 space-y-3">
                          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
                            <Utensils className="w-4 h-4" />
                            <span>{activeFood.stationName} • {activeFood.state}</span>
                          </div>
                          <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
                            {activeFood.delicacyTitle}
                          </h3>
                          <p className="text-sm text-slate-300 leading-relaxed">
                            {activeFood.description}
                          </p>

                          <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                            <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
                            <span><strong>Where to find:</strong> {activeFood.bestPlatformOrStall}</span>
                          </div>

                          {/* Must Try Items */}
                          <div className="space-y-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Must-Try Specialties:</span>
                            <div className="flex flex-wrap gap-1.5">
                              {activeFood.mustTryItems.map((item, i) => (
                                <span key={i} className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-950/40 text-amber-200 border border-amber-500/30">
                                  ✨ {item}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Travel Tip */}
                          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-200/90 flex items-start gap-2">
                            <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            <div>
                              <strong className="text-amber-300">Platform Travel Tip:</strong> {activeFood.irctcTip}
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="flex flex-wrap items-center gap-3 pt-2">
                            <button
                              type="button"
                              onClick={handleAskFoodAi}
                              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              Ask RailAI About Station Stalls
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('/blogs/trackside-gastronomy-iconic-food-indian-railways')}
                              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-bold border border-slate-700 transition-all cursor-pointer"
                            >
                              <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                              Read Trackside Gastronomy Story
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Explore Iconic Railway Station Foods Across India */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                          <span>🇮🇳 Famous Station Delicacies Across Indian Railways</span>
                          <span className="text-xs text-slate-500 font-normal">({STATION_GASTRONOMY.length} regional classics)</span>
                        </h4>
                        {selectedGastronomyCode && (
                          <button
                            type="button"
                            onClick={() => setSelectedGastronomyCode(null)}
                            className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer"
                          >
                            Reset to Current Station
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {STATION_GASTRONOMY.map((item) => {
                          const isSelected = activeFood.stationCodes[0] === item.stationCodes[0];
                          return (
                            <button
                              key={item.stationCodes[0]}
                              type="button"
                              onClick={() => setSelectedGastronomyCode(item.stationCodes[0])}
                              className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                                isSelected
                                  ? 'bg-amber-950/30 border-amber-500/50 shadow-md shadow-amber-500/10'
                                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-850'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between text-[11px] font-bold text-amber-400 mb-1">
                                  <span>{item.stationCodes.join(', ')}</span>
                                  <span className="text-slate-400">{item.state}</span>
                                </div>
                                <h5 className="text-xs font-bold text-white line-clamp-1">{item.delicacyTitle}</h5>
                                <p className="text-[11px] text-slate-400 line-clamp-2 mt-1">{item.description}</p>
                              </div>
                              <div className="mt-2.5 text-[10px] font-semibold text-indigo-300 flex items-center gap-1">
                                <span>Explore Taste & Stalls</span>
                                <ArrowRight className="w-3 h-3" />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="p-4 sm:p-6 space-y-5 bg-slate-950/40">
                {/* Facilities Category Filters */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-emerald-400" />
                      <span>Station Amenities & Passenger Facilities Directory</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Verified passenger amenities, IRCTC executive lounges, accessibility, and waiting halls:
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    {['ALL', 'LOUNGE', 'WAITING', 'CLOAK', 'ELEVATOR', 'WATER', 'ACCESSIBILITY', 'WIFI'].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setAmenityFilter(cat)}
                        className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer text-[11px] ${
                          amenityFilter === cat
                            ? 'bg-emerald-600 text-white shadow'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        {cat === 'ALL' ? 'All Amenities' : cat.charAt(0) + cat.slice(1).toLowerCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Station Classification Banner */}
                {selectedStation && (
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-950 border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-400">Amrit Bharat Station Classification:</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase border ${stationCatDetails.badgeColor}`}>
                          {stationCatDetails.code} • {stationCatDetails.tier.replace('_', ' ')}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white">{selectedStation.stationName || selectedStation.stationCode} ({selectedStation.stationCode})</h4>
                      <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">{stationCatDetails.description}</p>
                      <span className="text-[10px] text-slate-400 block">Footfall Criteria: {stationCatDetails.passengerFootfall}</span>
                    </div>
                    <div className="md:text-right shrink-0 p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                      <span className="text-lg font-black text-emerald-400 block">{stationAmenitiesList.length} Facilities</span>
                      <span className="text-[10px] text-slate-400">Deployed under IR Citizens' Charter</span>
                    </div>
                  </div>
                )}

                {/* Amenities Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {((amenityFilter === 'ALL' ? stationAmenitiesList : stationAmenitiesList.filter(a => a.category === amenityFilter)).length > 0
                    ? (amenityFilter === 'ALL' ? stationAmenitiesList : stationAmenitiesList.filter(a => a.category === amenityFilter))
                    : (amenityFilter === 'ALL' ? STATION_AMENITIES : STATION_AMENITIES.filter(a => a.category === amenityFilter))
                  ).map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedAmenityModal(item)}
                      className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 hover:bg-slate-850/60 transition-all cursor-pointer flex flex-col justify-between space-y-3 group"
                    >
                      <div className="space-y-2.5">
                        <div className="h-40 rounded-xl overflow-hidden bg-slate-950 relative border border-slate-800/80">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = '/images/amenities/waiting_hall.jpg';
                            }}
                          />
                          <span className="absolute top-2 left-2 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-950/85 text-emerald-300 border border-emerald-500/30 backdrop-blur-md">
                            {item.emoji} {item.badge}
                          </span>
                        </div>

                        <div>
                          <h4 className="text-sm font-bold text-white group-hover:text-emerald-300 transition-colors">
                            {item.title}
                          </h4>
                          <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                            {item.shortDesc}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5 border-t border-slate-800/80 pt-2.5 text-[11px]">
                        <div className="flex items-center justify-between text-slate-400">
                          <span className="font-semibold text-slate-500">Location:</span>
                          <span className="text-slate-300 text-right truncate max-w-[60%]">{item.locationOnPlatform}</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-400">
                          <span className="font-semibold text-slate-500">Tariff:</span>
                          <span className="text-emerald-400 font-bold truncate max-w-[60%]">Verified IRCTC Rule</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : loading || (stationCodeParam && !error && !selectedStation) ? (
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-6 sm:p-8 space-y-6 animate-pulse">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
            <div className="space-y-2">
              <div className="h-4 w-28 bg-slate-800 rounded"></div>
              <div className="h-8 w-64 bg-slate-700 rounded-lg"></div>
              <div className="h-4 w-40 bg-slate-800/60 rounded"></div>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-10 w-24 bg-slate-800 rounded-xl"></div>
              <div className="h-10 w-24 bg-slate-800 rounded-xl"></div>
            </div>
          </div>
          <div className="space-y-3">
            <div className="h-12 w-full bg-slate-800/40 rounded-xl"></div>
            <div className="h-20 w-full bg-slate-800/30 rounded-xl"></div>
            <div className="h-20 w-full bg-slate-800/30 rounded-xl"></div>
          </div>
          <div className="text-center text-xs text-slate-400 font-medium flex items-center justify-center gap-2">
            <RotateCw className="h-3.5 w-3.5 animate-spin text-indigo-400" />
            <span>Loading station details for {stationCodeParam}...</span>
          </div>
        </div>
      ) : (
        <div className="text-center py-16 text-slate-550 bg-slate-900/40 border border-slate-800/50 rounded-xl">
          <Building2 className="h-12 w-12 mx-auto mb-3 opacity-30 text-indigo-400" />
          <p className="text-sm">Please select a station from the lookup box above to begin exploring.</p>
        </div>
      )}

      {/* Station Amenity Detail Modal */}
      {selectedAmenityModal && (
        <div
          data-modal-open="true"
          onClick={() => setSelectedAmenityModal(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center p-0 sm:p-4 bg-slate-950/90 backdrop-blur-md animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-0 sm:border border-emerald-500/40 rounded-none sm:rounded-3xl max-w-none sm:max-w-lg w-full h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 animate-scaleUp pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] sm:pt-0 sm:pb-0"
          >
            <div className="relative h-48 sm:h-56 bg-slate-950">
              <img
                src={selectedAmenityModal.imageUrl}
                alt={selectedAmenityModal.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/images/amenities/waiting_hall.jpg';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent" />
              <button
                type="button"
                onClick={() => setSelectedAmenityModal(null)}
                data-modal-close="true"
                aria-label="Close"
                className="absolute top-3 right-3 p-1.5 rounded-full bg-slate-950/80 hover:bg-slate-900 text-slate-300 hover:text-white transition cursor-pointer border border-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-4 right-4">
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 backdrop-blur-md">
                  {selectedAmenityModal.emoji} {selectedAmenityModal.badge}
                </span>
                <h3 className="text-lg sm:text-xl font-black text-white mt-1 leading-tight">
                  {selectedAmenityModal.title}
                </h3>
              </div>
            </div>

            <div className="p-4 sm:p-5 pt-0 space-y-3.5 text-xs text-slate-300">
              <p className="leading-relaxed text-slate-200">
                {selectedAmenityModal.detailedDesc}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-emerald-400 block mb-0.5">📍 Location & Access:</span>
                  <span className="text-slate-300">{selectedAmenityModal.locationOnPlatform}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-indigo-400 block mb-0.5">💰 Official Rules & Tariff:</span>
                  <span className="text-slate-300">{selectedAmenityModal.tariffsAndRules}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="font-bold text-slate-200 block mb-0.5">ℹ️ Availability & Terms:</span>
                <span className="text-slate-400">{selectedAmenityModal.availability}</span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedAmenityModal(null)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition cursor-pointer shadow-lg shadow-emerald-600/20"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email Station Live Board Modal */}
      {showEmailModal && (
        <div
          data-modal-open="true"
          onClick={() => {
            setShowEmailModal(false);
            setEmailStatus(null);
          }}
          className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center z-[110] p-0 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-0 sm:border border-purple-500/30 rounded-none sm:rounded-2xl max-w-none sm:max-w-md w-full h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[90vh] overflow-y-auto p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 space-y-4 shadow-2xl relative"
          >
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-purple-950/70 border border-purple-500/30 rounded-xl text-purple-300">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Email Station Live Board</h3>
                  <p className="text-xs text-slate-400">
                    {selectedStation?.stationName} ({selectedStation?.stationCode}) • Next {liveHours} Hours
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-modal-close="true"
                aria-label="Close"
                onClick={() => {
                  setShowEmailModal(false);
                  setEmailStatus(null);
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              We will dispatch a real-time timetable snapshot including train numbers, origin, destination, scheduled/expected times, platform numbers, and live delay statuses via Brevo.
            </p>

            {emailStatus && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  emailStatus.type === "success"
                    ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300"
                    : "bg-rose-950/60 border-rose-500/40 text-rose-300"
                }`}
              >
                {emailStatus.type === "success" ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{emailStatus.message}</span>
              </div>
            )}

            <form onSubmit={handleSendBoardEmail} className="space-y-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1">
                  Recipient Email Address:
                </label>
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEmailModal(false);
                    setEmailStatus(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-white text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>

                <button
                  type="submit"
                  disabled={emailSending}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-purple-600/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{emailSending ? "Sending Snapshot..." : "Send Snapshot Email"}</span>
                </button>
              </div>
            </form>

            {/* WhatsApp Direct Option */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Or Share via WhatsApp:</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  placeholder="e.g. 9876543210 (or leave empty to pick contact)"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedStation) return;
                    whatsappShareService.shareStationLiveBoard({
                      stationCode: selectedStation.stationCode,
                      stationName: selectedStation.stationName,
                      windowHours: liveHours,
                      trains: liveData?.trains || []
                    }, whatsappPhone);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 shadow-lg shadow-emerald-600/20"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send via WhatsApp</span>
                </button>
              </div>
              <span className="text-[10px] text-slate-500 block">
                Opens WhatsApp Web or mobile app with the pre-formatted timetable report ready to send.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}




