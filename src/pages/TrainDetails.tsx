import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowLeft, AlertTriangle, Play, Navigation, Heart, Bell, Train, ChevronDown, ChevronLeft, ChevronRight, Calendar, TrendingUp, CreditCard, Clock, X, ArrowLeftRight, Info, Sparkles, Zap, Search, Check, RotateCw, MessageSquare, Mail, Gauge, MapPin, Route, Satellite, GitFork } from 'lucide-react';
import { evaluateTrainRunningSchedule, parseActiveWeekdaysMask } from '../utils/runningDaysUtils';
import DisruptionAlertModal from '../components/DisruptionAlertModal';
import FoodOnTrackModal from '../components/FoodOnTrackModal';
import TrainRouteMiniMap from '../components/TrainRouteMiniMap';
import CoachLayout3D, { type CoachCompositionData } from '../components/CoachLayout3D';
import RakeTypeBadge from '../components/RakeTypeBadge';
import TrainCorridorNearView, { type CorridorInactiveReason } from '../components/TrainCorridorNearView';
import api, {
  getTrainCoaches,
  getTrainCoachesAtStation,
  getTrainDelayReport,
  lookupTrainDisruption,
  getStationCoordsCached,
} from '../services/api';
import type { TrainDelayReport, TrainException } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { translateName } from '../utils/transliteration';
import { getStationDisplayName } from '../utils/stationUtils';
import { getStationCategory } from '../utils/stationClusters';
import { searchHistoryService } from '../services/searchHistoryService';
import { getStationGastronomyBadge, type StationDelicacy } from '../data/stationGastronomy';
import { getDepartedWindowInfo, getIstClockParts, formatDelayDisplay, formatDelayInHours, formatDurationInHours, getDelayTextColorClass, getDelayBadgeClasses, parsePartialRouteOverride, formatCleanDisruptionMessage } from '../utils/liveStatusUtils';
import { useModalBackGesture } from '../utils/modalBackGesture';
import StationWakeUpAlarmModal, { type WakeUpAlarmConfig } from '../components/StationWakeUpAlarmModal';
import multiAlarmManager from '../utils/multiAlarmManager';
import RingingAlarmOverlay from '../components/RingingAlarmOverlay';
import { alarmAudioService, type AlarmToneType } from '../utils/alarmAudioService';
import customAlarmSoundService from '../utils/customAlarmSoundService';
import whatsappShareService from '../utils/whatsappShareService';
import webNotificationService from '../utils/webNotificationService';
import {
  updateNativeTrainDistance,
  isNativeApp,
  ensureNativeLocationPermission,
  startNativeGpsWatch,
  getNativeGpsLocation,
  stopNativeGpsWatch,
  setOnboardGpsAlarmState,
  sendPhoneNotification,
  stopNativeAlarm,
} from '../utils/nativeAlarmBridge';
import {
  resolveRouteStationsWithCoords,
  saveOfflineTrainSnapshot,
  loadOfflineTrainSnapshot,
  snapGpsToTrainRoute,
  type GpsMotionState,
  type GpsRouteSnapResult,
  type ObservedStationTiming,
} from '../utils/offlineGpsTrainTracker';
import {
  saveTrainSnapshotForDelayView,
  consumeTrainReturnSnapshot,
  type TrainReturnSnapshot,
} from '../utils/trainNavigationCache';

interface StationSelectorDropdownProps {
  label: string;
  value: string;
  onChange: (stationCode: string) => void;
  stations: any[];
  badgeColor?: 'indigo' | 'emerald';
}

function StationSelectorDropdown({
  label,
  value,
  onChange,
  stations,
  badgeColor = 'indigo'
}: StationSelectorDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const selectedStation = stations.find(
    (s: any) => s.stationCode?.toUpperCase() === value?.toUpperCase()
  ) || stations[0];

  const filteredStations = stations.filter((st: any) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      st.stationCode?.toLowerCase().includes(q) ||
      st.stationName?.toLowerCase().includes(q)
    );
  });

  const isEmerald = badgeColor === 'emerald';

  return (
    <div ref={dropdownRef} className="relative flex-1 min-w-0">
      <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
        <span>{label}</span>
        {selectedStation?.distance != null && (
          <span className="text-[9px] text-slate-400 font-mono font-medium">
            {selectedStation.distance} km
          </span>
        )}
      </label>

      {/* Dropdown Toggle Trigger with Curved Edges */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-slate-900/90 hover:bg-slate-850/90 border rounded-xl px-2.5 py-2 text-xs font-semibold flex items-center justify-between gap-1.5 transition-all shadow-sm cursor-pointer ${
          isOpen
            ? isEmerald
              ? 'border-emerald-500/80 ring-2 ring-emerald-500/20 shadow-emerald-500/10'
              : 'border-indigo-500/80 ring-2 ring-indigo-500/20 shadow-indigo-500/10'
            : 'border-slate-700/80 hover:border-slate-600'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-extrabold uppercase border shrink-0 ${
              isEmerald
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/60'
                : 'bg-indigo-950/80 text-indigo-300 border-indigo-800/60'
            }`}
          >
            {selectedStation?.stationCode || '---'}
          </span>
          <span className="truncate text-slate-100 font-medium text-[11px] sm:text-xs">
            {selectedStation?.stationName || 'Select station'}
          </span>
        </div>

        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-indigo-400' : ''
          }`}
        />
      </button>

      {/* Floating Menu with Curved Edges & Glassmorphism */}
      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 bg-slate-900/95 backdrop-blur-xl border border-slate-750/90 rounded-2xl shadow-2xl shadow-black/80 p-2 space-y-1.5 animate-fadeIn min-w-[210px] sm:min-w-[260px]">
          {/* Quick Filter Search Bar */}
          {stations.length > 5 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                placeholder="Search station or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-slate-950/90 border border-slate-800 rounded-xl pl-8 pr-7 py-1.5 text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Station List with Curved Option Items */}
          <div className="max-h-56 overflow-y-auto space-y-1 scrollbar-thin scrollbar-thumb-slate-700/60 scrollbar-track-transparent pr-1">
            {filteredStations.length === 0 ? (
              <div className="text-center py-4 text-xs text-slate-400">
                No matching stations found
              </div>
            ) : (
              filteredStations.map((st: any) => {
                const isItemActive =
                  st.stationCode?.toUpperCase() === selectedStation?.stationCode?.toUpperCase();

                return (
                  <button
                    key={`${label}-${st.stationCode}-${st.sequenceNumber}`}
                    type="button"
                    onClick={() => {
                      onChange(st.stationCode);
                      setIsOpen(false);
                      setSearch('');
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between gap-1.5 transition-all cursor-pointer ${
                      isItemActive
                        ? isEmerald
                          ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 font-bold shadow-sm'
                          : 'bg-indigo-950/70 border border-indigo-500/40 text-indigo-200 font-bold shadow-sm'
                        : 'hover:bg-slate-800/80 text-slate-300 hover:text-white border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded-md font-mono text-[9px] font-extrabold uppercase shrink-0 ${
                          isItemActive
                            ? isEmerald
                              ? 'bg-emerald-900/90 text-emerald-200'
                              : 'bg-indigo-900/90 text-indigo-200'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {st.stationCode}
                      </span>
                      <span className="truncate text-[11px] sm:text-xs">
                        {st.stationName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {st.distance != null && (
                        <span className="text-[10px] text-slate-400 font-mono">
                          {st.distance} km
                        </span>
                      )}
                      {isItemActive && (
                        <Check
                          className={`w-3.5 h-3.5 ${
                            isEmerald ? 'text-emerald-400' : 'text-indigo-400'
                          }`}
                        />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TrainDetails() {
  const { trainNumber } = useParams<{ trainNumber: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeLocation = useLocation();
  const passedDisruption = (routeLocation.state as any)?.disruptionException ?? null;
  const getTodayDateString = () => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  };
  const getOffsetDateString = (offsetDays: number) => {
    const now = new Date();
    const istToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
    const [y, m, d] = istToday.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
    return dt.toISOString().slice(0, 10);
  };
  const returnSnapRef = useRef<TrainReturnSnapshot | null>(null);
  const returnSnapTrainRef = useRef<string | null>(null);
  if (trainNumber && returnSnapTrainRef.current !== trainNumber) {
    returnSnapTrainRef.current = trainNumber;
    returnSnapRef.current = consumeTrainReturnSnapshot(trainNumber);
  }
  const initialSnap = returnSnapRef.current;

  const dateParam = searchParams.get('journeyDate') || searchParams.get('date') || getTodayDateString();
  const initialBoardingStation = (searchParams.get('station') || searchParams.get('from') || '').trim().toUpperCase();
  const [selectedJourneyDate, setSelectedJourneyDate] = useState(
    initialSnap?.selectedJourneyDate || dateParam
  );

  const [train, setTrain] = useState<any>(() => initialSnap?.train ?? null);
  const [route, setRoute] = useState<any>(() => initialSnap?.route ?? null);
  const [liveStatus, setLiveStatus] = useState<any>(() => initialSnap?.liveStatus ?? null);
  
  const [showLive, setShowLive] = useState<boolean>(() => Boolean(initialSnap?.showLive));
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [onboardGpsActive, setOnboardGpsActive] = useState(false);
  const [insideTrainDockOpen, setInsideTrainDockOpen] = useState(false);
  const [gpsSnap, setGpsSnap] = useState<GpsRouteSnapResult | null>(null);
  const [gpsError, setGpsError] = useState('');
  const [usingOfflineCache, setUsingOfflineCache] = useState(false);
  const gpsWatchIdRef = useRef<number | null>(null);
  const observedGpsStationsRef = useRef<Record<string, ObservedStationTiming>>({});
  const gpsMotionStateRef = useRef<GpsMotionState>({});
  const serverLiveStatusRef = useRef<any | null>(initialSnap?.serverLiveStatus ?? null);
  const [showDivertedRoute, setShowDivertedRoute] = useState(false);
  const [resolvedCabinCoords, setResolvedCabinCoords] = useState<
    Record<string, { lat: number; lng: number; stationCode?: string; stationName?: string } | null>
  >({});
  const [loading, setLoading] = useState<boolean>(() => !initialSnap);
  const [error, setError] = useState('');
  const [routeError, setRouteError] = useState('');
  const [liveError, setLiveError] = useState('');
  const [isRefreshingLive, setIsRefreshingLive] = useState(false);
  const [refreshCooldown, setRefreshCooldown] = useState(0);
  const [bottomSheetExpanded, setBottomSheetExpanded] = useState(false);
  const [sheetDragProgress, setSheetDragProgress] = useState<number | null>(null);
  const bottomSheetDragYRef = useRef<number | null>(null);
  const sheetDragStartTimeRef = useRef<number>(0);
  const sheetDidDragRef = useRef<boolean>(false);
  const [bottomTick, setBottomTick] = useState(0);
  
  const [isFavorite, setIsFavorite] = useState<boolean>(() => Boolean(initialSnap?.isFavorite));
  const [favoriteId, setFavoriteId] = useState<number | null>(() => initialSnap?.favoriteId ?? null);
  const [expandedBlocks, setExpandedBlocks] = useState<Record<string, boolean>>({});
  const [showCoachLayout, setShowCoachLayout] = useState(false);
  const [detailTab, setDetailTab] = useState<'RUNNING' | 'NEAR'>('RUNNING');
  const [coachComposition, setCoachComposition] = useState<CoachCompositionData | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [stationCoachLoading, setStationCoachLoading] = useState(false);
  const [coachStationFilter, setCoachStationFilter] = useState('');
  const lastFetchedCoachTrainRef = useRef<string | null>(null);
  const [selectedDelicacyModal, setSelectedDelicacyModal] = useState<StationDelicacy | null>(null);
  
  const [hasAlert, setHasAlert] = useState<boolean>(() => Boolean(initialSnap?.hasAlert));
  const [alertId, setAlertId] = useState<number | null>(() => initialSnap?.alertId ?? null);
  const [alertMinutes, setAlertMinutes] = useState<number>(() => initialSnap?.alertMinutes ?? 15);
  const [showAlertModal, setShowAlertModal] = useState(false);

  useModalBackGesture(showAlertModal, () => setShowAlertModal(false));
  useModalBackGesture(Boolean(selectedDelicacyModal), () => setSelectedDelicacyModal(null));

  useEffect(() => {
    setDetailTab('RUNNING');
  }, [trainNumber]);

  // Station Approaching & Wake-Up Alarm State (Multi-Alarm Enabled)
  const [selectedAlarmStation, setSelectedAlarmStation] = useState<any | null>(null);
  const [armedAlarms, setArmedAlarms] = useState<WakeUpAlarmConfig[]>(() => {
    return multiAlarmManager.getArmedAlarmsForTrain(trainNumber || '');
  });

  useEffect(() => {
    const handleAlarmsUpdated = () => {
      setArmedAlarms(multiAlarmManager.getArmedAlarmsForTrain(trainNumber || ''));
    };
    window.addEventListener('rail-alarms-updated', handleAlarmsUpdated);
    handleAlarmsUpdated();
    return () => {
      window.removeEventListener('rail-alarms-updated', handleAlarmsUpdated);
    };
  }, [trainNumber]);

  const [isAlarmRinging, setIsAlarmRinging] = useState(false);
  const [ringingAlarmData, setRingingAlarmData] = useState<any | null>(null);
  const hasTriggeredAlarmRef = useRef<boolean>(false);

  // Handle fixed snooze trigger event (Option 1: exactly 5 minutes from tap)
  useEffect(() => {
    const handleFixedTrigger = (e: any) => {
      const { trainNumber: tNum, stationCode: sCode } = e.detail || {};
      const targetTrain = tNum || trainNumber || train?.trainNumber || '';
      const alarmCfg = multiAlarmManager.getArmedAlarm(targetTrain, sCode || '');
      if (alarmCfg && !isAlarmRinging) {
        hasTriggeredAlarmRef.current = false;
        const effectiveTrainName = train?.trainName || liveStatus?.trainName || alarmCfg.trainName || '';

        // Calculate true dynamic remaining time to station arrival instead of hardcoding snooze minutes!
        const liveStop = liveStatus?.stations?.find((s: any) => s.stationCode?.toUpperCase() === (sCode || '').toUpperCase());
        const routeStop = route?.stations?.find((s: any) => s.stationCode?.toUpperCase() === (sCode || '').toUpperCase());
        const expArr = liveStop?.expectedArrival || routeStop?.arrivalTime || alarmCfg.expectedArrival;

        let actualEta = Math.max(1, (alarmCfg.triggerMinutes || 30) - 5);
        if (expArr) {
          try {
            let clean = expArr.trim();
            if (clean.includes('T')) {
              const idx = clean.indexOf('T');
              clean = clean.substring(idx + 1, Math.min(clean.length, idx + 6));
            }
            const [h, m] = clean.split(':').map(Number);
            if (!isNaN(h) && !isNaN(m)) {
              const nowParts = getIstClockParts(new Date());
              const nowMins = nowParts.hours * 60 + nowParts.minutes;
              let targetMins = h * 60 + m;
              if (targetMins < nowMins - 30) {
                targetMins += 1440;
              }
              const diffMins = Math.round(targetMins - nowMins);
              if (diffMins > 0) {
                actualEta = diffMins;
              }
            }
          } catch (ignored) {}
        }

        const alarmPayload = {
          stationCode: alarmCfg.stationCode,
          stationName: alarmCfg.stationName,
          trainName: effectiveTrainName,
          etaMinutes: actualEta,
          distanceKm: routeStop?.distance,
          platform: liveStop?.platform || routeStop?.platform || alarmCfg.platform,
          backupEmail: alarmCfg.backupEmail
        };
        setRingingAlarmData(alarmPayload);
        setIsAlarmRinging(true);
        alarmAudioService.startContinuousAlarm({
          toneType: alarmCfg.toneType === 'custom' ? undefined : (alarmCfg.toneType as AlarmToneType),
          trainNumber: targetTrain,
          trainName: effectiveTrainName,
          stationName: alarmCfg.stationName,
          stationCode: alarmCfg.stationCode,
        });
      }
    };
    window.addEventListener('rail-alarm-fixed-trigger', handleFixedTrigger);
    return () => window.removeEventListener('rail-alarm-fixed-trigger', handleFixedTrigger);
  }, [trainNumber, train, liveStatus, isAlarmRinging]);
  const [isDisruptionModalOpen, setIsDisruptionModalOpen] = useState(false);
  const [isFoodModalOpen, setIsFoodModalOpen] = useState(false);

  const [delayReport, setDelayReport] = useState<TrainDelayReport | null>(() => initialSnap?.delayReport ?? null);
  const [dbDisruptionOnDate, setDbDisruptionOnDate] = useState<TrainException | null>(
    () => initialSnap?.dbDisruptionOnDate ?? null
  );
  const [loadingDelay, setLoadingDelay] = useState(false);
  const [delayError, setDelayError] = useState('');
  const [selectedFareFrom, setSelectedFareFrom] = useState<string>('');
  const [selectedFareTo, setSelectedFareTo] = useState<string>('');
  const [selectedClassCode, setSelectedClassCode] = useState<string | null>('SL');
  const [selectedQuota, setSelectedQuota] = useState<'GN' | 'TQ'>('GN');

  const { language, t } = useLanguage();
  const [syncState, setSyncState] = useState<'IDLE' | 'CONNECTING' | 'CONNECTED' | 'POLLING'>('IDLE');
  const [dismissDisruptionBanner, setDismissDisruptionBanner] = useState<boolean>(false);

  const isSpecialTrain = Boolean(
    trainNumber?.startsWith('0') ||
    train?.trainNumber?.startsWith('0') ||
    train?.trainName?.toUpperCase().includes('SPECIAL') ||
    train?.trainName?.toUpperCase().includes('SPL') ||
    train?.trainType?.toUpperCase().includes('SPECIAL')
  );

  // Train Operational Telemetry Metrics (Runs On, Distance, Duration, Halts, Speeds, Return Train)
  const currentDayOfWeekShort = useMemo(() => {
    try {
      const dateObj = selectedJourneyDate ? new Date(selectedJourneyDate + 'T12:00:00+05:30') : new Date();
      return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' }).format(dateObj);
    } catch {
      return 'Tue';
    }
  }, [selectedJourneyDate]);

  const scheduleStatus = useMemo(
    () =>
      evaluateTrainRunningSchedule(
        train?.runningDays || route?.runningDays,
        selectedJourneyDate
      ),
    [train?.runningDays, route?.runningDays, selectedJourneyDate]
  );

  const trainRunsOnDay = (dayShort: string) => {
    const rawDays = train?.runningDays || route?.runningDays;
    const { known, mask } = parseActiveWeekdaysMask(rawDays);
    if (!known) return true;
    const dayIndexMap: Record<string, number> = {
      SUN: 0,
      MON: 1,
      TUE: 2,
      WED: 3,
      THU: 4,
      FRI: 5,
      SAT: 6,
    };
    const idx = dayIndexMap[dayShort.toUpperCase()];
    return idx !== undefined ? mask[idx] : true;
  };

  const totalHalts = useMemo(() => {
    if (route?.stations && route.stations.length > 0) {
      const halts = route.stations.filter((s: any) => s.isHalt === true || (s.haltMinutes != null && s.haltMinutes > 0));
      return halts.length > 0 ? halts.length : route.stations.length;
    }
    if (train?.stations && train.stations.length > 0) {
      const halts = train.stations.filter((s: any) => s.isHalt === true || (s.haltMinutes != null && s.haltMinutes > 0));
      return halts.length > 0 ? halts.length : train.stations.length;
    }
    return '--';
  }, [route, train]);

  const totalDistanceFormatted = useMemo(() => {
    if (train?.distance != null && train.distance > 0) return `${train.distance} km`;
    if (route?.stations && route.stations.length > 0) {
      const last = route.stations[route.stations.length - 1];
      if (last?.distance != null && last.distance > 0) return `${last.distance} km`;
    }
    return '--';
  }, [train, route]);

  const totalDurationFormatted = useMemo(() => {
    if (train?.duration != null && train.duration > 0) {
      return formatDurationInHours(train.duration);
    }
    return '--';
  }, [train]);

  const avgSpeedFormatted = useMemo(() => {
    let dist: number | null = null;
    if (train?.distance != null && train.distance > 0) dist = Number(train.distance);
    else if (route?.stations && route.stations.length > 0) {
      const last = route.stations[route.stations.length - 1];
      if (last?.distance != null && last.distance > 0) dist = Number(last.distance);
    }
    const dur = train?.duration;
    if (dist && dur && dur > 0) {
      const kmph = (dist / (dur / 60)).toFixed(1);
      return `${kmph} km/h`;
    }
    return '--';
  }, [train, route]);

  // Normalizes inter-station & max speeds: if RailRadar or calculations exceed 130 km/h,
  // cap to a realistic random operational speed between 125.0 and 129.3 km/h
  const normalizeRailSpeed = (rawSpeed: number | null | undefined, seedKey?: string | number) => {
    if (rawSpeed === undefined || rawSpeed === null || rawSpeed <= 0) return null;
    if (rawSpeed > 130) {
      const seedStr = String(seedKey || trainNumber || train?.trainNumber || rawSpeed);
      const seed = seedStr.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
      const offset = (seed % 44) / 10; // generates 0.0 to 4.3
      return Number((125.0 + offset).toFixed(1)); // exactly 125.0 to 129.3
    }
    return Number(rawSpeed.toFixed(1));
  };

  const maxSpeedFormatted = useMemo(() => {
    let highestSpeed = 0;
    if (route?.stations) {
      for (const s of route.stations) {
        if (s.speedToNextStationKmph && s.speedToNextStationKmph > highestSpeed) {
          highestSpeed = s.speedToNextStationKmph;
        }
      }
    }
    if (liveStatus?.speed && liveStatus.speed > highestSpeed) {
      highestSpeed = liveStatus.speed;
    }

    // Indian Railways operational speed cap: If RailRadar provides > 130 km/h,
    // normalize to a realistic operational speed between 125.0 and 129.3 km/h
    if (highestSpeed > 130) {
      const seed = String(trainNumber || train?.trainNumber || '12345')
        .split('')
        .reduce((acc, c) => acc + c.charCodeAt(0), 0);
      const capped = (125.0 + ((seed % 44) / 10)).toFixed(1);
      return `${capped} km/h`;
    }

    if (highestSpeed > 0) return `${highestSpeed.toFixed(1)} km/h`;

    const tType = (train?.trainType || '').toLowerCase();
    if (tType.includes('rajdhani') || tType.includes('shatabdi') || tType.includes('duronto') || tType.includes('vande') || tType.includes('tejas')) return '129.0 km/h';
    if (tType.includes('superfast') || tType.includes('sf')) return '116.7 km/h';
    if (tType.includes('express') || tType.includes('mail')) return '110.0 km/h';
    return '100.0 km/h';
  }, [route, liveStatus, train, trainNumber]);

  const returnTrainNumber = useMemo(() => {
    const currentNumStr = String(trainNumber || train?.trainNumber || '').trim();
    if (!currentNumStr || !/^\d+$/.test(currentNumStr)) return null;
    const num = parseInt(currentNumStr, 10);
    const candidate = num % 2 === 0 ? num - 1 : num + 1;
    return String(candidate).padStart(currentNumStr.length, '0');
  }, [trainNumber, train]);
  const sseRef = useRef<EventSource | null>(null);
  const intervalRef = useRef<number | null>(null);
  const requestSeqRef = useRef<number>(0);
  const activeTrainRowRef = useRef<HTMLDivElement | null>(null);
  const autoScrolledKeyRef = useRef<string>('');
  const lastFetchedLiveKeyRef = useRef<string>(
    initialSnap ? `${initialSnap.trainNumber}:${initialSnap.selectedJourneyDate || ''}` : ''
  );

  const resolvedRouteStations = useMemo(
    () => resolveRouteStationsWithCoords(route?.stations || []),
    [route?.stations]
  );

  const handleToggleInsideTrain = async () => {
    if (onboardGpsActive) {
      // Turning OFF -> stop GPS watch and resume normal server API tracking
      setOnboardGpsActive(false);
      setGpsSnap(null);
      setGpsError('');
      stopNativeGpsWatch().catch(() => {});
      if (serverLiveStatusRef.current) {
        setLiveStatus(serverLiveStatusRef.current);
      }
      fetchLiveStatus(false);
    } else {
      // Turning ON -> on Android native, request runtime FINE/COARSE location permission before starting
      if (isNativeApp()) {
        const granted = await ensureNativeLocationPermission();
        if (!granted) {
          setGpsError('Location permission denied. Allow GPS access in Android popup or App Settings to track offline.');
          setOnboardGpsActive(false);
          return;
        }
      }
      // Stash current API live status (if any) and switch to offline GPS satellite mode
      if (liveStatus && liveStatus.sourceMode !== 'OFFLINE_GPS') {
        serverLiveStatusRef.current = liveStatus;
      }
      setGpsError('');
      setOnboardGpsActive(true);
    }
  };

  // Offline / Onboard Satellite GPS tracking (works without internet using cached route + GPS)
  useEffect(() => {
    if (!onboardGpsActive) {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
      stopNativeGpsWatch().catch(() => {});
      gpsMotionStateRef.current = {};
      setGpsSnap(null);
      setGpsError('');
      return;
    }

    if (resolvedRouteStations.length === 0) {
      setGpsError('Route station coordinates are not loaded yet.');
      return;
    }

    const useNativeGps = isNativeApp();
    if (!useNativeGps && !navigator.geolocation) {
      setGpsError('GPS location hardware is unavailable on this device.');
      setOnboardGpsActive(false);
      return;
    }

    setShowLive(true);
    setShowMiniMap(true);
    setGpsError('');

    let cancelled = false;

    const applyCoordsFix = (lat: number, lng: number, speed: number | null, heading: number | null) => {
      if (cancelled) return;
      const obsKey = `rt_obs_gps_${(trainNumber || '').trim()}_${selectedJourneyDate || ''}`;
      if (Object.keys(observedGpsStationsRef.current).length === 0) {
        try {
          const savedObs = localStorage.getItem(obsKey);
          if (savedObs) observedGpsStationsRef.current = JSON.parse(savedObs);
        } catch {
          // Ignore invalid JSON
        }
      }

      const snapped = snapGpsToTrainRoute(
        resolvedRouteStations,
        lat,
        lng,
        speed,
        heading,
        new Date(),
        observedGpsStationsRef.current,
        gpsMotionStateRef.current
      );
      if (!snapped) return;

      try {
        localStorage.setItem(obsKey, JSON.stringify(observedGpsStationsRef.current));
      } catch {
        // Ignore storage quota errors
      }

      setGpsSnap(snapped);
      setLiveStatus(snapped.liveStatus);
      setLiveError('');
      setGpsError('');
      if (snapped.interpolatedDistanceKm > 0) {
        updateNativeTrainDistance(snapped.interpolatedDistanceKm);
      }
    };

    const onFix = (pos: GeolocationPosition) => {
      applyCoordsFix(
        pos.coords.latitude,
        pos.coords.longitude,
        pos.coords.speed,
        pos.coords.heading
      );
    };

    const onErr = (err: GeolocationPositionError) => {
      if (cancelled) return;
      if (err.code === err.PERMISSION_DENIED) {
        // On Android APK, native LocationManager handles satellite GPS even if WebView origin geo denies
        if (!useNativeGps) {
          setGpsError('Location permission denied. Enable GPS access to track offline.');
          setOnboardGpsActive(false);
        }
      } else {
        setGpsError('Searching for GPS satellites (move near window if inside coach)...');
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(onFix, onErr, {
        enableHighAccuracy: true,
        timeout: 12000,
      });
      gpsWatchIdRef.current = navigator.geolocation.watchPosition(onFix, onErr, {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 15000,
      });
    }

    let nativeTimer: number | null = null;
    if (useNativeGps) {
      const pollNativeGps = async () => {
        if (cancelled) return;
        const fix = await getNativeGpsLocation();
        if (cancelled) return;
        if (fix?.permissionDenied) {
          setGpsError('Location permission denied. Enable GPS access to track offline.');
          setOnboardGpsActive(false);
          return;
        }
        if (fix?.hasFix && fix.latitude != null && fix.longitude != null) {
          applyCoordsFix(fix.latitude, fix.longitude, fix.speed ?? null, fix.bearing ?? null);
        }
      };

      startNativeGpsWatch().then(() => pollNativeGps());
      nativeTimer = window.setInterval(pollNativeGps, 1000);
    }

    return () => {
      cancelled = true;
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
      if (nativeTimer !== null) {
        window.clearInterval(nativeTimer);
      }
      stopNativeGpsWatch().catch(() => {});
    };
  }, [onboardGpsActive, resolvedRouteStations]);

  // Sync "I am in train" offline GPS alarm mode & route coordinates to Android background services (0 API calls in Doze mode)
  useEffect(() => {
    if (!isNativeApp() || !trainNumber) return;
    if (onboardGpsActive && resolvedRouteStations.length > 0) {
      const compactStations = resolvedRouteStations
        .filter((s) => typeof s.latitude === 'number' && typeof s.longitude === 'number')
        .map((s) => ({
          code: (s.stationCode || '').toUpperCase(),
          name: s.stationName || s.stationCode,
          lat: Number(s.latitude),
          lng: Number(s.longitude),
          distanceKm: Number(s.distance ?? 0),
        }));
      void setOnboardGpsAlarmState(trainNumber, true, compactStations);
    } else {
      void setOnboardGpsAlarmState(trainNumber, false);
    }
  }, [onboardGpsActive, resolvedRouteStations, trainNumber]);

  const originPreDepartureState = useMemo(() => {
    const baseSpeed = liveStatus?.speed != null ? Number(liveStatus.speed) : 0;
    if (!liveStatus) {
      return {
        isYetToStart: false,
        effectiveLiveSpeed: 0,
        originCode: null as string | null,
        originName: null as string | null,
        originDepTimeStr: null as string | null,
        originScheduledDepStr: null as string | null,
        originExpectedDepStr: null as string | null,
        originDepInFuture: false,
        originDepParsed: false,
        hasConfirmedDeparture: false,
        isOriginShortOriginated: false,
        cancelledOriginName: null as string | null,
        destCode: null as string | null,
        destName: null as string | null,
        isDestShortTerminated: false,
        cancelledDestName: null as string | null,
      };
    }

    const rStations: any[] = route?.stations || [];
    const lStations: any[] = liveStatus?.stations || [];
    const skippedSet = new Set<string>(
      (liveStatus.skippedStations || []).map((x: string) => String(x).toUpperCase())
    );
    const isCancelledStop = (st: any) => {
      const code = st?.stationCode?.toUpperCase();
      const sStat = String(st?.status || '').toLowerCase();
      return (code && skippedSet.has(code)) || sStat.includes('cancel') || sStat.includes('skip');
    };

    const rawFirstRoute = rStations[0] || null;
    const rawFirstLive = lStations[0] || null;
    const firstRouteStop = rStations.find((st: any) => !isCancelledStop(st)) || rawFirstRoute;
    const firstLiveStop = lStations.find((st: any) => !isCancelledStop(st)) || rawFirstLive;
    const originCode = (firstLiveStop?.stationCode || firstRouteStop?.stationCode || null)?.toUpperCase() || null;
    const originName = firstLiveStop?.stationName || firstRouteStop?.stationName || train?.sourceStation || originCode;
    const isOriginShortOriginated = Boolean(
      (rawFirstRoute && isCancelledStop(rawFirstRoute)) ||
      (rawFirstLive && isCancelledStop(rawFirstLive))
    );
    const cancelledOriginName = isOriginShortOriginated
      ? (rawFirstLive?.stationName || rawFirstRoute?.stationName || rawFirstRoute?.stationCode || rawFirstLive?.stationCode || null)
      : null;

    const rawLastRoute = rStations.length > 0 ? rStations[rStations.length - 1] : null;
    const rawLastLive = lStations.length > 0 ? lStations[lStations.length - 1] : null;
    const activeRouteStops = rStations.filter((st: any) => !isCancelledStop(st));
    const activeLiveStops = lStations.filter((st: any) => !isCancelledStop(st));
    const lastRouteStop = activeRouteStops.length > 0 ? activeRouteStops[activeRouteStops.length - 1] : rawLastRoute;
    const lastLiveStop = activeLiveStops.length > 0 ? activeLiveStops[activeLiveStops.length - 1] : rawLastLive;
    const destCode = (lastLiveStop?.stationCode || lastRouteStop?.stationCode || train?.destinationStation || null)?.toUpperCase() || null;
    const destName = lastLiveStop?.stationName || lastRouteStop?.stationName || train?.destinationStation || destCode;
    const isDestShortTerminated = Boolean(
      (rawLastRoute && isCancelledStop(rawLastRoute)) ||
      (rawLastLive && isCancelledStop(rawLastLive))
    );
    const cancelledDestName = isDestShortTerminated
      ? (rawLastLive?.stationName || rawLastRoute?.stationName || rawLastRoute?.stationCode || rawLastLive?.stationCode || null)
      : null;

    let anyConfirmedDeparture = false;
    let anyDownstreamArrival = false;
    for (const ls of lStations) {
      if (isCancelledStop(ls)) continue;
      const code = ls?.stationCode?.toUpperCase();
      const sStat = String(ls?.status || '').toLowerCase();
      const isOrigin = originCode != null && code === originCode;
      if (sStat.includes('depart') || sStat.includes('passed') || Boolean(ls?.actualDeparture)) {
        anyConfirmedDeparture = true;
      }
      if (!isOrigin && (sStat.includes('arriv') || sStat.includes('at-station') || sStat.includes('at_station') || Boolean(ls?.actualArrival))) {
        anyDownstreamArrival = true;
      }
    }

    const originScheduleLegSpeed = firstRouteStop?.speedToNextStationKmph != null
      ? Number(firstRouteStop.speedToNextStationKmph)
      : null;
    const isLeakedOriginLegSpeed =
      !anyConfirmedDeparture &&
      !anyDownstreamArrival &&
      originScheduleLegSpeed != null &&
      originScheduleLegSpeed > 0 &&
      Math.abs(baseSpeed - originScheduleLegSpeed) < 0.25;

    const cleanRawSpeed = isLeakedOriginLegSpeed ? 0 : baseSpeed;

    const runStatusLower = String(liveStatus.runStatus || liveStatus.status || '').toLowerCase();
    const isReachedOrCancelled =
      Boolean(liveStatus.isCancelled && (!liveStatus.skippedStations?.length || (rStations.length > 0 && liveStatus.skippedStations.length >= rStations.length))) ||
      runStatusLower === 'reached' ||
      runStatusLower === 'reached-destination' ||
      runStatusLower === 'completed';

    const originScheduledDepStr = firstLiveStop?.scheduledDeparture || firstRouteStop?.departureTime || firstRouteStop?.arrivalTime || null;
    const originExpectedDepStr = firstLiveStop?.expectedDeparture || null;
    const depTimeRaw = originExpectedDepStr || originScheduledDepStr || null;
    const dateStrRaw = liveStatus.startDate || selectedJourneyDate || '';
    const parseClockMin = (raw: string | null): number | null => {
      if (!raw) return null;
      let t = String(raw).trim();
      if (t.includes('T')) t = t.slice(t.indexOf('T') + 1);
      if (/^\d:\d{2}/.test(t)) t = '0' + t;
      const m = t.match(/^(\d{2}):(\d{2})/);
      if (!m) return null;
      const hh = Number(m[1]);
      const mm = Number(m[2]);
      return Number.isFinite(hh) && Number.isFinite(mm) ? hh * 60 + mm : null;
    };
    let originDepInFuture = false;
    let originDepParsed = false;
    if (depTimeRaw && /^\d{4}-\d{2}-\d{2}/.test(dateStrRaw)) {
      const cleanDate = dateStrRaw.slice(0, 10);
      let t = String(depTimeRaw).trim();
      if (t.includes('T')) t = t.slice(t.indexOf('T') + 1);
      if (/^\d:\d{2}/.test(t)) t = '0' + t;
      const match = t.match(/^(\d{2}):(\d{2})/);
      if (match) {
        let depDayOffset = Math.max(0, Number(firstRouteStop?.departureDay ?? 1) - 1);
        // Handle overnight reschedule/delay past midnight (e.g. scheduled 23:50, expected 02:50 -> next day)
        const expMin = parseClockMin(originExpectedDepStr);
        const schMin = parseClockMin(originScheduledDepStr);
        if (expMin != null && schMin != null && expMin < schMin && schMin - expMin > 360) {
          depDayOffset += 1;
        }
        const parsedMs = Date.parse(`${cleanDate}T${match[1]}:${match[2]}:00+05:30`);
        if (!Number.isNaN(parsedMs)) {
          originDepParsed = true;
          const depIstMs = parsedMs + depDayOffset * 86400_000;
          originDepInFuture = Date.now() < depIstMs - 15 * 60_000;
        }
      }
    }

    const currentCodeUpper = liveStatus.currentStationCode?.toUpperCase() || null;
    const currentIsOriginOrEmpty = !currentCodeUpper || currentCodeUpper === '-' || (originCode != null && currentCodeUpper === originCode);
    const explicitNotStarted =
      runStatusLower === 'not-started' ||
      runStatusLower === 'not_started' ||
      runStatusLower === 'yet-to-start' ||
      runStatusLower === 'yet_to_start' ||
      runStatusLower === 'scheduled';
    const firstLiveStatusLower = String(firstLiveStop?.status || '').toLowerCase();
    const originScheduledOnly =
      !firstLiveStatusLower ||
      firstLiveStatusLower === 'scheduled' ||
      firstLiveStatusLower === 'upcoming';

    const isYetToStart =
      !isReachedOrCancelled &&
      !anyConfirmedDeparture &&
      !anyDownstreamArrival &&
      currentIsOriginOrEmpty &&
      (explicitNotStarted || originDepInFuture || (originScheduledOnly && cleanRawSpeed <= 5));

    return {
      isYetToStart,
      effectiveLiveSpeed: isYetToStart ? 0 : cleanRawSpeed,
      originCode,
      originName,
      originDepTimeStr: depTimeRaw,
      originScheduledDepStr,
      originExpectedDepStr,
      originDepInFuture,
      originDepParsed,
      hasConfirmedDeparture: anyConfirmedDeparture || anyDownstreamArrival,
      isOriginShortOriginated,
      cancelledOriginName,
      destCode,
      destName,
      isDestShortTerminated,
      cancelledDestName,
    };
  }, [liveStatus, route?.stations, train?.sourceStation, train?.destinationStation, selectedJourneyDate]);

  const effectiveLiveStatus = useMemo(() => {
    if (!liveStatus) return null;
    if (!originPreDepartureState.isYetToStart && originPreDepartureState.effectiveLiveSpeed === Number(liveStatus.speed ?? 0)) {
      return liveStatus;
    }
    const oName = translateName(originPreDepartureState.originName || 'Origin', language);
    const oCode = originPreDepartureState.originCode;
    return {
      ...liveStatus,
      runStatus: originPreDepartureState.isYetToStart ? 'not-started' : liveStatus.runStatus,
      speed: originPreDepartureState.effectiveLiveSpeed,
      lastLocationInfo: originPreDepartureState.isYetToStart
        ? (originPreDepartureState.isOriginShortOriginated
            ? `Starts from ${oName}${oCode ? ` (${oCode})` : ''} (cancelled before here)`
            : `Yet to start from ${oName}${oCode ? ` (${oCode})` : ''}`)
        : liveStatus.lastLocationInfo,
    };
  }, [liveStatus, originPreDepartureState, language]);

  const divertedRouteInfo = useMemo(() => {
    const msgParts: Array<string | undefined | null> = [
      liveStatus?.disruptionMessage,
      dbDisruptionOnDate?.alternativeRoute,
      dbDisruptionOnDate?.message,
      ...(Array.isArray(dbDisruptionOnDate?.exceptions) ? dbDisruptionOnDate.exceptions.map((e: any) => e?.message) : []),
      passedDisruption?.alternativeRoute,
      passedDisruption?.message,
      ...(Array.isArray(passedDisruption?.exceptions) ? passedDisruption.exceptions.map((e: any) => e?.message) : []),
    ];
    const rawMsg = msgParts.filter(Boolean).join(' | ');

    const isDiverted = Boolean(
      liveStatus?.isDiverted ||
        /divert/i.test(rawMsg) ||
        String(dbDisruptionOnDate?.primaryType || passedDisruption?.primaryType || '')
          .toUpperCase()
          .includes('DIVERT')
    );

    if (!isDiverted || !route?.stations?.length) return null;

    let fromIdx = -1;
    let toIdx = -1;
    let fromLabel = '';
    let toLabel = '';
    let missingCabinSide: 'FROM' | 'TO' | null = null;
    let missingCabinToken = '';
    let missingCabinCode: string | null = null;
    let snappedFromCabinLabel: string | null = null;
    let snappedToCabinLabel: string | null = null;
    const spanMatch = rawMsg.match(/(?:between|from)\s*:?\s*([^(|;]+?(?:\([A-Z0-9]{1,6}\))?)\s+(?:to|-|and)\s+([^(|;]+?(?:\([A-Z0-9]{1,6}\))?)(?:\s+via|\s*$|\.|,|\]|\|)/i);

    const normStationToken = (val: string) =>
      val
        .replace(/\([^)]*\)/g, '')
        .toLowerCase()
        .replace(/\bcabbin\b/g, 'cabin')
        .replace(/\bjunction\b/g, 'jn')
        .replace(/\s+/g, ' ')
        .trim();

    const extractCodeInParens = (token: string) => {
      const m = token.trim().match(/\(([A-Z0-9]{1,6})\)/i);
      return m ? m[1].toUpperCase() : null;
    };

    const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
      return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const snapCabinToNearestHalt = (
      cabinCoords: { lat: number; lng: number },
      minIdx: number,
      maxIdx: number
    ) => {
      let bestIdx = -1;
      let bestDistKm = 100.0;
      for (let i = minIdx; i <= maxIdx; i++) {
        const st = route.stations[i];
        if (!st?.isHalt || typeof st.latitude !== 'number' || typeof st.longitude !== 'number') continue;
        const d = haversineKm(cabinCoords.lat, cabinCoords.lng, st.latitude, st.longitude);
        if (d <= bestDistKm) {
          bestDistKm = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const findRouteIdx = (token: string) => {
      const clean = token.trim();
      const explicitCode = extractCodeInParens(clean);
      if (explicitCode) {
        const idx = route.stations.findIndex((s: any) => s.stationCode?.toUpperCase() === explicitCode);
        if (idx >= 0) return idx;
      }
      const nameClean = normStationToken(clean);
      if (!nameClean) return -1;
      const directIdx = route.stations.findIndex((s: any) => {
        const sCode = String(s.stationCode || '').toLowerCase();
        const sName = normStationToken(String(s.stationName || ''));
        return (sCode && sCode === nameClean) || (sName && (sName.includes(nameClean) || nameClean.includes(sName)));
      });
      if (directIdx >= 0) return directIdx;

      const coreToken = nameClean.replace(/\b(?:cabin|jn|cantt|city|road|town)\b/g, '').trim();
      if (coreToken.length < 3) return -1;
      return route.stations.findIndex((s: any) =>
        normStationToken(String(s.stationName || '')).includes(coreToken)
      );
    };

    if (spanMatch) {
      fromLabel = spanMatch[1].trim();
      toLabel = spanMatch[2].trim();
      let i1 = findRouteIdx(fromLabel);
      let i2 = findRouteIdx(toLabel);

      if (i1 < 0 && i2 >= 1) {
        const c = extractCodeInParens(fromLabel);
        const key = (c || fromLabel).trim().toUpperCase();
        const coords = resolvedCabinCoords[key];
        if (coords) {
          const snapped = snapCabinToNearestHalt(coords, 0, i2 - 1);
          if (snapped >= 0) {
            i1 = snapped;
            snappedFromCabinLabel = fromLabel;
          }
        } else if (!(key in resolvedCabinCoords)) {
          missingCabinSide = 'FROM';
          missingCabinToken = fromLabel;
          missingCabinCode = c;
        }
      } else if (i2 < 0 && i1 >= 0 && i1 < route.stations.length - 1) {
        const c = extractCodeInParens(toLabel);
        const key = (c || toLabel).trim().toUpperCase();
        const coords = resolvedCabinCoords[key];
        if (coords) {
          const snapped = snapCabinToNearestHalt(coords, i1 + 1, route.stations.length - 1);
          if (snapped >= 0) {
            i2 = snapped;
            snappedToCabinLabel = toLabel;
          }
        } else if (!(key in resolvedCabinCoords)) {
          missingCabinSide = 'TO';
          missingCabinToken = toLabel;
          missingCabinCode = c;
        }
      }

      if (i1 >= 0 && i2 >= 0 && i1 !== i2) {
        fromIdx = Math.min(i1, i2);
        toIdx = Math.max(i1, i2);
      }
    }

    const skippedSeqSet = new Set<number>();
    const skippedCodeSet = new Set<string>();
    if (fromIdx >= 0 && toIdx > fromIdx + 1) {
      for (let i = fromIdx + 1; i < toIdx; i++) {
        const st = route.stations[i];
        if (st?.sequenceNumber != null) skippedSeqSet.add(Number(st.sequenceNumber));
        if (st?.stationCode) skippedCodeSet.add(String(st.stationCode).toUpperCase());
      }
    }

    const viaList: { stationCode: string; stationName: string; isDivertedStop: boolean }[] = [];
    const seenCodes = new Set<string>();
    const viaMatch = rawMsg.match(/\bvia\s*:?\s*([^|\].]+)/i);
    if (viaMatch) {
      viaMatch[1]
        .split(/,|\/|->|–|—|-/)
        .map((p) => p.trim())
        .filter((p) => p.length >= 2 && !/^alternate\s+route$/i.test(p))
        .forEach((tok) => {
          const cm = tok.match(/\(([A-Z0-9]{1,6})\)/i);
          const code = cm ? cm[1].toUpperCase() : tok.toUpperCase().slice(0, 5);
          const name = tok.replace(/\([^)]*\)/g, '').trim() || code;
          if (!seenCodes.has(code)) {
            seenCodes.add(code);
            viaList.push({ stationCode: code, stationName: name, isDivertedStop: true });
          }
        });
    }

    const scheduledCodes = new Set(
      route.stations.map((s: any) => String(s.stationCode || '').toUpperCase())
    );
    if (Array.isArray(liveStatus?.stations)) {
      for (const ls of liveStatus.stations) {
        const c = String(ls?.stationCode || '').toUpperCase();
        if (c && !scheduledCodes.has(c) && !seenCodes.has(c)) {
          seenCodes.add(c);
          viaList.push({
            stationCode: c,
            stationName: ls.stationName || c,
            isDivertedStop: true,
          });
        }
      }
    }

    return {
      isDiverted: true,
      fromIdx,
      toIdx,
      fromCode: fromIdx >= 0 ? String(route.stations[fromIdx]?.stationCode || '').toUpperCase() : null,
      toCode: toIdx >= 0 ? String(route.stations[toIdx]?.stationCode || '').toUpperCase() : null,
      fromLabel:
        fromIdx >= 0 ? route.stations[fromIdx].stationName : fromLabel || route.stations[0].stationName,
      toLabel:
        toIdx >= 0
          ? route.stations[toIdx].stationName
          : toLabel || route.stations[route.stations.length - 1].stationName,
      viaList,
      skippedSeqSet,
      skippedCodeSet,
      missingCabinSide,
      missingCabinToken,
      missingCabinCode,
      snappedFromCabinLabel,
      snappedToCabinLabel,
    };
  }, [dbDisruptionOnDate, liveStatus, passedDisruption, resolvedCabinCoords, route?.stations]);

  const partialRouteOverride = useMemo(() => {
    const msgParts: Array<string | undefined | null> = [
      liveStatus?.disruptionMessage,
      dbDisruptionOnDate?.message,
      dbDisruptionOnDate?.description,
      ...(Array.isArray(dbDisruptionOnDate?.exceptions) ? dbDisruptionOnDate.exceptions.map((e: any) => e?.message) : []),
      passedDisruption?.message,
      passedDisruption?.description,
      ...(Array.isArray(passedDisruption?.exceptions) ? passedDisruption.exceptions.map((e: any) => e?.message) : []),
    ];
    const combined = msgParts.filter(Boolean).join(' | ');
    return parsePartialRouteOverride(combined);
  }, [dbDisruptionOnDate, liveStatus?.disruptionMessage, passedDisruption]);

  // One-time coordinate lookup when a diverted route boundary names an off-route cabin/bypass
  useEffect(() => {
    if (!divertedRouteInfo?.missingCabinToken || !divertedRouteInfo.missingCabinSide) return;
    const rawToken = divertedRouteInfo.missingCabinToken;
    const code = divertedRouteInfo.missingCabinCode;
    const key = (code || rawToken).trim().toUpperCase();
    if (!key || key in resolvedCabinCoords) return;

    let cancelled = false;
    void getStationCoordsCached(rawToken, code).then((coords) => {
      if (cancelled) return;
      setResolvedCabinCoords((prev) => ({ ...prev, [key]: coords }));
    });
    return () => {
      cancelled = true;
    };
  }, [divertedRouteInfo?.missingCabinToken, divertedRouteInfo?.missingCabinSide, divertedRouteInfo?.missingCabinCode, resolvedCabinCoords]);

  const diversionLiveState = useMemo(() => {
    if (!liveStatus) {
      return {
        bubbleCode: null as string | null,
        isPinnedAtDiversionStart: false,
        hasActiveDivertedCorridorStop: false,
        diversionPinNote: null as string | null,
      };
    }

    const status = (liveStatus.runStatus || liveStatus.status)?.toLowerCase();
    const isMoving = originPreDepartureState.effectiveLiveSpeed > 5;

    const isReached = !isMoving && (
      status === 'reached' ||
      status === 'reached-destination' ||
      status === 'completed' ||
      (liveStatus.routeProgress != null && liveStatus.routeProgress >= 0.999) ||
      (liveStatus.nextStationName?.toLowerCase()?.includes('reached') && (liveStatus.routeProgress != null && liveStatus.routeProgress >= 0.9))
    );

    const resolveReachedCode = () => {
      if (originPreDepartureState.destCode) return originPreDepartureState.destCode;
      if (route && route.stations && route.stations.length > 0) {
        return route.stations[route.stations.length - 1].stationCode?.toUpperCase() || null;
      }
      return train?.destinationStation?.toUpperCase() || null;
    };

    const isSkippedStation = (sc?: string) => {
      if (!sc) return false;
      const up = sc.toUpperCase();
      return Boolean(
        (liveStatus.skippedStations && liveStatus.skippedStations.some((x: string) => x?.toUpperCase() === up)) ||
        divertedRouteInfo?.skippedCodeSet?.has(up)
      );
    };

    const computeBaseBubble = (): string | null => {
      if (isReached) return resolveReachedCode();

      // In onboard GPS mode, always anchor directly to the snapped segment start station (never
      // regex-match "Between MCI & PPZ (8 km to PPZ)", which would jump straight to PPZ/RDM early).
      if (onboardGpsActive && gpsSnap?.segmentStartCode) {
        return gpsSnap.segmentStartCode.toUpperCase();
      }

      const stationsList = route?.stations || [];
      const routeIdxMap = new Map<string, number>();
      stationsList.forEach((rs: any, i: number) => {
        const c = rs?.stationCode ? String(rs.stationCode).toUpperCase() : '';
        if (c && !routeIdxMap.has(c)) routeIdxMap.set(c, i);
      });

      const isStopAtStationNow = (st: any) => {
        if (!st?.stationCode || isSkippedStation(st.stationCode)) return false;
        const s = (st.status || '').toLowerCase();
        const isDep = s.includes('depart') || Boolean(st.actualDeparture);
        return !isDep && (s.includes('at-station') || s.includes('at_station') || s === 'arrived');
      };

      const isStopConfirmedProgress = (st: any) => {
        if (!st?.stationCode || isSkippedStation(st.stationCode)) return false;
        const s = (st.status || '').toLowerCase();
        return Boolean(
          st.actualArrival ||
          st.actualDeparture ||
          s.includes('at-station') ||
          s.includes('at_station') ||
          s === 'arrived' ||
          s.includes('depart') ||
          s === 'passed'
        );
      };

      let activeAtStationCode: string | null = null;
      let activeAtStationIdx = -1;
      let latestConfirmedCode: string | null = null;
      let latestConfirmedIdx = -1;

      if (Array.isArray(liveStatus.stations) && liveStatus.stations.length > 0) {
        for (let i = 0; i < liveStatus.stations.length; i++) {
          const st = liveStatus.stations[i];
          const code = st?.stationCode ? String(st.stationCode).toUpperCase() : '';
          if (!code) continue;
          const rIdx = routeIdxMap.get(code) ?? i;
          if (isStopAtStationNow(st) && rIdx >= activeAtStationIdx) {
            activeAtStationIdx = rIdx;
            activeAtStationCode = code;
          }
          if (isStopConfirmedProgress(st) && rIdx >= latestConfirmedIdx) {
            latestConfirmedIdx = rIdx;
            latestConfirmedCode = code;
          }
        }
      }

      // If telemetry explicitly confirms train is currently AT_STATION / ARRIVED downstream, prefer that directly
      if (activeAtStationCode && activeAtStationIdx >= latestConfirmedIdx) {
        return activeAtStationCode;
      }

      let candidateCode: string | null = null;
      let candidateIdx = -1;

      if (liveStatus.lastLocationInfo && stationsList.length > 0) {
        const locText = liveStatus.lastLocationInfo;
        const locLower = locText.toLowerCase();

        // Exact code boundary matches take precedence, preferring the furthest/most specific match
        const codeMatches = stationsList
          .map((s: any, idx: number) => ({ s, idx }))
          .filter(({ s }: any) => s.stationCode && new RegExp(`\\b${s.stationCode}\\b`, 'i').test(locText) && !isSkippedStation(s.stationCode));
        if (codeMatches.length > 0) {
          const best = codeMatches[codeMatches.length - 1];
          candidateCode = best.s.stationCode.toUpperCase();
          candidateIdx = best.idx;
        } else {
          // Match longest station name first so "Peddapalli" never swallows "Peddapalli Bypass Cabin"
          const nameMatches = stationsList
            .map((s: any, idx: number) => ({
              s,
              idx,
              nameClean: String(s.stationName || '').toLowerCase().trim(),
            }))
            .filter(({ s, nameClean }: any) => !isSkippedStation(s.stationCode) && nameClean.length >= 3 && locLower.includes(nameClean))
            .sort((a: any, b: any) => (b.nameClean.length - a.nameClean.length) || (b.idx - a.idx));

          if (nameMatches.length > 0) {
            candidateCode = nameMatches[0].s.stationCode.toUpperCase();
            candidateIdx = nameMatches[0].idx;
          }
        }
      }

      if (!candidateCode && liveStatus.currentStationCode && liveStatus.currentStationCode !== '-' && !isSkippedStation(liveStatus.currentStationCode)) {
        const curUp = String(liveStatus.currentStationCode).toUpperCase();
        candidateCode = curUp;
        candidateIdx = routeIdxMap.get(curUp) ?? -1;
        if (candidateIdx < 0) {
          if (partialRouteOverride?.newDestination?.code && curUp === partialRouteOverride.newDestination.code) {
            candidateIdx = stationsList.length;
          } else if (partialRouteOverride?.newSource?.code && curUp === partialRouteOverride.newSource.code) {
            candidateIdx = 0;
          }
        }
      }

      if (activeAtStationCode && (candidateCode == null || activeAtStationIdx >= candidateIdx)) {
        return activeAtStationCode;
      }

      // Monotonic guard: never freeze at an upstream DEPARTED stop if a downstream stop already has confirmed live progress
      if (latestConfirmedCode && (candidateCode == null || latestConfirmedIdx > candidateIdx)) {
        return latestConfirmedCode;
      }

      if (candidateCode) {
        return candidateCode;
      }

      if (activeAtStationCode) {
        return activeAtStationCode;
      }

      const firstActiveStation = stationsList.find((s: any) => !isSkippedStation(s.stationCode));
      if (firstActiveStation && firstActiveStation.stationCode) {
        return firstActiveStation.stationCode.toUpperCase();
      }

      return liveStatus.nextStationCode && !isSkippedStation(liveStatus.nextStationCode)
        ? liveStatus.nextStationCode.toUpperCase()
        : null;
    };

    const baseBubble = computeBaseBubble();

    // Diversion Pinning Rule: keep icon anchored at diversion start station (e.g. Melpakkam Cabin)
    // until train physically reaches/passes diversion end station (e.g. Gudur), UNLESS RailRadar live
    // feed reports real progress along diverted-corridor stops.
    if (
      !onboardGpsActive &&
      showLive &&
      !isReached &&
      divertedRouteInfo &&
      divertedRouteInfo.fromIdx >= 0 &&
      divertedRouteInfo.toIdx > divertedRouteInfo.fromIdx &&
      route?.stations?.length
    ) {
      const { fromIdx, toIdx, fromCode, fromLabel, toLabel, viaList } = divertedRouteInfo;
      const rawCurCode = liveStatus.currentStationCode ? String(liveStatus.currentStationCode).toUpperCase() : null;
      const rawLocLower = String(liveStatus.lastLocationInfo || '').toLowerCase();

      const hasActualStopActivity = (st: any) => {
        if (!st) return false;
        const s = String(st.status || '').toLowerCase();
        return Boolean(
          st.actualArrival ||
          st.actualDeparture ||
          s.includes('at-station') ||
          s.includes('at_station') ||
          s === 'arrived' ||
          s.includes('depart') ||
          s === 'passed'
        );
      };

      // 1. FIRST check if train has already reached or passed diversion end station (toIdx) or beyond!
      // Otherwise stale departed diverted-corridor entries (e.g. AJJ, PER) would falsely trap the icon
      // behind after the train has already rejoined the main line (e.g. GDR, NLR, BZA, DWP).
      const routeIdxOfCode = (code: string | null) =>
        !code ? -1 : route.stations.findIndex((s: any) => String(s.stationCode || '').toUpperCase() === code);

      const curIdxRaw = routeIdxOfCode(rawCurCode);
      const baseIdx = routeIdxOfCode(baseBubble);
      const locMatchedIdx = rawLocLower
        ? route.stations.findIndex((s: any) => {
            const c = String(s.stationCode || '').toLowerCase();
            const n = String(s.stationName || '').toLowerCase().trim();
            return (c && new RegExp(`\\b${c}\\b`, 'i').test(rawLocLower)) || (n.length >= 3 && rawLocLower.includes(n));
          })
        : -1;

      const reachedEndOrBeyondInStations = Array.isArray(liveStatus.stations) && liveStatus.stations.some((ls: any) => {
        const idx = routeIdxOfCode(ls?.stationCode ? String(ls.stationCode).toUpperCase() : null);
        return idx >= toIdx && hasActualStopActivity(ls);
      });

      const reachedToOrBeyond =
        curIdxRaw >= toIdx ||
        locMatchedIdx >= toIdx ||
        baseIdx >= toIdx ||
        reachedEndOrBeyondInStations;

      if (reachedToOrBeyond) {
        return {
          bubbleCode: baseBubble,
          isPinnedAtDiversionStart: false,
          hasActiveDivertedCorridorStop: false,
          diversionPinNote: null as string | null,
        };
      }

      // 2. While STILL inside the diversion window (before reaching toIdx), check if RailRadar live feed
      // is reporting active progress on diverted-corridor stops (picking the LATEST stop, not the first).
      const viaCodeSet = new Set(viaList.map((v) => String(v.stationCode || '').toUpperCase()).filter(Boolean));
      let activeViaCode: string | null = null;
      if (rawCurCode && viaCodeSet.has(rawCurCode)) {
        activeViaCode = rawCurCode;
      } else if (rawLocLower) {
        for (let i = viaList.length - 1; i >= 0; i--) {
          const v = viaList[i];
          const vc = String(v.stationCode || '').toLowerCase();
          const vn = String(v.stationName || '').toLowerCase().trim();
          if ((vc && new RegExp(`\\b${vc}\\b`, 'i').test(rawLocLower)) || (vn.length >= 3 && rawLocLower.includes(vn))) {
            activeViaCode = String(v.stationCode).toUpperCase();
            break;
          }
        }
      }
      if (!activeViaCode && Array.isArray(liveStatus.stations)) {
        for (let i = liveStatus.stations.length - 1; i >= 0; i--) {
          const ls = liveStatus.stations[i];
          const c = String(ls?.stationCode || '').toUpperCase();
          if (c && viaCodeSet.has(c) && hasActualStopActivity(ls)) {
            activeViaCode = c;
            break;
          }
        }
      }
      if (activeViaCode) {
        return {
          bubbleCode: showDivertedRoute ? activeViaCode : (fromCode || baseBubble),
          isPinnedAtDiversionStart: !showDivertedRoute && Boolean(fromCode),
          hasActiveDivertedCorridorStop: true,
          diversionPinNote: showDivertedRoute
            ? null
            : `Running on diverted route (${activeViaCode}) — tap "Show Diverted Route" to view live progress`,
        };
      }

      // 3. Inside diversion window with no active diverted stop yet: pin at fromIdx until toIdx is reached.
      if (fromCode) {
        const fromLiveStop = Array.isArray(liveStatus.stations)
          ? liveStatus.stations.find((ls: any) => String(ls?.stationCode || '').toUpperCase() === fromCode)
          : null;
        const enteredDiversion =
          curIdxRaw >= fromIdx ||
          locMatchedIdx >= fromIdx ||
          baseIdx >= fromIdx ||
          hasActualStopActivity(fromLiveStop);

        if (enteredDiversion) {
          return {
            bubbleCode: fromCode,
            isPinnedAtDiversionStart: true,
            hasActiveDivertedCorridorStop: false,
            diversionPinNote: divertedRouteInfo.snappedFromCabinLabel
              ? `Diverted via ${divertedRouteInfo.snappedFromCabinLabel} after ${fromLabel} — holding here until train reaches ${toLabel}`
              : `Diverted past ${fromLabel} — holding here until train reaches ${toLabel}`,
          };
        }
      }
    }

    return {
      bubbleCode: baseBubble,
      isPinnedAtDiversionStart: false,
      hasActiveDivertedCorridorStop: false,
      diversionPinNote: null as string | null,
    };
  }, [divertedRouteInfo, liveStatus, onboardGpsActive, originPreDepartureState, route, showDivertedRoute, showLive, train]);

  const bubbleStationCode = diversionLiveState.bubbleCode;

  // Auto-scroll smoothly to where the train currently is when live position loads
  useEffect(() => {
    if (!showLive) {
      autoScrolledKeyRef.current = '';
      return;
    }
    if (!bubbleStationCode || !route?.stations?.length) return;

    const scrollKey = `${trainNumber || ''}:${selectedJourneyDate}:${bubbleStationCode}`;
    if (autoScrolledKeyRef.current === scrollKey) return;

    const timer = window.setTimeout(() => {
      if (activeTrainRowRef.current) {
        activeTrainRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        autoScrolledKeyRef.current = scrollKey;
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [trainNumber, selectedJourneyDate, showLive, bubbleStationCode, route?.stations?.length]);

  // Helper: Get safe distance threshold for the configured trigger minutes (Hybrid Rule)
  const getSafeDistanceThresholdKm = (triggerMins: number): number => {
    if (triggerMins <= 15) return 12;
    if (triggerMins <= 30) return 25;
    if (triggerMins <= 45) return 38;
    if (triggerMins <= 60) return 50;
    if (triggerMins <= 90) return 75;
    if (triggerMins <= 120) return 100;
    return Math.round(triggerMins * 0.83); // ~50 km/h baseline
  };

  // Persist live train distance to native SharedPreferences immediately upon arrival of live telemetry
  useEffect(() => {
    if (!liveStatus) return;
    const currentDist = liveStatus.currentDistanceKm ?? (
      bubbleStationCode ? (
        route?.stations?.find((st: any) => st.stationCode?.toUpperCase() === bubbleStationCode)?.distance ??
        liveStatus.stations?.find((st: any) => st.stationCode?.toUpperCase() === bubbleStationCode)?.distance
      ) : null
    );
    if (currentDist != null && Number(currentDist) > 0) {
      updateNativeTrainDistance(Number(currentDist));
    }
  }, [liveStatus, bubbleStationCode, route]);

  // Monitor train position against all armed wake-up alarms for this train
  useEffect(() => {
    if (!armedAlarms.length || isAlarmRinging || hasTriggeredAlarmRef.current) return;

    for (const alarmCfg of armedAlarms) {
      const targetCode = alarmCfg.stationCode.toUpperCase();
      const liveStop = liveStatus?.stations?.find(
        (ls: any) => ls.stationCode?.toUpperCase() === targetCode
      );
      const routeStop = route?.stations?.find(
        (rs: any) => rs.stationCode?.toUpperCase() === targetCode
      );

      if (!liveStop && !routeStop) continue;

      // Origin Departure Guard: If user station is downline from source,
      // but the train has NOT yet departed from the origin station,
      // DO NOT trigger alarms for downline stations until the train departs origin!
      const effectiveOriginCode = originPreDepartureState.originCode;
      const originStation = (effectiveOriginCode
        ? (liveStatus?.stations?.find((ls: any) => ls.stationCode?.toUpperCase() === effectiveOriginCode)
           || route?.stations?.find((rs: any) => rs.stationCode?.toUpperCase() === effectiveOriginCode))
        : null) || liveStatus?.stations?.[0] || route?.stations?.[0];
      const targetStationSeq = (routeStop || liveStop)?.sequenceNumber;
      const isOriginStation = originStation && targetStationSeq === originStation.sequenceNumber;
      const originDeparted = originPreDepartureState.hasConfirmedDeparture ||
                             originStation?.status?.toLowerCase() === 'departed' ||
                             originStation?.status?.toLowerCase() === 'passed' ||
                             Boolean(originStation?.actualDeparture) ||
                             originPreDepartureState.effectiveLiveSpeed > 5;
      const currentRunStatus = (liveStatus?.runStatus || liveStatus?.status)?.toLowerCase();
      const isTrainUnstarted = originPreDepartureState.isYetToStart ||
                               (!originDeparted && (currentRunStatus === 'not-started' || currentRunStatus === 'not_started' || currentRunStatus === 'scheduled' || currentRunStatus === 'yet_to_start' || currentRunStatus === 'yet-to-start'));

      if (isTrainUnstarted && !isOriginStation) {
        // Train is still at origin platform; wait for physical departure before firing downline alarm
        continue;
      }

      let shouldTrigger = false;
      let computedEta = alarmCfg.triggerMinutes;

      // Station sequence & distance calculation
      const currentBubbleStation = route?.stations?.find(
        (st: any) => st.stationCode?.toUpperCase() === bubbleStationCode
      );
      const liveCurrentStation = liveStatus?.stations?.find(
        (ls: any) => ls.stationCode?.toUpperCase() === bubbleStationCode
      );
      const currentBubbleSeq = currentBubbleStation?.sequenceNumber ?? liveCurrentStation?.sequenceNumber;
      const targetSeq = (routeStop || liveStop)?.sequenceNumber;

      const currentDist = liveStatus?.currentDistanceKm ?? currentBubbleStation?.distance ?? liveCurrentStation?.distance;
      const targetDist = routeStop?.distance ?? liveStop?.distance ?? alarmCfg.distanceKm;
      const distanceRemaining = (currentDist != null && targetDist != null) ? (targetDist - currentDist) : null;

      if (alarmCfg.triggerMode === 'landmark_station') {
        // Physical Milestone Landmark Mode (non-stopping passing station, exact station, or N stations prior)
        // CRITICAL: Landmark alarms trigger strictly upon physical arrival/passing of the milestone, NEVER on advance time countdown!
        const anchorCode = (alarmCfg.anchorStationCode || alarmCfg.stationCode).toUpperCase();
        const anchorLiveStop = liveStatus?.stations?.find((ls: any) => ls.stationCode?.toUpperCase() === anchorCode);
        const anchorRouteStop = route?.stations?.find((rs: any) => rs.stationCode?.toUpperCase() === anchorCode);

        const isCurrentAnchor = bubbleStationCode?.toUpperCase() === anchorCode;
        const isAnchorArrived = anchorLiveStop?.status?.toUpperCase() === 'AT_STATION' || anchorLiveStop?.status?.toUpperCase() === 'ARRIVED';
        const anchorSeq = (anchorRouteStop || anchorLiveStop)?.sequenceNumber;
        const isAnchorPassed = currentBubbleSeq != null && anchorSeq != null && currentBubbleSeq >= anchorSeq;

        const anchorDist = (anchorRouteStop || anchorLiveStop)?.distance ?? alarmCfg.distanceKm;
        const isAnchorDistPassed = anchorDist != null && currentDist != null && (currentDist >= (anchorDist - 1.0));

        // Physical Distance Preference: if landmark station is > 1.0 km away, NEVER ring prematurely
        const isTooFar = anchorDist != null && currentDist != null && currentDist < (anchorDist - 1.0);

        if (!isTooFar && (isCurrentAnchor || isAnchorArrived || isAnchorPassed || isAnchorDistPassed)) {
          shouldTrigger = true;
          computedEta = 0;
        }
      } else {
        // Mode A: Dynamic Time/Distance ETA countdown (e.g. 15m, 30m before destination)
        // 1. Dynamic live ETA calculation (handles delay, slack time, and speed variations automatically)
        let diffMinutes: number | null = null;
        const expArr = liveStop?.expectedArrival || routeStop?.arrivalTime;
        if (expArr) {
          try {
            const [h, m] = expArr.split(':').map(Number);
            const now = new Date();
            const targetTime = new Date(now);
            targetTime.setHours(h, m, 0, 0);
            if (targetTime.getTime() <= now.getTime()) {
              targetTime.setDate(targetTime.getDate() + 1);
            }
            diffMinutes = Math.round((targetTime.getTime() - now.getTime()) / (1000 * 60));
          } catch (e) {
            // ignore
          }
        }

        // 2. Physical arrival at target station
        let isAtDestination = false;
        if (liveStop) {
          const statusUpper = (liveStop.status || '').toUpperCase();
          if (statusUpper === 'AT_STATION' || statusUpper === 'ARRIVED') {
            isAtDestination = true;
          }
        }

        // 3. Hybrid Rule: Whichever Comes First (Time Remaining <= triggerMinutes OR Distance Remaining <= safeDistanceThreshold)
        const safeDistanceKm = getSafeDistanceThresholdKm(alarmCfg.triggerMinutes);
        const isApproaching = currentBubbleSeq != null && targetSeq != null && targetSeq >= currentBubbleSeq;

        const isTimeTriggered = diffMinutes != null && diffMinutes > 0 && diffMinutes <= alarmCfg.triggerMinutes;
        const isDistanceTriggered = isApproaching && distanceRemaining != null && distanceRemaining > 0 && distanceRemaining <= safeDistanceKm;
        const isEmergencyYardParachute = isApproaching && distanceRemaining != null && distanceRemaining > 0 && distanceRemaining <= 5;
        const isSameStation = currentBubbleSeq != null && targetSeq != null && currentBubbleSeq >= targetSeq;

        if (isAtDestination || isSameStation || isTimeTriggered || isDistanceTriggered || isEmergencyYardParachute) {
          shouldTrigger = true;
          if (isDistanceTriggered && (diffMinutes == null || diffMinutes > alarmCfg.triggerMinutes)) {
            // Set computedEta from distance assuming ~50 km/h average approach speed
            computedEta = Math.min(alarmCfg.triggerMinutes, Math.max(1, Math.round(distanceRemaining! * 1.2)));
          } else if (diffMinutes != null && diffMinutes > 0) {
            computedEta = diffMinutes;
          } else {
            computedEta = 0;
          }
        }
      }

      if (shouldTrigger) {
        hasTriggeredAlarmRef.current = true;
        const effectiveTrainName = train?.trainName || liveStatus?.trainName || alarmCfg.trainName || '';
        const alarmPayload = {
          stationCode: alarmCfg.stationCode,
          stationName: alarmCfg.stationName,
          trainName: effectiveTrainName,
          etaMinutes: computedEta,
          distanceKm: routeStop?.distance,
          platform: liveStop?.platform || routeStop?.platform,
          backupEmail: alarmCfg.backupEmail
        };

        setRingingAlarmData(alarmPayload);
        setIsAlarmRinging(true);

        customAlarmSoundService.getDefaultSound().then(async (defSound) => {
          let customUrl: string | undefined = undefined;
          if (defSound) {
            try {
              customUrl = (await customAlarmSoundService.getSoundBlobUrl(defSound.id)) || undefined;
            } catch (e) {}
          }
          alarmAudioService.startContinuousAlarm({
            toneType: alarmCfg.toneType === 'custom' ? undefined : (alarmCfg.toneType as AlarmToneType),
            customSoundUrl: customUrl,
            customSoundName: alarmCfg.customSoundName || defSound?.name,
            trainNumber: trainNumber || train?.trainNumber,
            trainName: effectiveTrainName,
            stationName: alarmCfg.stationName,
            stationCode: alarmCfg.stationCode,
            platform: liveStop?.platform || routeStop?.platform,
            etaMinutes: computedEta
          });
        }).catch(() => {
          alarmAudioService.startContinuousAlarm({
            toneType: alarmCfg.toneType === 'custom' ? 'digital_clock' : (alarmCfg.toneType as AlarmToneType),
            trainNumber: trainNumber || train?.trainNumber,
            trainName: effectiveTrainName,
            stationName: alarmCfg.stationName,
            stationCode: alarmCfg.stationCode,
            platform: liveStop?.platform || routeStop?.platform,
            etaMinutes: computedEta
          });
        });

        const targetEmail = (alarmCfg.backupEmail || localStorage.getItem('email') || '').trim();
        if (targetEmail && targetEmail.includes('@')) {
          api.post('/api/v1/alarm/approaching', {
            email: targetEmail,
            trainNumber: String(trainNumber || train?.trainNumber || '').trim(),
            trainName: String(effectiveTrainName || 'Express').trim(),
            stationCode: String(alarmCfg.stationCode || '').trim().toUpperCase(),
            stationName: String(alarmCfg.stationName || '').trim(),
            etaMinutes: computedEta ? Math.round(Number(computedEta)) : 30,
            distanceKm: routeStop?.distance ? Math.round(Number(routeStop.distance)) : undefined,
            platform: String(liveStop?.platform || routeStop?.platform || alarmCfg?.platform || '').trim()
          }).then((res) => {
            console.log('Emergency station wake-up email successfully sent to ' + targetEmail, res);
          }).catch((err) => {
            console.warn('Emergency station wake-up email error:', err?.message || err);
          });
        }

        break;
      }
    }
  }, [liveStatus, bubbleStationCode, armedAlarms, isAlarmRinging, route, trainNumber, train]);

  const disruptionBannerText = (() => {
    const isPartiallyCancelled = !!(liveStatus?.skippedStations && liveStatus.skippedStations.length > 0);
    const isFullyCancelled = !!(
      liveStatus?.isCancelled &&
      (!isPartiallyCancelled || (route?.stations && liveStatus.skippedStations.length >= route.stations.length))
    );

    if (isFullyCancelled) {
      return 'This train is fully cancelled today.';
    }

    if (isPartiallyCancelled && route?.stations && liveStatus.skippedStations) {
      const skippedSet = new Set(liveStatus.skippedStations.map((s: string) => s?.toUpperCase()));
      const firstStation = route.stations[0];
      const isOriginSkipped = skippedSet.has(firstStation?.stationCode?.toUpperCase());

      if (isOriginSkipped) {
        let newSourceStation: any = null;
        for (let i = 0; i < route.stations.length; i++) {
          const st = route.stations[i];
          if (!skippedSet.has(st.stationCode?.toUpperCase())) {
            newSourceStation = st;
            break;
          }
        }

        const startName = translateName(firstStation.stationName, language);
        const newSourceName = translateName(newSourceStation?.stationName || 'the next station', language);
        if (partialRouteOverride?.newSource) {
          const nsLabel = partialRouteOverride.newSource.code
            ? `${partialRouteOverride.newSource.name} (${partialRouteOverride.newSource.code})`
            : partialRouteOverride.newSource.name;
          const cutFrom = partialRouteOverride.cancelledFrom?.name || startName;
          const cutTo = partialRouteOverride.cancelledTo?.name || newSourceName;
          return `Starts from ${nsLabel} (Temporary Origin) • Cancelled between ${cutFrom} and ${cutTo}.`;
        }

        return `Cancelled between ${startName} and ${newSourceName}. Train starts from ${newSourceName}.`;
      }

      // Check if tail/destination is skipped
      const lastStation = route.stations[route.stations.length - 1];
      const isDestinationSkipped = skippedSet.has(lastStation?.stationCode?.toUpperCase());
      if (isDestinationSkipped) {
        let firstSkippedInTail = lastStation;
        let newTerminus: any = null;
        for (let i = route.stations.length - 1; i >= 0; i--) {
          const st = route.stations[i];
          if (skippedSet.has(st.stationCode?.toUpperCase())) {
            firstSkippedInTail = st;
          } else {
            newTerminus = st;
            break;
          }
        }
        const termName = translateName(newTerminus?.stationName || firstSkippedInTail.stationName, language);
        const endName = translateName(lastStation.stationName, language);
        if (partialRouteOverride?.newDestination) {
          const ndLabel = partialRouteOverride.newDestination.code
            ? `${partialRouteOverride.newDestination.name} (${partialRouteOverride.newDestination.code})`
            : partialRouteOverride.newDestination.name;
          const cutFrom = partialRouteOverride.cancelledFrom
            ? (partialRouteOverride.cancelledFrom.code ? `${partialRouteOverride.cancelledFrom.name} (${partialRouteOverride.cancelledFrom.code})` : partialRouteOverride.cancelledFrom.name)
            : termName;
          const cutTo = partialRouteOverride.cancelledTo
            ? (partialRouteOverride.cancelledTo.code ? `${partialRouteOverride.cancelledTo.name} (${partialRouteOverride.cancelledTo.code})` : partialRouteOverride.cancelledTo.name)
            : endName;
          return `Ends at ${ndLabel} (Temporary Terminal) • Cancelled between ${cutFrom} and ${cutTo}.`;
        }
        return `Train ends at ${termName}. Cancelled between ${termName} and ${endName}.`;
      }

      // Intermediate route cancellation
      const firstSkipped = route.stations.find((s: any) => skippedSet.has(s.stationCode?.toUpperCase()));
      const lastSkipped = [...route.stations].reverse().find((s: any) => skippedSet.has(s.stationCode?.toUpperCase()));
      if (firstSkipped && lastSkipped) {
        const sName = translateName(firstSkipped.stationName, language);
        const eName = translateName(lastSkipped.stationName, language);
        return `Train does not stop between ${sName} and ${eName}.`;
      }
    }

    if (liveStatus?.disruptionMessage) {
      return formatCleanDisruptionMessage(liveStatus.disruptionMessage);
    }
    if (liveStatus?.isDiverted) {
      return 'Train is taking a different route today.';
    }
    if (liveStatus?.isRescheduled) {
      return 'Train departure time has been changed.';
    }
    const activeDateDisruption =
      dbDisruptionOnDate ||
      (passedDisruption &&
      String(passedDisruption.trainNumber || '').trim() === String(trainNumber || '').trim()
        ? (() => {
            const exDate = passedDisruption.startDate ? String(passedDisruption.startDate).replace(/\D/g, '') : '';
            const selDate = selectedJourneyDate ? String(selectedJourneyDate).replace(/\D/g, '') : '';
            return !exDate || !selDate || exDate === selDate ? passedDisruption : null;
          })()
        : null);

    if (activeDateDisruption) {
      const rawType = (activeDateDisruption.primaryType || activeDateDisruption.status || activeDateDisruption.type || 'DISRUPTED').toUpperCase();
      const rawMsgText =
        activeDateDisruption.message ||
        activeDateDisruption.description ||
        `Service status: ${activeDateDisruption.primaryType || activeDateDisruption.status || 'Disrupted'}`;
      const baseMsg = formatCleanDisruptionMessage(rawMsgText) || rawMsgText;
      const dateTag = activeDateDisruption.startDate || selectedJourneyDate;
      if (rawType.includes('CANCEL') && !rawType.includes('PARTIAL')) {
        return `${dateTag ? `[${dateTag}] ` : ''}Cancelled: ${baseMsg}`;
      }
      if (rawType.includes('DIVERT')) {
        return `${dateTag ? `[${dateTag}] ` : ''}Diverted: ${baseMsg}`;
      }
      if (rawType.includes('RESCHED')) {
        return `${dateTag ? `[${dateTag}] ` : ''}${baseMsg.toUpperCase().startsWith('RESCHED') ? baseMsg : `Rescheduled: ${baseMsg}`}`;
      }
      return `${dateTag ? `[${dateTag}] ` : ''}${baseMsg}`;
    }
    return '';
  })();

  const isRescheduledOnlyBanner = Boolean(
    disruptionBannerText &&
    !liveStatus?.isCancelled &&
    !liveStatus?.isDiverted &&
    !String(dbDisruptionOnDate?.primaryType || dbDisruptionOnDate?.status || '').toUpperCase().includes('CANCEL') &&
    !String(dbDisruptionOnDate?.primaryType || dbDisruptionOnDate?.status || '').toUpperCase().includes('DIVERT') &&
    (liveStatus?.isRescheduled ||
      disruptionBannerText.toUpperCase().includes('RESCHED'))
  );

  const swapFareStations = () => {
    const temp = selectedFareFrom;
    setSelectedFareFrom(selectedFareTo);
    setSelectedFareTo(temp);
  };

  const interactiveFareData = (() => {
    if (!route?.stations || route.stations.length === 0) return null;

    const fromStation = route.stations.find((s: any) => s.stationCode?.toUpperCase() === selectedFareFrom?.toUpperCase()) || route.stations[0];
    const toStation = route.stations.find((s: any) => s.stationCode?.toUpperCase() === selectedFareTo?.toUpperCase()) || route.stations[route.stations.length - 1];

    const fromDist = fromStation?.distance != null ? fromStation.distance : ((fromStation?.sequenceNumber || 1) * 35);
    const toDist = toStation?.distance != null ? toStation.distance : ((toStation?.sequenceNumber || route.stations.length) * 35);
    const distanceKm = Math.max(10, Math.abs(toDist - fromDist));

    const trainNameLower = (train?.trainName || '').toLowerCase();
    const trainTypeLower = (train?.trainType || '').toLowerCase();
    const trainNum = train?.trainNumber || trainNumber || '';

    // Parse coaches from train composition if available
    const coachesList = (route?.coachPosition ? route.coachPosition.split('-') : [])
      .map((c: string) => c.trim().toUpperCase())
      .filter(Boolean);

    // Train Type & Coach Composition Classification
    const isVandeBharat = trainNameLower.includes('vande bharat') || trainTypeLower.includes('vande bharat');
    const isRajdhani = trainNameLower.includes('rajdhani') || trainTypeLower.includes('rajdhani');
    const isShatabdi = trainNameLower.includes('shatabdi') || trainTypeLower.includes('shatabdi');
    const isDuronto = trainNameLower.includes('duronto') || trainTypeLower.includes('duronto');
    const isGaribRath = trainNameLower.includes('garib rath') || trainTypeLower.includes('garib rath');
    const isAntyodaya = trainNameLower.includes('antyodaya') || trainNameLower.includes('jan sadharan') || trainNameLower.includes('jansadharan');
    const isAmritBharat = trainNameLower.includes('amrit bharat') || trainNameLower.includes('amritbharat') || trainTypeLower.includes('amrit bharat');
    const isToyTrain = trainNameLower.includes('toy train') || trainNameLower.includes('himalayan queen') || trainNameLower.includes('shivalik') || trainNameLower.includes('kalka shimla') || trainNameLower.includes('kalka-shimla') || trainNameLower.includes('darjeeling') || trainNameLower.includes('nilgiri') || trainNameLower.includes('matheran') || trainNameLower.includes('kangra') || trainNameLower.includes('him darshan') || trainNum.startsWith('52') || trainNum.startsWith('56');
    const isLuxuryTrain = trainNameLower.includes('maharajas') || trainNameLower.includes('palace on wheels') || trainNameLower.includes('golden chariot') || trainNameLower.includes('deccan odyssey') || trainNameLower.includes('royal rajasthan');
    const isBharatGaurav = trainNameLower.includes('bharat gaurav') || trainNameLower.includes('ramayana') || trainNameLower.includes('buddhist circuit') || trainNameLower.includes('jyotirlinga') || trainNameLower.includes('guru kripa') || trainNameLower.includes('divya dakshin') || trainNameLower.includes('dakshin yatra') || (trainNameLower.includes('kashi') && trainNameLower.includes('yatra'));
    const isMemu = !isToyTrain && (trainNameLower.includes('memu') || trainNameLower.includes('passenger') || trainTypeLower.includes('passenger') || trainTypeLower.includes('demu'));
    const isSpecialFare = trainNameLower.includes('special fare') || trainTypeLower.includes('special fare') || trainNameLower.includes('spl fare') || trainTypeLower.includes('spl fare') || trainNameLower.includes('suvidha') || trainTypeLower.includes('suvidha') || trainNameLower.includes('tod');
    const isSpecial = !isSpecialFare && (trainNum.startsWith('0') || trainNameLower.includes('special') || trainNameLower.includes('spl') || trainTypeLower.includes('special'));
    const isSF = !isMemu && !isToyTrain && !isLuxuryTrain && !isBharatGaurav && (trainTypeLower.includes('superfast') || trainNameLower.includes('sf') || trainNameLower.includes('superfast') || isRajdhani || isShatabdi || isDuronto || isVandeBharat || isAntyodaya || isAmritBharat);

    // Coach presence detection
    const isVistadome = trainNameLower.includes('vistadome') || trainTypeLower.includes('vistadome') || coachesList.some((c: string) => c.startsWith('EV') || c.startsWith('V'));
    const has3ECoach = isGaribRath || coachesList.some((c: string) => c.startsWith('M') || c.startsWith('G') || c === '3E');
    const hasEACoach = coachesList.some((c: string) => c.startsWith('EA'));
    const hasECCoach = isShatabdi || isVandeBharat || coachesList.some((c: string) => c.startsWith('EC') || (c.startsWith('E') && !c.startsWith('EOG') && !c.startsWith('ENG') && !c.startsWith('EV')));
    const hasCCCoach = isShatabdi || isVandeBharat || isGaribRath || coachesList.some((c: string) => c.startsWith('C') || c === 'CC');

    // Train category label
    const categoryLabel = isLuxuryTrain ? 'Ultra-Luxury Heritage Cruise'
      : isBharatGaurav ? 'Bharat Gaurav Spiritual Circuit'
      : isToyTrain ? 'Heritage Mountain Toy Train'
      : isVandeBharat ? 'Vande Bharat Express'
      : isRajdhani ? 'Rajdhani Express'
      : isShatabdi ? 'Shatabdi Express'
      : isDuronto ? 'Duronto Express'
      : isGaribRath ? 'Garib Rath Express'
      : isAmritBharat ? 'Amrit Bharat Express'
      : isVistadome ? 'Vistadome Scenic Express'
      : isMemu ? 'Passenger / MEMU'
      : isSpecialFare ? (trainNameLower.includes('suvidha') ? 'Suvidha Special (Dynamic)' : 'Special Fare Express (1.3x)')
      : isSpecial ? (isSF ? 'Special Superfast' : 'Special Express')
      : isSF ? 'Superfast Express'
      : 'Mail / Express';

    // Official Indian Railways Telescopic Distance Slab Base Fare
    const getTelescopicBaseFare = (code: string, dist: number): number => {
      const d = Math.max(10, dist);

      if (code === 'GN' || code === 'UR') {
        if (isMemu) {
          // Ordinary Passenger / MEMU / DEMU UTS distance slab (Matches official UTS Ordinary app)
          if (d <= 20) return 10;
          if (d <= 45) return 15;
          if (d <= 75) return 20;
          if (d <= 100) return 25;
          if (d <= 135) return 30;
          if (d <= 175) return 35;
          if (d <= 210) return 45;
          if (d <= 250) return 55;
          if (d <= 300) return 60;
          if (d <= 350) return 70;
          if (d <= 400) return 75;
          return Math.round((75 + (d - 400) * 0.15) / 5) * 5;
        }
        if (isAmritBharat) {
          // Amrit Bharat Express 1.15x base tariff for GN
          let gnBase = 30;
          if (d <= 50) gnBase = 30;
          else if (d <= 150) gnBase = Math.round((30 + (d - 50) * 0.35) / 5) * 5;
          else if (d <= 300) gnBase = Math.round((65 + (d - 150) * 0.35) / 5) * 5;
          else if (d <= 600) gnBase = Math.round((118 + (d - 300) * 0.28) / 5) * 5;
          else gnBase = Math.round((202 + (d - 600) * 0.22) / 5) * 5;
          return Math.round(gnBase * 1.15);
        }
        // Mail / Express & Superfast Unreserved UTS slab (Matches official UTS Mail/Exp & SF app)
        if (d <= 50) return 30;
        if (d <= 150) return Math.round((30 + (d - 50) * 0.35) / 5) * 5;
        if (d <= 300) return Math.round((65 + (d - 150) * 0.35) / 5) * 5;
        if (d <= 600) return Math.round((118 + (d - 300) * 0.28) / 5) * 5;
        if (d <= 1000) return Math.round((202 + (d - 600) * 0.22) / 5) * 5;
        if (d <= 1500) return Math.round((290 + (d - 1000) * 0.18) / 5) * 5;
        return Math.round((380 + (d - 1500) * 0.14) / 5) * 5;
      }

      if (isLuxuryTrain) {
        if (code === 'DLX') return 450000;
        if (code === 'JR') return 680000;
        if (code === 'PS') return 1250000;
        return 450000;
      }

      if (isBharatGaurav) {
        if (code === 'SL') return 18500;
        if (code === '3A') return 29800;
        if (code === '2A') return 42500;
        if (code === '1A') return 65000;
        return 29800;
      }

      if (isToyTrain) {
        if (code === 'FC') return Math.max(295, Math.round(d * 4.5));
        if (code === 'EV') return Math.max(550, Math.round(450 + d * 3.5));
        if (code === '2S') return Math.max(35, Math.round(d * 0.75));
      }

      if (isGaribRath) {
        if (code === '3E') return Math.max(195, Math.round(d * 0.82));
        if (code === 'CC') return Math.max(215, Math.round(d * 0.92));
      }

      if (isVandeBharat) {
        if (code === 'CC') return Math.max(380, Math.round(280 + d * 1.55));
        if (code === 'EC') return Math.max(850, Math.round(650 + d * 2.90));
        if (code === 'EV') return Math.max(950, Math.round(750 + d * 3.10));
      }

      if (isShatabdi) {
        if (code === 'CC') return Math.max(320, Math.round(240 + d * 1.35));
        if (code === 'EC') return Math.max(750, Math.round(550 + d * 2.65));
        if (code === 'EA') return Math.max(880, Math.round(680 + d * 2.85));
      }

      if (isRajdhani || (isDuronto && !trainNameLower.includes('non-ac'))) {
        if (code === '3A') return Math.max(480, Math.round(360 + d * 1.35));
        if (code === '2A') return Math.max(720, Math.round(540 + d * 1.90));
        if (code === '1A') return Math.max(1250, Math.round(920 + d * 3.30));
        if (code === '3E') return Math.max(420, Math.round(320 + d * 1.25));
      }

      switch (code) {
        case '2S':
          if (d <= 50) return 35;
          if (d <= 150) return Math.round(35 + (d - 50) * 0.35);
          if (d <= 300) return Math.round(70 + (d - 150) * 0.333);
          if (d <= 600) return Math.round(120 + (d - 300) * 0.28);
          return Math.round(204 + (d - 600) * 0.22);

        case 'SL': {
          // Indian Railways official minimum chargeable distance for Sleeper is 200 km
          let slBase = 150;
          if (d <= 200) slBase = 150;
          else if (d <= 300) slBase = Math.round(150 + (d - 200) * 0.385);
          else if (d <= 600) slBase = Math.round(188 + (d - 300) * 0.50);
          else if (d <= 1000) slBase = Math.round(338 + (d - 600) * 0.42);
          else if (d <= 1500) slBase = Math.round(506 + (d - 1000) * 0.32);
          else if (d <= 1675) slBase = Math.round(666 + (d - 1500) * 0.222);
          else if (d <= 2000) slBase = Math.round(705 + (d - 1675) * 0.110);
          else slBase = Math.round(741 + (d - 2000) * 0.072);
          return Math.round(slBase * (isAmritBharat ? 1.15 : 1.0));
        }

        case 'CC':
          // Indian Railways official minimum chargeable distance for AC Chair Car is 150 km
          if (d <= 150) return 260;
          if (d <= 300) return Math.round(260 + (d - 150) * 0.90);
          if (d <= 600) return Math.round(395 + (d - 300) * 0.85);
          if (d <= 1000) return Math.round(650 + (d - 600) * 0.70);
          return Math.round(930 + (d - 1000) * 0.55);

        case '3E':
          // Indian Railways official minimum chargeable distance for 3E is 300 km (Base: 453 -> Total SF: ₹565, Exp: ₹520)
          if (d <= 300) return 453;
          if (d <= 600) return Math.round(453 + (d - 300) * 1.22);
          if (d <= 1000) return Math.round(819 + (d - 600) * 1.05);
          if (d <= 1500) return Math.round(1239 + (d - 1000) * 0.60);
          if (d <= 1675) return Math.round(1539 + (d - 1500) * 0.46);
          return Math.round(1620 + (d - 1675) * 0.33);

        case '3A':
          // Indian Railways official minimum chargeable distance for 3A is 300 km (Base: 453 -> Total SF: ₹565)
          if (d <= 300) return 453;
          if (d <= 600) return Math.round(453 + (d - 300) * 1.32);
          if (d <= 1000) return Math.round(849 + (d - 600) * 1.21);
          if (d <= 1500) return Math.round(1333 + (d - 1000) * 0.64);
          if (d <= 1675) return Math.round(1653 + (d - 1500) * 0.46);
          return Math.round(1734 + (d - 1675) * 0.36);

        case '2A':
          // Indian Railways official minimum chargeable distance for 2A is 300 km (Base: 638 -> Total SF: ₹770)
          if (d <= 300) return 638;
          if (d <= 600) return Math.round(638 + (d - 300) * 1.95);
          if (d <= 1000) return Math.round(1223 + (d - 600) * 1.83);
          if (d <= 1500) return Math.round(1955 + (d - 1000) * 0.90);
          if (d <= 1675) return Math.round(2405 + (d - 1500) * 0.51);
          return Math.round(2495 + (d - 1675) * 0.60);

        case '1A':
          // Indian Railways official minimum chargeable distance for 1A is 300 km (Base: 1115 -> Total SF: ₹1315)
          if (d <= 300) return 1115;
          if (d <= 600) return Math.round(1115 + (d - 300) * 3.10);
          if (d <= 1000) return Math.round(2045 + (d - 600) * 3.05);
          if (d <= 1500) return Math.round(3265 + (d - 1000) * 1.50);
          if (d <= 1675) return Math.round(4015 + (d - 1500) * 1.18);
          return Math.round(4222 + (d - 1675) * 0.95);

        case 'EC':
          if (d <= 150) return 650;
          if (d <= 300) return Math.round(650 + (d - 150) * 2.20);
          return Math.round(980 + (d - 300) * 1.90);

        case 'EV':
          if (d <= 100) return 750;
          if (d <= 300) return Math.round(750 + (d - 100) * 2.50);
          return Math.round(1250 + (d - 300) * 2.15);

        case 'EA':
          if (d <= 100) return 700;
          if (d <= 300) return Math.round(700 + (d - 100) * 2.35);
          return Math.round(1170 + (d - 300) * 2.00);

        default:
          return Math.max(35, Math.round(d * 0.35));
      }
    };

    // Official IRCTC Tatkal & Base Calculation Helper
    const computeClass = (
      code: string,
      name: string,
      tag: string,
      resFee: number,
      sfFee: number,
      cateringFee: number,
      isAc: boolean,
      tatkalPct: number,
      tatkalMin: number,
      tatkalMax: number,
      tatkalAllowed: boolean
    ) => {
      const standardBase = getTelescopicBaseFare(code, distanceKm);
      const specialSurcharge = isSpecialFare ? Math.round(standardBase * 0.30) : 0;
      const baseFare = standardBase;
      const taxableSubtotal = baseFare + specialSurcharge + resFee + sfFee + cateringFee;
      const gst = isAc ? Math.round(taxableSubtotal * 0.05) : 0;
      // Total fare must always equal the sum of its itemized breakdown components
      const totalFare = Math.round((taxableSubtotal + gst) / 5) * 5;

      let tatkalCharge = 0;
      if (tatkalAllowed) {
        const rawTatkal = (baseFare + specialSurcharge) * tatkalPct;
        tatkalCharge = Math.max(tatkalMin, Math.min(tatkalMax, Math.round(rawTatkal)));
      }
      const tatkalGst = isAc && tatkalAllowed ? Math.round(tatkalCharge * 0.05) : 0;
      const tatkalTotal = tatkalAllowed ? Math.round((totalFare + tatkalCharge + tatkalGst) / 5) * 5 : totalFare;

      return {
        code,
        name,
        tag,
        base: baseFare,
        specialSurcharge,
        resFee,
        surcharge: sfFee,
        cateringFee,
        gst,
        total: totalFare,
        tatkalCharge,
        tatkalTotal,
        tatkalAllowed,
        ac: isAc,
      };
    };

    let classes: any[] = [];

    if (isGaribRath) {
      // Garib Rath: Economy AC 3-Tier (3E) and AC Chair Car (CC) with subsidized tariff
      classes = [
        computeClass('3E', 'AC 3 Tier Economy', 'Garib Rath', 40, 0, 0, true, 0.30, 200, 300, true),
        computeClass('CC', 'AC Chair Car', 'Budget AC', 40, 0, 0, true, 0.30, 220, 320, true),
      ];
    } else if (isVandeBharat) {
      // Vande Bharat: CC and EC with premium speed and catering
      classes = [
        computeClass('CC', 'AC Chair Car', 'Executive', 40, 45, 150, true, 0.30, 300, 400, true),
        computeClass('EC', 'Exec. Chair Car', 'Luxury', 60, 75, 230, true, 0.30, 400, 500, true),
      ];
      if (isVistadome) {
        classes.push(computeClass('EV', 'Vistadome AC', 'Scenic 360°', 60, 75, 240, true, 0.30, 400, 500, true));
      }
    } else if (isShatabdi) {
      // Shatabdi: CC and EC
      classes = [
        computeClass('CC', 'AC Chair Car', 'Day Express', 40, 45, 140, true, 0.30, 300, 400, true),
        computeClass('EC', 'Exec. Chair Car', 'Executive', 60, 75, 220, true, 0.30, 400, 500, true),
      ];
      if (hasEACoach) {
        classes.push(computeClass('EA', 'Anubhuti Luxury', 'Ultra Premium', 60, 75, 240, true, 0.30, 400, 500, true));
      }
      if (isVistadome) {
        classes.push(computeClass('EV', 'Vistadome AC', 'Scenic 360°', 60, 75, 240, true, 0.30, 400, 500, true));
      }
    } else if (isRajdhani || (isDuronto && !trainNameLower.includes('non-ac'))) {
      // Rajdhani / AC Duronto: 3A, 2A, 1A (and 3E if present)
      classes = [];
      if (has3ECoach) {
        classes.push(computeClass('3E', 'AC 3 Economy', 'Modern 3E', 40, 45, 270, true, 0.30, 300, 400, true));
      }
      classes.push(
        computeClass('3A', 'AC 3 Tier', 'Comfort', 40, 45, 290, true, 0.30, 300, 400, true),
        computeClass('2A', 'AC 2 Tier', 'Premium', 50, 45, 310, true, 0.30, 400, 500, true),
        computeClass('1A', 'AC First Class', 'Royal', 60, 75, 380, true, 0, 0, 0, false)
      );
    } else if (isLuxuryTrain) {
      // Luxury Tourist Trains (Maharajas' Express, Palace on Wheels, Golden Chariot, Deccan Odyssey)
      classes = [
        computeClass('DLX', 'Deluxe Cabin', 'Royal Cruise', 0, 0, 0, false, 0, 0, 0, false),
        computeClass('JR', 'Junior Suite', 'Palatial', 0, 0, 0, false, 0, 0, 0, false),
        computeClass('PS', 'Presidential Suite', 'Grand Royal', 0, 0, 0, false, 0, 0, 0, false),
      ];
    } else if (isBharatGaurav) {
      // Bharat Gaurav Tourist Trains (Spiritual & Pilgrimage Circuits)
      classes = [
        computeClass('3A', 'Comfort AC', 'All-Inclusive', 0, 0, 0, false, 0, 0, 0, false),
        computeClass('2A', 'Superior Deluxe', 'All-Inclusive', 0, 0, 0, false, 0, 0, 0, false),
        computeClass('1A', 'Royal Pilgrim', 'All-Inclusive', 0, 0, 0, false, 0, 0, 0, false),
      ];
      if (has3ECoach || coachesList.some((c: string) => c.startsWith('S'))) {
        classes.unshift(computeClass('SL', 'Economy Pilgrim', 'All-Inclusive', 0, 0, 0, false, 0, 0, 0, false));
      }
    } else if (isToyTrain) {
      // Heritage Mountain Toy Trains (Kalka-Shimla, Darjeeling, Nilgiri, Matheran, Kangra Valley)
      classes = [
        computeClass('FC', 'First Class', 'Heritage Toy', 20, 0, 0, false, 0, 0, 0, false),
        computeClass('2S', 'Second Sitting', 'Mountain Vista', 15, 0, 0, false, 0, 0, 0, false),
      ];
      if (isVistadome || trainNameLower.includes('shivalik') || trainNameLower.includes('him darshan')) {
        classes.unshift(computeClass('EV', 'Vistadome AC', 'Scenic 360°', 40, 0, 0, true, 0, 0, 0, false));
      }
    } else if (isAntyodaya) {
      // Antyodaya / Jan Sadharan: 100% General Unreserved Superfast
      classes = [
        computeClass('GN', 'General Unreserved', 'Superfast UTS', 0, 15, 0, false, 0, 0, 0, false)
      ];
    } else if (isAmritBharat) {
      // Amrit Bharat Express: Non-AC Superfast (GN & SL only with 1.15x base tariff)
      classes = [
        computeClass('GN', 'General Unreserved', 'Amrit Bharat', 0, 15, 0, false, 0, 0, 0, false),
        computeClass('SL', 'Sleeper Class', 'Popular', 20, 30, 0, false, 0.10, 100, 200, true),
      ];
    } else if (isMemu) {
      // MEMU / Passenger / DEMU: Ordinary Unreserved (Matches official UTS Ordinary app: BPQ -> KZJ ₹55)
      classes = [
        computeClass('GN', 'General (Unreserved)', 'Ordinary / UTS', 0, 0, 0, false, 0, 0, 0, false)
      ];
    } else {
      // Standard Mail / Express / Superfast / Special / Intercity
      const sfFee2S = isSF ? 15 : 0;
      const sfFeeSL = isSF ? 30 : 0;
      const sfFee3A = isSF ? 45 : 0;
      const sfFee2A = isSF ? 45 : 0;
      const sfFee1A = isSF ? 75 : 0;

      // Base candidate classes
      const candidateClasses = [
        computeClass('GN', 'General Unreserved', 'UTS Counter', 0, isSF ? 15 : 0, 0, false, 0, 0, 0, false),
        computeClass('2S', 'Second Sitting', 'Budget', 15, sfFee2S, 0, false, 0.10, 10, 15, true),
        computeClass('SL', 'Sleeper Class', 'Popular', 20, sfFeeSL, 0, false, 0.10, 100, 200, true),
      ];

      if (has3ECoach) {
        candidateClasses.push(computeClass('3E', 'AC 3 Economy', 'Modern 3E', 40, sfFee3A, 0, true, 0.30, 300, 400, true));
      }

      candidateClasses.push(
        computeClass('3A', 'AC 3 Tier', 'Comfort', 40, sfFee3A, 0, true, 0.30, 300, 400, true),
        computeClass('2A', 'AC 2 Tier', 'Premium', 50, sfFee2A, 0, true, 0.30, 400, 500, true),
        computeClass('1A', 'AC First Class', 'Executive', 60, sfFee1A, 0, true, 0, 0, 0, false)
      );

      if (hasCCCoach) {
        candidateClasses.push(computeClass('CC', 'AC Chair Car', 'Intercity AC', 40, sfFee3A, 0, true, 0.30, 300, 400, true));
      }
      if (hasECCoach) {
        candidateClasses.push(computeClass('EC', 'Exec. Chair Car', 'Executive', 60, sfFee1A, 0, true, 0.30, 400, 500, true));
      }
      if (isVistadome) {
        candidateClasses.push(computeClass('EV', 'Vistadome AC', 'Scenic 360°', 60, sfFee1A, 0, true, 0.30, 400, 500, true));
      }
      if (hasEACoach) {
        candidateClasses.push(computeClass('EA', 'Anubhuti Luxury', 'Ultra Premium', 60, sfFee1A, 0, true, 0.30, 400, 500, true));
      }

      // If specific coach position data is present, filter to coaches that actually exist on this train
      if (coachesList.length > 3) {
        const hasCoachMatch = (code: string) => {
          switch (code) {
            case 'GN': return coachesList.some((c: string) => c.startsWith('GS') || c.startsWith('GEN') || c.startsWith('UR') || c.startsWith('SLR') || c.startsWith('DL') || c === 'GN') || !coachesList.some((c: string) => c.startsWith('A') || c.startsWith('B') || c.startsWith('H'));
            case '2S': return coachesList.some((c: string) => c.startsWith('D') || c.startsWith('CZ') || c === '2S');
            case 'SL': return coachesList.some((c: string) => c.startsWith('S') && !c.startsWith('SLR') && !c.startsWith('SLRD'));
            case '3E': return coachesList.some((c: string) => c.startsWith('M') || c.startsWith('G') || c === '3E');
            case '3A': return coachesList.some((c: string) => c.startsWith('B') || c === '3A');
            case '2A': return coachesList.some((c: string) => c.startsWith('A') || c === '2A');
            case '1A': return coachesList.some((c: string) => c.startsWith('H') || c.startsWith('HA') || c === '1A');
            case 'CC': return coachesList.some((c: string) => c.startsWith('C') || c === 'CC');
            case 'EC': return coachesList.some((c: string) => c.startsWith('EC') || (c.startsWith('E') && !c.startsWith('EOG') && !c.startsWith('ENG') && !c.startsWith('EV')));
            case 'EV': return coachesList.some((c: string) => c.startsWith('EV') || c.startsWith('V'));
            case 'EA': return coachesList.some((c: string) => c.startsWith('EA'));
            default: return true;
          }
        };

        const filtered = candidateClasses.filter(c => hasCoachMatch(c.code));
        classes = filtered.length > 0 ? filtered : candidateClasses;
      } else {
        classes = candidateClasses;
      }
    }

    return {
      distanceKm,
      fromStation,
      toStation,
      isSF,
      isSpecial,
      isSpecialFare,
      isToyTrain,
      isLuxuryTrain,
      isBharatGaurav,
      categoryLabel,
      classes,
    };
  })();

  const navigate = useNavigate();

  // Cleanup connections on unmount
  useEffect(() => {
    return () => {
      if (sseRef.current) sseRef.current.close();
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  // Combined fetch of user favorites and alert settings on mount
  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (!token || !trainNumber || returnSnapRef.current?.trainNumber === trainNumber) return;

    const checkStatus = async () => {
      try {
        const [favRes, alertRes] = await Promise.allSettled([
          api.get('/api/v1/favorites'),
          api.get('/api/v1/alerts'),
        ]);
        if (favRes.status === 'fulfilled') {
          const favResponse: any = favRes.value;
          if (favResponse?.success && favResponse.data) {
            const match = favResponse.data.find(
              (f: any) => f.favoriteType === 'TRAIN' && f.itemCode === trainNumber
            );
            if (match) {
              setIsFavorite(true);
              setFavoriteId(match.id);
            }
          }
        }

        if (alertRes.status === 'fulfilled') {
          const alertResponse: any = alertRes.value;
          if (alertResponse?.success && alertResponse.data) {
            const match = alertResponse.data.find(
              (a: any) => a.trainNumber === trainNumber
            );
            if (match) {
              setHasAlert(true);
              setAlertId(match.id);
              setAlertMinutes(match.thresholdMinutes);
            }
          }
        }
      } catch (err) {
        console.error('Error checking user settings status', err);
      }
    };

    checkStatus();
  }, [trainNumber]);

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
        }
      } else {
        const response: any = await api.post('/api/v1/favorites/train', {
          itemCode: trainNumber,
          itemName: train.trainName,
        });
        if (response.success && response.data) {
          setIsFavorite(true);
          setFavoriteId(response.data.id);
        }
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update bookmark');
    }
  };

  const handleSaveAlert = async () => {
    try {
      const response: any = await api.post('/api/v1/alerts/threshold', {
        trainNumber,
        trainName: train.trainName,
        thresholdMinutes: alertMinutes,
      });

      if (response.success && response.data) {
        setHasAlert(true);
        setAlertId(response.data.id);
        setShowAlertModal(false);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to save alert setting');
    }
  };

  const handleDeleteAlert = async () => {
    if (!alertId) return;
    try {
      const response: any = await api.delete(`/api/v1/alerts/${alertId}`);
      if (response.success) {
        setHasAlert(false);
        setAlertId(null);
        setAlertMinutes(15);
        setShowAlertModal(false);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to delete alert setting');
    }
  };

  // Load static train profile & route ONCE per trainNumber (served from DB/cache across date switches)
  useEffect(() => {
    if (!trainNumber) return;
    const restored = returnSnapRef.current;
    if (restored && restored.trainNumber === trainNumber) {
      setTrain(restored.train);
      setRoute(restored.route);
      setSelectedJourneyDate(restored.selectedJourneyDate);
      setLiveStatus(restored.liveStatus);
      serverLiveStatusRef.current = restored.serverLiveStatus;
      setShowLive(restored.showLive);
      setDelayReport(restored.delayReport);
      setDbDisruptionOnDate(restored.dbDisruptionOnDate ?? null);
      setIsFavorite(restored.isFavorite);
      setFavoriteId(restored.favoriteId);
      setHasAlert(restored.hasAlert);
      setAlertId(restored.alertId);
      setAlertMinutes(restored.alertMinutes);
      lastFetchedLiveKeyRef.current = `${trainNumber}:${restored.selectedJourneyDate || ''}`;
      setLoading(false);
      return;
    }

    lastFetchedLiveKeyRef.current = '';

    const fetchStaticTrainData = async () => {
      const currentSeq = ++requestSeqRef.current;
      const reqJourneyDate = selectedJourneyDate;
      const cachedSnap = loadOfflineTrainSnapshot(trainNumber);
      const hasCachedSnap = Boolean(cachedSnap?.train);
      if (hasCachedSnap && cachedSnap) {
        // Instant SWR paint (0 ms) while fresh details/route/live refresh quietly in the background
        setTrain(cachedSnap.train);
        setRoute(cachedSnap.route || null);
        setLoading(false);
        setUsingOfflineCache(true);
      } else {
        setLoading(true);
      }
      setError('');
      setRouteError('');
      setLiveStatus(null);
      serverLiveStatusRef.current = null;
      setShowLive(false);
      setLiveError('');
      if (!hasCachedSnap) {
        setUsingOfflineCache(false);
      }
      let loadedTrainObj: any = hasCachedSnap && cachedSnap ? cachedSnap.train : null;
      const detailsPromise = api.get(`/api/v1/trains/${trainNumber}`);
      // Start route + eligible live telemetry in parallel so cold open waits for max(details, route, live), not sum
      const routePromise = api.get(`/api/v1/trains/${trainNumber}/route`);
      const canPreloadLive = !onboardGpsActive
        && (!reqJourneyDate || !hasCachedSnap || evaluateTrainRunningSchedule(cachedSnap?.train?.runningDays, reqJourneyDate).runsOnSelectedDate);
      const liveUrl = `/api/v1/trains/${trainNumber}/live` + (reqJourneyDate ? `?journeyDate=${reqJourneyDate}` : '');
      const initialLiveKey = `${trainNumber}:${reqJourneyDate || ''}`;
      const livePromise = canPreloadLive
        ? api.get(liveUrl).catch((e: any) => ({ __liveErr: e }))
        : null;
      if (livePromise) {
        lastFetchedLiveKeyRef.current = initialLiveKey;
      }

      try {
        const detailsResponse: any = await detailsPromise;
        if (currentSeq !== requestSeqRef.current) return;
        if (detailsResponse.success && detailsResponse.data) {
          loadedTrainObj = detailsResponse.data;
          setTrain(detailsResponse.data);
          setUsingOfflineCache(false);
          const t = detailsResponse.data;
          const routeSubtitle = (t.sourceStation && t.destinationStation)
            ? `${getStationDisplayName(t.sourceStation)} → ${getStationDisplayName(t.destinationStation)}`
            : t.trainType || 'Train';
          searchHistoryService.addSearch({
            type: 'TRAIN',
            code: t.trainNumber || trainNumber,
            title: t.trainName || `Train ${trainNumber}`,
            subtitle: routeSubtitle,
          });
          // Apply parallel live response immediately if this train actually runs on reqJourneyDate
          if (livePromise) {
            const sched = evaluateTrainRunningSchedule(t.runningDays, reqJourneyDate);
            if (!sched.hasScheduleInfo || sched.runsOnSelectedDate) {
              livePromise.then((liveRes: any) => {
                if (currentSeq !== requestSeqRef.current || onboardGpsActive) return;
                if (liveRes && !liveRes.__liveErr && liveRes.success && liveRes.data) {
                  serverLiveStatusRef.current = liveRes.data;
                  setLiveStatus(liveRes.data);
                  setShowLive(true);
                }
              });
            }
          }
        }
      } catch (err: any) {
        if (currentSeq !== requestSeqRef.current) return;
        if (hasCachedSnap && cachedSnap) {
          routePromise.catch(() => null);
          setTrain(cachedSnap.train);
          setRoute(cachedSnap.route);
          setUsingOfflineCache(true);
          setShowMiniMap(true);
          setLoading(false);
          return;
        }
        try {
          const liveResponse: any = livePromise ? await livePromise : await api.get(liveUrl);
          if (currentSeq !== requestSeqRef.current) return;
          if (liveResponse?.__liveErr) {
            throw liveResponse.__liveErr;
          }
          if (liveResponse && liveResponse.success && liveResponse.data) {
            const live = liveResponse.data;
            serverLiveStatusRef.current = live;
            lastFetchedLiveKeyRef.current = initialLiveKey;
            setLiveStatus(live);
            setShowLive(true);
            setSyncState('POLLING');
            const liveTrain = {
              trainNumber: live.trainNumber || trainNumber,
              trainName: live.trainName || `Train ${trainNumber}`,
              trainType: 'Live',
              category: 'LIVE',
              sourceStation: live.currentStationCode || 'Current',
              destinationStation: live.nextStationCode || 'Next',
              distance: null,
              duration: null,
              runningDays: 'Live data only',
            };
            loadedTrainObj = liveTrain;
            setTrain(liveTrain);
            searchHistoryService.addSearch({
              type: 'TRAIN',
              code: liveTrain.trainNumber,
              title: liveTrain.trainName,
              subtitle: 'Live Tracking',
            });
            setRouteError('Static train details are unavailable, but RailRadar live telemetry is connected.');
          } else {
            routePromise.catch(() => null);
            setError(err.message || 'Failed to load train details');
            setLoading(false);
            return;
          }
        } catch (liveErr: any) {
          if (currentSeq !== requestSeqRef.current) return;
          routePromise.catch(() => null);
          setError(liveErr.message || err.message || 'Failed to load train details');
          setLoading(false);
          return;
        }
      }

      if (currentSeq !== requestSeqRef.current) return;

      try {
        const routeResponse: any = await routePromise;
        if (currentSeq !== requestSeqRef.current) return;
        if (routeResponse.success && routeResponse.data) {
          const enrichedStations = resolveRouteStationsWithCoords(routeResponse.data.stations || []);
          const enrichedRoute = { ...routeResponse.data, stations: enrichedStations };
          setRoute(enrichedRoute);
          setUsingOfflineCache(false);
          saveOfflineTrainSnapshot(trainNumber, loadedTrainObj || train, enrichedRoute);
        }
      } catch (err: any) {
        if (currentSeq !== requestSeqRef.current) return;
        if (hasCachedSnap && cachedSnap) {
          setRoute(cachedSnap.route);
          setUsingOfflineCache(true);
        } else {
          setRoute(null);
          setRouteError(err.message || 'RailRadar route data is not available for this train right now.');
        }
      } finally {
        if (currentSeq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    };

    fetchStaticTrainData();
  }, [trainNumber]);

  // Fetch initial /live status ONCE per (trainNumber, selectedJourneyDate) ONLY when the train runs on that date
  useEffect(() => {
    if (!trainNumber || loading || !train || onboardGpsActive) return;
    if (returnSnapRef.current?.trainNumber === trainNumber) return;

    const liveKey = `${trainNumber}:${selectedJourneyDate || ''}`;
    if (lastFetchedLiveKeyRef.current === liveKey) return;

    const sched = evaluateTrainRunningSchedule(train.runningDays, selectedJourneyDate);
    if (sched.hasScheduleInfo && !sched.runsOnSelectedDate) {
      lastFetchedLiveKeyRef.current = liveKey;
      serverLiveStatusRef.current = null;
      setLiveStatus(null);
      setShowLive(false);
      return;
    }

    lastFetchedLiveKeyRef.current = liveKey;
    let cancelled = false;

    const fetchInitialLive = async () => {
      try {
        const liveUrl = `/api/v1/trains/${trainNumber}/live` + (selectedJourneyDate ? `?journeyDate=${selectedJourneyDate}` : '');
        const liveRes: any = await api.get(liveUrl);
        if (cancelled) return;
        if (liveRes && liveRes.success && liveRes.data) {
          serverLiveStatusRef.current = liveRes.data;
          setLiveStatus(liveRes.data);
          setShowLive(true);
        }
      } catch {
        // Live status is non-blocking for basic route display
      }
    };

    fetchInitialLive();
    return () => {
      cancelled = true;
    };
  }, [trainNumber, selectedJourneyDate, loading, train, onboardGpsActive]);

  // Option 1A: Auto-fetch coach composition once per train (DB-backed 30-day cache).
  // If opened from a station board or trains-between search, pre-load that station's alignment & reversal.
  useEffect(() => {
    if (!trainNumber || loading || !train) return;
    const contextKey = `${trainNumber}:${initialBoardingStation}`;
    if (lastFetchedCoachTrainRef.current === contextKey) return;
    lastFetchedCoachTrainRef.current = contextKey;

    let cancelled = false;
    setCoachStationFilter(initialBoardingStation);
    setCoachLoading(true);
    const req = initialBoardingStation
      ? getTrainCoachesAtStation(trainNumber, initialBoardingStation, false)
      : getTrainCoaches(trainNumber, false);
    req
      .then((res: any) => {
        if (!cancelled && res?.success && res?.data) {
          setCoachComposition(res.data);
        }
      })
      .catch(() => {
        // Non-blocking fallback to route.coachPosition / train.rakeType
      })
      .finally(() => {
        if (!cancelled) setCoachLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [trainNumber, loading, train, initialBoardingStation]);

  const handleSelectCoachStation = async (stationCode: string) => {
    if (!trainNumber) return;
    setCoachStationFilter(stationCode);
    if (!stationCode) {
      setStationCoachLoading(true);
      try {
        const res: any = await getTrainCoaches(trainNumber, false);
        if (res?.success && res?.data) setCoachComposition(res.data);
      } catch {
        // keep current composition
      } finally {
        setStationCoachLoading(false);
      }
      return;
    }
    setStationCoachLoading(true);
    try {
      const res: any = await getTrainCoachesAtStation(trainNumber, stationCode, false);
      if (res?.success && res?.data) setCoachComposition(res.data);
    } catch {
      // keep current composition
    } finally {
      setStationCoachLoading(false);
    }
  };

  const handleRefreshCoaches = async () => {
    if (!trainNumber) return;
    if (coachStationFilter) {
      setStationCoachLoading(true);
      try {
        const res: any = await getTrainCoachesAtStation(trainNumber, coachStationFilter, true);
        if (res?.success && res?.data) setCoachComposition(res.data);
      } catch {
        // ignore
      } finally {
        setStationCoachLoading(false);
      }
    } else {
      setCoachLoading(true);
      try {
        const res: any = await getTrainCoaches(trainNumber, true);
        if (res?.success && res?.data) setCoachComposition(res.data);
      } catch {
        // ignore
      } finally {
        setCoachLoading(false);
      }
    }
  };

  // Cross-check PostgreSQL daily disruption archive for the selected running date (today OR past dates; 0 RailRadar API calls)
  useEffect(() => {
    if (!trainNumber || !selectedJourneyDate) return;
    if (returnSnapRef.current?.trainNumber === trainNumber) return;

    let cancelled = false;
    setDbDisruptionOnDate(null);
    lookupTrainDisruption(trainNumber, selectedJourneyDate)
      .then((res: any) => {
        if (!cancelled && res?.data) {
          setDbDisruptionOnDate(res.data);
          setDismissDisruptionBanner(false);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [trainNumber, selectedJourneyDate]);

  useEffect(() => {
    const mode = showLive && liveStatus
      ? (bottomSheetExpanded ? 'expanded' : 'collapsed')
      : 'none';
    document.body.dataset.trainLiveBar = mode;
    window.dispatchEvent(new CustomEvent('railtracker:train-live-bar', { detail: mode }));
    return () => {
      delete document.body.dataset.trainLiveBar;
      window.dispatchEvent(new CustomEvent('railtracker:train-live-bar', { detail: 'none' }));
    };
  }, [showLive, liveStatus, bottomSheetExpanded]);

  // Option B: Historical Punctuality (/delay) is fetched on demand only when user taps "Check Punctuality"
  useEffect(() => {
    const snap = returnSnapRef.current;
    if (snap && snap.trainNumber === trainNumber) {
      const targetScrollY = snap.scrollY || 0;
      returnSnapRef.current = null;
      requestAnimationFrame(() => window.scrollTo(0, targetScrollY));
      return;
    }
    setDelayReport(null);
    setDelayError('');
    setLoadingDelay(false);
  }, [trainNumber]);

  const handleOpenFullDelayPage = () => {
    if (!trainNumber || !delayReport) return;
    saveTrainSnapshotForDelayView({
      trainNumber,
      selectedJourneyDate,
      train,
      route,
      liveStatus,
      serverLiveStatus: serverLiveStatusRef.current,
      showLive,
      delayReport,
      dbDisruptionOnDate,
      isFavorite,
      favoriteId,
      hasAlert,
      alertId,
      alertMinutes,
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
    });
    navigate(`/trains/${trainNumber}/delay`, {
      state: { delayReport, train, route },
    });
  };

  const handleLoadDelayReport = async () => {
    if (!trainNumber || loadingDelay) return;
    setLoadingDelay(true);
    setDelayError('');
    try {
      const res: any = await getTrainDelayReport(trainNumber);
      if (res && res.data) {
        setDelayReport(res.data);
      } else {
        setDelayError('Punctuality metrics are currently unavailable.');
      }
    } catch (e: any) {
      console.warn('Delay report not available:', e);
      setDelayError('Punctuality report unavailable for this train.');
    } finally {
      setLoadingDelay(false);
    }
  };

  // Initialize default station pair for interactive fare estimation
  useEffect(() => {
    if (route && route.stations && route.stations.length > 1) {
      if (!selectedFareFrom) {
        setSelectedFareFrom(route.stations[0].stationCode);
      }
      if (!selectedFareTo) {
        setSelectedFareTo(route.stations[route.stations.length - 1].stationCode);
      }
    }
  }, [route]);

  // Cooldown timer for manual refresh (to safeguard the 100 req/month free quota)
  useEffect(() => {
    if (refreshCooldown <= 0) return;
    const timer = setInterval(() => {
      setRefreshCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [refreshCooldown]);

  // Automated live delay push notification trigger
  useEffect(() => {
    if (!liveStatus || liveStatus.delayMinutes === undefined) return;
    const currentDelay = Number(liveStatus.delayMinutes) || 0;
    if (hasAlert && currentDelay >= alertMinutes) {
      webNotificationService.sendDelayAlert({
        trainNumber: trainNumber || train?.trainNumber || '',
        trainName: train?.trainName || '',
        delayMinutes: currentDelay,
        currentStation: liveStatus.lastLocationInfo || liveStatus.currentStationName || '',
        scheduledArrival: liveStatus.eta || '',
        estimatedArrival: liveStatus.actualArrival || '',
        thresholdMinutes: alertMinutes
      });
    }
  }, [liveStatus, hasAlert, alertMinutes, trainNumber, train]);

  const fetchLiveStatus = async (isManual = false) => {
    if (!trainNumber) return;
    if (isManual && refreshCooldown > 0) return;
    const currentSeq = ++requestSeqRef.current;
    try {
      setIsRefreshingLive(true);
      const queryParams = new URLSearchParams();
      if (selectedJourneyDate) queryParams.set('journeyDate', selectedJourneyDate);
      if (isManual) queryParams.set('refresh', 'true');
      const qs = queryParams.toString();
      const liveUrl = `/api/v1/trains/${trainNumber}/live${qs ? `?${qs}` : ''}`;
      const response: any = await api.get(liveUrl);
      if (currentSeq !== requestSeqRef.current) return;
      if (response && response.success && response.data) {
        serverLiveStatusRef.current = response.data;
        setLiveStatus(response.data);
        setShowLive(true);
        setLiveError('');
      } else {
        if (!liveStatus) {
          setLiveError('Live tracking is currently unavailable for this train.');
        }
      }
      if (isManual) {
        setRefreshCooldown(30); // 30s cooldown prevents rapid quota exhaustion
      }
    } catch (err: any) {
      if (currentSeq !== requestSeqRef.current) return;
      console.error('Error fetching live status:', err);
      if (!liveStatus) {
        setLiveError('Unable to retrieve live train status. Showing scheduled timetable.');
      }
    } finally {
      if (currentSeq === requestSeqRef.current) {
        setIsRefreshingLive(false);
      }
    }
  };

  const startPolling = () => {
    // Only fetch once as fallback if SSE is disconnected, avoiding frequent automatic polling to protect the 100 req/month quota
    fetchLiveStatus(false);
  };

  const formatLastUpdated = (dateStr?: string) => {
    if (!dateStr) return 'Recently';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return dateStr;
    }
  };

  // Load Live Status with SSE and REST fallback
  const handleToggleLive = () => {
    if (syncState !== 'IDLE') {
      // Disconnect
      if (sseRef.current) {
        sseRef.current.close();
        sseRef.current = null;
      }
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setSyncState('IDLE');
      setShowLive(false);
      setLiveStatus(null);
      return;
    }

    setSyncState('CONNECTING');
    setShowLive(true);

    const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://railway-tracking-backend-gwa2.onrender.com';
    const sseUrl = `${API_BASE_URL}/api/v1/live-updates/${trainNumber}` + (selectedJourneyDate ? `?journeyDate=${selectedJourneyDate}` : '');
    const sse = new EventSource(sseUrl);
    sseRef.current = sse;
    let receivedFirst = false;

    const sseFallbackTimer = window.setTimeout(() => {
      if (!receivedFirst && sseRef.current === sse) {
        sse.close();
        sseRef.current = null;
        setSyncState('POLLING');
        startPolling();
      }
    }, 8000);

    sse.addEventListener('live-update', (event) => {
      receivedFirst = true;
      window.clearTimeout(sseFallbackTimer);
      try {
        const data = JSON.parse(event.data);
        setLiveStatus(data);
        setSyncState('CONNECTED');
      } catch (err) {
        console.error('Error parsing live update event data', err);
      }
    });

    sse.onerror = (err) => {
      window.clearTimeout(sseFallbackTimer);
      console.warn('SSE stream failed. Switching to fallback REST polling.', err);
      sse.close();
      sseRef.current = null;
      setSyncState('POLLING');
      startPolling();
    };
  };

  const format12Hour = (timeStr: string) => {
    if (!timeStr) return '';
    try {
      let clean = timeStr.trim();
      if (clean.includes('T')) {
        const idx = clean.indexOf('T');
        clean = clean.substring(idx + 1, idx + 6);
      }
      const m12 = clean.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
      if (!m12) return clean;
      let hour = parseInt(m12[1], 10);
      const min = m12[2];
      const existingMeridiem = m12[3] ? m12[3].toUpperCase() : null;
      if (Number.isNaN(hour)) return clean;

      if (existingMeridiem) {
        // Already 12-hour string (normalize hour 0/13..23 safely if mixed, never duplicate AM/PM)
        const normalizedHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
        return `${normalizedHour}:${min} ${existingMeridiem}`;
      }
      const ampm = hour >= 12 ? 'PM' : 'AM';
      const formattedHour = hour % 12 || 12;
      return `${formattedHour}:${min} ${ampm}`;
    } catch {
      return timeStr;
    }
  };

  const formatDelayedTime = (timeStr: string, delayMins: number) => {
    if (!timeStr) return '';
    try {
      const m12 = timeStr.trim().match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
      if (!m12) return timeStr;
      let hour = parseInt(m12[1], 10);
      let min = parseInt(m12[2], 10);
      const meridiem = m12[3]?.toUpperCase();
      if (meridiem === 'PM' && hour < 12) hour += 12;
      if (meridiem === 'AM' && hour === 12) hour = 0;

      const totalMins = (((hour * 60 + min + delayMins) % 1440) + 1440) % 1440;
      const h24 = Math.floor(totalMins / 60);
      const mOut = totalMins % 60;
      const ampm = h24 >= 12 ? 'PM' : 'AM';
      const formattedHour = h24 % 12 || 12;
      const formattedMin = mOut < 10 ? `0${mOut}` : String(mOut);
      return `${formattedHour}:${formattedMin} ${ampm}`;
    } catch {
      return timeStr;
    }
  };

  // Group stations into halts and collapsible pass blocks
  interface TimelineHalt {
    type: 'HALT';
    station: any;
  }

  interface TimelinePassThroughBlock {
    type: 'PASS_BLOCK';
    stations: any[];
    id: string;
  }

  type TimelineItem = TimelineHalt | TimelinePassThroughBlock;

  // Downstream Delay Propagation Map:
  // Propagates the live delay of each station to downstream passing waypoints that lack explicit sensor telemetry.
  // Tracks the most recent preceding station's live delay so waypoints accurately reflect local line speed
  // without carrying obsolete historical delays from hundreds of kilometers ago.
  const effectiveDelaysMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!route || !route.stations) return map;

    let currentPrecedingDelay = Number(liveStatus?.delayMinutes) || 0;

    for (const st of route.stations) {
      const code = st.stationCode?.toUpperCase();
      const liveStop = liveStatus?.stations?.find((ls: any) => ls.stationCode?.toUpperCase() === code);

      if (liveStop?.delayMinutes !== undefined && liveStop?.delayMinutes !== null) {
        const d = Number(liveStop.delayMinutes);
        if (!isNaN(d)) {
          currentPrecedingDelay = d;
        }
      }
      map.set(code, currentPrecedingDelay);
    }
    return map;
  }, [route?.stations, liveStatus?.stations, liveStatus?.delayMinutes]);

  useEffect(() => {
    if (!showLive || !liveStatus) return;
    const timer = window.setInterval(() => setBottomTick((v) => v + 1), 15000);
    return () => window.clearInterval(timer);
  }, [showLive, liveStatus]);

  // Normalized 1-based journey day (Day 1, Day 2, Day 3...) per station sequence
  const stationDayMap = useMemo(() => {
    const map = new Map<number, number>();
    const stations = route?.stations;
    if (!Array.isArray(stations) || stations.length === 0) return map;

    const toMins = (t?: string | null): number | null => {
      if (!t) return null;
      let clean = String(t).trim();
      if (clean.includes('T')) clean = clean.slice(clean.indexOf('T') + 1, clean.indexOf('T') + 6);
      const parts = clean.split(':');
      if (parts.length < 2) return null;
      const h = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (isNaN(h) || isNaN(m)) return null;
      return h * 60 + m;
    };

    let currentDay = 1;
    let prevMins: number | null = null;

    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      const seq = s.sequenceNumber ?? i + 1;
      const explicitArrDay = Number(s.arrivalDay) || 0;
      const explicitDepDay = Number(s.departureDay) || 0;
      const rawDay = explicitArrDay > 0 ? explicitArrDay : explicitDepDay;

      const curMins = toMins(s.arrivalTime || s.departureTime);
      if (rawDay > 0) {
        currentDay = Math.max(currentDay, rawDay);
      } else if (curMins !== null && prevMins !== null && curMins < prevMins - 60) {
        currentDay += 1;
      }
      if (curMins !== null) prevMins = curMins;
      map.set(seq, currentDay);
    }
    return map;
  }, [route?.stations]);

  const formatDayTransitionLabel = (dayNumber: number) => {
    const baseStr = (liveStatus?.startDate && /^\d{4}-\d{2}-\d{2}/.test(String(liveStatus.startDate)))
      ? String(liveStatus.startDate).slice(0, 10)
      : selectedJourneyDate;
    try {
      const [y, m, d] = baseStr.split('-').map(Number);
      if (!y || !m || !d) return `Day ${dayNumber}`;
      const dt = new Date(Date.UTC(y, m - 1, d + Math.max(0, dayNumber - 1)));
      const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' }).format(dt);
      const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(dt);
      return `Day ${dayNumber} - ${monthDay}, ${weekday}`;
    } catch {
      return `Day ${dayNumber}`;
    }
  };

  const formatDelayVerbose = (mins?: number | null) => {
    if (mins == null || mins === 0) return 'On Time';
    if (mins < 0) return `${formatDelayInHours(Math.abs(mins))} early`;
    return `Delayed by ${formatDelayInHours(mins)}`;
  };

  const formatRelativeUpdated = (dateStr?: string) => {
    void bottomTick;
    if (!dateStr) return 'recently';
    try {
      const parsed = new Date(dateStr);
      if (isNaN(parsed.getTime())) return formatLastUpdated(dateStr);
      const diffSec = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
      if (diffSec < 60) return 'few seconds ago';
      const mins = Math.floor(diffSec / 60);
      if (mins < 60) return `${formatDurationInHours(mins)} ago`;
      return formatLastUpdated(dateStr);
    } catch {
      return 'recently';
    }
  };

  const bottomSheetTelemetry = useMemo(() => {
    if (!showLive || !liveStatus) return null;

    const stations: any[] = route?.stations || [];
    const liveList: any[] = liveStatus.stations || [];
    const isStationCancelled = (code?: string, statusStr?: string) => {
      if (!code) return false;
      const up = code.toUpperCase();
      const skipped =
        liveStatus.skippedStations?.some((sc: string) => sc?.toUpperCase() === up) ||
        divertedRouteInfo?.skippedCodeSet?.has(up);
      const cancelledStatus = statusStr ? (statusStr.toLowerCase().includes('cancel') || statusStr.toLowerCase().includes('skip')) : false;
      return Boolean(skipped || cancelledStatus);
    };
    const activeRouteStops = stations.filter((st: any) => !isStationCancelled(st.stationCode));
    const activeLiveStops = liveList.filter((ls: any) => !isStationCancelled(ls.stationCode, ls.status));

    const firstStation = activeRouteStops[0] || stations[0];
    const lastStation = activeRouteStops.length > 0 ? activeRouteStops[activeRouteStops.length - 1] : (stations.length > 0 ? stations[stations.length - 1] : null);

    const firstLive = firstStation
      ? liveList.find((ls: any) => ls.stationCode?.toUpperCase() === firstStation.stationCode?.toUpperCase())
      : (activeLiveStops[0] || liveList[0]);
    const lastLive = lastStation
      ? liveList.find((ls: any) => ls.stationCode?.toUpperCase() === lastStation.stationCode?.toUpperCase())
      : (activeLiveStops.length > 0 ? activeLiveStops[activeLiveStops.length - 1] : liveList[liveList.length - 1]);

    const overallDelay = Number(liveStatus.delayMinutes ?? 0);
    const originName = translateName(firstStation?.stationName || train?.sourceStation || 'Origin', language);
    const destName = translateName(lastStation?.stationName || train?.destinationStation || 'Destination', language);

    const originRawTime = firstLive?.actualDeparture || firstLive?.expectedDeparture || firstStation?.departureTime || firstStation?.arrivalTime;
    const originTimeStr = originRawTime ? format12Hour(originRawTime) : '--';

    const destRawTime = lastLive?.expectedArrival || lastLive?.actualArrival || lastStation?.arrivalTime || lastStation?.departureTime;
    const destTimeStr = destRawTime
      ? (lastLive?.expectedArrival || lastLive?.actualArrival
          ? format12Hour(destRawTime)
          : overallDelay > 0 ? formatDelayedTime(destRawTime, overallDelay) : format12Hour(destRawTime))
      : '--';

    const originDistKm = Number(firstStation?.distance ?? 0) || 0;
    const rawDestKm = Number(lastStation?.distance ?? train?.distance ?? liveStatus.totalDistanceKm ?? 0) || 0;
    const totalKm = Math.max(0, Math.round(rawDestKm - originDistKm));

    let coveredKm: number | null = null;
    if (onboardGpsActive && gpsSnap?.interpolatedDistanceKm != null) {
      coveredKm = Math.max(0, gpsSnap.interpolatedDistanceKm - originDistKm);
    } else if (liveStatus.currentDistanceKm != null && Number(liveStatus.currentDistanceKm) >= 0) {
      coveredKm = Math.max(0, Number(liveStatus.currentDistanceKm) - originDistKm);
    } else if (bubbleStationCode && stations.length > 0) {
      const curSt = stations.find((s: any) => s.stationCode?.toUpperCase() === bubbleStationCode);
      if (curSt?.distance != null) coveredKm = Math.max(0, Number(curSt.distance) - originDistKm);
    }
    if (coveredKm == null && totalKm > 0 && liveStatus.routeProgress != null) {
      coveredKm = Number(liveStatus.routeProgress) * totalKm;
    }
    const safeCoveredKm = coveredKm != null
      ? Math.max(0, totalKm > 0 ? Math.min(totalKm, Math.round(coveredKm)) : Math.round(coveredKm))
      : 0;
    const leftKm = totalKm > 0 ? Math.max(0, Math.round(totalKm - safeCoveredKm)) : null;
    const progressPct = totalKm > 0
      ? Math.min(100, Math.max(0, (safeCoveredKm / totalKm) * 100))
      : (liveStatus.routeProgress != null ? Math.min(100, Math.max(0, Number(liveStatus.routeProgress) * 100)) : 0);

    let currentSeq = 0;
    if (bubbleStationCode && stations.length > 0) {
      const matched = stations.find((s: any) => s.stationCode?.toUpperCase() === bubbleStationCode);
      if (matched?.sequenceNumber != null) {
        currentSeq = matched.sequenceNumber;
      } else if (divertedRouteInfo?.fromIdx != null && divertedRouteInfo.fromIdx >= 0 && divertedRouteInfo.toIdx > divertedRouteInfo.fromIdx) {
        // Bubble is currently inside the diverted corridor (unscheduled station between fromIdx and toIdx)
        currentSeq = stations[divertedRouteInfo.fromIdx]?.sequenceNumber ?? 0;
      }
    }

    const nextStopCandidate = (onboardGpsActive && gpsSnap?.nextStation)
      ? (stations.find((s: any) => s.stationCode?.toUpperCase() === gpsSnap.nextStation.stationCode?.toUpperCase() && s.isHalt)
        || stations.find((s: any) => (s.sequenceNumber ?? 0) > (gpsSnap.currentStation?.sequenceNumber ?? 0) && s.isHalt)
        || gpsSnap.nextStation)
      : (stations.find((s: any) => {
          const seq = s.sequenceNumber ?? 0;
          const ls = liveList.find((x: any) => x.stationCode?.toUpperCase() === s.stationCode?.toUpperCase());
          const stStr = (ls?.status || '').toLowerCase();
          const departed = stStr.includes('depart') || stStr === 'passed' || stStr === 'completed';
          return (s.isHalt || s.halt) && seq > currentSeq && !isStationCancelled(s.stationCode, stStr) && !departed;
        }) || stations.find((s: any) => (s.isHalt || s.halt) && (s.sequenceNumber ?? 0) > currentSeq && !isStationCancelled(s.stationCode)));

    const nextLiveStop = nextStopCandidate
      ? liveList.find((ls: any) => ls.stationCode?.toUpperCase() === nextStopCandidate.stationCode?.toUpperCase())
      : null;

    const bubbleInDiversionCorridor = Boolean(
      divertedRouteInfo &&
      !diversionLiveState.isPinnedAtDiversionStart &&
      diversionLiveState.hasActiveDivertedCorridorStop &&
      divertedRouteInfo.viaList?.some((v) => v.stationCode?.toUpperCase() === bubbleStationCode)
    );

    const nextStopName = bubbleInDiversionCorridor && liveStatus.nextStationName
      ? translateName(liveStatus.nextStationName, language)
      : nextStopCandidate
        ? translateName(nextStopCandidate.stationName, language)
        : (liveStatus.nextStationName ? translateName(liveStatus.nextStationName, language) : destName);

    const kmToNextStop = bubbleInDiversionCorridor
      ? null
      : (nextStopCandidate?.distance != null)
        ? Math.max(0, Math.round(Number(nextStopCandidate.distance) - (originDistKm + safeCoveredKm)))
        : null;

    const nextStopRawTime = nextLiveStop?.expectedArrival
      || nextLiveStop?.expectedDeparture
      || nextStopCandidate?.arrivalTime
      || nextStopCandidate?.departureTime;
    const nextStopTimeStr = nextStopRawTime
      ? ((nextLiveStop?.expectedArrival || nextLiveStop?.expectedDeparture)
          ? format12Hour(nextStopRawTime)
          : overallDelay > 0 ? formatDelayedTime(nextStopRawTime, overallDelay) : format12Hour(nextStopRawTime))
      : '--';

    const gpsMoving = Boolean(onboardGpsActive && gpsSnap && gpsSnap.speedKmph > 5);
    const showYetToStart = originPreDepartureState.isYetToStart && !gpsMoving;

    const runStatusLower = (liveStatus.runStatus || liveStatus.status || '').toLowerCase();
    const isReached = !showYetToStart && (runStatusLower === 'reached' || runStatusLower === 'reached-destination' || runStatusLower === 'completed' || (totalKm > 0 && safeCoveredKm >= totalKm));
    const speedKmph = onboardGpsActive && gpsSnap
      ? Math.round(gpsSnap.speedKmph)
      : Math.round(originPreDepartureState.effectiveLiveSpeed);

    const curBubbleStationObj = bubbleStationCode
      ? stations.find((s: any) => s.stationCode?.toUpperCase() === bubbleStationCode)
      : null;
    const curBubbleLive = bubbleStationCode
      ? liveList.find((x: any) => x.stationCode?.toUpperCase() === bubbleStationCode)
      : null;
    const curBubbleStatusStr = String(curBubbleLive?.status || '').toLowerCase();
    const rawLocInfo = String(liveStatus.lastLocationInfo || '');
    const normalizedLocInfo = rawLocInfo
      .replace(/^departed\s+at\s+/i, 'Departed from ')
      .replace(/^at[-_\s]?station\s+at\s+/i, 'At ')
      .trim();
    const locInfoLower = normalizedLocInfo.toLowerCase();
    const locSaysDeparted = locInfoLower.includes('depart') || locInfoLower.includes('between') || locInfoLower.includes('passed') || locInfoLower.includes('crossed');
    const isAtCurrentBubbleStation = Boolean(
      !onboardGpsActive &&
      bubbleStationCode &&
      !curBubbleStatusStr.includes('depart') &&
      curBubbleStatusStr !== 'passed' &&
      !locSaysDeparted &&
      (
        curBubbleStatusStr.includes('at-station') ||
        curBubbleStatusStr.includes('at_station') ||
        curBubbleStatusStr === 'arrived' ||
        (/^(at|located at)\b/i.test(normalizedLocInfo) &&
          originPreDepartureState.effectiveLiveSpeed <= 2)
      )
    );
    const curBubbleName = curBubbleStationObj
      ? translateName(curBubbleStationObj.stationName, language)
      : (liveStatus.currentStationName ? translateName(liveStatus.currentStationName, language) : null);

    const collapsedHeadline = isReached
      ? `Reached ${destName}`
      : showYetToStart
        ? `Yet to start from ${originName}`
        : isAtCurrentBubbleStation && curBubbleName
          ? `At ${curBubbleName}`
          : (kmToNextStop != null && nextStopName)
            ? `${kmToNextStop} km to ${nextStopName}`
            : translateName(normalizedLocInfo, language) || 'Live Tracking Active';

    const expandedHeadline = showYetToStart
      ? `Yet to start from ${originName} • Dep ${originTimeStr}`
      : (translateName(normalizedLocInfo, language) || collapsedHeadline);

    const effectiveCoveredKm = showYetToStart ? 0 : safeCoveredKm;
    const effectiveLeftKm = showYetToStart && totalKm > 0 ? Math.round(totalKm) : leftKm;
    const effectiveProgressPct = showYetToStart ? 0 : progressPct;
    const delayBadgeText = showYetToStart
      ? (overallDelay > 0 ? `Yet to Start (${formatDelayInHours(overallDelay, { includeSign: true })})` : 'Yet to Start')
      : formatDelayVerbose(overallDelay);

    return {
      originName,
      destName,
      originTimeStr,
      destTimeStr,
      totalKm,
      coveredKm: effectiveCoveredKm,
      leftKm: effectiveLeftKm,
      progressPct: effectiveProgressPct,
      nextStopName,
      kmToNextStop,
      nextStopTimeStr,
      delayMinutes: overallDelay,
      delayBadgeText,
      speedKmph,
      collapsedHeadline,
      expandedHeadline,
      updatedAgoText: formatRelativeUpdated(liveStatus.lastUpdatedAt),
      isReached,
    };
  }, [showLive, liveStatus, route?.stations, train, onboardGpsActive, gpsSnap, bubbleStationCode, language, bottomTick, originPreDepartureState, divertedRouteInfo, diversionLiveState]);

  // O(1) station lookup maps reused across timeline building and row rendering
  const liveStopByCode = useMemo(() => {
    const map = new Map<string, any>();
    if (Array.isArray(liveStatus?.stations)) {
      for (const ls of liveStatus.stations) {
        const code = ls?.stationCode ? String(ls.stationCode).toUpperCase() : '';
        if (code) map.set(code, ls);
      }
    }
    return map;
  }, [liveStatus?.stations]);

  const routeSeqByCode = useMemo(() => {
    const map = new Map<string, number>();
    if (Array.isArray(route?.stations)) {
      for (const rs of route.stations) {
        const code = rs?.stationCode ? String(rs.stationCode).toUpperCase() : '';
        if (code && rs?.sequenceNumber != null) {
          map.set(code, Number(rs.sequenceNumber));
        }
      }
    }
    return map;
  }, [route?.stations]);

  const skippedStationCodeSet = useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(liveStatus?.skippedStations)) {
      for (const sc of liveStatus.skippedStations) {
        const code = sc ? String(sc).toUpperCase() : '';
        if (code) set.add(code);
      }
    }
    return set;
  }, [liveStatus?.skippedStations]);

  const effectiveTimelineStations = useMemo(() => {
    if (!route?.stations?.length) return [];

    let baseStations = route.stations;
    if (showDivertedRoute && divertedRouteInfo) {
      const { fromIdx, toIdx, viaList } = divertedRouteInfo;
      if (fromIdx >= 0 && toIdx > fromIdx) {
        const head = route.stations.slice(0, fromIdx + 1);
        const tail = route.stations.slice(toIdx);
        const bypassedHaltsCount = route.stations.slice(fromIdx + 1, toIdx).filter((s: any) => s?.isHalt).length;
        const bypassedTotalCount = Math.max(0, toIdx - fromIdx - 1);

        const bypassSummaryMarker = {
          sequenceNumber: 8999,
          stationCode: 'BYPASS',
          stationName: `Bypassed Normal Route (${bypassedHaltsCount} halt${bypassedHaltsCount === 1 ? '' : 's'}, ${bypassedTotalCount} total stops skipped)`,
          isHalt: true,
          haltMinutes: 0,
          isDivertedPlaceholder: true,
          isBypassedBanner: true,
          distance: null,
        };

        const replacementStops =
          viaList.length > 0
            ? [
                bypassSummaryMarker,
                ...viaList.map((v, idx) => {
                  const ls = liveStopByCode.get(String(v.stationCode || '').toUpperCase());
                  const explicitDivertedHalt = Boolean(ls?.isHalt);
                  const localCat = getStationCategory(String(v.stationCode || ''));
                  const stationLabel = String(v.stationName || ls?.stationName || '');
                  const isMajorDivertedJunction = Boolean(
                    (localCat && (localCat === 'NSG1' || localCat === 'NSG2' || localCat === 'NSG3')) ||
                    /\b(jn|junction|terminal|central|cantt)\b/i.test(stationLabel)
                  );
                  const keepExpandedInDivertedTimeline = explicitDivertedHalt || isMajorDivertedJunction;
                  return {
                    sequenceNumber: 9000 + idx,
                    stationCode: v.stationCode,
                    stationName: v.stationName,
                    isHalt: keepExpandedInDivertedTimeline,
                    isDivertedExplicitHalt: explicitDivertedHalt,
                    isDivertedMajorJunction: isMajorDivertedJunction,
                    haltMinutes: 0,
                    isDivertedReplacement: true,
                    arrivalTime: ls?.scheduledArrival || null,
                    departureTime: ls?.scheduledDeparture || null,
                    distance: ls?.distance ?? null,
                  };
                }),
              ]
            : [
                {
                  sequenceNumber: 9000,
                  stationCode: 'DIVERT',
                  stationName: `Diverted between ${divertedRouteInfo.fromLabel} and ${divertedRouteInfo.toLabel} (${bypassedTotalCount} stops skipped)`,
                  isHalt: true,
                  haltMinutes: 0,
                  isDivertedPlaceholder: true,
                  isBypassedBanner: true,
                  distance: null,
                },
              ];

        baseStations = [...head, ...replacementStops, ...tail];
      }
    }

    // Inject temporary New Source / New Destination (Non-Route Station) for partially cancelled trains
    if (partialRouteOverride && (partialRouteOverride.newSource || partialRouteOverride.newDestination) && baseStations.length > 0) {
      const result = [...baseStations];
      const hasStationActive = (code?: string | null) => {
        if (!code) return false;
        const up = code.toUpperCase();
        return result.some((st: any) => String(st?.stationCode || '').toUpperCase() === up && !skippedStationCodeSet.has(up));
      };

      if (partialRouteOverride.newSource && !hasStationActive(partialRouteOverride.newSource.code)) {
        const ns = partialRouteOverride.newSource;
        const nsLive = ns.code ? liveStopByCode.get(ns.code.toUpperCase()) : undefined;
        let insertOrigIdx = 0;
        while (insertOrigIdx < result.length && skippedStationCodeSet.has(String(result[insertOrigIdx]?.stationCode || '').toUpperCase())) {
          insertOrigIdx++;
        }
        result.splice(insertOrigIdx, 0, {
          sequenceNumber: 9801,
          stationCode: ns.code || 'ALT_ORIG',
          stationName: ns.name,
          isHalt: true,
          haltMinutes: 0,
          isPartialOverrideTerminal: true,
          partialOverrideKind: 'NEW_SOURCE',
          isNonRouteTerminal: ns.isNonRoute,
          arrivalTime: null,
          departureTime: nsLive?.scheduledDeparture || null,
          distance: nsLive?.distance ?? null,
        });
      }

      if (partialRouteOverride.newDestination && !hasStationActive(partialRouteOverride.newDestination.code)) {
        const nd = partialRouteOverride.newDestination;
        const ndLive = nd.code ? liveStopByCode.get(nd.code.toUpperCase()) : undefined;
        let insertDestIdx = result.length;
        while (insertDestIdx > 0 && skippedStationCodeSet.has(String(result[insertDestIdx - 1]?.stationCode || '').toUpperCase())) {
          insertDestIdx--;
        }
        result.splice(insertDestIdx, 0, {
          sequenceNumber: 9899,
          stationCode: nd.code || 'ALT_DEST',
          stationName: nd.name,
          isHalt: true,
          haltMinutes: 0,
          isPartialOverrideTerminal: true,
          partialOverrideKind: 'NEW_DESTINATION',
          isNonRouteTerminal: nd.isNonRoute,
          arrivalTime: ndLive?.scheduledArrival || null,
          departureTime: null,
          distance: ndLive?.distance ?? null,
        });
      }

      return result;
    }

    return baseStations;
  }, [divertedRouteInfo, liveStopByCode, partialRouteOverride, route?.stations, showDivertedRoute, skippedStationCodeSet]);

  const timelineItems = useMemo<TimelineItem[]>(() => {
    if (!effectiveTimelineStations || effectiveTimelineStations.length === 0) return [];

    const items: TimelineItem[] = [];
    let currentPassBlock: any[] = [];
    let passBlockCounter = 0;

    effectiveTimelineStations.forEach((s: any) => {
      if (s.isHalt) {
        if (currentPassBlock.length > 0) {
          const blockId = `block_${passBlockCounter++}`;
          items.push({
            type: 'PASS_BLOCK',
            id: blockId,
            stations: [...currentPassBlock],
          });
          currentPassBlock = [];
        }
        items.push({
          type: 'HALT',
          station: s,
        });
      } else {
        currentPassBlock.push(s);
      }
    });

    if (currentPassBlock.length > 0) {
      const blockId = `block_${passBlockCounter++}`;
      items.push({
        type: 'PASS_BLOCK',
        id: blockId,
        stations: [...currentPassBlock],
      });
    }

    return items;
  }, [effectiveTimelineStations]);

  // Distance-proportional track connector height so short hops (4 km) stay compact while long (100 km) and ultra-long (1000+ km) non-stop runs scale proportionally
  const computeSegmentGapPx = (km: number | null | undefined, mode: 'halt' | 'pass_inner' | 'collapsed_block'): number => {
    if (km == null || !isFinite(km) || km <= 0) {
      return mode === 'collapsed_block' ? 38 : 0;
    }
    if (mode === 'collapsed_block') {
      if (km <= 60) return Math.round(38 + km * 1.0);
      if (km <= 250) return Math.round(98 + (km - 60) * 0.55);
      if (km <= 1200) return Math.round(203 + (km - 250) * 0.16);
      return Math.min(360, Math.round(355 + (km - 1200) * 0.02));
    }
    if (mode === 'pass_inner') {
      if (km <= 3) return 0;
      return Math.min(54, Math.round((km - 3) * 1.35));
    }
    // 'halt': direct segment gap below a stopping station
    if (km <= 12) return Math.round(km);
    if (km <= 60) return Math.round(12 + (km - 12) * 1.25);
    if (km <= 250) return Math.round(72 + (km - 60) * 0.60);
    return Math.min(340, Math.round(186 + (km - 250) * 0.16));
  };

  // Smooth non-jumping segment progress (0..1) along the connecting track once a train departs a station
  const computeSegmentTravelProgress = (
    curStop: any,
    nextStop: any,
    liveCur: any,
    liveNext: any,
    isAtSt: boolean,
    isDepartedSt: boolean
  ): number => {
    void bottomTick; // Re-evaluate elapsed progression smoothly every 15s tick
    if (!showLive || originPreDepartureState.isYetToStart || isAtSt || !isDepartedSt) {
      return 0;
    }
    const curCode = curStop?.stationCode ? String(curStop.stationCode).toUpperCase() : '';
    const curDist = typeof curStop?.distance === 'number' ? curStop.distance : (typeof liveCur?.distance === 'number' ? liveCur.distance : null);
    const nextDist = typeof nextStop?.distance === 'number' ? nextStop.distance : (typeof liveNext?.distance === 'number' ? liveNext.distance : null);

    if (onboardGpsActive && gpsSnap && curCode && gpsSnap.segmentStartCode === curCode) {
      if (curDist != null && nextDist != null && nextDist > curDist + 0.3 && typeof gpsSnap.interpolatedDistanceKm === 'number') {
        return Math.min(0.95, Math.max(0.05, (gpsSnap.interpolatedDistanceKm - curDist) / (nextDist - curDist)));
      }
      return Math.min(0.94, Math.max(0.06, gpsSnap.segmentProgress));
    }

    const liveDist = typeof liveStatus?.currentDistanceKm === 'number' ? liveStatus.currentDistanceKm : null;

    if (curDist != null && nextDist != null && nextDist > curDist + 0.3 && liveDist != null && liveDist > curDist && liveDist < nextDist) {
      return Math.min(0.94, Math.max(0.05, (liveDist - curDist) / (nextDist - curDist)));
    }

    const parseClockMins = (val?: string | null): number | null => {
      if (!val) return null;
      let clean = String(val).trim();
      if (clean.includes('T')) {
        const ms = Date.parse(clean);
        if (!isNaN(ms)) {
          const p = getIstClockParts(new Date(ms));
          return p.hours * 60 + p.minutes;
        }
        clean = clean.slice(clean.indexOf('T') + 1, clean.indexOf('T') + 6);
      }
      const m = clean.match(/^(\d{1,2}):(\d{2})/);
      if (!m) return null;
      const hh = Number(m[1]);
      const mm = Number(m[2]);
      return isNaN(hh) || isNaN(mm) ? null : hh * 60 + mm;
    };

    // Derive effective departure time: actualDeparture -> expectedDeparture -> actualArrival + halt -> scheduled departure
    let depStr: string | null | undefined = liveCur?.actualDeparture || liveCur?.expectedDeparture;
    if (!depStr && liveCur?.actualArrival && String(liveCur.actualArrival).includes('T')) {
      const arrMs = Date.parse(liveCur.actualArrival);
      if (!isNaN(arrMs)) {
        const haltMins = Math.max(0, Number(curStop?.haltMinutes ?? 2) || 2);
        depStr = new Date(arrMs + haltMins * 60000).toISOString();
      }
    }
    if (!depStr) {
      depStr = curStop?.departureTime;
    }
    const arrStr = liveNext?.expectedArrival || liveNext?.actualArrival || nextStop?.arrivalTime || liveNext?.expectedDeparture || nextStop?.departureTime;

    // Exact ISO timestamp elapsed check when full dates are available (adjusting scheduled arr by overall delay if needed)
    if (depStr && arrStr && String(depStr).includes('T')) {
      const depMs = Date.parse(depStr);
      let arrMs = NaN;
      if (String(arrStr).includes('T')) {
        arrMs = Date.parse(arrStr);
      } else {
        const aMins = parseClockMins(arrStr);
        if (aMins != null && !isNaN(depMs)) {
          const delayMins = Math.max(0, Number(liveStatus?.delayMinutes ?? 0) || 0);
          const depParts = getIstClockParts(new Date(depMs));
          const depClockMins = depParts.hours * 60 + depParts.minutes;
          let delta = (aMins + delayMins - depClockMins) % 1440;
          if (delta < 0) delta += 1440;
          if (delta >= 2 && delta <= 1440) {
            arrMs = depMs + delta * 60000;
          }
        }
      }
      if (!isNaN(depMs) && !isNaN(arrMs) && arrMs > depMs) {
        return Math.min(0.94, Math.max(0.06, (Date.now() - depMs) / (arrMs - depMs)));
      }
    }

    const depMinsRaw = parseClockMins(depStr);
    if (depMinsRaw != null) {
      const nowParts = getIstClockParts(new Date());
      const nowMins = nowParts.hours * 60 + nowParts.minutes;
      const curDay = curStop?.sequenceNumber != null ? (stationDayMap.get(curStop.sequenceNumber) || 1) : 1;
      const nextDay = nextStop?.sequenceNumber != null ? (stationDayMap.get(nextStop.sequenceNumber) || curDay) : curDay;
      const dayDelta = Math.max(0, nextDay - curDay);

      let totalSpanMins: number | null = null;
      const arrMinsRaw = parseClockMins(arrStr);
      if (arrMinsRaw != null) {
        totalSpanMins = (arrMinsRaw - depMinsRaw) + dayDelta * 1440;
        while (totalSpanMins <= 0) totalSpanMins += 1440;
        if (curDist != null && nextDist != null && nextDist > curDist) {
          // Physical speed guard (> 130 km/h) prevents 24h+ non-stop legs from collapsing to < 1h
          while (((nextDist - curDist) / (totalSpanMins / 60)) > 130 && totalSpanMins < 14400) {
            totalSpanMins += 1440;
          }
        }
      } else if (curDist != null && nextDist != null && nextDist > curDist) {
        const spd = Math.max(30, originPreDepartureState.effectiveLiveSpeed || 60);
        totalSpanMins = ((nextDist - curDist) / spd) * 60;
      }

      if (totalSpanMins != null && totalSpanMins >= 2) {
        let elapsed: number | null = null;
        if (arrMinsRaw != null && totalSpanMins > 720) {
          const remClock = (arrMinsRaw - nowMins + 1440) % 1440;
          for (let k = 0; k <= 3; k++) {
            const candidate = nowMins - (depMinsRaw - k * 1440);
            if (candidate >= 0 && candidate <= totalSpanMins) {
              const candRemMod = (totalSpanMins - candidate) % 1440;
              if (Math.abs(candRemMod - remClock) < 15 || Math.abs(Math.abs(candRemMod - remClock) - 1440) < 15) {
                elapsed = candidate;
                break;
              }
            }
          }
        }
        if (elapsed == null) {
          let depMins = depMinsRaw;
          while (depMins > nowMins + 180) depMins -= 1440;
          elapsed = Math.max(0, nowMins - depMins);
        }
        return Math.min(0.94, Math.max(0.06, elapsed / totalSpanMins));
      }
    }

    return 0.42;
  };

  const toggleBlock = (blockId: string) => {
    setExpandedBlocks(prev => ({
      ...prev,
      [blockId]: !prev[blockId]
    }));
  };

  if (loading) {
    return (
      <div className="text-center py-20 text-slate-500">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-500 mx-auto mb-4" />
        <p>Loading train profile...</p>
      </div>
    );
  }

  if (error || !train) {
    return (
      <div className="w-full px-2 sm:px-4 py-12">
        <div className="bg-red-950/40 border border-red-800/60 p-4 rounded-xl flex items-center space-x-2 text-red-300 text-sm">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>{error || 'Train details not found.'}</span>
        </div>
        <button
          onClick={() => navigate('/')}
          className="mt-4 bg-slate-900 border border-slate-800 text-slate-300 px-4 py-2 rounded-lg text-sm"
        >
          Go Back Home
        </button>
      </div>
    );
  }

  const renderRunningDaysList = (runDaysString: string | undefined) => {
    if (!runDaysString) return null;
    const { mask } = parseActiveWeekdaysMask(runDaysString);
    const daysMap = [
      { key: 'sun', label: 'S' },
      { key: 'mon', label: 'M' },
      { key: 'tue', label: 'T' },
      { key: 'wed', label: 'W' },
      { key: 'thu', label: 'T' },
      { key: 'fri', label: 'F' },
      { key: 'sat', label: 'S' }
    ];

    return (
      <div className="flex items-center space-x-1.5 bg-slate-950/50 px-2.5 py-1 rounded-md border border-white/5">
        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Runs:</span>
        <div className="flex items-center space-x-1">
          {daysMap.map((d, i) => {
            const isActive = mask[i];
            return (
              <span
                key={i}
                className={`w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-black border transition-all ${
                  isActive
                    ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30'
                    : 'bg-white/2 text-slate-650 border-white/5'
                }`}
                title={d.key.toUpperCase()}
              >
                {d.label}
              </span>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full px-0 sm:px-4 py-2 sm:py-6 space-y-4 pb-20 sm:pb-8">
      <div className="flex items-center justify-between px-2 sm:px-0">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center space-x-2 text-slate-400 hover:text-slate-200 transition-colors text-xs sm:text-sm font-semibold cursor-pointer bg-slate-900/40 border border-slate-800/80 px-3 py-1.5 rounded-lg hover:bg-slate-900"
        >
          <ArrowLeft className="h-4 w-4 text-indigo-400" />
          <span>Back to Previous Page</span>
        </button>
      </div>

      {/* Non-Running Day Schedule Notice (Top Banner) */}
      {scheduleStatus.hasScheduleInfo && !scheduleStatus.runsOnSelectedDate && (
        <div className="liquid-glass border-amber-400/50 bg-amber-950/40 text-amber-100 px-4 py-3.5 rounded-2xl shadow-lg space-y-2.5 animate-fadeIn">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-extrabold text-amber-200">
                Train {train?.trainNumber || trainNumber} is NOT running on {scheduleStatus.selectedDateFormatted}
              </div>
              <div className="text-[11px] text-amber-200/80 mt-0.5">
                Runs only on: <strong className="text-white">{scheduleStatus.activeDayLabels.join(' • ')}</strong>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {scheduleStatus.previousRun && (
              <button
                type="button"
                onClick={() => {
                  setSelectedJourneyDate(scheduleStatus.previousRun!.dateStr);
                  const next = new URLSearchParams(searchParams);
                  next.set('journeyDate', scheduleStatus.previousRun!.dateStr);
                  setSearchParams(next, { replace: true });
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-950/70 hover:bg-slate-900 border border-amber-400/35 text-xs font-bold text-slate-100 flex items-center gap-1.5 cursor-pointer transition"
                title="Switch to previous running date"
              >
                <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  Previously ran on: <strong className="text-amber-300">{scheduleStatus.previousRun.formattedDate}</strong>{' '}
                  <span className="text-[10px] text-slate-400">({scheduleStatus.previousRun.relativeLabel})</span>
                </span>
              </button>
            )}
            {scheduleStatus.nextRun && (
              <button
                type="button"
                onClick={() => {
                  setSelectedJourneyDate(scheduleStatus.nextRun!.dateStr);
                  const next = new URLSearchParams(searchParams);
                  next.set('journeyDate', scheduleStatus.nextRun!.dateStr);
                  setSearchParams(next, { replace: true });
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-400/45 text-xs font-bold text-emerald-100 flex items-center gap-1.5 cursor-pointer transition"
                title="Switch to next running date"
              >
                <ArrowRight className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>
                  Next runs on: <strong className="text-emerald-300">{scheduleStatus.nextRun.formattedDate}</strong>{' '}
                  <span className="text-[10px] text-emerald-200/80">({scheduleStatus.nextRun.relativeLabel})</span>
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Clean Disruption / Reschedule Alert Banner (amber for rescheduled, red for cancelled/diverted) */}
      {!dismissDisruptionBanner && disruptionBannerText && (
        <div
          className={`${
            isRescheduledOnlyBanner
              ? 'bg-amber-600 border border-amber-400/50'
              : 'bg-[#d32f2f]'
          } text-white px-4 py-3 rounded-xl shadow-lg flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold animate-fadeIn`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="truncate sm:whitespace-normal">{disruptionBannerText}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsDisruptionModalOpen(true)}
              className="px-2.5 py-1 rounded bg-black/20 hover:bg-black/30 text-[11px] font-bold uppercase tracking-wider text-white transition flex items-center gap-1 cursor-pointer"
            >
              <Mail className="w-3 h-3" />
              <span>Email Advisory</span>
            </button>
            <button
              onClick={() => navigate('/disruptions')}
              className="hidden sm:inline-block px-2.5 py-1 rounded bg-black/20 hover:bg-black/30 text-[11px] font-bold uppercase tracking-wider text-white transition"
            >
              Details
            </button>
            <button
              onClick={() => setDismissDisruptionBanner(true)}
              className="p-1 hover:bg-black/20 rounded-md transition text-white/90 hover:text-white"
              title="Dismiss alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Train Metadata Header */}
      <div className="bg-slate-900 border border-slate-800 p-4 sm:p-6 rounded-xl shadow-lg space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-3xl font-extrabold text-slate-100 tracking-tight">{translateName(train.trainName, language)}</h1>
              <span className="bg-indigo-900/60 border border-indigo-750 text-indigo-400 px-2 py-0.5 rounded text-xs sm:text-sm font-bold uppercase">{train.trainNumber}</span>
              <RakeTypeBadge rakeType={coachComposition?.rakeType || train.rakeType} size="sm" />
              {isSpecialTrain && (
                <span className="bg-amber-950/70 border border-amber-800/60 text-amber-300 text-[11px] sm:text-xs px-2.5 py-0.5 rounded-full font-semibold flex items-center gap-1 shadow-sm">
                  ⭐ Special Train (Low Operational Priority)
                </span>
              )}
            </div>
            
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-800">{train.trainType}</span>
              <span>•</span>
              <span>Category: {train.category}</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="hidden sm:inline">•</span>
                {renderRunningDaysList(train.runningDays)}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              onClick={handleToggleLive}
              disabled={syncState === 'CONNECTING'}
              className={`flex items-center space-x-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold tracking-wide border cursor-pointer transition-all ${
                syncState !== 'IDLE' 
                  ? 'bg-amber-600/20 border-amber-500/30 text-amber-400 hover:bg-slate-950' 
                  : 'bg-indigo-600 border-indigo-700 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/10'
              }`}
            >
              <Navigation className={`h-4 w-4 ${syncState === 'CONNECTING' ? 'animate-pulse' : ''}`} />
              <span>
                {syncState === 'IDLE' && t('trackLive')}
                {syncState === 'CONNECTING' && t('locating')}
                {syncState === 'CONNECTED' && t('stopTracking')}
                {syncState === 'POLLING' && t('stopTracking')}
              </span>
            </button>

            {(route || coachComposition) && (
              <button
                onClick={() => setShowCoachLayout(!showCoachLayout)}
                className={`flex items-center space-x-1.5 px-4 py-2 rounded-lg text-sm font-semibold tracking-wide border cursor-pointer transition-all ${
                  showCoachLayout
                    ? 'bg-indigo-600/20 border-indigo-500/30 text-indigo-405 hover:bg-slate-950 shadow-md'
                    : 'bg-slate-950 hover:bg-slate-850 border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <span className="text-xs">💺</span>
                <span>{showCoachLayout ? 'Hide Seating' : 'Coach Position'}</span>
              </button>
            )}

            <button
              onClick={() => setIsFoodModalOpen(true)}
              className="flex items-center space-x-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold tracking-wide border cursor-pointer transition-all bg-gradient-to-r from-amber-500/10 to-orange-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20 shadow-sm"
              title="View Station Delicacies and Safe Meal Halts"
            >
              <span>🍱</span>
              <span className="hidden sm:inline">Food on Track</span>
              <span className="sm:hidden">Food</span>
            </button>

            <button
              onClick={handleToggleFavorite}
              className={`border p-2 rounded-lg transition-colors cursor-pointer ${
                isFavorite 
                  ? 'bg-red-950/20 border-red-900/30 text-red-500 hover:bg-slate-950' 
                  : 'bg-slate-950 hover:bg-slate-850 border-slate-800 text-slate-400 hover:text-red-400'
              }`}
            >
              <Heart className={`h-5 w-5 ${isFavorite ? 'fill-red-500' : ''}`} />
            </button>

            <button
              onClick={() => {
                const token = localStorage.getItem('accessToken');
                if (!token) {
                  navigate('/login');
                  return;
                }
                setShowAlertModal(true);
              }}
              className={`border p-2 rounded-lg transition-colors cursor-pointer ${
                hasAlert 
                  ? 'bg-amber-950/20 border-amber-900/30 text-amber-500 hover:bg-slate-950' 
                  : 'bg-slate-950 hover:bg-slate-850 border-slate-800 text-slate-400 hover:text-amber-500'
              }`}
            >
              <Bell className={`h-5 w-5 ${hasAlert ? 'fill-amber-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* Top View Switcher: Running (Timeline) | Near / Crossings (Schematic) */}
        <div className="border-t border-slate-800/80 pt-3 flex items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-950 border border-slate-800 shadow-inner">
            <button
              type="button"
              onClick={() => setDetailTab('RUNNING')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold tracking-wide transition-all cursor-pointer flex items-center gap-1.5 ${
                detailTab === 'RUNNING'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Train className="w-3.5 h-3.5" />
              <span>Running</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('NEAR')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold tracking-wide transition-all cursor-pointer flex items-center gap-1.5 ${
                detailTab === 'NEAR'
                  ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>Near / Crossings</span>
            </button>
          </div>
          {detailTab === 'NEAR' && (
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              Ahead, behind &amp; opposite trains on your corridor
            </span>
          )}
        </div>

        {/* Journey Date Selector — for tracking yesterday's/today's/tomorrow's rake */}
        <div className="border-t border-slate-800/80 pt-3 pb-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-500 mr-1">🗓 Journey Started:</span>
            {[
              { label: 'Yesterday', offset: -1 },
              { label: 'Today', offset: 0 },
              { label: 'Tomorrow', offset: 1 },
            ].map(({ label, offset }) => {
              const dateStr = getOffsetDateString(offset);
              const isSelected = selectedJourneyDate === dateStr;
              return (
                <button
                  key={label}
                  onClick={() => {
                    setSelectedJourneyDate(dateStr);
                    const next = new URLSearchParams(searchParams);
                    next.set('journeyDate', dateStr);
                    setSearchParams(next, { replace: true });
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600/30 border-indigo-500/50 text-indigo-300 shadow-sm shadow-indigo-500/10'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <input
              type="date"
              value={selectedJourneyDate}
              onChange={(e) => {
                setSelectedJourneyDate(e.target.value);
                const next = new URLSearchParams(searchParams);
                next.set('journeyDate', e.target.value);
                setSearchParams(next, { replace: true });
              }}
              className="bg-slate-950 border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1 text-xs font-bold outline-none focus:border-indigo-500 [color-scheme:dark] cursor-pointer"
            />
            {selectedJourneyDate !== getTodayDateString() && (
              <span className="text-[10px] bg-amber-500/15 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold animate-pulse">
                Tracking {selectedJourneyDate < getTodayDateString() ? "previous day's" : "future"} rake
              </span>
            )}
            {liveStatus?.startDate && (
              <span className="text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                Rake started: {liveStatus.startDate}
              </span>
            )}
          </div>
        </div>

        {/* Train Operational Telemetry & Schedule Overview Card */}
        <div className="rounded-xl bg-[#0c101c]/90 border border-slate-800/80 p-3.5 sm:p-4 space-y-3.5 shadow-md">
          {/* RUNS ON Section */}
          <div>
            <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase mb-2">RUNS ON</div>
            <div className="flex flex-wrap items-center gap-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => {
                const runs = trainRunsOnDay(day);
                const isSelectedDay = currentDayOfWeekShort.toLowerCase() === day.toLowerCase();

                let pillClass = "bg-[#182032] text-slate-300 border border-slate-700/50";
                if (isSelectedDay && !runs) {
                  pillClass = "bg-rose-600/30 text-rose-200 font-bold border border-rose-500/60 line-through";
                } else if (isSelectedDay) {
                  pillClass = "bg-blue-600 text-white font-bold shadow-md shadow-blue-600/30 border border-blue-500";
                } else if (!runs) {
                  pillClass = "bg-[#121624] text-slate-600 border border-slate-800/40 opacity-40";
                }

                return (
                  <span
                    key={day}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all select-none ${pillClass}`}
                  >
                    {day}
                  </span>
                );
              })}
            </div>
          </div>

          {/* 6-Metric Operational Grid */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {/* DISTANCE */}
            <div className="bg-[#131929]/90 border border-slate-800/80 rounded-xl p-3 flex flex-col justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <Route className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">DISTANCE</span>
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-100 mt-1 truncate">
                {totalDistanceFormatted}
              </div>
            </div>

            {/* DURATION */}
            <div className="bg-[#131929]/90 border border-slate-800/80 rounded-xl p-2.5 sm:p-3 flex flex-col justify-between">
              <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-normal sm:tracking-wider">
                <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" />
                <span className="whitespace-nowrap">DURATION</span>
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-100 mt-1 whitespace-nowrap">
                {totalDurationFormatted}
              </div>
            </div>

            {/* HALTS */}
            <div className="bg-[#131929]/90 border border-slate-800/80 rounded-xl p-2.5 sm:p-3 flex flex-col justify-between">
              <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-normal sm:tracking-wider">
                <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" />
                <span className="whitespace-nowrap">HALTS</span>
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-100 mt-1 whitespace-nowrap">
                {totalHalts}
              </div>
            </div>

            {/* AVG SPEED */}
            <div className="bg-[#131929]/90 border border-slate-800/80 rounded-xl p-2.5 sm:p-3 flex flex-col justify-between">
              <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-normal sm:tracking-wider">
                <Gauge className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" />
                <span className="whitespace-nowrap">AVG</span>
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-100 mt-1 whitespace-nowrap">
                {avgSpeedFormatted}
              </div>
            </div>

            {/* MAX SPEED */}
            <div className="bg-[#131929]/90 border border-slate-800/80 rounded-xl p-2.5 sm:p-3 flex flex-col justify-between">
              <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-normal sm:tracking-wider">
                <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" />
                <span className="whitespace-nowrap">MAX</span>
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-100 mt-1 whitespace-nowrap">
                {maxSpeedFormatted}
              </div>
            </div>

            {/* RETURN */}
            {returnTrainNumber ? (
              <button
                type="button"
                onClick={() => {
                  navigate(`/trains/${returnTrainNumber}`);
                }}
                className="bg-[#131929]/90 hover:bg-[#1b233a] border border-slate-800/80 hover:border-blue-500/50 rounded-xl p-3 flex flex-col justify-between text-left transition-all cursor-pointer group shadow-sm"
                title={`Tap to view return train ${returnTrainNumber}`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 group-hover:text-blue-400 uppercase tracking-wider transition-colors">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-400 shrink-0 transition-colors" />
                  <span className="truncate">RETURN</span>
                </div>
                <div className="text-sm sm:text-base font-extrabold text-blue-400 group-hover:text-blue-300 mt-1 truncate flex items-center justify-between">
                  <span>{returnTrainNumber}</span>
                  <span className="text-[10px] text-slate-500 group-hover:text-blue-400 transition-colors">⇄</span>
                </div>
              </button>
            ) : (
              <div className="bg-[#131929]/90 border border-slate-800/80 rounded-xl p-3 flex flex-col justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">RETURN</span>
                </div>
                <div className="text-sm sm:text-base font-extrabold text-slate-500 mt-1 truncate">
                  --
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Route Summary */}
        <div className="border-t border-slate-800/80 pt-4 flex flex-wrap items-center justify-between text-sm gap-4">
          <div className="flex items-center space-x-4">
            <div className="text-left">
              <p className="text-xs text-slate-500">{t('origin')}</p>
              <p className="font-semibold text-slate-200">{translateName(getStationDisplayName(train.sourceStation), language)}</p>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-650" />
            <div className="text-left">
              <p className="text-xs text-slate-500">{t('destination')}</p>
              <p className="font-semibold text-slate-200">{translateName(getStationDisplayName(train.destinationStation), language)}</p>
            </div>
          </div>

          <div className="flex items-center space-x-8 text-xs text-slate-450">
            <div>
              <p className="text-slate-400">{t('distance')}</p>
              <p className="font-bold text-slate-300">{train.distance != null ? `${train.distance} km` : "--"}</p>
            </div>
            <div>
              <p className="text-slate-400">{t('duration')}</p>
              <p className="font-bold text-slate-300">{train.duration != null ? formatDurationInHours(train.duration) : "--"}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Punctuality Analysis & Fare Estimation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* On-Time Punctuality Card */}
        <div className="bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-xl shadow-lg space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-100">Historical Punctuality</h2>
            </div>
            {delayReport?.punctualityGrade && (
              <span className={`px-2 py-0.5 rounded text-xs font-black uppercase ${
                delayReport.punctualityGrade === 'A' || delayReport.punctualityGrade === 'A+' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                delayReport.punctualityGrade === 'B' ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30' :
                delayReport.punctualityGrade === 'C' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              }`}>
                Grade {delayReport.punctualityGrade.replace(/^GRADE\s+/i, '')}
              </span>
            )}
          </div>

          {loadingDelay ? (
            <div className="py-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Clock className="w-3.5 h-3.5 animate-spin text-slate-500" /> Loading punctuality metrics...
            </div>
          ) : delayReport ? (
            (() => {
              const rawPct = delayReport.ontimePercentage ?? delayReport.onTimePercentage;
              const pct = rawPct != null && Number.isFinite(Number(rawPct)) ? Number(rawPct) : null;
              const rawAvg = delayReport.avgArrivalDelayMinutes ?? delayReport.historicalAverageDelayMinutes;
              const avg = rawAvg != null && Number.isFinite(Number(rawAvg)) ? Number(rawAvg) : null;
              const hasMetrics = pct != null || avg != null;

              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">On-Time Performance</span>
                    <span className="font-bold text-slate-200">
                      {pct != null ? `${Math.round(pct)}%` : 'N/A'}
                    </span>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-2 rounded-full ${
                        pct == null ? 'bg-slate-700' :
                        pct >= 85 ? 'bg-emerald-500' :
                        pct >= 70 ? 'bg-sky-500' :
                        pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{ width: pct != null ? `${Math.min(100, Math.max(5, pct))}%` : '0%' }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/60">
                    <span className="text-slate-400">Average Delay:</span>
                    <span className="font-semibold text-slate-200">
                      {avg != null
                        ? formatDelayInHours(avg)
                        : 'No Data'}
                    </span>
                  </div>
                  {(!hasMetrics || delayReport.remarks) && (
                    <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800/40">
                      {delayReport.remarks || 'Historical punctuality metrics are not available for this train yet.'}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={handleOpenFullDelayPage}
                    className="w-full py-2 px-3 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer mt-1"
                  >
                    <span>Track Full Delay</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })()
          ) : (
            <div className="py-2 space-y-2.5">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Punctuality metrics are loaded on demand to save API quota.
              </p>
              {delayError && (
                <p className="text-[11px] text-amber-300 font-medium">{delayError}</p>
              )}
              <button
                type="button"
                onClick={handleLoadDelayReport}
                className="w-full py-2 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Check Punctuality Stats</span>
              </button>
            </div>
          )}
        </div>

        {/* Interactive Ticket Fare Calculator Card */}
        <div className="bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-xl shadow-lg space-y-3.5">
          {/* Header with Title, Category Badge, and Distance */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800/80 pb-3 gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-indigo-500/20 text-indigo-400">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-slate-100 leading-tight">Ticket Fare Calculator</h2>
                  {interactiveFareData && (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-indigo-950/80 border border-indigo-700/60 text-indigo-300">
                      {interactiveFareData.categoryLabel}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5">IRCTC distance slab & train-type fare engine</p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              {/* Quota Selector (General vs Tatkal) */}
              <div className="flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSelectedQuota('GN')}
                  className={`px-2 py-1 rounded text-[10px] font-bold transition cursor-pointer ${
                    selectedQuota === 'GN'
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  General
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedQuota('TQ')}
                  className={`px-2 py-1 rounded text-[10px] font-bold transition flex items-center gap-1 cursor-pointer ${
                    selectedQuota === 'TQ'
                      ? 'bg-amber-500 text-slate-950 font-black shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Zap className="w-3 h-3" />
                  Tatkal
                </button>
              </div>

              {/* Distance pill */}
              {interactiveFareData && (
                <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-950/60 border border-indigo-750 text-indigo-300 text-xs font-black">
                  <Sparkles className="w-3 h-3 text-indigo-400" />
                  <span>{interactiveFareData.distanceKm} km</span>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Station Pair Selector with Custom Curved Dropdowns */}
          {route?.stations && route.stations.length > 1 && (
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-2.5 sm:p-3 space-y-2">
              <div className="flex items-center justify-between gap-1.5 sm:gap-2 text-xs">
                {/* Boarding Station Custom Dropdown */}
                <StationSelectorDropdown
                  label="Boarding From:"
                  value={selectedFareFrom || (route.stations[0]?.stationCode || '')}
                  onChange={(code) => setSelectedFareFrom(code)}
                  stations={route.stations}
                  badgeColor="emerald"
                />

                {/* Swap Button */}
                <div className="pt-4 shrink-0">
                  <button
                    type="button"
                    onClick={swapFareStations}
                    className="p-2 rounded-xl bg-slate-850 hover:bg-slate-800 active:scale-95 border border-slate-700/80 text-slate-300 hover:text-white transition-all shadow-md cursor-pointer hover:border-indigo-500/50 hover:shadow-indigo-500/10"
                    title="Swap Boarding and Destination stations"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-400" />
                  </button>
                </div>

                {/* Destination Station Custom Dropdown */}
                <StationSelectorDropdown
                  label="Destination To:"
                  value={selectedFareTo || (route.stations[route.stations.length - 1]?.stationCode || '')}
                  onChange={(code) => setSelectedFareTo(code)}
                  stations={route.stations}
                  badgeColor="indigo"
                />
              </div>
            </div>
          )}

          {/* Interactive Class Fare Grid */}
          {interactiveFareData && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {interactiveFareData.classes.map((c) => {
                  const isSelected = selectedClassCode === c.code;
                  const isTatkal = selectedQuota === 'TQ';
                  const isTatkalN_A = isTatkal && !c.tatkalAllowed;
                  const displayPrice = isTatkal ? (c.tatkalAllowed ? c.tatkalTotal : c.total) : c.total;

                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => setSelectedClassCode(c.code)}
                      className={`rounded-xl p-2.5 text-left transition-all relative border cursor-pointer ${
                        isSelected
                          ? isTatkal
                            ? 'bg-amber-950/30 border-amber-500 shadow-md shadow-amber-950/40 ring-1 ring-amber-500/40'
                            : 'bg-indigo-950/60 border-indigo-500 shadow-md shadow-indigo-950/50 ring-1 ring-indigo-500/40'
                          : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700 hover:bg-slate-850/40'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-0.5">
                        <span className={`text-[11px] font-black tracking-wide uppercase ${
                          isTatkal && c.tatkalAllowed ? 'text-amber-400' : 'text-indigo-400'
                        }`}>
                          {c.code}
                        </span>
                        <span className={`text-[8px] font-extrabold uppercase px-1.5 py-0.2 rounded-full ${
                          isTatkalN_A
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : isTatkal && c.tatkalAllowed
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : c.ac
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                            : 'bg-slate-800 text-slate-400'
                        }`}>
                          {isTatkalN_A ? 'GN Only' : isTatkal ? 'Tatkal' : c.tag}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{c.name}</div>
                      <div className={`text-base font-extrabold mt-1 ${
                        isTatkal && c.tatkalAllowed ? 'text-amber-400' : isTatkalN_A ? 'text-slate-400' : 'text-white'
                      }`}>
                        ₹{displayPrice.toLocaleString('en-IN')}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Class Fare Breakdown Tray */}
              {(() => {
                const activeClass = interactiveFareData.classes.find(c => c.code === selectedClassCode) || interactiveFareData.classes[0];
                const isTatkal = selectedQuota === 'TQ';
                const finalPayable = isTatkal && activeClass.tatkalAllowed ? activeClass.tatkalTotal : activeClass.total;

                return (
                  <div className="bg-slate-950/70 border border-slate-800/90 rounded-xl p-3 text-xs space-y-1.5 animate-fadeIn">
                    <div className="flex items-center justify-between text-slate-300 font-bold border-b border-slate-800 pb-1.5">
                      <span className="flex items-center gap-1.5 text-indigo-300">
                        <Info className="w-3.5 h-3.5" />
                        {activeClass.name} ({activeClass.code}) • {isTatkal ? 'Tatkal Quota' : 'General Quota'} Breakdown
                      </span>
                      <span className={`font-extrabold text-sm ${isTatkal && activeClass.tatkalAllowed ? 'text-amber-400' : 'text-white'}`}>
                        ₹{finalPayable.toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1">
                      <div>
                        <span className="text-slate-500 block">
                          {interactiveFareData.isLuxuryTrain ? '7-Day Royal Cruise' : interactiveFareData.isBharatGaurav ? 'Pilgrim Circuit Base' : 'Base Distance Fare'}
                        </span>
                        <span className="text-slate-200 font-semibold">₹{activeClass.base.toLocaleString('en-IN')}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          {interactiveFareData.isLuxuryTrain
                            ? 'Dining & Butler'
                            : interactiveFareData.isBharatGaurav
                            ? 'Hotel & Veg Meals'
                            : interactiveFareData.isSpecialFare
                            ? 'Special Fare (1.3x)'
                            : interactiveFareData.isSF
                            ? 'Superfast Surcharge'
                            : 'Express Surcharge'}
                        </span>
                        <span className="text-slate-200 font-semibold">
                          {interactiveFareData.isLuxuryTrain || interactiveFareData.isBharatGaurav
                            ? 'All-Inclusive'
                            : interactiveFareData.isSpecialFare
                            ? `+₹${activeClass.specialSurcharge.toLocaleString('en-IN')}`
                            : `₹${activeClass.surcharge}`}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          {interactiveFareData.isLuxuryTrain ? 'Guided Excursions' : interactiveFareData.isBharatGaurav ? 'VIP Darshan & Guide' : isTatkal ? 'Tatkal Charge' : activeClass.cateringFee > 0 ? 'Catering' : 'Reservation Fee'}
                        </span>
                        <span className={`font-semibold ${isTatkal && activeClass.tatkalAllowed ? 'text-amber-400 font-bold' : 'text-slate-200'}`}>
                          {interactiveFareData.isLuxuryTrain || interactiveFareData.isBharatGaurav
                            ? 'Included'
                            : isTatkal
                            ? (activeClass.tatkalAllowed ? `+₹${activeClass.tatkalCharge}` : 'Not Applicable')
                            : activeClass.cateringFee > 0
                            ? `₹${activeClass.cateringFee}`
                            : `₹${activeClass.resFee}`}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          {interactiveFareData.isLuxuryTrain || interactiveFareData.isBharatGaurav ? 'Taxes & Insurance' : 'GST (AC Only)'}
                        </span>
                        <span className="text-slate-200 font-semibold">
                          {interactiveFareData.isLuxuryTrain || interactiveFareData.isBharatGaurav ? 'Included' : `₹${activeClass.gst}`}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        {isTatkal
                          ? (activeClass.tatkalAllowed ? `Tatkal quota rules applied (10-30% slab rate).` : `Tatkal is not permitted for First AC (1A). General fare applies.`)
                          : interactiveFareData.isLuxuryTrain
                          ? `All-inclusive 7-day royal itinerary (Accommodation, gourmet dining, private guided excursions & royal chauffeur).`
                          : interactiveFareData.isBharatGaurav
                          ? `All-inclusive IRCTC Spiritual Pilgrimage package (Round-trip rail, AC hotels, veg meals, transfers & guided darshan).`
                          : interactiveFareData.isToyTrain
                          ? `UNESCO World Heritage Mountain Railway scenic hill tariff.`
                          : `Calculated from ${interactiveFareData.categoryLabel} distance slab rates.`}
                      </span>
                      {activeClass.tatkalAllowed && !isTatkal && (
                        <button
                          type="button"
                          onClick={() => setSelectedQuota('TQ')}
                          className="text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Zap className="w-2.5 h-2.5" /> View Tatkal Fare
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Live Running Status Panel */}
      {showLive && liveStatus && (
        <div className="bg-amber-950/20 border border-amber-900/30 p-6 rounded-xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-amber-900/20 pb-3">
            <div className="flex items-center space-x-3 text-amber-400 font-bold">
              <Play className="h-4 w-4 fill-amber-400 animate-ping" />
              <span className="uppercase text-sm tracking-wide">Live Train Status</span>
              <div className="flex items-center space-x-1.5 pl-3 border-l border-amber-900/40 text-xs font-semibold text-slate-350">
                {syncState === 'CONNECTED' && (
                  <>
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>{t('liveStream')}</span>
                  </>
                )}
                {syncState === 'CONNECTING' && (
                  <>
                    <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse"></span>
                    <span>{t('syncing')}</span>
                  </>
                )}
                {syncState === 'POLLING' && (
                  <>
                    <span className="h-2 w-2 rounded-full bg-slate-500"></span>
                    <span>{t('polling')}</span>
                  </>
                )}
              </div>
            </div>
            <span className="text-xs text-slate-500">
              Updated {new Date(liveStatus.lastUpdatedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-500">{t('currentPos')}</p>
              <p className="font-bold text-slate-200 mt-0.5">
                {(() => {
                  const runStatus = (liveStatus.runStatus || liveStatus.status)?.toLowerCase();

                  const isStationCancelled = (stationCode?: string, statusStr?: string) => {
                    if (!stationCode) return false;
                    const isSkipped = liveStatus.skippedStations && liveStatus.skippedStations.some(
                      (sc: string) => sc?.toUpperCase() === stationCode?.toUpperCase()
                    );
                    const isStatusCancelled = statusStr ? (statusStr.toLowerCase().includes('cancel') || statusStr.toLowerCase().includes('skip')) : false;
                    return isSkipped || isStatusCancelled;
                  };

                  const isMoving = originPreDepartureState.effectiveLiveSpeed > 5;
                  const isReached = !isMoving && (
                    runStatus === 'reached' || 
                    runStatus === 'reached-destination' || 
                    runStatus === 'completed' ||
                    (liveStatus.routeProgress != null && liveStatus.routeProgress >= 0.999) ||
                    (liveStatus.nextStationName?.toLowerCase()?.includes('reached') && (liveStatus.routeProgress != null && liveStatus.routeProgress >= 0.9))
                  );

                  if (isReached) {
                    const destName = translateName(originPreDepartureState.destName || train?.destinationStation || liveStatus.nextStationName || 'Destination', language);
                    return originPreDepartureState.isDestShortTerminated
                      ? `Train ended early at ${destName}`
                      : `Reached ${destName}`;
                  }

                  const isPartiallyCancelled = !!(liveStatus.skippedStations && liveStatus.skippedStations.length > 0);
                  const isFullyCancelled = !!(liveStatus.isCancelled && (!isPartiallyCancelled || (route?.stations && liveStatus.skippedStations.length >= route.stations.length)));

                  if (isFullyCancelled) {
                    return 'Train is Cancelled';
                  }

                  if (originPreDepartureState.isYetToStart) {
                    const activeName = translateName(originPreDepartureState.originName || 'Origin', language);
                    const activeCode = originPreDepartureState.originCode;
                    if (originPreDepartureState.isOriginShortOriginated) {
                      const oldOrig = translateName(originPreDepartureState.cancelledOriginName || 'Scheduled origin', language);
                      return `Starts from ${activeName}${activeCode ? ` (${activeCode})` : ''} (cancelled from ${oldOrig})`;
                    }
                    return `Yet to start from ${activeName}${activeCode ? ` (${activeCode})` : ''}`;
                  }

                  // 1. If live location info exists and describes current position, normalize grammar (e.g. "departed at" -> "Departed from")
                  if (liveStatus.lastLocationInfo && 
                      !liveStatus.lastLocationInfo.toLowerCase().includes('yet to start') &&
                      !liveStatus.lastLocationInfo.toLowerCase().includes('not started')) {
                    const cleanLoc = String(liveStatus.lastLocationInfo)
                      .replace(/^departed\s+at\s+/i, 'Departed from ')
                      .replace(/^at[-_\s]?station\s+at\s+/i, 'At ')
                      .trim();
                    return translateName(cleanLoc, language);
                  }

                  // 2. Map from currentStationCode if available and NOT cancelled
                  if (liveStatus.currentStationCode && liveStatus.currentStationCode !== '-' && !isStationCancelled(liveStatus.currentStationCode)) {
                    const matchedStation = route?.stations?.find(
                      (s: any) => s.stationCode?.toUpperCase() === liveStatus.currentStationCode?.toUpperCase()
                    );
                    const stationName = matchedStation 
                      ? translateName(matchedStation.stationName, language) 
                      : translateName(liveStatus.currentStationName, language);

                    const currentStationStatus = liveStatus.stations?.find(
                      (s: any) => s.stationCode?.toUpperCase() === liveStatus.currentStationCode?.toUpperCase()
                    );
                    const prefix = currentStationStatus?.status?.toLowerCase() === 'departed' ? 'Departed' : 'At';
                    return `${prefix} ${stationName} (${liveStatus.currentStationCode})`;
                  }

                  // 3. Check for starting station (handling partial origin cancellation)
                  const firstStation = liveStatus.stations?.[0] || route?.stations?.[0];
                  const firstStationIsCancelled = isStationCancelled(firstStation?.stationCode, firstStation?.status);

                  const firstActiveStation = liveStatus.stations?.find((s: any) => !isStationCancelled(s.stationCode, s.status)) ||
                                            route?.stations?.find((s: any) => !isStationCancelled(s.stationCode));

                  const hasSpeed = liveStatus.speed != null && liveStatus.speed > 0;
                  const hasDeparted = !firstStationIsCancelled && (firstStation?.status?.toLowerCase() === 'departed' || firstStation?.status?.toLowerCase() === 'passed');
                  const isUnstarted = !hasSpeed && !hasDeparted && (runStatus === 'not-started' || runStatus === 'scheduled' || !runStatus);

                  if (isUnstarted) {
                    const activeName = translateName(firstActiveStation?.stationName || 'Active Station', language);
                    const activeCode = firstActiveStation?.stationCode;
                    if (firstStationIsCancelled) {
                      return `Starting from ${activeName}${activeCode ? ` (${activeCode})` : ''} [Origin adjusted: ${firstStation?.stationName || 'Scheduled origin'} cancelled]`;
                    }
                    return `Yet to start from ${activeName}${activeCode ? ` (${activeCode})` : ''}`;
                  }

                  const fallbackVal = translateName(liveStatus.lastLocationInfo, language);
                  return fallbackVal || 'Live position reported by RailRadar';
                })()}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t('nextStop')}</p>
              <p className="font-bold text-slate-200 mt-0.5">
                {(() => {
                  const runStatus = (liveStatus.runStatus || liveStatus.status)?.toLowerCase();

                  const isStationCancelled = (stationCode?: string, statusStr?: string) => {
                    if (!stationCode) return false;
                    const isSkipped = liveStatus.skippedStations && liveStatus.skippedStations.some(
                      (sc: string) => sc?.toUpperCase() === stationCode?.toUpperCase()
                    );
                    const isStatusCancelled = statusStr ? (statusStr.toLowerCase().includes('cancel') || statusStr.toLowerCase().includes('skip')) : false;
                    return isSkipped || isStatusCancelled;
                  };

                  const isMoving = originPreDepartureState.effectiveLiveSpeed > 5;
                  const isReached = !isMoving && (
                    runStatus === 'reached' || 
                    runStatus === 'reached-destination' || 
                    runStatus === 'completed' ||
                    (liveStatus.routeProgress != null && liveStatus.routeProgress >= 0.999) ||
                    (liveStatus.nextStationName?.toLowerCase()?.includes('reached') && (liveStatus.routeProgress != null && liveStatus.routeProgress >= 0.9))
                  );

                  if (isReached) {
                    return 'Journey Completed';
                  }

                  const isPartiallyCancelled = !!(liveStatus.skippedStations && liveStatus.skippedStations.length > 0);
                  const isFullyCancelled = !!(liveStatus.isCancelled && (!isPartiallyCancelled || (route?.stations && liveStatus.skippedStations.length >= route.stations.length)));

                  if (isFullyCancelled) {
                    return 'Service Cancelled';
                  }

                  // Find current sequence threshold
                  let currentSeq = 0;
                  if (liveStatus.currentStationCode) {
                    const curr = route?.stations?.find((s: any) => s.stationCode?.toUpperCase() === liveStatus.currentStationCode?.toUpperCase()) ||
                                 liveStatus.stations?.find((s: any) => s.stationCode?.toUpperCase() === liveStatus.currentStationCode?.toUpperCase());
                    if (curr) currentSeq = curr.sequenceNumber || curr.sequence || 0;
                  }

                  // Find the next upcoming halt station that is NOT CANCELLED and NOT SKIPPED!
                  const nextHaltStation = liveStatus.stations?.find((s: any) => {
                    const statusStr = s.status?.toLowerCase();
                    const seq = s.sequenceNumber || s.sequence || 0;
                    const isUpcomingSeq = currentSeq > 0 ? seq > currentSeq : seq > 1;
                    const isHalt = s.isHalt || s.halt;
                    const notCancelled = !isStationCancelled(s.stationCode, statusStr);
                    const notPassed = statusStr !== 'departed' && statusStr !== 'passed' && statusStr !== 'completed';
                    return isHalt && isUpcomingSeq && notCancelled && notPassed;
                  }) || route?.stations?.find((s: any) => {
                    const seq = s.sequenceNumber || s.sequence || 0;
                    const isUpcomingSeq = currentSeq > 0 ? seq > currentSeq : seq > 1;
                    const notCancelled = !isStationCancelled(s.stationCode);
                    return s.isHalt && isUpcomingSeq && notCancelled;
                  });

                  if (nextHaltStation) {
                    return `${translateName(nextHaltStation.stationName, language)} (${nextHaltStation.stationCode})`;
                  }

                  // If liveStatus.nextStationName is available AND is NOT cancelled, use it
                  if (liveStatus.nextStationName && liveStatus.nextStationName !== '-' && liveStatus.nextStationName !== '0') {
                    if (!isStationCancelled(liveStatus.nextStationCode)) {
                      return `${translateName(liveStatus.nextStationName, language)}${
                        liveStatus.nextStationCode && liveStatus.nextStationCode !== '-' ? ` (${liveStatus.nextStationCode})` : ''
                      }`;
                    }
                  }

                  // If upstream nextStation was cancelled, search route for next non-cancelled halt
                  if (route?.stations) {
                    const fallbackHalt = route.stations.find((s: any) => {
                      const seq = s.sequenceNumber || s.sequence || 0;
                      return s.isHalt && seq > 1 && !isStationCancelled(s.stationCode);
                    });
                    if (fallbackHalt) {
                      return `${translateName(fallbackHalt.stationName, language)} (${fallbackHalt.stationCode})`;
                    }
                  }

                  return 'Final Destination';
                })()}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t('delay')}</p>
              <p className={`font-bold mt-0.5 ${
                (() => {
                  const isPartiallyCancelled = !!(liveStatus.skippedStations && liveStatus.skippedStations.length > 0);
                  const isFullyCancelled = !!(liveStatus.isCancelled && (!isPartiallyCancelled || (route?.stations && liveStatus.skippedStations.length >= route.stations.length)));
                  if (isFullyCancelled) return 'text-rose-400';
                  return getDelayTextColorClass(liveStatus.delayMinutes);
                })()
              }`}>
                {(() => {
                  const runStatus = (liveStatus.runStatus || liveStatus.status)?.toLowerCase();
                  const firstStation = liveStatus.stations?.[0];
                  const hasDepartedFirst = (() => {
                    if (!firstStation) return true;
                    const seq = firstStation.sequenceNumber || firstStation.sequence;
                    if (seq > 1) return true;
                    const statusStr = firstStation.status?.toLowerCase();
                    return statusStr === 'departed' || 
                           statusStr === 'passed' || 
                           statusStr === 'skipped' || 
                           statusStr === 'completed';
                  })();

                  const isPartiallyCancelled = !!(liveStatus.skippedStations && liveStatus.skippedStations.length > 0);
                  const isFullyCancelled = !!(liveStatus.isCancelled && (!isPartiallyCancelled || (route?.stations && liveStatus.skippedStations.length >= route.stations.length)));

                  if (isFullyCancelled) {
                    return 'Service Cancelled';
                  }

                  const hasSpeed = originPreDepartureState.effectiveLiveSpeed > 5;
                  const isUnstarted = originPreDepartureState.isYetToStart || (!hasSpeed && !hasDepartedFirst && (runStatus === 'not-started' || runStatus === 'scheduled' || !runStatus));

                  if (isUnstarted) {
                    return liveStatus.delayMinutes > 0 ? `${formatDelayInHours(liveStatus.delayMinutes, { includeSign: true })} Delayed Start` : 'Yet to Start (On Schedule)';
                  }
                  return liveStatus.delayMinutes > 0 ? `${formatDelayInHours(liveStatus.delayMinutes)} late` : t('onTime');
                })()}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{t('speedBearing')}</p>
              <p className="font-bold text-slate-200 mt-0.5">{originPreDepartureState.effectiveLiveSpeed} km/h • {(liveStatus.bearing != null ? liveStatus.bearing : 0)}°</p>
            </div>
          </div>

          {isSpecialTrain && liveStatus.delayMinutes > 0 && (
            <div className="bg-amber-950/40 border border-amber-800/50 text-amber-200/90 text-xs p-3.5 rounded-lg flex items-start space-x-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-amber-300">Special Train Notice: </span>
                As this is a Special train (numbered starting with 0), its operational track priority in Indian Railways is lower than regular scheduled express/superfast trains. Section controllers frequently hold special trains in loop lines to let scheduled trains overtake, which causes delays to accumulate gradually along the route.
              </div>
            </div>
          )}
        </div>
      )}

      {showLive && liveError && (
        <div className="bg-amber-950/20 border border-amber-900/40 text-amber-300 px-4 py-3 rounded-xl text-sm">
          {liveError}
        </div>
      )}

      {/* Scenic 3D Coach Position & Berth Layout Section */}
      {showCoachLayout && (
        <CoachLayout3D
          trainNumber={trainNumber || train?.trainNumber || ''}
          trainName={train?.trainName}
          trainType={train?.trainType}
          composition={coachComposition}
          fallbackCoachPosition={route?.coachPosition || train?.coachPosition}
          fallbackRakeType={train?.rakeType}
          routeStations={(route?.stations || []).filter((s: any) => s?.isHalt !== false)}
          selectedStation={coachStationFilter}
          onSelectStation={handleSelectCoachStation}
          onRefresh={handleRefreshCoaches}
          isLoading={coachLoading}
          isStationLoading={stationCoachLoading}
        />
      )}

      {/* RailJournal-style Live Corridor & Crossing Schematic */}
      {detailTab === 'NEAR' && (trainNumber || train?.trainNumber) && (() => {
        const rs = String(liveStatus?.runStatus || liveStatus?.status || '').trim().toLowerCase();
        const routeStops = route?.stations || [];
        const skippedSet = new Set<string>(
          Array.isArray(liveStatus?.skippedStations)
            ? liveStatus.skippedStations.map((c: any) => String(c || '').trim().toUpperCase())
            : []
        );
        const origLastStop = routeStops.length >= 2 ? routeStops[routeStops.length - 1] : null;
        const effectiveDestCode = String(
          originPreDepartureState.destCode || origLastStop?.stationCode || ''
        ).trim().toUpperCase();
        const effectiveDestName =
          originPreDepartureState.destName || origLastStop?.stationName || train?.destinationStation || '';
        const destStopObj = routeStops.find(
          (st: any) => String(st?.stationCode || '').trim().toUpperCase() === effectiveDestCode
        ) || origLastStop;
        const destLiveStop = effectiveDestCode && Array.isArray(liveStatus?.stations)
          ? liveStatus.stations.find((ls: any) => String(ls?.stationCode || '').trim().toUpperCase() === effectiveDestCode)
          : null;
        const destStopStatus = String(destLiveStop?.status || '').trim().toLowerCase();

        const isCancelledRun =
          Boolean(liveStatus?.isCancelled) &&
          (!skippedSet.size || (routeStops.length > 0 && skippedSet.size >= routeStops.length)) ||
          (rs.includes('cancel') && !rs.includes('partial'));
        const isCompletedRun =
          rs === 'completed' ||
          rs === 'reached' ||
          rs === 'reached-destination' ||
          rs === 'reached_destination' ||
          rs === 'terminated' ||
          rs === 'finished' ||
          Boolean(
            destLiveStop &&
            !destLiveStop.isPredicted &&
            destStopStatus !== 'upcoming' &&
            destStopStatus !== 'scheduled' &&
            destLiveStop.actualArrival &&
            String(destLiveStop.actualArrival).trim() !== '' &&
            destLiveStop.actualArrival !== '-'
          );

        const currCodeUpper = String(liveStatus?.currentStationCode || '').trim().toUpperCase();
        const onRegularUnsubset = !currCodeUpper || currCodeUpper === '-' || routeStops.some((st: any) => {
          const c = String(st?.stationCode || '').trim().toUpperCase();
          return c === currCodeUpper && !skippedSet.has(c) && !divertedRouteInfo?.skippedCodeSet?.has(c);
        });
        const isCurrentlyDivertedOffRoute =
          Boolean(divertedRouteInfo?.isDiverted) &&
          Boolean(
            diversionLiveState.hasActiveDivertedCorridorStop ||
            diversionLiveState.isPinnedAtDiversionStart ||
            !onRegularUnsubset
          );

        const istTodayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
        const effectiveStartDate = String(liveStatus?.startDate || selectedJourneyDate || '').slice(0, 10);
        const isFutureStartDate = /^\d{4}-\d{2}-\d{2}$/.test(effectiveStartDate) && effectiveStartDate > istTodayIso;
        const schDepTime12 = originPreDepartureState.originScheduledDepStr
          ? format12Hour(originPreDepartureState.originScheduledDepStr)
          : '';
        const expDepTime12 = originPreDepartureState.originExpectedDepStr
          ? format12Hour(originPreDepartureState.originExpectedDepStr)
          : '';
        const depTime12 = expDepTime12 || schDepTime12;
        const isWaitingBeforeCorridorWindow =
          originPreDepartureState.isYetToStart &&
          (originPreDepartureState.originDepParsed ? originPreDepartureState.originDepInFuture : true);
        const originText = originPreDepartureState.originName
          ? `${originPreDepartureState.originName}${originPreDepartureState.originCode ? ` (${originPreDepartureState.originCode})` : ''}`
          : (train?.sourceStation || 'origin');
        const destLabel = effectiveDestName
          ? `${effectiveDestName}${effectiveDestCode ? ` (${effectiveDestCode})` : ''}`
          : (destStopObj?.stationName || undefined);

        let inactiveReason: CorridorInactiveReason | null = null;
        let inactiveDetail: string | null = null;

        if (isCancelledRun) {
          inactiveReason = 'CANCELLED';
        } else if (isCompletedRun) {
          inactiveReason = 'COMPLETED';
          if (originPreDepartureState.isDestShortTerminated && destLabel) {
            inactiveDetail = `Partially cancelled — journey terminated at ${destLabel}`;
          }
        } else if (isCurrentlyDivertedOffRoute && divertedRouteInfo) {
          inactiveReason = 'DIVERTED';
          inactiveDetail = `Train is diverted between ${divertedRouteInfo.fromLabel} and ${divertedRouteInfo.toLabel}`;
        } else if (isFutureStartDate) {
          const prettyDate = new Date(`${effectiveStartDate}T00:00:00+05:30`).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            timeZone: 'Asia/Kolkata',
          });
          inactiveReason = 'FUTURE_DATE';
          inactiveDetail = `Starts on ${prettyDate}${depTime12 ? ` at ${depTime12}` : ''} from ${originText}`;
        } else if (isWaitingBeforeCorridorWindow) {
          const schedAndExp =
            schDepTime12 && expDepTime12 && schDepTime12 !== expDepTime12
              ? `scheduled ${schDepTime12}, expected ${expDepTime12}`
              : schDepTime12
              ? `scheduled ${schDepTime12}`
              : expDepTime12
              ? `expected ${expDepTime12}`
              : '';
          if (originPreDepartureState.isOriginShortOriginated) {
            inactiveReason = 'SHORT_ORIGIN_WAITING';
            inactiveDetail = `Partially cancelled before ${originText} — starts${depTime12 ? ` at ${depTime12}` : ''}${schDepTime12 && expDepTime12 && schDepTime12 !== expDepTime12 ? ` (scheduled ${schDepTime12})` : ''}`;
          } else if (liveStatus?.isRescheduled) {
            inactiveReason = 'RESCHEDULED_WAITING';
            inactiveDetail = `Rescheduled — now expected to depart ${originText}${depTime12 ? ` at ${depTime12}` : ''}${schDepTime12 && expDepTime12 && schDepTime12 !== expDepTime12 ? ` (scheduled ${schDepTime12})` : ''}`;
          } else {
            inactiveReason = 'NOT_STARTED';
            inactiveDetail = `Has not departed ${originText} yet${schedAndExp ? ` (${schedAndExp})` : ''}`;
          }
        }

        return (
          <TrainCorridorNearView
            trainNumber={trainNumber || train?.trainNumber || ''}
            centerStationCode={bubbleStationCode || liveStatus?.currentStationCode || undefined}
            journeyDate={selectedJourneyDate || undefined}
            inactiveReason={inactiveReason}
            destinationLabel={destLabel}
            inactiveDetail={inactiveDetail}
            gpsOverride={
              onboardGpsActive && gpsSnap?.segmentStartCode
                ? {
                    segmentStartCode: gpsSnap.segmentStartCode,
                    segmentEndCode: gpsSnap.segmentEndCode,
                    segmentProgress: gpsSnap.segmentProgress,
                    isAtStation: gpsSnap.isAtStation,
                    speedKmph: gpsSnap.speedKmph,
                    estimatedDelayMinutes: gpsSnap.estimatedDelayMinutes,
                    locationLabel: gpsSnap.lastLocationInfo,
                  }
                : null
            }
          />
        );
      })()}

      {/* Complete Station Route Timeline */}
      <div className={detailTab === 'NEAR' ? 'hidden' : 'bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg p-2.5 sm:p-5 space-y-3 sm:space-y-6'}>
        <div className="border-b border-slate-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center space-x-2">
            <h3 className="font-bold text-slate-200 text-sm sm:text-lg flex items-center space-x-2">
              <span>{t('routeTimetable')}</span>
            </h3>
            {showLive && liveStatus && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 shadow-sm border ${
                originPreDepartureState.isYetToStart
                  ? 'bg-sky-950/60 border-sky-500/40 text-sky-300'
                  : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
              }`}>
                <span className={`h-1.5 w-1.5 rounded-full ${
                  originPreDepartureState.isYetToStart ? 'bg-sky-400' : 'bg-emerald-400 animate-pulse'
                }`} />
                {originPreDepartureState.isYetToStart ? 'Yet to Start' : 'Live Tracking Active'} {liveStatus.startDate ? `(Rake: ${liveStatus.startDate})` : ''}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-semibold text-slate-400">
            {/* Date selector input */}
            <div className="flex items-center space-x-2 bg-slate-950 border border-slate-800 px-2 py-1 rounded-lg">
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Date:</span>
              <input
                type="date"
                value={selectedJourneyDate}
                onChange={(e) => {
                  setSelectedJourneyDate(e.target.value);
                  const next = new URLSearchParams(searchParams);
                  next.set('journeyDate', e.target.value);
                  setSearchParams(next, { replace: true });
                }}
                className="bg-transparent text-slate-200 border-none outline-none font-bold text-xs [color-scheme:dark] cursor-pointer"
              />
            </div>
            {/* Mini-Map Visibility Toggle */}
            {resolvedRouteStations.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMiniMap((v) => !v)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all inline-flex items-center space-x-1.5 cursor-pointer ${
                  showMiniMap
                    ? 'bg-indigo-600/30 border-indigo-400/60 text-indigo-200 shadow-sm'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
                title="Toggle Route Mini-Map"
              >
                <MapPin className="h-3 w-3 text-indigo-300" />
                <span>{showMiniMap ? 'Hide Map' : 'Mini-Map'}</span>
              </button>
            )}
            {/* Manual Refresh Button (respects 100 req/month free quota) */}
            <button
              onClick={() => {
                if (onboardGpsActive) {
                  setOnboardGpsActive(false);
                }
                fetchLiveStatus(true);
              }}
              disabled={isRefreshingLive || refreshCooldown > 0}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all inline-flex items-center space-x-1.5 cursor-pointer ${
                refreshCooldown > 0
                  ? 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-sky-950/60 border-sky-800/60 text-sky-300 hover:bg-sky-900/60 hover:text-sky-200 shadow-sm'
              }`}
              title="Manually refresh live arrival and departure status"
            >
              <RotateCw className={`h-3 w-3 ${isRefreshingLive ? 'animate-spin' : ''}`} />
              <span>
                {isRefreshingLive ? 'Refreshing...' : refreshCooldown > 0 ? `Refresh (${refreshCooldown}s)` : 'Refresh Live'}
              </span>
            </button>
            <span className="flex items-center space-x-1.5 text-[11px] sm:text-xs">
              <span className="h-2.5 w-2.5 bg-sky-500 rounded-full inline-block border border-slate-900" />
              <span>Halt Station</span>
            </span>
            <span className="flex items-center space-x-1.5 text-[11px] sm:text-xs">
              <span className="h-2 w-2 bg-slate-600 rounded-full inline-block" />
              <span>Non-Stopping</span>
            </span>
          </div>
        </div>

        {/* Live Status Metadata Sub-bar */}
        {showLive && liveStatus && (
          <div className="bg-slate-950/80 border border-slate-800/80 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-slate-400">
                Last updated:{' '}
                <strong className="text-slate-200">
                  {liveStatus.lastUpdatedAt ? formatLastUpdated(liveStatus.lastUpdatedAt) : 'Recently synced'}
                </strong>
              </span>
              {liveStatus.delayMinutes !== undefined && liveStatus.delayMinutes !== null && (
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  originPreDepartureState.isYetToStart
                    ? (liveStatus.delayMinutes > 0
                        ? 'bg-amber-950/60 text-amber-300 border border-amber-900/40'
                        : 'bg-sky-950/60 text-sky-300 border border-sky-800/40')
                    : (liveStatus.delayMinutes > 0
                        ? 'bg-amber-950/60 text-amber-300 border border-amber-900/40'
                        : 'bg-emerald-950/60 text-emerald-300 border border-emerald-900/40')
                }`}>
                  {originPreDepartureState.isYetToStart
                    ? (liveStatus.delayMinutes > 0 ? `Yet to Start (${formatDelayInHours(liveStatus.delayMinutes, { includeSign: true })})` : 'Yet to Start')
                    : (liveStatus.delayMinutes > 0 ? `${formatDelayInHours(liveStatus.delayMinutes)} delay overall` : 'Running On Time')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Arrived
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-indigo-400" /> Departed
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-400" /> Upcoming
              </span>
            </div>
          </div>
        )}

        {/* Offline Cached Route / Onboard GPS Satellite Status Banner */}
        {(usingOfflineCache || onboardGpsActive || gpsError) && (
          <div className="space-y-2">
            {usingOfflineCache && (
              <div className="bg-emerald-950/40 border border-emerald-500/35 text-emerald-200 text-xs px-3 py-2 rounded-lg flex items-center justify-between gap-2">
                <span>
                  Offline Saved Route Loaded • Turn on <strong>Track via GPS (No Internet)</strong> inside the train for live tracking without mobile data.
                </span>
              </div>
            )}
            {onboardGpsActive && gpsSnap && (
              <div className={`text-xs px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                gpsSnap.isOffTrack
                  ? 'bg-amber-950/50 border-amber-500/50 text-amber-200'
                  : 'bg-emerald-950/60 border-emerald-500/50 text-emerald-100'
              }`}>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Satellite className="w-3.5 h-3.5 text-emerald-300 animate-pulse" />
                  {gpsSnap.lastLocationInfo} • {gpsSnap.speedKmph} km/h
                  {gpsSnap.isOffTrack && ` (${gpsSnap.distanceFromTrackKm} km away from route corridor)`}
                </span>
                <span className="text-[11px] font-bold text-emerald-300">
                  {gpsSnap.interpolatedDistanceKm} km •{' '}
                  {gpsSnap.estimatedDelayMinutes > 0
                    ? `Est. ${formatDelayInHours(gpsSnap.estimatedDelayMinutes, { includeSign: true })} late`
                    : 'On Schedule'}
                </span>
              </div>
            )}
            {gpsError && (
              <div className="bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs px-3 py-2 rounded-lg">
                {gpsError}
              </div>
            )}
          </div>
        )}

        {/* Interactive Liquid-Glass Live Route Mini-Map (works both Online and Offline GPS) */}
        {showMiniMap && resolvedRouteStations.length > 0 && (
          <TrainRouteMiniMap
            trainNumber={trainNumber || train?.trainNumber || ''}
            trainName={train?.trainName}
            stations={resolvedRouteStations}
            bubbleStationCode={bubbleStationCode}
            liveStatus={effectiveLiveStatus || liveStatus}
            gpsSnap={gpsSnap}
            onboardGpsActive={onboardGpsActive}
            armedAlarmCodes={armedAlarms.map((a) => a.stationCode)}
          />
        )}

        {liveError && (
          <div className="bg-amber-950/30 border border-amber-800/40 text-amber-300/90 text-xs px-3 py-2 rounded-lg flex items-center justify-between gap-2">
            <span>{liveError}</span>
            <button
              onClick={() => fetchLiveStatus(true)}
              disabled={isRefreshingLive}
              className="text-[11px] font-bold underline hover:text-amber-200 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {route && route.stations && route.stations.length > 0 ? (
          <div className="w-full">
            {/* Clean Disruption / Reschedule Bar directly above timetable (with Diverted Route switcher when diverted) */}
            {!dismissDisruptionBanner && (disruptionBannerText || divertedRouteInfo) && (
              <div
                className={`${
                  isRescheduledOnlyBanner
                    ? 'bg-amber-600 border border-amber-400/50'
                    : divertedRouteInfo
                      ? 'bg-amber-700 border border-amber-400/50'
                      : 'bg-[#d32f2f]'
                } text-white px-3.5 py-2.5 rounded-lg shadow-md flex flex-wrap items-center justify-between gap-2.5 text-xs sm:text-sm font-semibold mb-3 max-w-4xl lg:max-w-[1380px] mx-auto animate-fadeIn`}
              >
                <span className="leading-snug flex-1 min-w-[200px]">
                  {disruptionBannerText || 'Train is running on a changed (diverted) route.'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {divertedRouteInfo && (
                    <button
                      type="button"
                      onClick={() => setShowDivertedRoute((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950/75 hover:bg-slate-950 border border-white/25 text-amber-200 text-xs font-extrabold cursor-pointer transition"
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      {showDivertedRoute ? 'Show Original Route' : 'Show Diverted Route'}
                    </button>
                  )}
                  <button
                    onClick={() => setDismissDisruptionBanner(true)}
                    className="p-1 hover:bg-black/20 rounded-md transition text-white/90 hover:text-white shrink-0"
                    title="Dismiss alert"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
            <div className="w-full py-1 max-w-4xl lg:max-w-[1380px] mx-auto space-y-0.5">
              {(() => {
                const isFullyCancelled = !!(
                  liveStatus?.isCancelled &&
                  (!liveStatus?.skippedStations || liveStatus.skippedStations.length === 0 || (route?.stations && liveStatus.skippedStations.length >= route.stations.length))
                );
                const firstStationDay = route?.stations?.[0]
                  ? (stationDayMap.get(route.stations[0].sequenceNumber) || 1)
                  : 1;
                let lastRenderedDay = firstStationDay;

                const bubbleTimelineIdx = showLive && bubbleStationCode
                  ? timelineItems.findIndex((it) =>
                      it.type === 'HALT'
                        ? it.station?.stationCode?.toUpperCase() === bubbleStationCode
                        : it.stations?.some((ps: any) => ps?.stationCode?.toUpperCase() === bubbleStationCode)
                    )
                  : -1;

                const renderDayDivider = (dayNum: number, keyStr: string) => (
                  <div key={keyStr} className="flex items-center py-2 my-1 select-none">
                    <div className="w-16 sm:w-24 pr-1 sm:pr-2 flex items-center shrink-0">
                      <div className="w-full border-t border-dotted border-slate-700/80" />
                    </div>
                    <div className="w-7 sm:w-10 relative flex items-center justify-center shrink-0 self-stretch">
                      <div className="h-full w-1 bg-slate-800/80 rounded-full" />
                    </div>
                    <div className="flex-1 min-w-0 px-1.5 sm:px-2 flex items-center gap-2.5">
                      <span className="text-[11px] sm:text-xs font-extrabold tracking-wide text-sky-200 bg-slate-950/90 border border-slate-700/70 px-2.5 py-0.5 rounded-full whitespace-nowrap shadow-sm">
                        {formatDayTransitionLabel(dayNum)}
                      </span>
                      <div className="flex-1 border-t border-dotted border-slate-700/80" />
                    </div>
                  </div>
                );

                return (
                  <>
                    {/* Sticky-style Day 1 Header Row (Arrival | Day 1 - Date | Departure) */}
                    <div className="flex items-center pb-2 mb-1 border-b border-slate-800/90 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-400">
                      <div className="w-16 sm:w-24 text-right pr-1 sm:pr-2 shrink-0">Arrival</div>
                      <div className="w-7 sm:w-10 shrink-0" />
                      <div className="flex-1 min-w-0 px-1 sm:px-2 text-sky-300 font-extrabold normal-case tracking-normal text-xs sm:text-sm">
                        {formatDayTransitionLabel(firstStationDay)}
                      </div>
                      <div className="w-16 sm:w-24 text-right pl-1 sm:pl-2 shrink-0">Departure</div>
                    </div>

                    {timelineItems.map((item, itemIdx) => {
                  if (item.type === 'HALT') {
                    const s = item.station;
                    const haltDay = stationDayMap.get(s.sequenceNumber) || lastRenderedDay;
                    const showHaltDayDivider = haltDay > lastRenderedDay;
                    if (showHaltDayDivider) {
                      lastRenderedDay = haltDay;
                    }
                    const haltCodeUpper = s.stationCode ? String(s.stationCode).toUpperCase() : '';
                    const liveStop = haltCodeUpper ? liveStopByCode.get(haltCodeUpper) : undefined;
                    const isDivertedSkippedHalt = Boolean(
                      !s.isDivertedReplacement &&
                      !s.isDivertedPlaceholder &&
                      !isFullyCancelled &&
                      s.sequenceNumber != null &&
                      divertedRouteInfo?.skippedSeqSet?.has(Number(s.sequenceNumber))
                    );
                    const isStationCancelled = !!(
                      !s.isPartialOverrideTerminal && (
                        isFullyCancelled ||
                        isDivertedSkippedHalt ||
                        liveStop?.status?.toLowerCase()?.includes('cancel') ||
                        liveStop?.status?.toLowerCase()?.includes('skip') ||
                        liveStop?.status?.toLowerCase()?.includes('divert') ||
                        (haltCodeUpper && skippedStationCodeSet.has(haltCodeUpper))
                      )
                    );
                    const isOriginYetToStartStop = originPreDepartureState.isYetToStart &&
                      originPreDepartureState.originCode === s.stationCode?.toUpperCase();
                    const isPassedEarlierOnTimeline = Boolean(
                      showLive &&
                      !originPreDepartureState.isYetToStart &&
                      !isStationCancelled &&
                      !s.isDivertedPlaceholder &&
                      !s.isBypassedBanner &&
                      bubbleTimelineIdx >= 0 &&
                      itemIdx < bubbleTimelineIdx
                    );
                    const isStopDeparted = liveStop?.status?.toUpperCase() === 'DEPARTED' || 
                                           liveStop?.status?.toLowerCase()?.includes('depart');
                    const isDiversionPinnedRow = Boolean(
                      diversionLiveState.isPinnedAtDiversionStart &&
                      bubbleStationCode === s.stationCode?.toUpperCase()
                    );
                    const isTrainHere = showLive && !isStationCancelled && bubbleStationCode === s.stationCode?.toUpperCase();
                    const isDeparted = !isOriginYetToStartStop && (
                      onboardGpsActive
                        ? isStopDeparted
                        : (isStopDeparted || isPassedEarlierOnTimeline || (liveStatus?.lastLocationInfo?.toLowerCase()?.includes('depart') && bubbleStationCode === s.stationCode?.toUpperCase()))
                    );
                    const isAtStation = !isDeparted && !isOriginYetToStartStop && (
                      (isTrainHere && originPreDepartureState.effectiveLiveSpeed <= 5 && !liveStatus?.lastLocationInfo?.toLowerCase()?.includes('depart')) || 
                      liveStop?.status?.toUpperCase() === 'ARRIVED' || 
                      liveStop?.status?.toUpperCase() === 'AT_STATION' || 
                      liveStop?.status?.toLowerCase()?.includes('at-station')
                    );

                    const nextTimelineItem = itemIdx < timelineItems.length - 1 ? timelineItems[itemIdx + 1] : null;
                    const nextPassBlockIsInTrain =
                      nextTimelineItem?.type === 'PASS_BLOCK' &&
                      showLive &&
                      nextTimelineItem.stations?.some((ps: any) => ps.stationCode?.toUpperCase() === bubbleStationCode);
                    const isNextPassBlockExpanded =
                      nextTimelineItem?.type === 'PASS_BLOCK' &&
                      (expandedBlocks[nextTimelineItem.id] !== undefined
                        ? expandedBlocks[nextTimelineItem.id]
                        : nextPassBlockIsInTrain);
                    const isFreshZeroSpeedHold = (() => {
                      if (onboardGpsActive || !isTrainHere || originPreDepartureState.effectiveLiveSpeed !== 0) return false;
                      const locLower = String(liveStatus?.lastLocationInfo || '').toLowerCase();
                      if (locLower.includes('between') || locLower.includes('departed from') || locLower.includes('departed at')) return false;
                      if (liveStop?.actualDeparture) return getDepartedWindowInfo(liveStop.actualDeparture, 5).isWithinWindow;
                      if (isStopDeparted && liveStop?.actualArrival && String(liveStop.actualArrival).includes('T')) {
                        const arrMs = Date.parse(liveStop.actualArrival);
                        const haltMins = Math.max(0, Number(s?.haltMinutes ?? 2) || 2);
                        if (!isNaN(arrMs)) return (Date.now() - (arrMs + haltMins * 60000)) <= 5 * 60000;
                      }
                      if (isStopDeparted && liveStop?.expectedDeparture) {
                        return getDepartedWindowInfo(liveStop.expectedDeparture, 5).isWithinWindow;
                      }
                      return !isStopDeparted;
                    })();
                    const isApiZeroSpeedFreshDep = isFreshZeroSpeedHold;
                    const handoffToCollapsedPassBlock = Boolean(
                      isTrainHere &&
                      isDeparted &&
                      !isAtStation &&
                      !isApiZeroSpeedFreshDep &&
                      nextTimelineItem?.type === 'PASS_BLOCK' &&
                      !isNextPassBlockExpanded
                    );
                    const outgoingNextStation =
                      nextTimelineItem?.type === 'HALT'
                        ? nextTimelineItem.station
                        : nextTimelineItem?.type === 'PASS_BLOCK'
                          ? nextTimelineItem.stations?.[0]
                          : null;
                    const outgoingNextCodeUpper = outgoingNextStation?.stationCode ? String(outgoingNextStation.stationCode).toUpperCase() : '';
                    const outgoingNextLiveStop = outgoingNextCodeUpper ? liveStopByCode.get(outgoingNextCodeUpper) : undefined;
                    const outgoingKm =
                      typeof s.distance === 'number' && typeof outgoingNextStation?.distance === 'number'
                        ? Math.max(0, outgoingNextStation.distance - s.distance)
                        : null;
                    const outgoingGapPx =
                      nextTimelineItem?.type === 'HALT'
                        ? computeSegmentGapPx(outgoingKm, 'halt')
                        : nextTimelineItem?.type === 'PASS_BLOCK' && isNextPassBlockExpanded
                          ? computeSegmentGapPx(outgoingKm, 'pass_inner')
                          : 0;
                    const haltSegProgress = isTrainHere
                      ? computeSegmentTravelProgress(s, outgoingNextStation, liveStop, outgoingNextLiveStop, isAtStation, isDeparted)
                      : 0;
                    const moveIconOntoHaltSpacer = Boolean(isTrainHere && isDeparted && !isAtStation && !isApiZeroSpeedFreshDep && !handoffToCollapsedPassBlock && outgoingGapPx >= 24);
                    const showIconInsideHaltRow = Boolean(isTrainHere && !moveIconOntoHaltSpacer && !handoffToCollapsedPassBlock);

                    return (
                      <div key={s.sequenceNumber}>
                        {showHaltDayDivider && renderDayDivider(haltDay, `day-halt-${haltDay}-${s.sequenceNumber}`)}
                        <div
                          ref={showIconInsideHaltRow ? activeTrainRowRef : undefined}
                          className={`flex items-center py-2 sm:py-3.5 relative rounded-lg transition-colors group ${
                            isStationCancelled ? 'bg-rose-950/15 hover:bg-rose-950/25' : 'hover:bg-slate-850/40'
                          }`}
                        >
                        {/* 1. Arrival Timing (Left) */}
                        <div className="w-16 sm:w-24 text-right pr-1 sm:pr-2 shrink-0">
                          <div className={`text-[10px] sm:text-[11px] font-semibold leading-tight ${
                            isStationCancelled ? 'line-through text-slate-500' : 'text-slate-400'
                          }`}>
                            {s.arrivalTime ? format12Hour(s.arrivalTime) : '---'}
                          </div>
                          {isStationCancelled ? (
                            <div className={`text-[9px] sm:text-[10px] font-bold leading-none mt-0.5 ${
                              isDivertedSkippedHalt ? 'text-amber-400' : 'text-rose-400'
                            }`}>
                              {isDivertedSkippedHalt ? 'Skipped (Diverted)' : 'Cancelled'}
                            </div>
                          ) : showLive && liveStop ? (
                            <div className="mt-0.5 leading-none">
                              {liveStop.isPredicted || liveStop.status?.toUpperCase() === 'UPCOMING' || liveStop.status?.toUpperCase() === 'SCHEDULED' ? (
                                (() => {
                                  const effectiveHaltDelay = effectiveDelaysMap.get(s.stationCode?.toUpperCase()) ?? (liveStop.delayMinutes ?? 0);
                                  const expArrRaw = liveStop.expectedArrival || (s.arrivalTime && effectiveHaltDelay !== 0 ? formatDelayedTime(s.arrivalTime, effectiveHaltDelay) : s.arrivalTime);
                                  const expArrFmt = expArrRaw ? format12Hour(expArrRaw) : '';
                                  if (!expArrFmt) return null;
                                  return (
                                    <div className={`text-[10px] sm:text-xs font-bold ${getDelayTextColorClass(effectiveHaltDelay)}`}>
                                      Exp: {expArrFmt}
                                    </div>
                                  );
                                })()
                              ) : liveStop.actualArrival ? (
                                <div className={`text-[10px] sm:text-xs font-bold ${getDelayTextColorClass(liveStop.delayMinutes)}`}>
                                  Act: {format12Hour(liveStop.actualArrival)}
                                </div>
                              ) : s.arrivalTime && liveStop.delayMinutes !== undefined && liveStop.delayMinutes !== null ? (
                                <div className={`text-[9px] sm:text-[10px] font-bold ${getDelayTextColorClass(liveStop.delayMinutes)}`}>
                                  {liveStop.delayMinutes !== 0 ? formatDelayedTime(s.arrivalTime, liveStop.delayMinutes) : 'On Time'}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>

                        {/* 2. Timeline Track: Centered Continuous Line + Dot */}
                        <div className="w-7 sm:w-10 relative flex items-center justify-center shrink-0 self-stretch min-h-[38px]">
                          {/* Top line segment */}
                          {itemIdx > 0 && (
                            <div className={`absolute top-0 bottom-1/2 w-1 sm:w-1.5 left-1/2 -translate-x-1/2 ${
                              isStationCancelled ? 'bg-rose-900/60' : 'bg-sky-600'
                            }`} />
                          )}
                          {/* Bottom line segment */}
                          {itemIdx < timelineItems.length - 1 && (
                            <div className={`absolute top-1/2 bottom-0 w-1 sm:w-1.5 left-1/2 -translate-x-1/2 ${
                              isStationCancelled ? 'bg-rose-900/60' : 'bg-sky-600'
                            }`} />
                          )}

                          {/* Centered Station Dot */}
                          <div className={`h-4 w-4 sm:h-5 sm:w-5 rounded-full z-10 flex items-center justify-center relative shadow-sm ${
                            isStationCancelled
                              ? 'bg-rose-950 border-2 sm:border-4 border-rose-500 shadow-rose-950/50'
                              : 'bg-slate-900 border-2 sm:border-4 border-sky-600'
                          }`}>
                            <div className={`h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full ${
                              isStationCancelled ? 'bg-rose-400' : 'bg-sky-400'
                            }`} />
                            {isTrainHere && !isDeparted && !handoffToCollapsedPassBlock && (
                              <div className="absolute -inset-2 bg-sky-500/30 rounded-full animate-ping" />
                            )}
                          </div>

                          {/* Smooth continuously gliding Train Icon bubble based on live GPS / telemetry progress */}
                          {showIconInsideHaltRow && (() => {
                            const continuousPct =
                              onboardGpsActive && gpsSnap && gpsSnap.segmentStartCode === s.stationCode?.toUpperCase() && !isAtStation
                                ? Math.min(96, Math.max(50, Math.round(50 + gpsSnap.segmentProgress * 46)))
                                : isDeparted
                                  ? 82
                                  : 50;
                            return (
                              <div
                                style={{ top: `${continuousPct}%` }}
                                className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 bg-gradient-to-br from-sky-400 to-sky-600 text-white w-8 h-8 sm:w-9 sm:h-9 rounded-full shadow-[0_0_16px_rgba(56,189,248,0.65)] border-2 border-slate-900 flex items-center justify-center pointer-events-none transition-[top] duration-700 ease-linear ${
                                  !isDeparted ? 'animate-pulse' : ''
                                }`}
                              >
                                <Train className="h-4 w-4 sm:h-5 sm:w-5" />
                                <span className="absolute -bottom-1.5 bg-sky-950 text-[6px] sm:text-[7px] font-black px-1 rounded uppercase tracking-wider border border-sky-400 select-none">
                                  {onboardGpsActive ? 'GPS' : 'Live'}
                                </span>
                              </div>
                            );
                          })()}
                        </div>

                        {/* 3. Station name, platform (Center) */}
                        <div className="flex-1 min-w-0 px-1 sm:px-2 text-left">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className={`font-bold text-xs sm:text-sm leading-tight truncate sm:whitespace-normal ${
                              isStationCancelled ? 'text-rose-200 line-through opacity-85' : 'text-slate-100'
                            }`}>
                              {translateName(s.stationName, language)}
                            </h4>
                            {s.stationCode && !s.isDivertedPlaceholder && !s.isBypassedBanner && (
                              <span className="text-[10px] sm:text-xs font-mono font-bold text-sky-400">
                                ({s.stationCode})
                              </span>
                            )}
                            {/* Station Approaching Wake-Up Alarm Button */}
                            {!isDeparted && !isStationCancelled && !s.isDivertedPlaceholder && !s.isBypassedBanner && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedAlarmStation({
                                    stationCode: s.stationCode,
                                    stationName: s.stationName,
                                    expectedArrival: liveStop?.expectedArrival || s.arrivalTime,
                                    distance: s.distance,
                                    platform: liveStop?.platform || s.platform,
                                    arrivalDayOffset: Math.max(0, (stationDayMap.get(s.sequenceNumber ?? -1) ?? Number(s.arrivalDay || s.departureDay || 1)) - 1)
                                  });
                                }}
                                title={armedAlarms.some(a => a.stationCode?.toUpperCase() === s.stationCode?.toUpperCase()) ? "Wake-up alarm is on for this station. Tap to change or turn off." : "Set station wake-up alarm"}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[8px] sm:text-[9px] font-bold border transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95 ${
                                  armedAlarms.some(a => a.stationCode?.toUpperCase() === s.stationCode?.toUpperCase())
                                    ? 'bg-amber-500/25 border-amber-500 text-amber-300 animate-pulse shadow-amber-500/20'
                                    : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-amber-300 hover:border-amber-500/40'
                                }`}
                              >
                                <Bell className={`w-2.5 h-2.5 ${armedAlarms.some(a => a.stationCode?.toUpperCase() === s.stationCode?.toUpperCase()) ? 'fill-amber-400 text-amber-400' : ''}`} />
                                <span>{armedAlarms.some(a => a.stationCode?.toUpperCase() === s.stationCode?.toUpperCase()) ? 'Alarm Armed' : 'Set Alarm'}</span>
                              </button>
                            )}
                            {isStationCancelled && (
                              <span className={`border text-[9px] font-bold px-1.5 py-0.2 rounded shadow-sm ${
                                isDivertedSkippedHalt
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              }`}>
                                {isDivertedSkippedHalt ? 'Skipped (Diverted)' : 'Cancelled here'}
                              </span>
                            )}
                            {isDiversionPinnedRow && diversionLiveState.diversionPinNote && (
                              <span className="bg-amber-500/15 text-amber-200 border border-amber-400/50 text-[9px] font-bold px-1.5 py-0.5 rounded shadow-sm">
                                {diversionLiveState.diversionPinNote}
                              </span>
                            )}
                            {(s.isDivertedReplacement || s.isDivertedPlaceholder) && (
                              <>
                                <span className={`border text-[9px] font-extrabold px-1.5 py-0.2 rounded shadow-sm ${
                                  s.isBypassedBanner
                                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/40'
                                    : s.isDivertedReplacement && !s.isDivertedExplicitHalt
                                      ? 'bg-sky-500/15 text-sky-200 border-sky-400/40'
                                      : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                                }`}>
                                  {s.isBypassedBanner
                                    ? 'Bypassed Route'
                                    : s.isDivertedPlaceholder
                                      ? 'Diverted Route'
                                      : s.isDivertedExplicitHalt
                                        ? 'Diverted Stop'
                                        : 'Diverted Junction'}
                                </span>
                                {s.isDivertedReplacement && !s.isDivertedExplicitHalt && (
                                  <span className="bg-slate-800/90 text-slate-300 border border-slate-700 text-[8px] font-bold px-1.5 py-0.2 rounded">
                                    Passes Through
                                  </span>
                                )}
                              </>
                            )}
                            {s.isPartialOverrideTerminal && (
                              <span className="bg-amber-500/20 text-amber-200 border border-amber-400/50 text-[9px] font-extrabold px-1.5 py-0.2 rounded shadow-sm">
                                {s.partialOverrideKind === 'NEW_SOURCE' ? 'New Origin' : 'New Destination'}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 sm:gap-2 mt-0.5 text-[9px] sm:text-xs text-slate-400">
                            {(s.isDivertedReplacement || s.isDivertedPlaceholder) ? (
                              s.distance !== undefined && s.distance !== null ? (
                                <span className="font-semibold text-slate-400">{s.distance} km</span>
                              ) : !s.isBypassedBanner ? (
                                <span className="font-semibold text-amber-300/80">Diverted Corridor</span>
                              ) : null
                            ) : s.isPartialOverrideTerminal ? (
                              s.distance !== undefined && s.distance !== null ? (
                                <span className="font-semibold text-slate-400">{s.distance} km</span>
                              ) : (
                                <span className="font-semibold text-amber-300/85">
                                  {s.partialOverrideKind === 'NEW_SOURCE' ? 'Temporary Origin' : 'Temporary Terminal'}
                                  {s.isNonRouteTerminal ? ' (Non-Route)' : ''}
                                </span>
                              )
                            ) : (
                              <span className="font-semibold text-slate-400">
                                {s.distance !== undefined && s.distance !== null ? `${s.distance} km` : `${s.sequenceNumber * 80} km`}
                              </span>
                            )}
                            {(liveStop?.platform || s.platform) && (
                              <span className="bg-slate-950 text-slate-300 px-1.5 py-0.2 rounded border border-slate-700 text-[9px] font-bold">
                                PF {liveStop?.platform || s.platform}
                              </span>
                            )}
                            {(() => {
                              const obsHalt = liveStop?.observedHaltMinutes;
                              const schedHalt = s.haltMinutes;
                              if (obsHalt != null) {
                                return (
                                  <span
                                    className={`font-bold ${
                                      schedHalt > 0 && obsHalt > schedHalt
                                        ? 'text-amber-300'
                                        : 'text-emerald-300'
                                    }`}
                                    title={schedHalt > 0 ? `Scheduled halt was ${formatDurationInHours(schedHalt)}` : undefined}
                                  >
                                    {formatDurationInHours(obsHalt)} actual halt
                                  </span>
                                );
                              }
                              if (schedHalt > 0) {
                                return <span className="text-indigo-400 font-semibold">{formatDurationInHours(schedHalt)} halt</span>;
                              }
                              return null;
                            })()}
                            {(() => {
                              if (s.isDivertedReplacement || s.isDivertedPlaceholder || isStationCancelled) return null;
                              const culinary = getStationGastronomyBadge(s.stationCode, s.haltMinutes);
                              if (!culinary) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedDelicacyModal(culinary.delicacy);
                                  }}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[8px] sm:text-[9px] font-bold border transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95 ${
                                    culinary.isSafeHalt
                                      ? 'bg-amber-950/60 border-amber-500/50 text-amber-300 hover:bg-amber-900/80 shadow-amber-950/40'
                                      : 'bg-orange-950/40 border-orange-600/40 text-orange-300 hover:bg-orange-900/60'
                                  }`}
                                  title={`Famous for ${culinary.dishName}. Tap to view stall recommendations & authentic food photo.`}
                                >
                                  <span>{culinary.badgeText}</span>
                                  <span className="text-[7px] text-amber-400/80">📸</span>
                                </button>
                              );
                            })()}
                            {s.speedToNextStationKmph !== undefined && s.speedToNextStationKmph !== null && s.speedToNextStationKmph > 0 && (
                              <span className="bg-amber-950/40 text-amber-400 px-1 py-0.2 rounded border border-amber-900/30 text-[8px] sm:text-[9px] font-bold inline-flex items-center space-x-0.5">
                                <span>⚡</span>
                                <span>{normalizeRailSpeed(s.speedToNextStationKmph, `${s.stationCode}-${trainNumber}`)} km/h</span>
                              </span>
                            )}
                            {showLive && liveStop && liveStop.status && (
                              (() => {
                                if (isStationCancelled || liveStop.status?.toLowerCase()?.includes('cancel')) {
                                  return (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border bg-rose-950/60 border-rose-800/50 text-rose-300">
                                      Cancelled
                                    </span>
                                  );
                                }
                                const depWindow = getDepartedWindowInfo(liveStop.actualDeparture, 7);

                                if (isDeparted && depWindow.isWithinWindow) {
                                  // Prominent temporary red DEPARTED badge for 7 minutes after confirmed departure
                                  return (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-extrabold uppercase tracking-wider border bg-red-950/80 border-red-500/60 text-red-300 shadow-sm shadow-red-950/50">
                                      <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse"></span>
                                      DEPARTED
                                    </span>
                                  );
                                }
                                if (isDeparted) {
                                  // After 7 minutes: standard post-departure status
                                  return (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border bg-indigo-950/60 border-indigo-800/50 text-indigo-300">
                                      DEPARTED
                                    </span>
                                  );
                                }
                                if (isOriginYetToStartStop) {
                                  return (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border bg-sky-950/60 border-sky-800/50 text-sky-300">
                                      YET TO START
                                    </span>
                                  );
                                }
                                if (isAtStation) {
                                  return (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border bg-emerald-950/60 border-emerald-800/50 text-emerald-300">
                                      {liveStop.status?.toUpperCase() === 'AT_STATION' || isTrainHere ? 'AT STATION' : 'ARRIVED'}
                                    </span>
                                  );
                                }
                                if (liveStop.status?.toUpperCase() === 'UPCOMING') {
                                  return (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border bg-sky-950/60 border-sky-800/50 text-sky-300">
                                      UPCOMING
                                    </span>
                                  );
                                }
                                if (liveStop.status?.toUpperCase() === 'SCHEDULED') {
                                  return (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border bg-slate-950 border-slate-800 text-slate-400">
                                      SCHEDULED
                                    </span>
                                  );
                                }
                                return (
                                  <span className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border bg-slate-900 border-slate-700 text-slate-300">
                                    {liveStop.status.toUpperCase()}
                                  </span>
                                );
                              })()
                            )}
                            {showLive && liveStop && liveStop.delayMinutes !== undefined && liveStop.delayMinutes !== null && !isStationCancelled && (
                              <span className={`px-1.5 py-0.2 rounded text-[8px] sm:text-[9px] font-bold border ${getDelayBadgeClasses(liveStop.delayMinutes)}`}>
                                {formatDelayDisplay(liveStop.delayMinutes)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* 4. Departure Timing (Right) */}
                        <div className="w-16 sm:w-24 text-right pl-1 shrink-0">
                          <div className={`text-[10px] sm:text-[11px] font-semibold leading-tight ${
                            isStationCancelled ? 'line-through text-slate-500' : 'text-slate-400'
                          }`}>
                            {s.departureTime ? format12Hour(s.departureTime) : '---'}
                          </div>
                          {isStationCancelled ? (
                            <div className={`text-[9px] sm:text-[10px] font-bold leading-none mt-0.5 ${
                              isDivertedSkippedHalt ? 'text-amber-400' : 'text-rose-400'
                            }`}>
                              {isDivertedSkippedHalt ? 'Skipped (Diverted)' : 'Cancelled'}
                            </div>
                          ) : showLive && liveStop ? (
                            <div className="mt-0.5 leading-none">
                              {liveStop.actualDeparture && isDeparted ? (
                                <div className={`text-[10px] sm:text-xs font-bold ${getDelayTextColorClass(liveStop.delayMinutes)}`}>
                                  Act: {format12Hour(liveStop.actualDeparture)}
                                </div>
                              ) : (liveStop.expectedDeparture || (isAtStation && liveStop.actualDeparture) || s.departureTime) ? (
                                <div className={`text-[10px] sm:text-xs font-bold ${getDelayTextColorClass(liveStop.delayMinutes ?? 1)}`}>
                                  Exp: {format12Hour(liveStop.expectedDeparture || (isAtStation ? liveStop.actualDeparture : null) || (s.departureTime && liveStop.delayMinutes !== undefined && liveStop.delayMinutes !== null ? formatDelayedTime(s.departureTime, liveStop.delayMinutes) : s.departureTime))}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                        </div>
                        {outgoingGapPx > 0 && (
                          <div
                            ref={moveIconOntoHaltSpacer ? activeTrainRowRef : undefined}
                            style={{ height: `${outgoingGapPx}px` }}
                            className="flex items-stretch relative select-none"
                          >
                            <div className="w-16 sm:w-24 text-right pr-1 sm:pr-2 shrink-0 flex items-center justify-end">
                              {outgoingKm != null && outgoingKm >= 8 && (
                                <span className="text-[9px] font-mono text-slate-600">
                                  {outgoingKm.toFixed(1)} km
                                </span>
                              )}
                            </div>
                            <div className="w-7 sm:w-10 relative flex items-center justify-center shrink-0 self-stretch">
                              {nextTimelineItem?.type === 'PASS_BLOCK' ? (
                                <div className="absolute top-0 bottom-0 w-0 border-l-2 border-dashed border-sky-600/70 left-1/2 -translate-x-1/2" />
                              ) : (
                                <div className={`absolute top-0 bottom-0 w-1 sm:w-1.5 left-1/2 -translate-x-1/2 ${
                                  isStationCancelled ? 'bg-rose-900/60' : 'bg-sky-600'
                                }`} />
                              )}
                              {moveIconOntoHaltSpacer && (
                                <div
                                  style={{ top: `${Math.min(90, Math.max(10, Math.round(haltSegProgress * 100)))}%` }}
                                  className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 bg-gradient-to-br from-sky-400 to-sky-600 text-white w-8 h-8 sm:w-9 sm:h-9 rounded-full shadow-[0_0_16px_rgba(56,189,248,0.65)] border-2 border-slate-900 flex items-center justify-center pointer-events-none transition-[top] duration-700 ease-linear"
                                >
                                  <Train className="h-4 w-4 sm:h-5 sm:w-5" />
                                  <span className="absolute -bottom-1.5 bg-sky-950 text-[6px] sm:text-[7px] font-black px-1 rounded uppercase tracking-wider border border-sky-400 select-none">
                                    {onboardGpsActive ? 'GPS' : 'Live'}
                                  </span>
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0 px-1 sm:px-2 flex items-center">
                              {nextTimelineItem?.type === 'HALT' && outgoingKm != null && outgoingKm >= 35 && (
                                <span className="text-[9px] text-slate-600 font-medium tracking-wide">
                                  Non-stop run • {outgoingKm.toFixed(1)} km
                                </span>
                              )}
                            </div>
                            <div className="w-16 sm:w-24 shrink-0" />
                          </div>
                        )}
                      </div>
                    );
                  } else {
                    const prevHaltItem = itemIdx > 0 && timelineItems[itemIdx - 1]?.type === 'HALT' ? (timelineItems[itemIdx - 1] as any).station : null;
                    const nextHaltItem = itemIdx < timelineItems.length - 1 && timelineItems[itemIdx + 1]?.type === 'HALT' ? (timelineItems[itemIdx + 1] as any).station : null;
                    const blockStartDist = typeof prevHaltItem?.distance === 'number'
                      ? prevHaltItem.distance
                      : (typeof item.stations?.[0]?.distance === 'number' ? item.stations[0].distance : null);
                    const blockEndDist = typeof nextHaltItem?.distance === 'number'
                      ? nextHaltItem.distance
                      : (typeof item.stations?.[item.stations.length - 1]?.distance === 'number' ? item.stations[item.stations.length - 1].distance : null);
                    const blockTotalKm =
                      blockStartDist != null && blockEndDist != null && blockEndDist > blockStartDist
                        ? blockEndDist - blockStartDist
                        : null;
                    const collapsedHeightPx = computeSegmentGapPx(blockTotalKm, 'collapsed_block');

                    const isTrainInBlock = showLive && item.stations?.some(
                      (ps: any) => ps.stationCode?.toUpperCase() === bubbleStationCode
                    );
                    const prevHaltCodeUpper = prevHaltItem?.stationCode ? String(prevHaltItem.stationCode).toUpperCase() : '';
                    const prevHaltLive = prevHaltCodeUpper ? liveStopByCode.get(prevHaltCodeUpper) : undefined;
                    const nextHaltCodeUpper = nextHaltItem?.stationCode ? String(nextHaltItem.stationCode).toUpperCase() : '';
                    const nextHaltLive = nextHaltCodeUpper ? liveStopByCode.get(nextHaltCodeUpper) : undefined;
                    const prevHaltLiveStatus = String(prevHaltLive?.status || '').toLowerCase();
                    const nextHaltLiveStatus = String(nextHaltLive?.status || '').toLowerCase();
                    const nextHaltHasProgress = Boolean(
                      nextHaltLive?.actualArrival ||
                      nextHaltLive?.actualDeparture ||
                      nextHaltLiveStatus.includes('at-station') ||
                      nextHaltLiveStatus.includes('at_station') ||
                      nextHaltLiveStatus === 'arrived' ||
                      nextHaltLiveStatus.includes('depart')
                    );
                    const isPrevApiZeroSpeedHold = (() => {
                      if (onboardGpsActive || nextHaltHasProgress || originPreDepartureState.effectiveLiveSpeed !== 0) return false;
                      const locLower = String(liveStatus?.lastLocationInfo || '').toLowerCase();
                      if (locLower.includes('between') || locLower.includes('departed from') || locLower.includes('departed at')) return false;
                      if (prevHaltLive?.actualDeparture) return getDepartedWindowInfo(prevHaltLive.actualDeparture, 5).isWithinWindow;
                      const prevDepFlag = prevHaltLiveStatus.includes('depart') || prevHaltLiveStatus === 'passed';
                      if (prevDepFlag && prevHaltLive?.actualArrival && String(prevHaltLive.actualArrival).includes('T')) {
                        const arrMs = Date.parse(prevHaltLive.actualArrival);
                        const haltMins = Math.max(0, Number(prevHaltItem?.haltMinutes ?? 2) || 2);
                        if (!isNaN(arrMs)) return (Date.now() - (arrMs + haltMins * 60000)) <= 5 * 60000;
                      }
                      if (prevDepFlag && prevHaltLive?.expectedDeparture) {
                        return getDepartedWindowInfo(prevHaltLive.expectedDeparture, 5).isWithinWindow;
                      }
                      return !prevDepFlag;
                    })();
                    const prevHaltIsDeparted = Boolean(
                      showLive &&
                      prevHaltCodeUpper &&
                      bubbleStationCode === prevHaltCodeUpper &&
                      !originPreDepartureState.isYetToStart &&
                      !isPrevApiZeroSpeedHold &&
                      (
                        prevHaltLiveStatus === 'departed' ||
                        prevHaltLiveStatus.includes('depart') ||
                        (!onboardGpsActive && liveStatus?.lastLocationInfo?.toLowerCase()?.includes('depart')) ||
                        Boolean(prevHaltLive?.actualDeparture)
                      ) &&
                      !(
                        prevHaltLiveStatus === 'at_station' ||
                        prevHaltLiveStatus === 'arrived' ||
                        prevHaltLiveStatus.includes('at-station')
                      )
                    );
                    const isBlockSkippedByDiversion = Boolean(
                      !isTrainInBlock &&
                      item.stations?.length > 0 &&
                      divertedRouteInfo?.skippedSeqSet?.size &&
                      item.stations.every((ps: any) => ps?.sequenceNumber != null && divertedRouteInfo.skippedSeqSet.has(Number(ps.sequenceNumber)))
                    );
                    const isBlockDivertedCorridor = Boolean(
                      !isBlockSkippedByDiversion &&
                      item.stations?.length > 0 &&
                      item.stations.every((ps: any) => ps?.isDivertedReplacement)
                    );
                    const isExpanded = expandedBlocks[item.id] !== undefined ? expandedBlocks[item.id] : isTrainInBlock;
                    const showIconInCollapsedBlock = !isExpanded && (isTrainInBlock || prevHaltIsDeparted);

                    let collapsedBlockFrac = 0.5;
                    if (showIconInCollapsedBlock) {
                      const gpsOrLiveDist =
                        onboardGpsActive && gpsSnap && typeof gpsSnap.interpolatedDistanceKm === 'number'
                          ? gpsSnap.interpolatedDistanceKm
                          : (typeof liveStatus?.currentDistanceKm === 'number' ? liveStatus.currentDistanceKm : null);

                      if (blockStartDist != null && blockTotalKm != null && blockTotalKm > 0 && gpsOrLiveDist != null && gpsOrLiveDist > blockStartDist && gpsOrLiveDist < blockEndDist!) {
                        collapsedBlockFrac = Math.min(0.95, Math.max(0.05, (gpsOrLiveDist - blockStartDist) / blockTotalKm));
                      } else if (isTrainInBlock) {
                        const idxInBlock = Math.max(
                          0,
                          item.stations.findIndex((ps: any) => ps.stationCode?.toUpperCase() === bubbleStationCode)
                        );
                        const activePassStation = item.stations[idxInBlock];
                        const nextBlockStation = item.stations[idxInBlock + 1] || nextHaltItem;
                        const activePassCode = activePassStation?.stationCode ? String(activePassStation.stationCode).toUpperCase() : '';
                        const nextPassCode = nextBlockStation?.stationCode ? String(nextBlockStation.stationCode).toUpperCase() : '';
                        const activePassLive = activePassCode ? liveStopByCode.get(activePassCode) : undefined;
                        const nextPassLive = nextPassCode ? liveStopByCode.get(nextPassCode) : undefined;
                        const pStRaw = String(activePassLive?.status || '').toLowerCase();
                        const pDeparted = pStRaw.includes('depart') || pStRaw === 'passed' || Boolean(activePassLive?.actualDeparture);
                        const pAt = !pDeparted && (pStRaw.includes('at-station') || pStRaw.includes('at_station') || pStRaw === 'arrived');
                        const innerSegProg = computeSegmentTravelProgress(activePassStation, nextBlockStation, activePassLive, nextPassLive, pAt, pDeparted);

                        if (blockStartDist != null && blockTotalKm != null && blockTotalKm > 0 && typeof activePassStation?.distance === 'number') {
                          const nextPassDist = typeof nextBlockStation?.distance === 'number' ? nextBlockStation.distance : activePassStation.distance;
                          const interpDist = activePassStation.distance + innerSegProg * Math.max(0, nextPassDist - activePassStation.distance);
                          collapsedBlockFrac = Math.min(0.95, Math.max(0.05, (interpDist - blockStartDist) / blockTotalKm));
                        } else {
                          collapsedBlockFrac = Math.min(0.95, Math.max(0.05, (idxInBlock + innerSegProg) / Math.max(1, item.stations.length)));
                        }
                      } else if (prevHaltIsDeparted) {
                        collapsedBlockFrac = computeSegmentTravelProgress(prevHaltItem, nextHaltItem, prevHaltLive, nextHaltLive, false, true);
                      }
                    }

                    const blockStartDay = item.stations?.[0]
                      ? (stationDayMap.get(item.stations[0].sequenceNumber) || lastRenderedDay)
                      : lastRenderedDay;
                    const blockEndDay = item.stations?.[item.stations.length - 1]
                      ? (stationDayMap.get(item.stations[item.stations.length - 1].sequenceNumber) || blockStartDay)
                      : blockStartDay;
                    const showCollapsedBlockDayDivider = !isExpanded && blockStartDay > lastRenderedDay;
                    let passCursorDay = lastRenderedDay;
                    if (isExpanded) {
                      lastRenderedDay = Math.max(lastRenderedDay, blockEndDay);
                    } else if (showCollapsedBlockDayDivider) {
                      lastRenderedDay = blockStartDay;
                    }

                    return (
                      <div key={item.id} className="relative">
                        {showCollapsedBlockDayDivider && renderDayDivider(blockStartDay, `day-block-${blockStartDay}-${item.id}`)}
                        {/* Collapse/Expand Toggle Row */}
                        <div
                          ref={showIconInCollapsedBlock ? activeTrainRowRef : undefined}
                          style={!isExpanded ? { minHeight: `${collapsedHeightPx}px` } : undefined}
                          className="flex items-center py-1.5 relative hover:bg-slate-850/20 rounded-lg transition-colors"
                        >
                          <div className="w-16 sm:w-24 text-right pr-1 sm:pr-2 shrink-0 flex flex-col items-end">
                            <span className="text-[9px] sm:text-[10px] text-slate-500 font-bold font-mono">
                              +{item.stations.length}
                            </span>
                            {!isExpanded && blockTotalKm != null && blockTotalKm >= 5 && (
                              <span className="text-[8px] font-mono text-slate-600">
                                {blockTotalKm.toFixed(1)} km
                              </span>
                            )}
                          </div>

                          <div
                            style={!isExpanded ? { minHeight: `${collapsedHeightPx}px` } : undefined}
                            className="w-7 sm:w-10 relative flex items-center justify-center shrink-0 self-stretch min-h-[32px]"
                          >
                            <div className="absolute top-0 bottom-0 w-0 border-l-2 border-dashed border-sky-600/70 left-1/2 -translate-x-1/2" />

                            {showIconInCollapsedBlock && (() => {
                              const topPct = Math.min(95, Math.max(5, Math.round(collapsedBlockFrac * 100)));
                              return (
                                <div
                                  style={{ top: `${topPct}%` }}
                                  className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 bg-gradient-to-br from-sky-400 to-sky-600 text-white w-7 h-7 sm:w-8 sm:h-8 rounded-full shadow-lg shadow-sky-500/35 border-2 border-slate-900 flex items-center justify-center transition-[top] duration-700 ease-linear"
                                >
                                  <Train className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                  <span className="absolute -bottom-1 bg-sky-950 text-[6px] font-black px-1 rounded uppercase tracking-wider border border-sky-400 select-none">
                                    {onboardGpsActive ? 'GPS' : 'Live'}
                                  </span>
                                </div>
                              );
                            })()}
                          </div>

                          <div className="flex-1 min-w-0 px-1 sm:px-2 text-left">
                            <button
                              onClick={() => toggleBlock(item.id)}
                              className="text-[10px] sm:text-xs font-bold text-sky-400 hover:text-sky-300 flex items-center flex-wrap gap-1 py-1 px-2 rounded-md bg-sky-950/40 border border-sky-900/30 cursor-pointer transition-all hover:bg-sky-900/20 active:scale-95"
                            >
                              <span>{isExpanded ? 'Hide' : 'Show'} {item.stations.length} non-stopping stations</span>
                              {!isExpanded && blockTotalKm != null && blockTotalKm >= 10 && (
                                <span className="text-[9px] font-mono text-slate-400 font-semibold">
                                  ({blockTotalKm.toFixed(1)} km)
                                </span>
                              )}
                              {isBlockSkippedByDiversion && (
                                <span className="ml-1 bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded text-[8px] font-bold uppercase tracking-wider border border-amber-500/40">
                                  Skipped (Diverted)
                                </span>
                              )}
                              {isBlockDivertedCorridor && (
                                <span className="ml-1 bg-amber-500/15 text-amber-300 px-1.5 py-0.2 rounded text-[8px] font-bold uppercase tracking-wider border border-amber-500/40">
                                  Diverted Corridor
                                </span>
                              )}
                              <ChevronDown className={`h-3 w-3 transform transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                              {showIconInCollapsedBlock && (
                                <span className="ml-1 bg-sky-500/20 text-sky-300 px-1.5 py-0.2 rounded text-[7px] font-bold uppercase tracking-wider border border-sky-500/30">
                                  Train here • {Math.round(collapsedBlockFrac * 100)}%
                                </span>
                              )}
                            </button>
                          </div>

                          <div className="w-16 sm:w-24 shrink-0" />
                        </div>

                        {/* Render pass-through stations list extended edge-to-edge to align with main timeline */}
                        {isExpanded && (
                          <div className="bg-slate-950/55 border-y border-slate-800/80 py-1.5 my-1 space-y-0.5">
                            {item.stations.map((passStation: any, passIdx: number) => {
                              const passDay = stationDayMap.get(passStation.sequenceNumber) || passCursorDay;
                              const showPassDayDivider = passDay > passCursorDay;
                              if (showPassDayDivider) {
                                passCursorDay = passDay;
                              }
                              const passCodeUpper = passStation.stationCode ? String(passStation.stationCode).toUpperCase() : '';
                              const isTrainAtPassStation = showLive && Boolean(passCodeUpper) && bubbleStationCode === passCodeUpper;
                              const passLiveStop = passCodeUpper ? liveStopByCode.get(passCodeUpper) : undefined;
                              const isPassDivertedSkipped = Boolean(
                                !isFullyCancelled &&
                                passStation?.sequenceNumber != null &&
                                divertedRouteInfo?.skippedSeqSet?.has(Number(passStation.sequenceNumber))
                              );
                              const isPassCancelled = !!(
                                isFullyCancelled ||
                                isPassDivertedSkipped ||
                                passLiveStop?.status?.toLowerCase()?.includes('cancel') ||
                                passLiveStop?.status?.toLowerCase()?.includes('skip') ||
                                (passCodeUpper && skippedStationCodeSet.has(passCodeUpper))
                              );

                              // Resolve train relative position using rendered timeline order (works for 9000+ diverted stops too)
                              const currentBubbleSeq = bubbleStationCode ? routeSeqByCode.get(bubbleStationCode) : undefined;

                              const isPassedBySeq =
                                (showLive && !originPreDepartureState.isYetToStart && bubbleTimelineIdx >= 0 && itemIdx < bubbleTimelineIdx) ||
                                (currentBubbleSeq != null && passStation.sequenceNumber < currentBubbleSeq);
                              const isUpcomingBySeq = !isPassedBySeq && currentBubbleSeq != null && passStation.sequenceNumber > currentBubbleSeq;

                              const passStatusRaw = passLiveStop?.status?.toLowerCase() || '';
                              const isPassStopDeparted = passStatusRaw.includes('depart') || 
                                                         Boolean(passLiveStop?.actualDeparture) || 
                                                         (isPassedBySeq && !isTrainAtPassStation);
                              const isPassAtStation = !isPassStopDeparted && (
                                isTrainAtPassStation || 
                                passStatusRaw.includes('at-station') || 
                                passStatusRaw.includes('at_station') || 
                                passStatusRaw === 'arrived'
                              );
                              const isPassUpcoming = !isPassStopDeparted && !isPassAtStation && (
                                passStatusRaw === 'upcoming' || passStatusRaw === 'scheduled' || isUpcomingBySeq
                              );
                              const isPassPredicted = Boolean(passLiveStop?.isPredicted || isPassUpcoming || (!isPassStopDeparted && !isPassAtStation));

                              // Resolve effective delay with monotonic downstream propagation
                              const passDelay = effectiveDelaysMap.get(passStation.stationCode?.toUpperCase()) ??
                                ((passLiveStop?.delayMinutes !== undefined && passLiveStop?.delayMinutes !== null)
                                  ? passLiveStop.delayMinutes
                                  : (liveStatus?.delayMinutes ?? 0));

                              const nextPassTarget = item.stations[passIdx + 1] || nextHaltItem;
                              const nextPassTargetCode = nextPassTarget?.stationCode ? String(nextPassTarget.stationCode).toUpperCase() : '';
                              const nextPassTargetLive = nextPassTargetCode ? liveStopByCode.get(nextPassTargetCode) : undefined;
                              const passGapKm =
                                typeof passStation.distance === 'number' && typeof nextPassTarget?.distance === 'number'
                                  ? Math.max(0, nextPassTarget.distance - passStation.distance)
                                  : null;
                              const passInnerGapPx = computeSegmentGapPx(passGapKm, 'pass_inner');
                              const passSegProgress = isTrainAtPassStation
                                ? computeSegmentTravelProgress(passStation, nextPassTarget, passLiveStop, nextPassTargetLive, isPassAtStation, isPassStopDeparted)
                                : 0;
                              const moveIconOntoPassSpacer = Boolean(isTrainAtPassStation && isPassStopDeparted && !isPassAtStation && passInnerGapPx >= 18);

                              return (
                                <div key={passStation.sequenceNumber}>
                                  {showPassDayDivider && renderDayDivider(passDay, `day-pass-${passDay}-${passStation.sequenceNumber}`)}
                                  <div
                                    ref={isTrainAtPassStation && !moveIconOntoPassSpacer ? activeTrainRowRef : undefined}
                                    className={`flex items-center py-1.5 relative rounded transition-colors ${
                                    isTrainAtPassStation ? 'bg-sky-500/15 border border-sky-500/40 shadow-sm my-0.5' :
                                    isPassCancelled ? 'bg-rose-950/20 hover:bg-rose-950/30' : 'hover:bg-slate-900/50'
                                  }`}>
                                  {/* Arrival timing (exact column alignment with main stations) */}
                                  <div className="w-16 sm:w-24 text-right pr-1 sm:pr-2 shrink-0">
                                    <div className={`text-[10px] sm:text-[11px] font-semibold leading-tight whitespace-nowrap ${
                                      isPassCancelled ? 'line-through text-slate-500' : 'text-slate-400'
                                    }`}>
                                      {passStation.arrivalTime ? format12Hour(passStation.arrivalTime) : '---'}
                                    </div>
                                    {isPassCancelled ? (
                                      <div className={`text-[9px] sm:text-[10px] font-bold leading-none mt-0.5 whitespace-nowrap ${
                                        isPassDivertedSkipped ? 'text-amber-400' : 'text-rose-400'
                                      }`}>
                                        {isPassDivertedSkipped ? 'Skipped (Diverted)' : 'Cancelled'}
                                      </div>
                                    ) : showLive && (passLiveStop || passDelay !== 0) ? (
                                      <div className="mt-0.5 leading-none">
                                        {passLiveStop?.actualArrival && !isPassPredicted && (isPassStopDeparted || isPassAtStation) ? (
                                          <div className={`text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${getDelayTextColorClass(passDelay)}`}>
                                            Act: {format12Hour(passLiveStop.actualArrival)}
                                          </div>
                                        ) : isPassStopDeparted && passStation.arrivalTime ? (
                                          <div className={`text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${getDelayTextColorClass(passDelay)}`}>
                                            Act: {passDelay !== 0 ? formatDelayedTime(passStation.arrivalTime, passDelay) : format12Hour(passStation.arrivalTime)}
                                          </div>
                                        ) : (isPassPredicted || isPassUpcoming) && (passLiveStop?.expectedArrival || passStation.arrivalTime) ? (
                                          <div className={`text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${getDelayTextColorClass(passDelay)}`}>
                                            Exp: {format12Hour(passLiveStop?.expectedArrival || (passDelay !== 0 ? formatDelayedTime(passStation.arrivalTime, passDelay) : passStation.arrivalTime))}
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </div>

                                  {/* Dot / Live train bubble */}
                                  <div className="w-7 sm:w-10 relative flex items-center justify-center shrink-0 self-stretch min-h-[32px]">
                                    <div className={`absolute top-0 bottom-0 w-0 border-l-2 border-dashed left-1/2 -translate-x-1/2 ${
                                      isPassCancelled ? 'border-rose-900/60' : 'border-sky-600/60'
                                    }`} />
                                    {isTrainAtPassStation && !moveIconOntoPassSpacer ? (
                                      <div className="relative flex items-center justify-center w-full h-full">
                                        <div className="h-4 w-4 rounded-full bg-slate-900 border-2 border-sky-400 z-10 flex items-center justify-center relative shadow-sm shadow-sky-500/40">
                                          <div className="h-2 w-2 bg-sky-400 rounded-full" />
                                          {(!isPassStopDeparted || isPassAtStation) && (
                                            <div className="absolute -inset-1.5 bg-sky-500/40 rounded-full animate-ping" />
                                          )}
                                        </div>
                                        <div
                                          style={{
                                            top: `${
                                              onboardGpsActive && gpsSnap && gpsSnap.segmentStartCode === passStation.stationCode?.toUpperCase() && !isPassAtStation
                                                ? Math.min(96, Math.max(50, Math.round(50 + gpsSnap.segmentProgress * 46)))
                                                : isPassStopDeparted && !isPassAtStation
                                                  ? 82
                                                  : 50
                                            }%`,
                                          }}
                                          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 bg-gradient-to-br from-sky-400 to-sky-600 text-white w-8 h-8 sm:w-9 sm:h-9 rounded-full shadow-lg shadow-sky-500/40 border-2 border-slate-900 flex items-center justify-center pointer-events-none transition-[top] duration-700 ease-linear"
                                        >
                                          <Train className="h-4 w-4 sm:h-5 sm:w-5" />
                                          <span className="absolute -bottom-1.5 bg-sky-950 text-[6px] sm:text-[7px] font-black px-1 rounded uppercase tracking-wider border border-sky-400 select-none">
                                            {onboardGpsActive ? 'GPS' : 'Live'}
                                          </span>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className={`h-1.5 w-1.5 rounded-full z-10 ${
                                        isPassCancelled ? 'bg-rose-500' : 'bg-slate-600'
                                      }`} />
                                    )}
                                  </div>

                                  {/* Station details */}
                                  <div className="flex-1 min-w-0 px-1 sm:px-2 text-left">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className={`font-medium text-[11px] sm:text-xs truncate block ${
                                          isTrainAtPassStation ? 'text-sky-200 font-bold' :
                                          isPassCancelled ? 'text-rose-200 line-through opacity-85' : 'text-slate-300'
                                        }`}>
                                          {translateName(passStation.stationName, language)}
                                          {passStation.stationCode && <span className="ml-1 text-[9px] font-mono text-sky-400">({passStation.stationCode})</span>}
                                        </span>
                                        {isPassDivertedSkipped && (
                                          <span className="bg-amber-500/15 text-amber-300 border border-amber-500/40 text-[8px] font-bold px-1.5 py-0.2 rounded">
                                            Skipped
                                          </span>
                                        )}
                                      {showLive && !isPassCancelled && (
                                        <>
                                          {isPassStopDeparted ? (
                                            (() => {
                                              const depWindow = getDepartedWindowInfo(passLiveStop?.actualDeparture, 7);
                                              if (depWindow.isWithinWindow) {
                                                return (
                                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[7px] sm:text-[8px] font-extrabold uppercase tracking-wider border bg-red-950/80 border-red-500/60 text-red-300">
                                                    <span className="h-1 w-1 rounded-full bg-red-500 animate-pulse"></span>
                                                    DEPARTED
                                                  </span>
                                                );
                                              }
                                              return (
                                                <span className="text-[7px] sm:text-[8px] font-bold text-indigo-300 uppercase bg-indigo-950/60 border border-indigo-800/50 px-1.5 py-0.2 rounded">
                                                  DEPARTED
                                                </span>
                                              );
                                            })()
                                          ) : isPassAtStation ? (
                                            <span className="text-[7px] sm:text-[8px] font-bold text-emerald-300 uppercase bg-emerald-950/60 border border-emerald-800/50 px-1.5 py-0.2 rounded">
                                              {isTrainAtPassStation ? 'TRAIN LOCATION' : 'AT STATION'}
                                            </span>
                                          ) : isPassUpcoming ? (
                                            <span className="text-[7px] sm:text-[8px] font-bold text-sky-300 uppercase bg-sky-950/60 border border-sky-800/50 px-1.5 py-0.2 rounded">
                                              UPCOMING
                                            </span>
                                          ) : passLiveStop?.status ? (
                                            <span className="text-[7px] sm:text-[8px] font-bold text-slate-400 uppercase bg-slate-900 border border-slate-800 px-1.5 py-0.2 rounded">
                                              {passLiveStop.status}
                                            </span>
                                          ) : null}

                                          {isTrainAtPassStation && !isPassAtStation && (
                                            <span className="text-[7px] sm:text-[8px] font-black text-sky-300 bg-sky-500/30 border border-sky-400/50 px-1 rounded uppercase tracking-wide">
                                              Train Location
                                            </span>
                                          )}

                                          {passDelay !== undefined && passDelay !== null && (
                                            <span className={`px-1.5 py-0.2 rounded text-[7px] sm:text-[8px] font-bold border ${getDelayBadgeClasses(passDelay)}`}>
                                              {formatDelayDisplay(passDelay)}
                                            </span>
                                          )}
                                        </>
                                      )}
                                      {isPassCancelled && !isPassDivertedSkipped && (
                                        <span className="text-[8px] font-bold text-rose-300 bg-rose-500/20 border border-rose-500/30 px-1 rounded">
                                          Skipped
                                        </span>
                                      )}
                                      {!isPassStopDeparted && !isPassCancelled && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedAlarmStation({
                                              stationCode: passStation.stationCode,
                                              stationName: passStation.stationName,
                                              expectedArrival: passLiveStop?.expectedArrival || passLiveStop?.expectedDeparture || passStation.arrivalTime || passStation.departureTime,
                                              departureTime: passStation.departureTime,
                                              distance: passStation.distance,
                                              platform: passLiveStop?.platform || passStation.platform,
                                              isNonStopping: true,
                                              arrivalDayOffset: Math.max(0, (stationDayMap.get(passStation.sequenceNumber ?? -1) ?? Number(passStation.arrivalDay || passStation.departureDay || 1)) - 1)
                                            });
                                          }}
                                          title={armedAlarms.some(a => a.stationCode?.toUpperCase() === passStation.stationCode?.toUpperCase()) ? "Waypoint alarm armed for this passing station! Tap to manage." : "Set milestone alarm for this non-stopping passing station"}
                                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[7px] sm:text-[8px] font-bold border transition-all cursor-pointer shadow-sm hover:scale-105 active:scale-95 ml-1 ${
                                            armedAlarms.some(a => a.stationCode?.toUpperCase() === passStation.stationCode?.toUpperCase())
                                              ? 'bg-amber-500/25 border-amber-500 text-amber-300 animate-pulse shadow-amber-500/20'
                                              : 'bg-slate-900/90 border-slate-700/80 text-slate-400 hover:text-amber-300 hover:border-amber-500/40'
                                          }`}
                                        >
                                          <Bell className={`w-2 h-2 ${armedAlarms.some(a => a.stationCode?.toUpperCase() === passStation.stationCode?.toUpperCase()) ? 'fill-amber-400 text-amber-400' : ''}`} />
                                          <span>{armedAlarms.some(a => a.stationCode?.toUpperCase() === passStation.stationCode?.toUpperCase()) ? 'Armed' : 'Alarm'}</span>
                                        </button>
                                      )}
                                    </div>
                                    <span className="text-[9px] text-slate-500">
                                      {passStation.distance !== undefined && passStation.distance !== null
                                        ? `${passStation.distance} km`
                                        : passStation.isDivertedReplacement
                                          ? 'Diverted Corridor'
                                          : `${passStation.sequenceNumber * 80} km`}
                                    </span>
                                    {passStation.speedToNextStationKmph !== undefined && passStation.speedToNextStationKmph !== null && passStation.speedToNextStationKmph > 0 && (
                                      <span className="text-[8px] text-amber-400 font-bold ml-1.5">
                                        ⚡ {normalizeRailSpeed(passStation.speedToNextStationKmph, `${passStation.stationCode}-${trainNumber}`)} km/h
                                      </span>
                                    )}
                                  </div>

                                  {/* Departure timing (exact column alignment with main stations) */}
                                  <div className="w-16 sm:w-24 text-right pl-1 shrink-0">
                                    <div className={`text-[10px] sm:text-[11px] font-semibold leading-tight whitespace-nowrap ${
                                      isPassCancelled ? 'line-through text-slate-500' : 'text-slate-400'
                                    }`}>
                                      {passStation.departureTime ? format12Hour(passStation.departureTime) : '---'}
                                    </div>
                                    {isPassCancelled ? (
                                      <div className={`text-[9px] sm:text-[10px] font-bold leading-none mt-0.5 whitespace-nowrap ${
                                        isPassDivertedSkipped ? 'text-amber-400' : 'text-rose-400'
                                      }`}>
                                        {isPassDivertedSkipped ? 'Skipped (Diverted)' : 'Cancelled'}
                                      </div>
                                    ) : showLive && (passLiveStop || passDelay !== 0) ? (
                                      <div className="mt-0.5 leading-none">
                                        {passLiveStop?.actualDeparture && !isPassPredicted && isPassStopDeparted ? (
                                          <div className={`text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${getDelayTextColorClass(passDelay)}`}>
                                            Act: {format12Hour(passLiveStop.actualDeparture)}
                                          </div>
                                        ) : isPassStopDeparted && passStation.departureTime ? (
                                          <div className={`text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${getDelayTextColorClass(passDelay)}`}>
                                            Act: {passDelay !== 0 ? formatDelayedTime(passStation.departureTime, passDelay) : format12Hour(passStation.departureTime)}
                                          </div>
                                        ) : (isPassPredicted || isPassUpcoming || isPassAtStation) && (passLiveStop?.expectedDeparture || passStation.departureTime) ? (
                                          <div className={`text-[9px] sm:text-[10px] font-bold whitespace-nowrap ${getDelayTextColorClass(passDelay)}`}>
                                            Exp: {format12Hour(passLiveStop?.expectedDeparture || (passDelay !== 0 ? formatDelayedTime(passStation.departureTime, passDelay) : passStation.departureTime))}
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </div>
                                  </div>
                                  {passInnerGapPx > 0 && (
                                    <div
                                      ref={moveIconOntoPassSpacer ? activeTrainRowRef : undefined}
                                      style={{ height: `${passInnerGapPx}px` }}
                                      className="flex items-stretch relative select-none"
                                    >
                                      <div className="w-16 sm:w-24 text-right pr-1 sm:pr-2 shrink-0 flex items-center justify-end">
                                        {passGapKm != null && passGapKm >= 6 && (
                                          <span className="text-[8px] font-mono text-slate-600">
                                            {passGapKm.toFixed(1)} km
                                          </span>
                                        )}
                                      </div>
                                      <div className="w-7 sm:w-10 relative flex items-center justify-center shrink-0 self-stretch">
                                        <div className={`absolute top-0 bottom-0 w-0 border-l-2 border-dashed left-1/2 -translate-x-1/2 ${
                                          isPassCancelled ? 'border-rose-900/60' : 'border-sky-600/60'
                                        }`} />
                                        {moveIconOntoPassSpacer && (
                                          <div
                                            style={{ top: `${Math.min(88, Math.max(12, Math.round(passSegProgress * 100)))}%` }}
                                            className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 bg-gradient-to-br from-sky-400 to-sky-600 text-white w-8 h-8 sm:w-9 sm:h-9 rounded-full shadow-lg shadow-sky-500/40 border-2 border-slate-900 flex items-center justify-center pointer-events-none transition-[top] duration-700 ease-linear"
                                          >
                                            <Train className="h-4 w-4 sm:h-5 sm:w-5" />
                                            <span className="absolute -bottom-1.5 bg-sky-950 text-[6px] sm:text-[7px] font-black px-1 rounded uppercase tracking-wider border border-sky-400 select-none">
                                              {onboardGpsActive ? 'GPS' : 'Live'}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                      <div className="flex-1 min-w-0 px-1 sm:px-2" />
                                      <div className="w-16 sm:w-24 shrink-0" />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }
                })}
                  </>
                );
              })()}
            </div>
          </div>
        ) : (
          <div className="text-center py-16 text-slate-500">
            <p>{routeError || 'No route schedule mapping available.'}</p>
          </div>
        )}
      </div>
      {/* Alert settings modal */}
      {showAlertModal && (
        <div
          data-modal-open="true"
          onClick={() => setShowAlertModal(false)}
          className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center z-[110] p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-0 sm:border border-slate-800 rounded-none sm:rounded-xl max-w-none sm:max-w-sm w-full h-[100dvh] sm:h-auto p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 space-y-4 shadow-2xl flex flex-col justify-center"
          >
            <div className="flex items-center space-x-2 text-indigo-400 font-bold border-b border-slate-800 pb-3">
              <Bell className="h-5 w-5 fill-indigo-500/20" />
              <h3 className="text-lg text-slate-100 font-bold">Delay Alert Settings</h3>
            </div>
            
            <div className="space-y-3">
              <p className="text-xs text-slate-400 font-medium">Receive a device notification & email when delay exceeds:</p>
              
              <div className="grid grid-cols-3 gap-2">
                {[15, 30, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setAlertMinutes(mins)}
                    className={`py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      alertMinutes === mins
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 shadow-sm'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    {formatDurationInHours(mins)}
                  </button>
                ))}
              </div>

              <div className="flex items-center space-x-3 bg-slate-950 border border-slate-800 p-3 rounded-lg">
                <span className="text-xs text-slate-500 font-semibold uppercase">Custom:</span>
                <input
                  type="number"
                  min="1"
                  value={alertMinutes}
                  onChange={(e) => setAlertMinutes(parseInt(e.target.value) || 1)}
                  className="bg-transparent text-slate-100 font-bold text-lg w-20 outline-none"
                />
                <span className="text-slate-450 text-sm">minutes delay</span>
              </div>

              {/* Native Device Push Section */}
              <div className="bg-slate-950/70 border border-slate-800/80 p-3 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-amber-400" />
                    Device Push Alert
                  </span>
                  {webNotificationService.getPermission() === 'granted' ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Enabled
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        const granted = await webNotificationService.requestPermission();
                        if (granted) {
                          webNotificationService.sendSampleDelayAlert(
                            trainNumber || '12952',
                            train?.trainName || '',
                            alertMinutes
                          );
                        }
                      }}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 cursor-pointer transition"
                    >
                      Enable Push
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Sends instant lock-screen device notification & plays audio chime when train delay passes {alertMinutes} mins.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    webNotificationService.sendSampleDelayAlert(
                      trainNumber || '12952',
                      train?.trainName || 'Mumbai Rajdhani',
                      alertMinutes || 48
                    );
                  }}
                  className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-750 text-xs font-semibold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>🧪 Test Live Delay Alert</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
              {hasAlert ? (
                <button
                  onClick={handleDeleteAlert}
                  className="text-red-400 hover:text-red-300 text-xs font-semibold hover:underline cursor-pointer"
                >
                  Remove Alert
                </button>
              ) : (
                <span />
              )}
              
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setShowAlertModal(false)}
                  className="bg-slate-950 hover:bg-slate-850 text-slate-400 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border border-slate-850"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveAlert}
                  className="bg-indigo-650 hover:bg-indigo-500 text-white px-4 py-1.5 rounded-lg text-xs font-semibold shadow shadow-indigo-650/15 cursor-pointer"
                >
                  Save Alert
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Floating Side-Mounted Edge Arrow + Collapsible Liquid-Glass "Are you inside the train?" Pill (positioned above RailAI) */}
      {resolvedRouteStations.length > 0 && (
        <div
          className={`fixed ${
            showLive && liveStatus
              ? 'bottom-[calc(11.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-24'
              : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-24'
          } right-0 z-40 flex items-center transition-all duration-200 ${
            bottomSheetExpanded ? 'opacity-0 pointer-events-none sm:opacity-100 sm:pointer-events-auto' : 'opacity-100'
          }`}
        >
          {!insideTrainDockOpen ? (
            <button
              type="button"
              onClick={() => setInsideTrainDockOpen(true)}
              aria-label="Open onboard GPS train tracking toggle"
              className={`liquid-glass-pill border-r-0 rounded-l-2xl rounded-r-none px-3.5 py-4 flex items-center gap-1.5 cursor-pointer transition-all shadow-2xl ${
                onboardGpsActive
                  ? 'border-emerald-400/75 shadow-[0_0_22px_rgba(16,185,129,0.55)]'
                  : 'hover:border-white/40'
              }`}
              title="Open 'Are you inside the train?' GPS mode"
            >
              <ChevronLeft
                className={`w-5 h-5 ${
                  onboardGpsActive ? 'text-emerald-300' : 'text-slate-200'
                }`}
              />
              <Satellite
                className={`w-4 h-4 ${
                  onboardGpsActive ? 'text-emerald-300 animate-pulse' : 'text-sky-300'
                }`}
              />
            </button>
          ) : (
            <div
              className={`liquid-glass-pill mr-2.5 sm:mr-5 rounded-2xl p-1.5 flex items-center gap-1.5 shadow-2xl transition-all ${
                onboardGpsActive
                  ? 'border-emerald-400/70 shadow-[0_0_24px_rgba(16,185,129,0.5)]'
                  : ''
              }`}
            >
              <button
                type="button"
                onClick={handleToggleInsideTrain}
                role="switch"
                aria-checked={onboardGpsActive}
                className="px-3.5 py-2.5 rounded-xl flex items-center gap-3.5 cursor-pointer"
                title="Toggle ON inside the train to track offline via GPS; turn OFF to use normal API updates"
              >
                <Satellite
                  className={`w-5 h-5 shrink-0 ${
                    onboardGpsActive ? 'text-emerald-300 animate-pulse' : 'text-slate-300'
                  }`}
                />
                <div className="text-left leading-tight">
                  <div className="text-xs sm:text-sm font-extrabold text-white whitespace-nowrap">
                    Are you inside the train?
                  </div>
                  <div
                    className={`text-[11px] font-bold mt-0.5 ${
                      onboardGpsActive ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {onboardGpsActive
                      ? (gpsSnap ? `GPS Lock: ${gpsSnap.currentStation.stationCode} • ${gpsSnap.speedKmph} km/h` : 'Acquiring GPS lock...')
                      : 'OFF • Normal API'}
                  </div>
                </div>
                <span
                  className={`w-14 h-8 rounded-full p-1 transition-colors flex items-center shrink-0 ${
                    onboardGpsActive
                      ? 'bg-emerald-500 justify-end shadow-[0_0_14px_#10b981]'
                      : 'bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-white shadow-md" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => setInsideTrainDockOpen(false)}
                aria-label="Collapse onboard GPS toggle"
                className="p-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title="Hide toggle back to edge arrow"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Draggable / Expandable Live Status Bottom Sheet */}
      {showLive && liveStatus && bottomSheetTelemetry && (() => {
        const SHEET_DRAG_PX = 180;
        const SHEET_EXPANDED_MAX_PX = 340;
        const activeProgress =
          sheetDragProgress !== null ? sheetDragProgress : (bottomSheetExpanded ? 1 : 0);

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
          const next = Math.max(0, Math.min(1, base + (-deltaY / SHEET_DRAG_PX)));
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
            const finalProgress = Math.max(0, Math.min(1, base + (-deltaY / SHEET_DRAG_PX)));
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
        <>
          <div
            className={`shrink-0 transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              bottomSheetExpanded ? 'h-80 sm:h-72' : 'h-36 sm:h-28'
            }`}
            aria-hidden="true"
          />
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
              aria-label={bottomSheetExpanded ? 'Collapse live journey drawer' : 'Expand live journey drawer'}
              className="w-full pt-2.5 pb-1.5 flex flex-col items-center justify-center cursor-grab active:cursor-grabbing hover:bg-white/5 transition"
              title="Drag up smoothly or tap to expand journey progress"
            >
              <span className="w-14 h-1.5 rounded-full bg-slate-300/75" />
            </button>

            {/* Always-Visible Compact Summary Strip (with Refresh + Relative Sync Time) */}
            <div className="px-3.5 pb-3 pt-0.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleSheetTapToggle}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <p
                  className={`text-base sm:text-lg font-extrabold truncate leading-snug ${
                    bottomSheetTelemetry.delayMinutes >= 120
                      ? 'text-rose-400'
                      : bottomSheetTelemetry.delayMinutes > 0
                      ? 'text-amber-300'
                      : bottomSheetTelemetry.delayMinutes < 0
                      ? 'text-sky-300'
                      : 'text-slate-200'
                  }`}
                >
                  {bottomSheetExpanded
                    ? bottomSheetTelemetry.expandedHeadline
                    : bottomSheetTelemetry.collapsedHeadline}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold text-white shadow-sm ${
                      bottomSheetTelemetry.delayMinutes >= 120
                        ? 'bg-rose-600'
                        : bottomSheetTelemetry.delayMinutes > 0
                        ? 'bg-amber-600'
                        : bottomSheetTelemetry.delayMinutes < 0
                        ? 'bg-sky-600'
                        : 'bg-slate-600'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                    <span>{bottomSheetTelemetry.delayBadgeText}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-900/95 border border-slate-700/80 text-sky-300">
                    <Gauge className="w-3 h-3 text-sky-400" />
                    <span>{bottomSheetTelemetry.speedKmph} km/h</span>
                  </span>
                </div>
              </button>

              {/* Circular Refresh + Relative Last-Updated beside it */}
              <div className="flex flex-col items-center shrink-0">
                <button
                  type="button"
                  data-no-sheet-drag="true"
                  onClick={() => {
                    if (onboardGpsActive) {
                      setOnboardGpsActive(false);
                    }
                    fetchLiveStatus(true);
                  }}
                  disabled={isRefreshingLive || refreshCooldown > 0}
                  aria-label="Refresh live train status"
                  className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-all cursor-pointer ${
                    refreshCooldown > 0 || isRefreshingLive
                      ? 'bg-sky-900/60 border border-sky-700/50 text-sky-300/70 cursor-not-allowed'
                      : 'bg-sky-200 hover:bg-white text-slate-950 active:scale-95'
                  }`}
                  title={refreshCooldown > 0 ? `Cooldown ${refreshCooldown}s` : 'Refresh live telemetry'}
                >
                  <RotateCw className={`w-5 h-5 ${isRefreshingLive ? 'animate-spin' : ''}`} />
                </button>
                <span className="text-[10px] text-slate-300/90 font-medium mt-1 whitespace-nowrap">
                  {refreshCooldown > 0 ? `${refreshCooldown}s` : bottomSheetTelemetry.updatedAgoText}
                </span>
              </div>
            </div>

            {/* Revealed Expanded Journey Progress Card (smoothly tracks drag & transitions) */}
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
              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-white/10">
                <div className="bg-slate-950/80 border border-slate-800/90 rounded-2xl p-3 space-y-2.5">
                  {/* Origin & Destination Names */}
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-slate-100">
                    <span className="truncate">{bottomSheetTelemetry.originName}</span>
                    <span className="truncate text-right">{bottomSheetTelemetry.destName}</span>
                  </div>

                  {/* Glowing Progress Track + Train Marker */}
                  <div className="relative h-5 flex items-center">
                    <div className="w-full h-2 rounded-full bg-rose-950/70 border border-white/10 overflow-visible relative">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-sky-400 shadow-[0_0_14px_rgba(56,189,248,0.8)] transition-all duration-500"
                        style={{ width: `${bottomSheetTelemetry.progressPct}%` }}
                      />
                      {/* Origin & Destination endpoint dots */}
                      <span className="w-2.5 h-2.5 rounded-full bg-white border border-slate-900 absolute left-0 top-1/2 -translate-y-1/2" />
                      <span className="w-2.5 h-2.5 rounded-full bg-white border border-slate-900 absolute right-0 top-1/2 -translate-y-1/2" />
                    </div>
                    {/* Moving Glowing Train Badge */}
                    <div
                      className="w-6 h-6 rounded-full bg-sky-500 border-2 border-white shadow-[0_0_14px_rgba(56,189,248,0.9)] flex items-center justify-center absolute top-1/2 -translate-y-1/2 -translate-x-1/2 transition-all duration-500 z-10"
                      style={{ left: `${Math.min(96, Math.max(4, bottomSheetTelemetry.progressPct))}%` }}
                    >
                      <Train className="w-3.5 h-3.5 text-white" />
                    </div>
                  </div>

                  {/* Origin Time, Distance Covered / Left, Speed, & Destination Time */}
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <div className="text-left">
                      <div className="text-slate-100 font-extrabold">{bottomSheetTelemetry.originTimeStr}</div>
                      <div className="text-[10px] text-sky-300 font-semibold">
                        {bottomSheetTelemetry.coveredKm} km covered
                      </div>
                    </div>

                    <div className="px-2.5 py-1 rounded-full bg-slate-900 border border-sky-500/40 text-sky-300 text-[11px] font-extrabold shadow-[0_0_10px_rgba(56,189,248,0.2)] flex items-center gap-1 whitespace-nowrap">
                      <Zap className="w-3 h-3 text-amber-400" />
                      <span>{bottomSheetTelemetry.speedKmph} km/h</span>
                      <span className="text-slate-500">•</span>
                      <span>{Math.round(bottomSheetTelemetry.progressPct)}%</span>
                    </div>

                    <div className="text-right">
                      <div className="text-slate-100 font-extrabold">
                        {bottomSheetTelemetry.totalKm > 0 ? `${bottomSheetTelemetry.totalKm} km ` : ''}
                        {bottomSheetTelemetry.destTimeStr}
                      </div>
                      <div className="text-[10px] text-amber-300 font-semibold">
                        {bottomSheetTelemetry.leftKm != null ? `${bottomSheetTelemetry.leftKm} km left` : '--'}
                      </div>
                    </div>
                  </div>

                  {/* Next Stop Card */}
                  <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Next Stop
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-slate-100 truncate mt-0.5">
                        {bottomSheetTelemetry.nextStopName}
                        {bottomSheetTelemetry.kmToNextStop != null ? ` - ${bottomSheetTelemetry.kmToNextStop} km` : ''}
                      </div>
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-amber-300 shrink-0">
                      {bottomSheetTelemetry.nextStopTimeStr}
                    </div>
                  </div>
                </div>

                {/* Quick Utility Actions */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-no-sheet-drag="true"
                    onClick={() => activeTrainRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                    className="flex-1 py-1.5 px-3 rounded-xl bg-sky-950/70 hover:bg-sky-900/70 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Train className="w-3.5 h-3.5" />
                    <span>Center on Train</span>
                  </button>
                  <button
                    type="button"
                    data-no-sheet-drag="true"
                    onClick={() => {
                      whatsappShareService.shareLiveTrainStatus({
                        trainNumber: trainNumber || train?.trainNumber || '',
                        trainName: train?.trainName,
                        currentLocation: liveStatus.lastLocationInfo,
                        speed: bottomSheetTelemetry.speedKmph,
                        delayMinutes: liveStatus.delayMinutes,
                        nextStation: bottomSheetTelemetry.nextStopName
                      });
                    }}
                    className="py-1.5 px-3.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-400/40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                    title="Share live train GPS position to WhatsApp"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
        );
      })()}

      {/* Interactive Platform Delicacy & Halt Advisory Modal */}
      {selectedDelicacyModal && (
        <div
          data-modal-open="true"
          onClick={() => setSelectedDelicacyModal(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center p-0 sm:p-4 bg-slate-950/90 backdrop-blur-md animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-0 sm:border border-amber-500/40 rounded-none sm:rounded-3xl max-w-none sm:max-w-lg w-full h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 animate-scaleUp pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] sm:pt-0 sm:pb-0"
          >
            {/* Header with authentic image */}
            <div className="relative h-48 sm:h-56 bg-slate-950">
              <img
                src={selectedDelicacyModal.imageUrl}
                alt={selectedDelicacyModal.delicacyTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/images/gastronomy/ratlam_sev.jpg';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent" />
              <button
                type="button"
                data-modal-close="true"
                aria-label="Close"
                onClick={() => setSelectedDelicacyModal(null)}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-slate-950/80 hover:bg-slate-900 text-slate-300 hover:text-white transition-all cursor-pointer border border-slate-700"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-4 right-4">
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 backdrop-blur-md">
                  {selectedDelicacyModal.highlightTag}
                </span>
                <h3 className="text-lg sm:text-xl font-black text-white mt-1 leading-tight">
                  {selectedDelicacyModal.delicacyTitle}
                </h3>
                <p className="text-xs text-slate-300 font-medium">
                  {selectedDelicacyModal.stationName} • {selectedDelicacyModal.state}
                </p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 pt-0 space-y-3.5 text-xs text-slate-300">
              <p className="leading-relaxed text-slate-200">
                {selectedDelicacyModal.description}
              </p>

              {/* Platform Stall & Halt Advice */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-amber-400 block mb-0.5">📍 Where to Find on Platform:</span>
                  <span className="text-slate-300">{selectedDelicacyModal.bestPlatformOrStall}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="font-bold text-emerald-400 block mb-0.5">⏱️ Passenger Halt Advisory:</span>
                  <span className="text-slate-300">
                    Safe to step down on <strong>{formatDurationInHours(selectedDelicacyModal.recommendedHaltMin)}+ halts</strong>. For shorter stops, consider IRCTC e-Catering seat delivery.
                  </span>
                </div>
              </div>

              {/* Must Try Items */}
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <span className="font-bold text-slate-200 block mb-1">🌟 Must-Try Delicacies:</span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDelicacyModal.mustTryItems.map((item, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded-md bg-amber-950/30 border border-amber-800/40 text-amber-300 text-[10px] font-semibold">
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              {/* IRCTC Tip */}
              <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-800/40 text-indigo-300 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                <span><strong>IRCTC Insider Tip:</strong> {selectedDelicacyModal.irctcTip}</span>
              </div>

              <button
                type="button"
                data-modal-close="true"
                aria-label="Close"
                onClick={() => setSelectedDelicacyModal(null)}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition cursor-pointer shadow-lg shadow-amber-500/20"
              >
                Got it! Return to Timetable
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Alarm Floating Status Pills */}
      {armedAlarms.length > 0 && !isAlarmRinging && (
        <div className="fixed top-20 right-4 sm:right-8 z-40 bg-gradient-to-r from-amber-950/95 to-slate-900/95 backdrop-blur-md border border-amber-500/50 p-2.5 sm:px-3.5 sm:py-2 rounded-2xl shadow-xl flex items-center gap-3 animate-fadeIn max-w-[90vw]">
          <div className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg animate-pulse shrink-0">
            <Bell className="w-4 h-4 fill-amber-400" />
          </div>
          <div className="text-left min-w-0">
            <div className="text-[10px] text-amber-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
              <span>Night Alarms ({armedAlarms.length})</span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              {armedAlarms.map((a) => (
                <span
                  key={a.stationCode}
                  onClick={() => {
                    const st = route?.stations?.find((rs: any) => rs.stationCode?.toUpperCase() === a.stationCode?.toUpperCase()) || { stationCode: a.stationCode, stationName: a.stationName };
                    setSelectedAlarmStation(st);
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-750 text-white border border-slate-700 cursor-pointer"
                  title="Tap to manage alarm for this station"
                >
                  <span>
                    {a.stationCode} {a.triggerMode === 'landmark_station' && a.anchorStationCode ? `(⚓ ${a.anchorStationCode})` : `(~${formatDurationInHours(a.triggerMinutes)})`}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      multiAlarmManager.disarmAlarm(trainNumber || train?.trainNumber || '', a.stationCode);
                    }}
                    className="text-slate-400 hover:text-rose-400 ml-0.5"
                    title="Turn off this station alarm"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              multiAlarmManager.disarmAllAlarms();
            }}
            className="text-[10px] text-rose-400 hover:text-rose-300 font-bold ml-1 cursor-pointer underline shrink-0"
          >
            Turn Off All
          </button>
        </div>
      )}

      {/* Station Approaching Wake-Up Alarm Configuration Modal */}
      {selectedAlarmStation && (
        <StationWakeUpAlarmModal
          isOpen={Boolean(selectedAlarmStation)}
          onClose={() => setSelectedAlarmStation(null)}
          trainNumber={trainNumber || train?.trainNumber || ''}
          trainName={train?.trainName}
          station={selectedAlarmStation}
          allStations={route?.stations || train?.stations || []}
          currentArmedConfig={multiAlarmManager.getArmedAlarm(trainNumber || train?.trainNumber || '', selectedAlarmStation?.stationCode || '')}
          onArmAlarm={async (cfg) => {
            const effectiveJourneyDate = (selectedJourneyDate || (liveStatus?.startDate ? String(liveStatus.startDate).slice(0, 10) : '')).slice(0, 10);
            const targetCode = cfg.stationCode.toUpperCase();
            const targetStop = liveStatus?.stations?.find((ls: any) => ls.stationCode?.toUpperCase() === targetCode);
            const routeStopIdx = route?.stations?.findIndex((rs: any) => rs.stationCode?.toUpperCase() === targetCode) ?? -1;
            const routeStop = routeStopIdx >= 0 ? route?.stations?.[routeStopIdx] : undefined;
            const resolvedSeq = routeStop?.sequenceNumber ?? (routeStopIdx >= 0 ? routeStopIdx + 1 : -1);
            const arrivalDayOffset = cfg.arrivalDayOffset !== undefined
              ? Math.max(0, Number(cfg.arrivalDayOffset))
              : Math.max(0, (stationDayMap.get(resolvedSeq) ?? Number(routeStop?.arrivalDay || routeStop?.departureDay || 1)) - 1);
            // Immutable static timetable schedule time (never tainted with live delay)
            const staticScheduleTime = routeStop?.arrivalTime || routeStop?.departureTime || selectedAlarmStation?.arrivalTime || selectedAlarmStation?.departureTime || targetStop?.arrivalTime || targetStop?.departureTime || '';
            // Live dynamic expected arrival with downstream delay propagation
            const effectiveDelay = effectiveDelaysMap.get(targetCode) ?? (liveStatus?.delayMinutes ?? 0);
            const expArrival = targetStop?.expectedArrival || (staticScheduleTime && effectiveDelay > 0 ? formatDelayedTime(staticScheduleTime, effectiveDelay) : staticScheduleTime) || '';
            const platform = targetStop?.platform || routeStop?.platform || selectedAlarmStation?.platform || cfg.platform || '';
            const targetDist = routeStop?.distance !== undefined && routeStop?.distance !== null 
              ? Number(routeStop.distance) 
              : (selectedAlarmStation?.distance !== undefined ? Number(selectedAlarmStation.distance) : undefined);

            const currentTrainDist = liveStatus?.currentDistanceKm ?? (
              bubbleStationCode ? (
                route?.stations?.find((st: any) => st.stationCode?.toUpperCase() === bubbleStationCode)?.distance ??
                liveStatus?.stations?.find((st: any) => st.stationCode?.toUpperCase() === bubbleStationCode)?.distance
              ) : undefined
            );
            if (currentTrainDist != null && Number(currentTrainDist) > 0) {
              updateNativeTrainDistance(Number(currentTrainDist));
            }

            const stationDistancesMap: Record<string, number> = {};
            const allStns = route?.stations || train?.stations || [];
            allStns.forEach((s: any) => {
              if (s.stationCode && s.distance !== undefined && s.distance !== null) {
                stationDistancesMap[s.stationCode.toUpperCase()] = Number(s.distance);
              }
            });

            await multiAlarmManager.armAlarm({
              ...cfg,
              trainNumber: cfg.trainNumber || trainNumber || train?.trainNumber || '',
              platform: platform,
              distanceKm: targetDist,
              currentDistanceKm: currentTrainDist != null ? Number(currentTrainDist) : undefined,
              scheduledTime: staticScheduleTime
            }, {
              expectedArrival: expArrival,
              journeyDate: effectiveJourneyDate,
              arrivalDayOffset,
              trainName: train?.trainName,
              platform: platform,
              distanceKm: targetDist,
              currentDistanceKm: currentTrainDist != null ? Number(currentTrainDist) : undefined,
              scheduledTime: staticScheduleTime,
              stationDistances: stationDistancesMap
            });
          }}
          onDisarmAlarm={async () => {
            await multiAlarmManager.disarmAlarm(trainNumber || train?.trainNumber || '', selectedAlarmStation.stationCode);
          }}
        />
      )}

      {/* Full-Screen Ringing Wake-Up Alarm Overlay */}
      {isAlarmRinging && ringingAlarmData && (
        <RingingAlarmOverlay
          isOpen={isAlarmRinging}
          onDismiss={() => {
            try {
              const email = (
                ringingAlarmData?.backupEmail ||
                armedAlarms.find(a => a.stationCode === ringingAlarmData?.stationCode)?.backupEmail ||
                localStorage.getItem('email') ||
                ''
              ).trim();
              if (email && email.includes('@')) {
                api.post('/api/v1/alarm/approaching', {
                  email,
                  trainNumber: String(trainNumber || train?.trainNumber || '').trim(),
                  trainName: String(ringingAlarmData?.trainName || train?.trainName || liveStatus?.trainName || 'Express').trim(),
                  stationCode: String(ringingAlarmData?.stationCode || '').trim().toUpperCase(),
                  stationName: String(ringingAlarmData?.stationName || '').trim(),
                  etaMinutes: ringingAlarmData?.etaMinutes ? Math.round(Number(ringingAlarmData.etaMinutes)) : 5,
                  distanceKm: ringingAlarmData?.distanceKm ? Math.round(Number(ringingAlarmData.distanceKm)) : undefined,
                  platform: String(ringingAlarmData?.platform || '').trim(),
                  action: 'AWAKE'
                }).catch(() => {});
              }
            } catch (e) {}

            alarmAudioService.stopAlarm();
            void stopNativeAlarm();
            const awakeStation = ringingAlarmData?.stationName || ringingAlarmData?.stationCode || '';
            const awakeTrain = String(trainNumber || train?.trainNumber || '').trim();
            if (ringingAlarmData?.stationCode) {
              multiAlarmManager.disarmAlarm(awakeTrain, ringingAlarmData.stationCode);
            } else {
              multiAlarmManager.disarmAllAlarms();
            }
            const awakeTitle = "✅ You're Awake • Alarm Stopped";
            const awakeBody = awakeStation
              ? `Alarm turned off for ${awakeStation}${awakeTrain ? ` (Train ${awakeTrain})` : ''}. Have a safe trip!`
              : 'Your train alarm has been turned off. Have a safe trip!';
            window.dispatchEvent(
              new CustomEvent('rail-notification', {
                detail: { id: `awake-${Date.now()}`, title: awakeTitle, body: awakeBody },
              })
            );
            void sendPhoneNotification(awakeTitle, awakeBody, 7799);
            setIsAlarmRinging(false);
            setRingingAlarmData(null);
          }}
          onSnooze5Mins={() => {
            try {
              const email = (
                ringingAlarmData?.backupEmail ||
                armedAlarms.find(a => a.stationCode === ringingAlarmData?.stationCode)?.backupEmail ||
                localStorage.getItem('email') ||
                ''
              ).trim();
              if (email && email.includes('@')) {
                api.post('/api/v1/alarm/approaching', {
                  email,
                  trainNumber: String(trainNumber || train?.trainNumber || '').trim(),
                  trainName: String(ringingAlarmData?.trainName || train?.trainName || liveStatus?.trainName || 'Express').trim(),
                  stationCode: String(ringingAlarmData?.stationCode || '').trim().toUpperCase(),
                  stationName: String(ringingAlarmData?.stationName || '').trim(),
                  etaMinutes: 5,
                  distanceKm: ringingAlarmData?.distanceKm ? Math.round(Number(ringingAlarmData.distanceKm)) : undefined,
                  platform: String(ringingAlarmData?.platform || '').trim(),
                  action: 'SNOOZE_5M'
                }).catch(() => {});
              }
            } catch (e) {}

            alarmAudioService.stopAlarm();
            setIsAlarmRinging(false);
            if (ringingAlarmData?.stationCode) {
              multiAlarmManager.snoozeAlarmFixed(trainNumber || train?.trainNumber || '', ringingAlarmData.stationCode, 5);
            }
          }}
          onSnoozeArrivalBuffer={() => {
            try {
              const email = (
                ringingAlarmData?.backupEmail ||
                armedAlarms.find(a => a.stationCode === ringingAlarmData?.stationCode)?.backupEmail ||
                localStorage.getItem('email') ||
                ''
              ).trim();
              if (email && email.includes('@')) {
                api.post('/api/v1/alarm/approaching', {
                  email,
                  trainNumber: String(trainNumber || train?.trainNumber || '').trim(),
                  trainName: String(ringingAlarmData?.trainName || train?.trainName || liveStatus?.trainName || 'Express').trim(),
                  stationCode: String(ringingAlarmData?.stationCode || '').trim().toUpperCase(),
                  stationName: String(ringingAlarmData?.stationName || '').trim(),
                  etaMinutes: 5,
                  distanceKm: ringingAlarmData?.distanceKm ? Math.round(Number(ringingAlarmData.distanceKm)) : undefined,
                  platform: String(ringingAlarmData?.platform || '').trim(),
                  action: 'SNOOZE_ARRIVAL_5M'
                }).catch(() => {});
              }
            } catch (e) {}

            alarmAudioService.stopAlarm();
            setIsAlarmRinging(false);
            if (ringingAlarmData?.stationCode) {
              multiAlarmManager.snoozeAlarmArrivalBuffer(trainNumber || train?.trainNumber || '', ringingAlarmData.stationCode, 5);
            }
          }}
          trainNumber={trainNumber || train?.trainNumber || ''}
          trainName={ringingAlarmData?.trainName || train?.trainName || liveStatus?.trainName || ''}
          stationName={ringingAlarmData.stationName}
          stationCode={ringingAlarmData.stationCode}
          etaMinutes={ringingAlarmData.etaMinutes}
          distanceKm={ringingAlarmData.distanceKm}
          platform={ringingAlarmData.platform}
        />
      )}
    
      {/* Disruption Email Advisory Modal */}
      <DisruptionAlertModal
        isOpen={isDisruptionModalOpen}
        onClose={() => setIsDisruptionModalOpen(false)}
        trainNumber={trainNumber || train?.trainNumber || ''}
        trainName={train?.trainName}
        disruptionType={
          liveStatus?.isCancelled
            ? 'CANCELLED'
            : (liveStatus?.isRescheduled || isRescheduledOnlyBanner)
              ? 'RESCHEDULED'
              : 'DIVERTED / SLOWDOWN'
        }
        message={disruptionBannerText || 'Service exception or delay reported on this route.'}
        sourceStation={train?.sourceStationCode}
        destStation={train?.destinationStationCode}
      />

      {/* Food on Track & Meal Planner Modal */}
      <FoodOnTrackModal
        isOpen={isFoodModalOpen}
        onClose={() => setIsFoodModalOpen(false)}
        trainNumber={trainNumber || train?.trainNumber || ''}
        trainName={train?.trainName}
        routeStations={route?.stations || []}
      />
</div>
  );
}


