import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Search,
  Crosshair,
  SlidersHorizontal,
  X,
  Radio,
  Gauge,
  Clock,
  MapPin,
  Train,
  RefreshCw,
  ArrowLeft,
  Compass,
  Zap,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import api, { getViewportRadar } from '../services/api';
import { getStationDisplayName } from '../utils/stationUtils';
import { searchTrainsFast } from '../utils/stationSearchHelper';

interface RadarHub {
  stationCode: string;
  stationName: string;
  category?: string;
  latitude: number;
  longitude: number;
}

interface RadarTrainPin {
  trainNumber: string;
  trainName: string;
  trainType?: string;
  sourceStation?: string;
  destinationStation?: string;
  nearStationCode?: string;
  nearStationName?: string;
  latitude: number;
  longitude: number;
  bearingDegrees: number;
  delayMinutes?: number;
  isHalt?: boolean;
  liveStatus?: string;
  scheduledTime?: string;
}

interface RadarResponse {
  hubCode?: string;
  hubName?: string;
  hubLat?: number;
  hubLng?: number;
  cacheHit?: boolean;
  fetchedAtEpochMs?: number;
  visibleHubs?: RadarHub[];
  trains?: RadarTrainPin[];
}

interface TrainSearchItem {
  trainNumber: string;
  trainName: string;
  sourceStation?: string;
  destinationStation?: string;
  trainType?: string;
}

interface RouteStation {
  sequenceNumber: number;
  stationCode: string;
  stationName: string;
  latitude?: number;
  longitude?: number;
  isHalt?: boolean;
  haltMinutes?: number;
  arrivalTime?: string;
  departureTime?: string;
}

interface LiveTrainStatus {
  trainNumber: string;
  trainName: string;
  runStatus?: string;
  lastLocationInfo?: string;
  delayMinutes?: number;
  speed?: number;
  latitude?: number;
  longitude?: number;
  currentStationCode?: string;
}

type CategoryFilter = 'ALL' | 'VANDE' | 'ELITE' | 'SUPERFAST' | 'EXPRESS' | 'PASSENGER' | 'SPECIAL';
type DelayFilter = 'ALL' | 'ON_TIME' | 'DELAYED';

const RADAR_LEGEND: { key: CategoryFilter; label: string; color: string }[] = [
  { key: 'VANDE', label: 'Vande Bharat', color: '#06b6d4' },
  { key: 'ELITE', label: 'Raj / Shatabdi', color: '#a855f7' },
  { key: 'SUPERFAST', label: 'Superfast', color: '#f59e0b' },
  { key: 'EXPRESS', label: 'Express', color: '#f97316' },
  { key: 'PASSENGER', label: 'Local / MEMU', color: '#10b981' },
  { key: 'SPECIAL', label: 'Special (0x)', color: '#ec4899' },
];

const CLIENT_CACHE_TTL_MS = 3 * 60 * 1000;
const RADAR_DEBOUNCE_MS = 900;
const INDIA_CENTER: [number, number] = [22.5937, 78.9629];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function classifyPinCategory(pin: RadarTrainPin): Exclude<CategoryFilter, 'ALL'> {
  const num = (pin.trainNumber || '').trim();
  const type = `${pin.trainType || ''} ${pin.trainName || ''}`.toUpperCase();
  if (type.includes('VANDE') || type.includes('TEJAS') || type.includes('GATIMAAN')) {
    return 'VANDE';
  }
  if (
    type.includes('RAJDHANI') ||
    type.includes('SHATABDI') ||
    type.includes('DURONTO') ||
    type.includes('HUMSAFAR') ||
    type.includes('GARIB')
  ) {
    return 'ELITE';
  }
  if (
    type.includes('MEMU') ||
    type.includes('DEMU') ||
    type.includes('MMTS') ||
    type.includes('PASS') ||
    type.includes('LOCAL') ||
    type.includes('EMU') ||
    /^[45679]\d{4}$/.test(num)
  ) {
    return 'PASSENGER';
  }
  if (num.startsWith('0') || type.includes('SPECIAL') || type.includes('SPL')) {
    return 'SPECIAL';
  }
  if (type.includes('SF') || type.includes('SUPERFAST') || type.includes('AC EXP') || num.startsWith('12') || num.startsWith('22') || num.startsWith('20')) {
    return 'SUPERFAST';
  }
  return 'EXPRESS';
}

function getArrowColor(pin: RadarTrainPin): string {
  const cat = classifyPinCategory(pin);
  const found = RADAR_LEGEND.find((item) => item.key === cat);
  return found ? found.color : '#f97316';
}

function matchesCategoryFilter(pin: RadarTrainPin, filter: CategoryFilter): boolean {
  if (filter === 'ALL') return true;
  return classifyPinCategory(pin) === filter;
}

function matchesDelayFilter(pin: RadarTrainPin, filter: DelayFilter): boolean {
  if (filter === 'ALL') return true;
  const delay = pin.delayMinutes ?? 0;
  if (filter === 'ON_TIME') return delay <= 10;
  return delay > 10;
}

const MapTracker: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTrainParam = searchParams.get('train') || '';

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const radarLayerRef = useRef<L.LayerGroup | null>(null);
  const lockedLayerRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);

  const clientRadarCacheRef = useRef<
    Map<string, { data: RadarResponse; fetchedAt: number }>
  >(new Map());
  const lastFetchedCenterRef = useRef<{ lat: number; lng: number; zoom: number } | null>(
    null
  );
  const activeAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);

  // Regional radar state
  const [radarData, setRadarData] = useState<RadarResponse | null>(null);
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [selectedRadarPin, setSelectedRadarPin] = useState<RadarTrainPin | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(5);

  // Filters & floating controls
  const [showFilters, setShowFilters] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [delayFilter, setDelayFilter] = useState<DelayFilter>('ALL');
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  // Search state (0 API calls — local compressed catalog)
  const [searchQuery, setSearchQuery] = useState(initialTrainParam);
  const [searchResults, setSearchResults] = useState<TrainSearchItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  // Single-train locked tracking mode
  const [lockedTrainNumber, setLockedTrainNumber] = useState<string>(initialTrainParam);
  const [lockedTrainMeta, setLockedTrainMeta] = useState<TrainSearchItem | null>(null);
  const [routeStations, setRouteStations] = useState<RouteStation[]>([]);
  const [liveStatus, setLiveStatus] = useState<LiveTrainStatus | null>(null);
  const [liveModeLoading, setLiveModeLoading] = useState(false);
  const [liveStreamConnected, setLiveStreamConnected] = useState(false);

  const filteredRadarTrains = useMemo(() => {
    const raw = radarData?.trains || [];
    return raw.filter(
      (pin) =>
        matchesCategoryFilter(pin, categoryFilter) &&
        matchesDelayFilter(pin, delayFilter)
    );
  }, [radarData, categoryFilter, delayFilter]);

  const executeRadarScan = useCallback(
    async (options?: { force?: boolean; explicitHub?: string }) => {
      const map = mapRef.current;
      if (!map || lockedTrainNumber) return;

      const bounds = map.getBounds();
      const center = map.getCenter();
      const zoom = map.getZoom();
      setCurrentZoom(zoom);

      const minLat = Number(bounds.getSouth().toFixed(3));
      const maxLat = Number(bounds.getNorth().toFixed(3));
      const minLng = Number(bounds.getWest().toFixed(3));
      const maxLng = Number(bounds.getEast().toFixed(3));

      // Skip micro-pans unless forced or explicit hub selected
      if (!options?.force && !options?.explicitHub && lastFetchedCenterRef.current) {
        const prev = lastFetchedCenterRef.current;
        const threshold = zoom >= 8 ? 0.12 : 0.45;
        const dLat = Math.abs(center.lat - prev.lat);
        const dLng = Math.abs(center.lng - prev.lng);
        const dZoom = Math.abs(zoom - prev.zoom);
        if (dLat < threshold && dLng < threshold && dZoom < 2) {
          return;
        }
      }

      const gridKey = options?.explicitHub
        ? `hub:${options.explicitHub}`
        : `g:${Math.round(center.lat * 2) / 2},${Math.round(center.lng * 2) / 2}:z${
            zoom >= 8 ? 'in' : 'out'
          }`;

      if (!options?.force) {
        const cached = clientRadarCacheRef.current.get(gridKey);
        if (cached && Date.now() - cached.fetchedAt < CLIENT_CACHE_TTL_MS) {
          setRadarData(cached.data);
          setRadarError(null);
          lastFetchedCenterRef.current = { lat: center.lat, lng: center.lng, zoom };
          return;
        }
      }

      if (activeAbortRef.current) {
        activeAbortRef.current.abort();
      }
      const controller = new AbortController();
      activeAbortRef.current = controller;

      setRadarLoading(true);
      setRadarError(null);

      try {
        const payload = await getViewportRadar(
          {
            minLat,
            maxLat,
            minLng,
            maxLng,
            hub: options?.explicitHub,
          },
          controller.signal
        );

        const data: RadarResponse = payload?.data ?? payload ?? {};
        clientRadarCacheRef.current.set(gridKey, {
          data,
          fetchedAt: Date.now(),
        });
        lastFetchedCenterRef.current = { lat: center.lat, lng: center.lng, zoom };
        setRadarData(data);
        setRadarError(null);
      } catch (err: any) {
        if (
          err?.name === 'CanceledError' ||
          err?.name === 'AbortError' ||
          err?.code === 'ERR_CANCELED' ||
          String(err?.message || '').toLowerCase().includes('canceled')
        ) {
          return;
        }
        setRadarError(
          err?.response?.data?.message ||
            'Unable to scan live radar for this sector right now.'
        );
      } finally {
        setRadarLoading(false);
      }
    },
    [lockedTrainNumber]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: INDIA_CENTER,
      zoom: 5,
      minZoom: 4,
      maxZoom: 16,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'topright' }).addTo(map);

    const radarLayer = L.layerGroup().addTo(map);
    const lockedLayer = L.layerGroup().addTo(map);
    const userLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    radarLayerRef.current = radarLayer;
    lockedLayerRef.current = lockedLayer;
    userLocationLayerRef.current = userLayer;

    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (activeAbortRef.current) {
        activeAbortRef.current.abort();
      }
      map.remove();
      mapRef.current = null;
      radarLayerRef.current = null;
      lockedLayerRef.current = null;
      userLocationLayerRef.current = null;
    };
  }, []);

  // Bind debounced moveend listener & run initial radar scan
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleMoveEnd = () => {
      if (lockedTrainNumber) return;
      setCurrentZoom(map.getZoom());
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        executeRadarScan();
      }, RADAR_DEBOUNCE_MS);
    };

    map.on('moveend', handleMoveEnd);

    if (!lockedTrainNumber) {
      executeRadarScan();
    }

    return () => {
      map.off('moveend', handleMoveEnd);
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [lockedTrainNumber, executeRadarScan]);

  // Render Regional Radar hubs & directional arrows
  useEffect(() => {
    const layer = radarLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (lockedTrainNumber || !radarData) return;

    const hubs = radarData.visibleHubs || [];
    hubs.forEach((hub) => {
      const isFocal = hub.stationCode === radarData.hubCode;
      const hubMarker = L.circleMarker([hub.latitude, hub.longitude], {
        radius: isFocal ? 7 : 4.5,
        color: isFocal ? '#38bdf8' : '#64748b',
        weight: isFocal ? 2 : 1.2,
        fillColor: isFocal ? '#0ea5e9' : '#1e293b',
        fillOpacity: isFocal ? 0.85 : 0.7,
      });

      const safeName = escapeHtml(hub.stationName || hub.stationCode);
      const safeCode = escapeHtml(hub.stationCode);
      hubMarker.bindTooltip(
        `<div style="font-size:11px;font-weight:600">${safeName} (${safeCode})${
          isFocal ? ' • Focal Radar Hub' : ''
        }</div>`,
        { direction: 'top', opacity: 0.92 }
      );

      hubMarker.on('click', () => {
        mapRef.current?.flyTo([hub.latitude, hub.longitude], Math.max(currentZoom, 8), {
          duration: 0.7,
        });
        executeRadarScan({ force: true, explicitHub: hub.stationCode });
      });

      hubMarker.addTo(layer);
    });

    filteredRadarTrains.forEach((pin) => {
      const color = getArrowColor(pin);
      const isSelected = selectedRadarPin?.trainNumber === pin.trainNumber;
      const deg = Number.isFinite(pin.bearingDegrees) ? pin.bearingDegrees : 0;

      const icon = L.divIcon({
        className: 'radar-train-arrow-icon',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `
          <div style="
            width: 28px;
            height: 28px;
            display: flex;
            align-items: center;
            justify-content: center;
            transform: rotate(${deg}deg);
            filter: drop-shadow(0 0 ${isSelected ? '8px' : '4px'} ${color});
            transition: transform 0.25s ease;
          ">
            <svg width="${isSelected ? '24' : '19'}" height="${
          isSelected ? '24' : '19'
        }" viewBox="0 0 24 24" fill="${color}" stroke="#020617" stroke-width="1.5">
              <polygon points="12,2 20,20 12,16 4,20" />
            </svg>
          </div>
        `,
      });

      const marker = L.marker([pin.latitude, pin.longitude], { icon });
      const safeTrainNo = escapeHtml(pin.trainNumber);
      const safeTrainName = escapeHtml(pin.trainName || 'Express');
      const delayLabel =
        (pin.delayMinutes ?? 0) > 0 ? `+${pin.delayMinutes}m` : 'On Time';

      marker.bindTooltip(
        `<div style="font-size:11px;line-height:1.3">
          <strong>${safeTrainNo}</strong> ${safeTrainName}<br/>
          <span style="color:#94a3b8">${escapeHtml(
            pin.nearStationName || pin.nearStationCode || ''
          )} • ${delayLabel}</span>
        </div>`,
        { direction: 'top', offset: [0, -8] }
      );

      marker.on('click', () => {
        setSelectedRadarPin(pin);
      });

      marker.addTo(layer);
    });
  }, [
    radarData,
    filteredRadarTrains,
    lockedTrainNumber,
    selectedRadarPin,
    currentZoom,
    executeRadarScan,
  ]);

  // Single-Train Lock Mode: load route + SSE live stream + 10s REST fallback
  useEffect(() => {
    const lockedLayer = lockedLayerRef.current;
    if (!lockedTrainNumber) {
      lockedLayer?.clearLayers();
      setRouteStations([]);
      setLiveStatus(null);
      setLiveStreamConnected(false);
      return;
    }

    let isCancelled = false;
    let eventSource: EventSource | null = null;
    let pollInterval: number | null = null;

    const loadSingleTrain = async () => {
      setLiveModeLoading(true);
      try {
        const [routeResp, liveResp] = await Promise.allSettled([
          api.get(`/api/v1/trains/${encodeURIComponent(lockedTrainNumber)}/route`),
          api.get(`/api/v1/trains/${encodeURIComponent(lockedTrainNumber)}/live`),
        ]);

        if (isCancelled) return;

        if (routeResp.status === 'fulfilled') {
          const stations: RouteStation[] = routeResp.value.data?.stations || [];
          setRouteStations(stations);

          const coords: [number, number][] = stations
            .filter(
              (s) =>
                typeof s.latitude === 'number' &&
                typeof s.longitude === 'number' &&
                s.latitude !== 0 &&
                s.longitude !== 0
            )
            .map((s) => [s.latitude as number, s.longitude as number]);

          if (coords.length > 1 && mapRef.current) {
            mapRef.current.fitBounds(L.latLngBounds(coords), {
              padding: [55, 55],
              maxZoom: 10,
            });
          }
        }

        if (liveResp.status === 'fulfilled') {
          setLiveStatus(liveResp.value.data);
        }
      } finally {
        if (!isCancelled) {
          setLiveModeLoading(false);
        }
      }
    };

    loadSingleTrain();

    const baseUrl = api.defaults.baseURL || '';
    try {
      const sseUrl = `${baseUrl.replace(/\/$/, '')}/api/v1/live-updates/${encodeURIComponent(
        lockedTrainNumber
      )}`;
      eventSource = new EventSource(sseUrl);
      eventSource.onopen = () => {
        if (!isCancelled) setLiveStreamConnected(true);
      };
      eventSource.onmessage = (evt) => {
        if (isCancelled) return;
        try {
          const parsed = JSON.parse(evt.data);
          setLiveStatus(parsed);
        } catch {
          // ignore keepalive frames
        }
      };
      eventSource.onerror = () => {
        if (!isCancelled) setLiveStreamConnected(false);
      };
    } catch {
      setLiveStreamConnected(false);
    }

    pollInterval = window.setInterval(async () => {
      try {
        const resp = await api.get(
          `/api/v1/trains/${encodeURIComponent(lockedTrainNumber)}/live`
        );
        if (!isCancelled && resp.data) {
          setLiveStatus(resp.data);
        }
      } catch {
        // silent fallback retry
      }
    }, 10000);

    return () => {
      isCancelled = true;
      eventSource?.close();
      if (pollInterval) window.clearInterval(pollInterval);
    };
  }, [lockedTrainNumber]);

  // Draw Single-Train route polyline, station pins & live train marker
  useEffect(() => {
    const layer = lockedLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!lockedTrainNumber) return;

    const validStations = routeStations.filter(
      (s) =>
        typeof s.latitude === 'number' &&
        typeof s.longitude === 'number' &&
        s.latitude !== 0 &&
        s.longitude !== 0
    );

    if (validStations.length > 1) {
      const latLngs = validStations.map(
        (s) => [s.latitude as number, s.longitude as number] as [number, number]
      );
      L.polyline(latLngs, {
        color: '#38bdf8',
        weight: 4,
        opacity: 0.85,
      }).addTo(layer);
    }

    validStations.forEach((st) => {
      const isCurrent = st.stationCode === liveStatus?.currentStationCode;
      const isHalt = st.isHalt !== false;
      const marker = L.circleMarker([st.latitude as number, st.longitude as number], {
        radius: isCurrent ? 7 : isHalt ? 4.5 : 2.5,
        color: isCurrent ? '#fbbf24' : isHalt ? '#e2e8f0' : '#475569',
        weight: isCurrent ? 2.5 : 1.2,
        fillColor: isCurrent ? '#f59e0b' : isHalt ? '#0f172a' : '#334155',
        fillOpacity: 0.95,
      });

      const label = escapeHtml(
        st.stationName || getStationDisplayName(st.stationCode)
      );
      marker.bindTooltip(
        `<div style="font-size:11px"><strong>${label}</strong> (${escapeHtml(
          st.stationCode
        )})${st.departureTime ? `<br/>Dep: ${escapeHtml(st.departureTime)}` : ''}</div>`
      );
      marker.addTo(layer);
    });

    if (
      liveStatus &&
      typeof liveStatus.latitude === 'number' &&
      typeof liveStatus.longitude === 'number' &&
      liveStatus.latitude !== 0 &&
      liveStatus.longitude !== 0
    ) {
      const trainIcon = L.divIcon({
        className: 'locked-live-train-icon',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        html: `
          <div style="
            width:36px;height:36px;border-radius:9999px;
            background:linear-gradient(135deg,#0ea5e9,#2563eb);
            border:2.5px solid #fef08a;
            display:flex;align-items:center;justify-content:center;
            box-shadow:0 0 16px rgba(56,189,248,0.85);
            color:#ffffff;font-size:16px;
          ">🚆</div>
        `,
      });
      L.marker([liveStatus.latitude, liveStatus.longitude], { icon: trainIcon })
        .bindTooltip(
          `<strong>${escapeHtml(liveStatus.trainNumber)}</strong> • ${
            liveStatus.speed ?? 0
          } km/h`
        )
        .addTo(layer);
    }
  }, [lockedTrainNumber, routeStations, liveStatus]);

  const handleSearchInput = (value: string) => {
    setSearchQuery(value);
    const trimmed = value.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchOpen(false);
      return;
    }
    const matches = searchTrainsFast(trimmed, 18);
    setSearchResults(matches);
    setSearchOpen(true);
  };

  const lockOnTrain = (train: TrainSearchItem) => {
    setSearchOpen(false);
    setSearchQuery(`${train.trainNumber} - ${train.trainName}`);
    setSelectedRadarPin(null);
    setLockedTrainMeta(train);
    setLockedTrainNumber(train.trainNumber);
    setSearchParams({ train: train.trainNumber });
  };

  const unlockToRegionalRadar = () => {
    setLockedTrainNumber('');
    setLockedTrainMeta(null);
    setSearchQuery('');
    setSearchParams({});
    if (mapRef.current) {
      executeRadarScan({ force: true });
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is not supported by this browser.');
      return;
    }
    setLocatingGps(true);
    setGpsStatus(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        const { latitude, longitude } = pos.coords;
        if (userLocationLayerRef.current) {
          userLocationLayerRef.current.clearLayers();
          L.circleMarker([latitude, longitude], {
            radius: 8,
            color: '#38bdf8',
            weight: 3,
            fillColor: '#0ea5e9',
            fillOpacity: 0.9,
          })
            .bindTooltip('Your Location')
            .addTo(userLocationLayerRef.current);
          L.circle([latitude, longitude], {
            radius: 18000,
            color: '#38bdf8',
            weight: 1,
            fillColor: '#0ea5e9',
            fillOpacity: 0.08,
          }).addTo(userLocationLayerRef.current);
        }
        mapRef.current?.flyTo([latitude, longitude], 9, { duration: 0.9 });
        window.setTimeout(() => {
          executeRadarScan({ force: true });
        }, 950);
      },
      () => {
        setLocatingGps(false);
        setGpsStatus('Location permission denied or unavailable.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="fixed inset-x-0 top-16 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] md:bottom-[5.25rem] z-10 overflow-hidden bg-slate-950">
      {/* Interactive Dark Radar Map Canvas (OSM tiles styled in dark mode) */}
      <div ref={mapContainerRef} className="radar-dark-map w-full h-full z-0" />

      {/* Top HUD Stack: Regional Radar Status + Train Color Legend */}
      <div className="absolute top-3 left-3 right-14 z-[450] flex flex-col items-start gap-1.5 pointer-events-none">
        {!lockedTrainNumber ? (
          <>
            <div className="pointer-events-auto flex items-center gap-2.5 bg-slate-900/90 backdrop-blur-md border border-slate-700/80 text-slate-100 px-3.5 py-2 rounded-xl shadow-lg">
              <span className="relative flex h-2.5 w-2.5">
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    radarLoading ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                />
                <span
                  className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                    radarLoading ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
              </span>
              <div className="text-xs leading-tight">
                <div className="font-semibold flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    {radarData?.hubCode
                      ? `Radar Sector: ${radarData.hubCode} • ${radarData.hubName}`
                      : 'Regional Live Radar'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                  <span>{filteredRadarTrains.length} trains plotted</span>
                  <span>•</span>
                  <span>Zoom {currentZoom}x</span>
                  {radarData?.cacheHit && (
                    <>
                      <span>•</span>
                      <span className="text-emerald-400 font-medium">Cached (0 API cost)</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => executeRadarScan({ force: true })}
                disabled={radarLoading}
                title="Rescan current map sector"
                className="ml-1 p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${radarLoading ? 'animate-spin' : ''}`}
                />
              </button>
            </div>

            {/* Interactive Top Arrow Color Legend */}
            <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto max-w-full bg-slate-950/85 backdrop-blur-md border border-slate-800/90 px-2.5 py-1.5 rounded-xl shadow-md no-scrollbar">
              <button
                type="button"
                onClick={() => setCategoryFilter('ALL')}
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap transition cursor-pointer ${
                  categoryFilter === 'ALL'
                    ? 'bg-slate-100 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                All
              </button>
              {RADAR_LEGEND.map((item) => {
                const isSelected = categoryFilter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setCategoryFilter((prev) => (prev === item.key ? 'ALL' : item.key))
                    }
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap border transition cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800 border-white/60 text-white shadow'
                        : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill={item.color}>
                      <polygon points="12,2 20,20 12,16 4,20" />
                    </svg>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="pointer-events-auto flex items-center gap-2 bg-slate-900/95 backdrop-blur-md border border-sky-500/40 text-white px-3.5 py-2 rounded-xl shadow-lg">
            <button
              type="button"
              onClick={unlockToRegionalRadar}
              className="flex items-center gap-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 px-2.5 py-1.5 rounded-lg transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All Trains Radar
            </button>
            <div className="text-xs leading-tight pl-1">
              <div className="font-bold text-white flex items-center gap-1.5">
                <Train className="w-3.5 h-3.5 text-amber-400" />
                {lockedTrainNumber}{' '}
                {liveStatus?.trainName || lockedTrainMeta?.trainName || ''}
              </div>
              <div className="text-[11px] text-slate-300 flex items-center gap-2">
                <span>{liveStreamConnected ? 'SSE Live Connected' : '10s Auto Sync'}</span>
                {liveStatus?.speed !== undefined && (
                  <span className="text-sky-400 font-semibold">
                    • {liveStatus.speed} km/h
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {(radarError || gpsStatus) && (
          <div className="pointer-events-auto flex items-center gap-2 bg-rose-950/90 border border-rose-500/40 text-rose-200 text-xs px-3 py-1.5 rounded-xl shadow">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>{radarError || gpsStatus}</span>
            <button
              type="button"
              onClick={() => {
                setRadarError(null);
                setGpsStatus(null);
              }}
              className="text-rose-300 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Selected Radar Train Popover Card */}
      {!lockedTrainNumber && selectedRadarPin && (
        <div className="absolute bottom-24 left-3 right-3 md:left-auto md:right-4 md:w-96 z-[460] bg-slate-900/95 backdrop-blur-xl border border-slate-700 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  {selectedRadarPin.trainNumber}
                </span>
                {selectedRadarPin.trainType && (
                  <span className="text-[11px] text-slate-400 uppercase tracking-wide">
                    {selectedRadarPin.trainType}
                  </span>
                )}
              </div>
              <h3 className="text-sm font-bold text-white mt-1">
                {selectedRadarPin.trainName}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedRadarPin(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
            <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700/60">
              <div className="text-slate-400 flex items-center gap-1 text-[11px]">
                <MapPin className="w-3 h-3 text-sky-400" />
                Near Station
              </div>
              <div className="font-semibold text-slate-100 mt-0.5 truncate">
                {selectedRadarPin.nearStationName || selectedRadarPin.nearStationCode}
              </div>
            </div>
            <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700/60">
              <div className="text-slate-400 flex items-center gap-1 text-[11px]">
                <Clock className="w-3 h-3 text-amber-400" />
                Schedule / Delay
              </div>
              <div
                className={`font-semibold mt-0.5 ${
                  (selectedRadarPin.delayMinutes ?? 0) > 10
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {selectedRadarPin.scheduledTime || 'Live'}{' '}
                {(selectedRadarPin.delayMinutes ?? 0) > 0
                  ? `(+${selectedRadarPin.delayMinutes}m)`
                  : '(On Time)'}
              </div>
            </div>
          </div>

          {(selectedRadarPin.sourceStation || selectedRadarPin.destinationStation) && (
            <div className="mt-2.5 text-[11px] text-slate-300 flex items-center justify-between px-1">
              <span>
                Route:{' '}
                <strong className="text-white">
                  {selectedRadarPin.sourceStation || '—'} →{' '}
                  {selectedRadarPin.destinationStation || '—'}
                </strong>
              </span>
              <span className="flex items-center gap-1 text-slate-400">
                <Compass className="w-3 h-3" />
                {Math.round(selectedRadarPin.bearingDegrees)}°
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              lockOnTrain({
                trainNumber: selectedRadarPin.trainNumber,
                trainName: selectedRadarPin.trainName,
                sourceStation: selectedRadarPin.sourceStation,
                destinationStation: selectedRadarPin.destinationStation,
                trainType: selectedRadarPin.trainType,
              })
            }
            className="mt-3 w-full flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs py-2.5 rounded-xl transition shadow-lg"
          >
            <Zap className="w-4 h-4" />
            Lock & Track Full Live Route
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Locked Single-Train Telemetry Card */}
      {lockedTrainNumber && (
        <div className="absolute bottom-24 left-3 right-3 md:left-4 md:right-auto md:w-96 z-[460] bg-slate-900/95 backdrop-blur-xl border border-slate-700 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-sky-400 font-semibold">
                Live Train Telemetry
              </div>
              <div className="text-sm font-bold text-white mt-0.5">
                {lockedTrainNumber} •{' '}
                {liveStatus?.trainName || lockedTrainMeta?.trainName || 'Loading...'}
              </div>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-700">
              <Gauge className="w-4 h-4 text-sky-400" />
              <span className="text-sm font-extrabold text-white">
                {liveStatus?.speed ?? 0}
              </span>
              <span className="text-[10px] text-slate-400">km/h</span>
            </div>
          </div>

          <div className="mt-2.5 text-xs text-slate-300 bg-slate-800/70 rounded-xl p-2.5 border border-slate-700/60">
            {liveModeLoading
              ? 'Loading route geometry and live position...'
              : liveStatus?.lastLocationInfo ||
                liveStatus?.runStatus ||
                'Synced with live tracking feed.'}
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Delay:{' '}
              <strong
                className={
                  (liveStatus?.delayMinutes ?? 0) > 10
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }
              >
                {(liveStatus?.delayMinutes ?? 0) > 0
                  ? `+${liveStatus?.delayMinutes} min`
                  : 'On Time'}
              </strong>
            </span>
            <span>{routeStations.length} route stops loaded</span>
          </div>
        </div>
      )}

      {/* Category & Delay Filter Popover */}
      {showFilters && !lockedTrainNumber && (
        <div className="absolute bottom-20 right-3 md:right-auto md:left-1/2 md:-translate-x-1/2 z-[480] w-80 bg-slate-900/95 backdrop-blur-xl border border-slate-700 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Radar Arrow Filters
            </span>
            <button
              type="button"
              onClick={() => setShowFilters(false)}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="text-slate-400 mb-1.5 text-[11px]">Train Category</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['ALL', 'All'],
                    ['VANDE', 'Vande Bharat'],
                    ['ELITE', 'Raj / Shatabdi'],
                    ['SUPERFAST', 'Superfast'],
                    ['EXPRESS', 'Express'],
                    ['PASSENGER', 'Local / MEMU'],
                    ['SPECIAL', 'Special (0x)'],
                  ] as [CategoryFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategoryFilter(key)}
                    className={`px-2 py-1.5 rounded-lg font-medium border transition ${
                      categoryFilter === key
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-slate-400 mb-1.5 text-[11px]">Punctuality</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['ALL', 'All'],
                    ['ON_TIME', 'On Time'],
                    ['DELAYED', 'Delayed'],
                  ] as [DelayFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDelayFilter(key)}
                    className={`px-2 py-1.5 rounded-lg font-medium border transition ${
                      delayFilter === key
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom Search + Locate Me + Filter Pill (RailJournal Style) */}
      <div className="absolute bottom-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[540px] z-[470]">
        {searchOpen && searchResults.length > 0 && (
          <div className="mb-2 max-h-60 overflow-y-auto rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-slate-700 shadow-2xl divide-y divide-slate-800">
            {searchResults.map((tr) => (
              <button
                key={tr.trainNumber}
                type="button"
                onClick={() => lockOnTrain(tr)}
                className="w-full text-left px-4 py-2.5 hover:bg-slate-800/90 transition flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    <span className="text-amber-400 mr-1.5">{tr.trainNumber}</span>
                    {tr.trainName}
                  </div>
                  {(tr.sourceStation || tr.destinationStation) && (
                    <div className="text-[11px] text-slate-400 truncate">
                      {tr.sourceStation} → {tr.destinationStation}
                    </div>
                  )}
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700 shrink-0">
                  Track
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5 bg-white/95 backdrop-blur-md p-1.5 rounded-full shadow-2xl border border-slate-200">
          <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
            <Train className="w-4 h-4 text-slate-800" />
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearchInput(e.target.value)}
            onFocus={() => {
              if (searchResults.length > 0) setSearchOpen(true);
            }}
            placeholder="Search train number or name..."
            className="flex-1 min-w-0 bg-transparent text-slate-900 placeholder-slate-400 text-sm px-2 outline-none"
          />

          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
                setSearchOpen(false);
                if (lockedTrainNumber) unlockToRegionalRadar();
              }}
              className="p-1.5 rounded-full text-slate-400 hover:text-slate-700"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locatingGps}
            title="Locate Me & scan nearby trains"
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition shrink-0"
          >
            <Crosshair
              className={`w-4 h-4 ${locatingGps ? 'animate-spin text-sky-600' : ''}`}
            />
          </button>

          {!lockedTrainNumber && (
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              title="Filter radar trains"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition shrink-0 ${
                showFilters || categoryFilter !== 'ALL' || delayFilter !== 'ALL'
                  ? 'bg-sky-100 text-sky-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (searchResults.length > 0) {
                lockOnTrain(searchResults[0]);
              } else if (searchQuery.trim().length >= 4) {
                lockOnTrain({
                  trainNumber: searchQuery.trim(),
                  trainName: 'Live Train',
                });
              } else {
                executeRadarScan({ force: true });
              }
            }}
            title="Search train or scan region"
            className="w-10 h-9 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center transition shadow shrink-0"
          >
            <Search className="w-4 h-4 font-bold" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default MapTracker;
