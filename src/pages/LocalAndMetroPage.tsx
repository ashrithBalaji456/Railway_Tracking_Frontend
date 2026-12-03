import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Train,
  TramFront,
  Search,
  MapPin,
  Clock,
  IndianRupee,
  ArrowRight,
  ArrowUpDown,
  GitMerge,
  Ticket,
  Sparkles,
  RefreshCw,
  AlertCircle,
  Radio,
  Crosshair,
  Compass,
  Navigation,
  X,
} from 'lucide-react';
import {
  getLocalTrainCities,
  getLocalTrainsByCity,
  getLocalTrainsByStation,
  searchPanIndiaLocalCatalog,
} from '../services/api';
import { searchStationsFast, TOTAL_STATIONS_COUNT } from '../utils/stationSearchHelper';
import { METRO_SYSTEMS, type MetroCitySystem } from '../data/metroSystemsData';
import {
  findMetroRoutes,
  findNearestMetroStations,
  type MetroRouteOption,
  type NearestMetroStationHit,
} from '../utils/metroRouter';
import MetroNetworkMap from '../components/MetroNetworkMap';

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

const LocalAndMetroPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'suburban' | 'metro'>('suburban');
  const [localScope, setLocalScope] = useState<'station' | 'city'>('station');

  // Mode A: Any Station in India
  const [stationSearchInput, setStationSearchInput] = useState<string>('');
  const [stationDropdownList, setStationDropdownList] = useState<any[]>([]);
  const [showStationDropdown, setShowStationDropdown] = useState<boolean>(false);
  const [selectedStation, setSelectedStation] = useState<{ stationCode: string; stationName: string }>({
    stationCode: 'SC',
    stationName: 'Secunderabad Jn',
  });
  const [panIndiaFilterQuery, setPanIndiaFilterQuery] = useState<string>('');
  const stationPickerRef = useRef<HTMLDivElement>(null);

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

  // Global Pan-India Catalog Search
  const [catalogSearchQuery, setCatalogSearchQuery] = useState<string>('');

  // Metro Guide + Route Planner + GPS State
  const [selectedMetroId, setSelectedMetroId] = useState<string>('hyderabad');
  const [metroSearch, setMetroSearch] = useState<string>('');
  const [selectedLineId, setSelectedLineId] = useState<string>('ALL');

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

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (stationPickerRef.current && !stationPickerRef.current.contains(e.target as Node)) {
        setShowStationDropdown(false);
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

  // Load Local / MEMU / DEMU / Passenger trains
  useEffect(() => {
    if (activeTab !== 'suburban') return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setLocalLoading(true);
      setLocalError(null);
      try {
        let res: any;
        if (localScope === 'station') {
          if (catalogSearchQuery.trim().length >= 2) {
            res = await searchPanIndiaLocalCatalog(catalogSearchQuery.trim(), 120);
          } else {
            res = await getLocalTrainsByStation(
              selectedStation.stationCode,
              panIndiaFilterQuery,
              250
            );
          }
        } else {
          res = await getLocalTrainsByCity(selectedLocalCity, cityFilterQuery, 200);
        }

        if (cancelled) return;
        const data = res?.data;
        setLocalTrains(Array.isArray(data?.trains) ? data.trains : []);
        setLocalTotalCount(Number(data?.totalCount || 0));
        setLocalCacheHit(Boolean(data?.cacheHit));
      } catch (err: any) {
        if (cancelled) return;
        setLocalError(err?.message || 'Unable to load local trains right now.');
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
    panIndiaFilterQuery,
    catalogSearchQuery,
    selectedLocalCity,
    cityFilterQuery,
  ]);

  // Identify index of the NEXT upcoming train based on current IST time
  const nowMinutes = getNowIstMinutes();
  const nextUpcomingTrainNumber = useMemo(() => {
    let firstUpcoming: string | null = null;
    for (const tr of localTrains) {
      const m = parseHhMmToMinutes(tr.scheduledTime);
      if (m !== null && m >= nowMinutes) {
        firstUpcoming = tr.trainNumber;
        break;
      }
    }
    return firstUpcoming;
  }, [localTrains, nowMinutes]);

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
    if (!metroFromStation || metroFromStation.toLowerCase() === stationName.toLowerCase()) {
      setMetroFromStation(stationName);
      setMetroFromDropOpen(false);
    } else {
      setMetroToStation(stationName);
      setMetroToDropOpen(false);
    }
  };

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
    <div className="min-h-[calc(100vh-8.5rem)] w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-6">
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Pick Any Station in India */}
                <div ref={stationPickerRef} className="relative">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Pick Any Station (Auto-Scrolls to Next Upcoming Time)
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
                      placeholder={`Current: ${selectedStation.stationName} (${selectedStation.stationCode}) — type to change...`}
                      className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-slate-400 outline-none"
                    />
                    {stationSearchInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setStationSearchInput('');
                          setShowStationDropdown(false);
                        }}
                        className="text-slate-400 hover:text-white ml-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {showStationDropdown && stationDropdownList.length > 0 && (
                    <div className="absolute left-0 right-0 mt-1.5 bg-[#151c2c] border border-slate-700 rounded-xl shadow-2xl max-h-60 overflow-y-auto z-40 divide-y divide-white/5">
                      <div className="px-3.5 py-1.5 text-[10px] font-bold text-slate-400 bg-slate-950/90 sticky top-0 flex justify-between uppercase">
                        <span>Matching Stations</span>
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
                            setStationSearchInput('');
                            setCatalogSearchQuery('');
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

                {/* Direct Pan-India Local Catalog Search */}
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Or Search All-India Local / MEMU Catalog (0 API Calls)
                  </label>
                  <div className="relative flex items-center bg-slate-950 border border-slate-800 focus-within:border-emerald-500 rounded-xl px-3.5 py-2.5">
                    <Search className="w-4 h-4 text-emerald-400 shrink-0 mr-2.5" />
                    <input
                      type="text"
                      value={catalogSearchQuery}
                      onChange={(e) => setCatalogSearchQuery(e.target.value)}
                      placeholder="e.g. Lingampalli, Balharshah, Kazipet, MEMU..."
                      className="w-full bg-transparent text-xs sm:text-sm text-white placeholder-slate-500 outline-none"
                    />
                    {catalogSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setCatalogSearchQuery('')}
                        className="text-slate-400 hover:text-white ml-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Commuter Hub Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {PAN_INDIA_STATION_PICKS.map((p) => {
                  const isSelected =
                    !catalogSearchQuery.trim() && selectedStation.stationCode === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => {
                        setSelectedStation({ stationCode: p.code, stationName: p.name });
                        setCatalogSearchQuery('');
                        setPanIndiaFilterQuery('');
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

              {!catalogSearchQuery.trim() && (
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1 border-t border-slate-800/80">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={panIndiaFilterQuery}
                      onChange={(e) => setPanIndiaFilterQuery(e.target.value)}
                      placeholder={`Filter local trains at ${selectedStation.stationName} (${selectedStation.stationCode})...`}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                    />
                  </div>
                  {nextUpcomingTrainNumber && (
                    <button
                      type="button"
                      onClick={() =>
                        nextUpcomingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      }
                      className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 shrink-0 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Jump to Next Now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/stations?code=${selectedStation.stationCode}`)}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300 shrink-0 cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Full {selectedStation.stationCode} Board
                  </button>
                </div>
              )}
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
                      setCatalogSearchQuery('');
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
              Showing <strong className="text-slate-100">{localTrains.length}</strong> of{' '}
              <strong className="text-slate-100">{localTotalCount.toLocaleString()}</strong>{' '}
              {catalogSearchQuery.trim()
                ? `catalog matches for "${catalogSearchQuery.trim()}"`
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
          {localTrains.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {localTrains.map((tr) => {
                const mins = parseHhMmToMinutes(tr.scheduledTime);
                const isNextNow = tr.trainNumber === nextUpcomingTrainNumber;
                const isPast = mins !== null && mins < nowMinutes;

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
                            <Clock className="w-3 h-3" /> {tr.scheduledTime}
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
                          {tr.sourceStation || '—'} → {tr.destinationStation || '—'}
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
                No dedicated MEMU / DEMU / Local trains found for this filter.
              </p>
              {localScope === 'station' && (
                <button
                  type="button"
                  onClick={() => navigate(`/stations?code=${selectedStation.stationCode}`)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  Open {selectedStation.stationName} ({selectedStation.stationCode}) Live Timetable →
                </button>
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
                      <button
                        key={`${hit.lineId}-${hit.stop.name}`}
                        type="button"
                        onClick={() => {
                          setSelectedMetroId(hit.cityId);
                          setMetroFromStation(hit.stop.name);
                        }}
                        className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                          isSource
                            ? 'bg-emerald-950/60 border-emerald-400 ring-1 ring-emerald-400/50'
                            : 'bg-slate-950 border-slate-800 hover:border-emerald-500/50'
                        }`}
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
                          <span>~{hit.walkMinutes} min walk</span>
                        </div>
                      </button>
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
            onSelectStation={handleMapStationClick}
          />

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
                              opt.badge === 'Fewest Exchanges'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : opt.badge === 'Fastest Route'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                            }`}
                          >
                            {opt.badge}
                          </span>
                          <span className="text-xs font-extrabold text-white">
                            ~{opt.totalMinutes} min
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
                    <div className="text-xs font-bold text-slate-200 flex items-center justify-between">
                      <span>
                        Turn-by-Turn Journey ({activeMetroRoute.badge} • ~{activeMetroRoute.totalMinutes} min)
                      </span>
                      <span className="text-emerald-400">Est. Fare ₹{activeMetroRoute.estimatedFareInr}</span>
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
                              {leg.stopsCount} stops • ~{leg.legMinutes} min
                            </span>
                          </div>

                          <div className="text-xs text-slate-200">
                            Board at <strong className="text-emerald-300">{leg.boardAt}</strong> on{' '}
                            <strong className="text-amber-300">{leg.boardPlatform}</strong>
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
                              Interchange at {leg.interchangeNext.stationName} (~{leg.interchangeNext.walkMinutes} min walk)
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

          <div className="space-y-4">
            {visibleMetroLines.map((line) => (
              <div
                key={line.id}
                className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3.5 h-8 rounded-full shrink-0"
                      style={{ backgroundColor: line.colorHex }}
                    />
                    <div>
                      <h4 className="text-base font-extrabold text-white">{line.name}</h4>
                      <div className="text-xs text-slate-300 font-medium">{line.corridor}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                      {line.lengthKm}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300 font-semibold">
                      Every {line.frequency}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-amber-300 font-semibold">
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
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default LocalAndMetroPage;
