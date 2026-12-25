import { getStationCoordsSync } from './staticDataLoader';
import { ALL_STATIONS } from './stationSearchHelper';
import { haversineKm, type MetroRouteOption } from './metroRouter';
import type { MetroCitySystem, MetroStationStop } from '../data/metroSystemsData';

export interface NearbyRailStation {
  code: string;
  name: string;
  lat: number;
  lng: number;
  distanceM: number;
  metroStop: string;
}

export interface NearbyBusStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distanceM: number;
  metroStop: string;
}

export interface RouteNearbyConnections {
  byMetroStop: Record<
    string,
    {
      railStations: NearbyRailStation[];
      busStops: NearbyBusStop[];
    }
  >;
  allRailStations: NearbyRailStation[];
  allBusStops: NearbyBusStop[];
}

interface IndexedRailStation {
  code: string;
  name: string;
  lat: number;
  lng: number;
}

let cachedRailIndex: IndexedRailStation[] | null = null;
let cachedRailByCode: Map<string, IndexedRailStation> | null = null;
let cachedRailHasNames = false;

function ensureRailIndex() {
  const stationCoordsMap = getStationCoordsSync();
  const hasNamesNow = ALL_STATIONS.length > 0;
  if (cachedRailIndex && cachedRailByCode && cachedRailIndex.length > 0 && (!hasNamesNow || cachedRailHasNames)) {
    return { list: cachedRailIndex, byCode: cachedRailByCode };
  }
  if (!stationCoordsMap) {
    return { list: [] as IndexedRailStation[], byCode: new Map<string, IndexedRailStation>() };
  }

  const nameByCode = new Map<string, string>();
  for (const st of ALL_STATIONS) {
    nameByCode.set(st.stationCode.toUpperCase(), st.stationName);
  }
  cachedRailHasNames = hasNamesNow;

  const list: IndexedRailStation[] = [];
  const byCode = new Map<string, IndexedRailStation>();

  for (const [rawCode, pair] of Object.entries(stationCoordsMap)) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const lat = Number(pair[0]);
    const lng = Number(pair[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const code = rawCode.trim().toUpperCase();
    const item: IndexedRailStation = {
      code,
      name: nameByCode.get(code) || code,
      lat,
      lng,
    };
    list.push(item);
    byCode.set(code, item);
  }

  cachedRailIndex = list;
  cachedRailByCode = byCode;
  return { list, byCode };
}

/**
 * Offline curated major Bus Stands / Bus Terminals near well-known Indian Metro stations
 * so riders always see key bus connections immediately even without mobile data.
 */
const CURATED_BUS_HUBS_BY_STOP: Record<string, { name: string; distanceM: number; offsetLat?: number; offsetLng?: number }[]> = {
  'mg bus station': [{ name: 'Mahatma Gandhi Bus Station (MGBS)', distanceM: 80, offsetLat: 0.0005, offsetLng: -0.0005 }],
  'parade ground': [{ name: 'Jubilee Bus Station (JBS)', distanceM: 420, offsetLat: 0.0032, offsetLng: 0.0012 }],
  'jbs parade ground': [{ name: 'Jubilee Bus Station (JBS)', distanceM: 180, offsetLat: 0.0014, offsetLng: 0.0008 }],
  'secunderabad east': [{ name: 'Rathifile Bus Station (Secunderabad)', distanceM: 160, offsetLat: -0.0008, offsetLng: -0.0009 }],
  'secunderabad west': [{ name: 'Secunderabad Railway Bus Stop', distanceM: 140, offsetLat: -0.0006, offsetLng: 0.0009 }],
  'kacheguda': [{ name: 'Kacheguda Bus Stand', distanceM: 220, offsetLat: -0.0012, offsetLng: 0.0008 }],
  'ameerpet': [{ name: 'Ameerpet Main Bus Stop', distanceM: 70, offsetLat: 0.0005, offsetLng: -0.0004 }],
  'kphb colony': [{ name: 'KPHB Bus Stop (NH-65)', distanceM: 90, offsetLat: 0.0004, offsetLng: 0.0006 }],
  'miyapur': [{ name: 'Miyapur X Road Bus Hub', distanceM: 150, offsetLat: -0.0007, offsetLng: 0.0008 }],
  'l. b. nagar': [{ name: 'L. B. Nagar Ring Road Bus Stand', distanceM: 110, offsetLat: 0.0006, offsetLng: 0.0006 }],
  'dilsukhnagar': [{ name: 'Dilsukhnagar Bus Depot', distanceM: 180, offsetLat: 0.0009, offsetLng: -0.0007 }],
  'kashmere gate': [{ name: 'Kashmere Gate ISBT', distanceM: 110, offsetLat: 0.0008, offsetLng: -0.0007 }],
  'anand vihar isbt': [{ name: 'Anand Vihar ISBT Terminal', distanceM: 120, offsetLat: 0.0009, offsetLng: 0.0007 }],
  'new delhi': [{ name: 'New Delhi Ajmeri Gate Bus Stand', distanceM: 190, offsetLat: -0.0011, offsetLng: 0.0009 }],
  'rajiv chowk': [{ name: 'Connaught Place Outer Circle Bus Stop', distanceM: 150, offsetLat: 0.0009, offsetLng: 0.0005 }],
  'nada-prabhu kempegowda station, majestic': [{ name: 'Kempegowda Bus Station (Majestic BMTC)', distanceM: 120, offsetLat: -0.0008, offsetLng: -0.0006 }],
  'majestic': [{ name: 'Kempegowda Bus Station (Majestic BMTC)', distanceM: 120, offsetLat: -0.0008, offsetLng: -0.0006 }],
  'krishnarajapura': [{ name: 'KR Puram Bus Stop', distanceM: 140, offsetLat: 0.0008, offsetLng: 0.0005 }],
  'whitefield (kadugodi)': [{ name: 'Kadugodi BMTC Bus Stand', distanceM: 160, offsetLat: 0.0007, offsetLng: -0.0008 }],
  'cmbt': [{ name: 'Chennai Mofussil Bus Terminus (CMBT)', distanceM: 130, offsetLat: 0.0008, offsetLng: -0.0006 }],
  'puratchi thalaivar dr. m.g. ramachandran central': [{ name: 'Chennai Central MTC Bus Stand', distanceM: 150, offsetLat: -0.0008, offsetLng: 0.0007 }],
  'guindy': [{ name: 'Guindy Race Course MTC Bus Stop', distanceM: 130, offsetLat: 0.0007, offsetLng: -0.0006 }],
  'andheri': [{ name: 'Andheri West BEST Bus Depot', distanceM: 140, offsetLat: 0.0008, offsetLng: -0.0006 }],
  'dadar': [{ name: 'Dadar TT BEST Bus Hub', distanceM: 160, offsetLat: 0.0009, offsetLng: 0.0007 }],
  'bandra kurla complex': [{ name: 'BKC Diamond Bourse Bus Stop', distanceM: 120, offsetLat: 0.0007, offsetLng: -0.0005 }],
  'esplanade': [{ name: 'Esplanade (Dharmatala) Bus Terminus', distanceM: 140, offsetLat: 0.0008, offsetLng: -0.0007 }],
  'howrah maidan': [{ name: 'Howrah Maidan Bus Stand', distanceM: 120, offsetLat: 0.0007, offsetLng: 0.0006 }],
  'sealdah': [{ name: 'Sealdah Court Bus Stand', distanceM: 170, offsetLat: -0.0008, offsetLng: 0.0009 }],
  'swargate': [{ name: 'Swargate PMPML & MSRTC Bus Stand', distanceM: 120, offsetLat: -0.0008, offsetLng: 0.0007 }],
  'pune railway station': [{ name: 'Pune Station PMPML Bus Stand', distanceM: 130, offsetLat: 0.0008, offsetLng: -0.0006 }],
  'vytilla': [{ name: 'Vytilla Mobility Hub Bus Terminal', distanceM: 110, offsetLat: -0.0007, offsetLng: 0.0007 }],
};

/**
 * Finds Indian Railway stations immediately beside each stop in a Metro route offline.
 */
export function findNearbyRailStationsForRoute(
  city: MetroCitySystem,
  route: MetroRouteOption
): Map<string, NearbyRailStation[]> {
  const { list, byCode } = ensureRailIndex();
  const stopMetaMap = new Map<string, MetroStationStop>();
  for (const line of city.lines) {
    for (const st of line.stops) {
      stopMetaMap.set(st.name.trim().toLowerCase(), st);
    }
  }

  const out = new Map<string, NearbyRailStation[]>();
  const uniqueStopNames = new Set<string>();
  route.legs.forEach((leg) => leg.stopNames.forEach((s) => uniqueStopNames.add(s)));

  for (const stopName of uniqueStopNames) {
    const key = stopName.trim().toLowerCase();
    const meta = stopMetaMap.get(key);
    if (!meta || typeof meta.lat !== 'number' || typeof meta.lng !== 'number') continue;

    const hits: NearbyRailStation[] = [];
    const seenCodes = new Set<string>();

    // 1. Explicit curated railway connection if defined in metroSystemsData
    if (meta.railStationCode) {
      const code = meta.railStationCode.trim().toUpperCase();
      const rail = byCode.get(code);
      const distM = rail
        ? Math.round(haversineKm(meta.lat, meta.lng, rail.lat, rail.lng) * 1000)
        : 180;
      hits.push({
        code,
        name: rail?.name || `${stopName} Railway Station`,
        lat: rail?.lat ?? meta.lat + 0.0009,
        lng: rail?.lng ?? meta.lng + 0.0009,
        distanceM: Math.max(40, distM),
        metroStop: stopName,
      });
      seenCodes.add(code);
    }

    // 2. Geometric scan of all 10,794 Indian Railway stations within ~1.0 km
    const latBox = 0.011;
    const lngBox = 0.011;
    const candidates: NearbyRailStation[] = [];
    for (const r of list) {
      if (seenCodes.has(r.code)) continue;
      if (Math.abs(r.lat - meta.lat) > latBox || Math.abs(r.lng - meta.lng) > lngBox) continue;
      const distM = Math.round(haversineKm(meta.lat, meta.lng, r.lat, r.lng) * 1000);
      if (distM <= 950) {
        candidates.push({
          code: r.code,
          name: r.name,
          lat: r.lat,
          lng: r.lng,
          distanceM: distM,
          metroStop: stopName,
        });
      }
    }
    candidates.sort((a, b) => a.distanceM - b.distanceM);

    for (const c of candidates) {
      if (hits.length >= 2) break;
      hits.push(c);
    }

    if (hits.length > 0) {
      out.set(key, hits);
    }
  }

  return out;
}

function getFallbackBusStopsForStop(stopName: string, lat: number, lng: number): NearbyBusStop[] {
  const key = stopName.trim().toLowerCase();
  const curated = CURATED_BUS_HUBS_BY_STOP[key];
  if (curated && curated.length > 0) {
    return curated.map((item, idx) => ({
      id: `curated-${key}-${idx}`,
      name: item.name,
      lat: lat + (item.offsetLat ?? 0.0006),
      lng: lng + (item.offsetLng ?? -0.0005),
      distanceM: item.distanceM,
      metroStop: stopName,
    }));
  }

  // Also infer if the station name itself explicitly indicates a bus terminus/stand
  if (/\b(bus|isbt|cmbt|depot)\b/i.test(stopName)) {
    return [
      {
        id: `named-${key}`,
        name: `${stopName} Bus Stop`,
        lat: lat + 0.0005,
        lng: lng - 0.0005,
        distanceM: 90,
        metroStop: stopName,
      },
    ];
  }
  return [];
}

/**
 * Fetches nearby Bus Stops beside every Metro station along the route
 * combining curated offline bus terminals + OpenStreetMap Overpass bus stops (cached).
 */
export async function loadNearbyConnectionsForRoute(
  city: MetroCitySystem,
  route: MetroRouteOption
): Promise<RouteNearbyConnections> {
  const railMap = findNearbyRailStationsForRoute(city, route);

  const stopCoords: { name: string; key: string; lat: number; lng: number }[] = [];
  const seenStopKey = new Set<string>();

  const lookupCoord = new Map<string, { lat: number; lng: number }>();
  for (const line of city.lines) {
    for (const st of line.stops) {
      if (typeof st.lat === 'number' && typeof st.lng === 'number') {
        lookupCoord.set(st.name.trim().toLowerCase(), { lat: st.lat, lng: st.lng });
      }
    }
  }

  route.legs.forEach((leg) => {
    leg.stopNames.forEach((s) => {
      const k = s.trim().toLowerCase();
      if (seenStopKey.has(k)) return;
      const c = lookupCoord.get(k);
      if (c) {
        seenStopKey.add(k);
        stopCoords.push({ name: s, key: k, lat: c.lat, lng: c.lng });
      }
    });
  });

  const busMap = new Map<string, NearbyBusStop[]>();
  for (const sc of stopCoords) {
    const fb = getFallbackBusStopsForStop(sc.name, sc.lat, sc.lng);
    if (fb.length > 0) busMap.set(sc.key, fb);
  }

  // Try cached or live Overpass query for named bus stops near route bbox
  if (stopCoords.length > 0) {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const sc of stopCoords) {
      if (sc.lat < minLat) minLat = sc.lat;
      if (sc.lat > maxLat) maxLat = sc.lat;
      if (sc.lng < minLng) minLng = sc.lng;
      if (sc.lng > maxLng) maxLng = sc.lng;
    }
    minLat -= 0.0045;
    maxLat += 0.0045;
    minLng -= 0.0045;
    maxLng += 0.0045;

    const cacheKey = `rt_metro_bus_${city.id}_${route.id}`;
    let elements: Array<{ id: number; lat: number; lon: number; tags?: Record<string, string> }> = [];

    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        elements = JSON.parse(cached);
      }
    } catch {
      // Ignore cache read error
    }

    if (elements.length === 0) {
      const query = `[out:json][timeout:6];(node["highway"="bus_stop"]["name"](${minLat.toFixed(4)},${minLng.toFixed(4)},${maxLat.toFixed(4)},${maxLng.toFixed(4)});node["amenity"="bus_station"]["name"](${minLat.toFixed(4)},${minLng.toFixed(4)},${maxLat.toFixed(4)},${maxLng.toFixed(4)}););out body 120;`;
      const endpoints = [
        'https://overpass-api.de/api/interpreter',
        'https://overpass.kumi.systems/api/interpreter',
      ];

      for (const endpoint of endpoints) {
        try {
          const ctrl = new AbortController();
          const tid = window.setTimeout(() => ctrl.abort(), 5500);
          const resp = await fetch(`${endpoint}?data=${encodeURIComponent(query)}`, {
            signal: ctrl.signal,
          });
          window.clearTimeout(tid);
          if (resp.ok) {
            const data = await resp.json();
            if (Array.isArray(data?.elements)) {
              elements = data.elements.filter(
                (el: any) => typeof el.lat === 'number' && typeof el.lon === 'number' && el.tags?.name
              );
              try {
                sessionStorage.setItem(cacheKey, JSON.stringify(elements));
              } catch {
                // Ignore quota
              }
              break;
            }
          }
        } catch {
          // Try next endpoint or fall back quietly to curated stops
        }
      }
    }

    // Match discovered OSM bus stops to nearest Metro station within 420m
    if (elements.length > 0) {
      for (const sc of stopCoords) {
        const existing = busMap.get(sc.key) ?? [];
        const seenNames = new Set(existing.map((b) => b.name.toLowerCase()));
        const nearbyOsm: NearbyBusStop[] = [];

        for (const el of elements) {
          const bName = (el.tags?.name || '').trim();
          if (!bName || seenNames.has(bName.toLowerCase())) continue;
          const distM = Math.round(haversineKm(sc.lat, sc.lng, el.lat, el.lon) * 1000);
          if (distM <= 420) {
            seenNames.add(bName.toLowerCase());
            nearbyOsm.push({
              id: `osm-${el.id}`,
              name: bName,
              lat: el.lat,
              lng: el.lon,
              distanceM: Math.max(20, distM),
              metroStop: sc.name,
            });
          }
        }
        nearbyOsm.sort((a, b) => a.distanceM - b.distanceM);
        const combined = [...existing, ...nearbyOsm].slice(0, 2);
        if (combined.length > 0) {
          busMap.set(sc.key, combined);
        }
      }
    }
  }

  const byMetroStop: RouteNearbyConnections['byMetroStop'] = {};
  const allRailStations: NearbyRailStation[] = [];
  const allBusStops: NearbyBusStop[] = [];
  const dedupRail = new Set<string>();
  const dedupBus = new Set<string>();

  for (const sc of stopCoords) {
    const rails = railMap.get(sc.key) ?? [];
    const buses = busMap.get(sc.key) ?? [];
    if (rails.length > 0 || buses.length > 0) {
      byMetroStop[sc.key] = { railStations: rails, busStops: buses };
    }
    for (const r of rails) {
      if (!dedupRail.has(r.code)) {
        dedupRail.add(r.code);
        allRailStations.push(r);
      }
    }
    for (const b of buses) {
      const k = `${b.name.toLowerCase()}@${sc.key}`;
      if (!dedupBus.has(k)) {
        dedupBus.add(k);
        allBusStops.push(b);
      }
    }
  }

  return { byMetroStop, allRailStations, allBusStops };
}
