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
  GitMerge,
  Ticket,
  Sparkles,
  RefreshCw,
  AlertCircle,
  Radio,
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

const CITY_TERMINALS: Record<string, string> = {
  Mumbai: 'CSMT',
  Kolkata: 'HWH',
  Chennai: 'MAS',
  Hyderabad: 'SC',
};

const PAN_INDIA_STATION_PICKS = [
  { code: 'MCI', name: 'Mancherial', label: 'Kazipet–Balharshah MEMU/Pass' },
  { code: 'KZJ', name: 'Kazipet Jn', label: 'Telangana Commuter Hub' },
  { code: 'NDLS', name: 'New Delhi', label: 'NCR Ring & EMU' },
  { code: 'PUNE', name: 'Pune Jn', label: 'Lonavala / Daund EMUs' },
  { code: 'SBC', name: 'KSR Bengaluru', label: 'Whitefield / Hosur MEMUs' },
  { code: 'BZA', name: 'Vijayawada Jn', label: 'Coastal AP MEMUs' },
  { code: 'LKO', name: 'Lucknow Jn', label: 'Kanpur / Barabanki MEMUs' },
  { code: 'PNBE', name: 'Patna Jn', label: 'Gaya / Mokama MEMUs' },
];

const LocalAndMetroPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'suburban' | 'metro'>('suburban');
  const [localScope, setLocalScope] = useState<'station' | 'city'>('station');

  // Mode A: Any Station in India (All 10,794 Stations -> MEMU / DEMU / EMU / Passenger)
  const [stationSearchInput, setStationSearchInput] = useState<string>('');
  const [stationDropdownList, setStationDropdownList] = useState<any[]>([]);
  const [showStationDropdown, setShowStationDropdown] = useState<boolean>(false);
  const [selectedStation, setSelectedStation] = useState<{ stationCode: string; stationName: string }>({
    stationCode: 'MCI',
    stationName: 'Mancherial',
  });
  const [panIndiaFilterQuery, setPanIndiaFilterQuery] = useState<string>('');
  const stationPickerRef = useRef<HTMLDivElement>(null);

  // Mode B: Dedicated 4-City Suburban Directory (Mumbai, Kolkata, Chennai, Hyderabad MMTS)
  const [cities, setCities] = useState<SuburbanCityItem[]>([
    { city: 'Hyderabad', networkName: 'Hyderabad MMTS', zones: 'SCR • SC • HYB • LPI', activeTrainsCount: 0 },
    { city: 'Mumbai', networkName: 'Mumbai Suburban Railway', zones: 'WR • CR • Harbour', activeTrainsCount: 0 },
    { city: 'Kolkata', networkName: 'Kolkata Suburban & Circular', zones: 'ER • SER', activeTrainsCount: 0 },
    { city: 'Chennai', networkName: 'Chennai Suburban & MRTS', zones: 'SR • MAS • MS', activeTrainsCount: 0 },
  ]);
  const [selectedLocalCity, setSelectedLocalCity] = useState<string>('Hyderabad');
  const [cityFilterQuery, setCityFilterQuery] = useState<string>('');

  // Shared results state for Local Trains
  const [localTrains, setLocalTrains] = useState<SuburbanTrainItem[]>([]);
  const [localTotalCount, setLocalTotalCount] = useState<number>(0);
  const [localCacheHit, setLocalCacheHit] = useState<boolean>(false);
  const [localLoading, setLocalLoading] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Global Pan-India Catalog Search mode (by train name/number directly without station)
  const [catalogSearchQuery, setCatalogSearchQuery] = useState<string>('');

  // Metro Guide State (18+ Metro Cities + RRTS, 0 API calls)
  const [selectedMetroId, setSelectedMetroId] = useState<string>('hyderabad');
  const [metroSearch, setMetroSearch] = useState<string>('');
  const [selectedLineId, setSelectedLineId] = useState<string>('ALL');

  // Close station autocomplete on outside click
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (stationPickerRef.current && !stationPickerRef.current.contains(e.target as Node)) {
        setShowStationDropdown(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  // Only populate station suggestions when user actually types
  useEffect(() => {
    const q = stationSearchInput.trim();
    if (!q) {
      setStationDropdownList([]);
      return;
    }
    setStationDropdownList(searchStationsFast(q, 35));
  }, [stationSearchInput]);

  // Load 4 supported suburban city counts once
  useEffect(() => {
    let active = true;
    getLocalTrainCities()
      .then((res) => {
        if (!active) return;
        const list = res?.data;
        if (Array.isArray(list) && list.length > 0) {
          setCities(list);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Load Local / MEMU / DEMU / Passenger trains depending on selected scope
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
              200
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

  const activeMetroCity: MetroCitySystem = useMemo(() => {
    return METRO_SYSTEMS.find((c) => c.id === selectedMetroId) || METRO_SYSTEMS[0];
  }, [selectedMetroId]);

  useEffect(() => {
    setSelectedLineId('ALL');
  }, [selectedMetroId]);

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
            Pan-India Commuter &amp; Urban Transit
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight">
            All-India Local, MEMU &amp; Metro Guide
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Find local, MEMU, DEMU, EMU &amp; Passenger trains at any of India’s 10,794 stations or explore 18+ city Metro networks.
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
            Metro Guide (18+ Cities)
          </button>
        </div>
      </header>

      {/* TAB 1: PAN-INDIA LOCAL / MEMU / DEMU / SUBURBAN TRAINS */}
      {activeTab === 'suburban' && (
        <section className="space-y-5">
          {/* Sub-mode Toggle: By Any Station vs 4 Dedicated Metro Suburban Feeds */}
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
              Any Station in India (10,794 Stations)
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
              Suburban City Feeds (Mumbai / Kolkata / Chennai / MMTS)
            </button>
          </div>

          {localScope === 'station' ? (
            <div className="space-y-4">
              {/* Universal Station Picker + Global Local Catalog Search */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Pick Any Station in India */}
                  <div ref={stationPickerRef} className="relative">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                      Pick Any Indian Railway Station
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

                  {/* Direct Pan-India Local/MEMU Name or Number Search (0 API calls) */}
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
                        placeholder="e.g. Balharshah, Kazipet, Pune, 67265, MEMU..."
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

                {/* Quick Popular Commuter Station Pills */}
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

                {/* Filter within loaded station trains + live board button */}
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
            </div>
          ) : (
            <div className="space-y-4">
              {/* Dedicated 4-City Suburban Pills */}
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

              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cityFilterQuery}
                    onChange={(e) => setCityFilterQuery(e.target.value)}
                    placeholder={`Search ${selectedLocalCity} local trains (e.g. Borivali, Lingampalli, Howrah, 90001)...`}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none"
                  />
                </div>
                {CITY_TERMINALS[selectedLocalCity] && (
                  <button
                    type="button"
                    onClick={() => navigate(`/stations?code=${CITY_TERMINALS[selectedLocalCity]}`)}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-sky-300 shrink-0 cursor-pointer"
                  >
                    <Radio className="w-4 h-4" />
                    Live {CITY_TERMINALS[selectedLocalCity]} Board
                  </button>
                )}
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
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" /> Scanning local routes...
                </>
              ) : localCacheHit ? (
                <span className="text-emerald-400 font-semibold">24h Cache Active (0 API calls)</span>
              ) : (
                <span>Synced safely via 24h cache</span>
              )}
            </span>
          </div>

          {localError && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{localError}</span>
            </div>
          )}

          {/* Local Trains Cards */}
          {localTrains.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {localTrains.map((tr) => (
                <button
                  key={`${tr.trainNumber}-${tr.city}`}
                  type="button"
                  onClick={() => navigate(`/trains/${encodeURIComponent(tr.trainNumber)}`)}
                  className="text-left flex items-center justify-between gap-3 p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-800/95 border border-slate-800 hover:border-sky-500/50 transition cursor-pointer group"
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
                        <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {tr.scheduledTime}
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
              ))}
            </div>
          ) : !localLoading ? (
            <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 text-center space-y-2.5">
              <p className="text-sm font-bold text-slate-200">
                No dedicated MEMU / DEMU / Local trains found for this filter.
              </p>
              <p className="text-xs text-slate-400">
                Some junctions serve regional passenger traffic on Express rakes with unreserved coaches. Open the full Station Board to see all stopping &amp; passing trains.
              </p>
              {localScope === 'station' && (
                <button
                  type="button"
                  onClick={() => navigate(`/stations?code=${selectedStation.stationCode}`)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  Open {selectedStation.stationName} ({selectedStation.stationCode}) Full Timetable →
                </button>
              )}
            </div>
          ) : null}
        </section>
      )}

      {/* TAB 2: 18+ CITY METRO GUIDE & RRTS (0 API COST) */}
      {activeTab === 'metro' && (
        <section className="space-y-5">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={metroSearch}
                onChange={(e) => setMetroSearch(e.target.value)}
                placeholder="Search any Metro city, line, or station across India (e.g. Ameerpet, Rajiv Chowk, Howrah, Majestic, Namo Bharat)..."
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

            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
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

          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  {activeMetroCity.state} • Offline Guide (0 API Calls)
                </div>
                <h2 className="text-lg sm:text-2xl font-extrabold text-white mt-0.5">
                  {activeMetroCity.city} Metro
                </h2>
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
                  <Clock className="w-3.5 h-3.5 text-emerald-400" /> Active Corridors
                </div>
                <div className="font-bold text-white mt-1">
                  {activeMetroCity.lines.length} key lines mapped
                </div>
              </div>
            </div>

            {activeMetroCity.suburbanHint && (
              <div className="text-xs text-sky-200 bg-sky-950/40 border border-sky-500/30 rounded-xl px-3.5 py-2.5">
                {activeMetroCity.suburbanHint}
              </div>
            )}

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
                      <h3 className="text-base font-extrabold text-white">{line.name}</h3>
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
                      <span>{stop.name}</span>
                      {stop.isInterchange && (
                        <span
                          title={`Interchange: ${stop.interchangeLines?.join(', ')}`}
                          className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300"
                        >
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
