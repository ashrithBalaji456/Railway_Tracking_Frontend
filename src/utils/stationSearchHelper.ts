// Fast local station and train search directory helper
// Built over 10,794 Indian Railway stations and 10,768 Indian Railway trains
// Provides instant (<5ms) client-side search, alphabetical A-Z browsing, and relevance scoring

import {
  ensureStationsMetaLoaded,
  ensureTrainsMetaLoaded,
  getStationsMetaSync,
  getTrainsMetaSync,
  type StationMetaMap,
  type TrainMetaRow,
} from './staticDataLoader';

export interface StationSearchItem {
  stationCode: string;
  stationName: string;
  state?: string;
  zone?: string;
  category?: string;
  district?: string;
}

export interface TrainSearchItem {
  trainNumber: string;
  trainName: string;
  trainType: string;
  sourceStation?: string;
  destinationStation?: string;
}

const CATEGORY_SCORES: Record<string, number> = {
  NSG1: 35,
  NSG2: 30,
  NSG3: 25,
  NSG4: 20,
  NSG5: 15,
  NSG6: 10,
  SG1: 15,
  SG2: 12,
  SG3: 10,
};

// All 10,794 stations populated lazily on demand (mutated in-place so existing imports stay live)
export const ALL_STATIONS: StationSearchItem[] = [];
let stationsPopulated = false;

export const TOTAL_STATIONS_COUNT = 10794;

function populateStationsFromMeta(stationMetaMap: StationMetaMap) {
  if (stationsPopulated) return;
  const built = Object.entries(stationMetaMap)
    .map(([code, meta]) => {
      const rawName = meta[0] || code;
      const formattedName = rawName
        .toLowerCase()
        .replace(/(?:^|\s|\/|-|\.)\S/g, (char) => char.toUpperCase());

      return {
        stationCode: code.toUpperCase(),
        stationName: formattedName,
        state: meta[1] || '',
        zone: meta[2] || '',
        category: meta[3] || 'UNKNOWN',
        district: meta[4] || '',
      };
    })
    .sort((a, b) => a.stationName.localeCompare(b.stationName));
  ALL_STATIONS.splice(0, ALL_STATIONS.length, ...built);
  stationsPopulated = true;
}

function ensureStationsDirectoryReady() {
  if (stationsPopulated) return;
  const cached = getStationsMetaSync();
  if (cached) {
    populateStationsFromMeta(cached);
    return;
  }
  if (typeof window !== 'undefined') {
    void ensureStationsMetaLoaded().then((data) => {
      populateStationsFromMeta(data);
    });
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('railtrack:stations-meta-ready', () => {
    const cached = getStationsMetaSync();
    if (cached) populateStationsFromMeta(cached);
  });
  window.addEventListener('railtrack:trains-meta-ready', () => {
    const cached = getTrainsMetaSync();
    if (cached) populateTrainsFromMeta(cached);
  });
}

const STATIC_TRAINS_MAP = new Map<string, TrainSearchItem>();
let staticTrainsPopulated = false;

const DYNAMIC_TRAINS_STORAGE_KEY = 'railtrack_dynamic_trains_v1';
const DYNAMIC_TRAINS_SYNC_TS_KEY = 'railtrack_dynamic_trains_sync_ts_v1';
const CATALOG_SYNC_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

// Mutable directory seeded with cached dynamic trains + lazily loaded static bundle
const TRAIN_INDEX = new Map<string, TrainSearchItem>();

function populateTrainsFromMeta(trainsRawList: TrainMetaRow[]) {
  if (staticTrainsPopulated) return;
  for (const row of trainsRawList) {
    const num = (row[0] || '').trim();
    if (!num) continue;
    const item: TrainSearchItem = {
      trainNumber: num,
      trainName: row[1] || `Train ${num}`,
      trainType: row[2] || 'Express',
      sourceStation: row[3] || '',
      destinationStation: row[4] || '',
    };
    STATIC_TRAINS_MAP.set(num, item);
    if (!TRAIN_INDEX.has(num)) {
      TRAIN_INDEX.set(num, item);
    }
  }
  staticTrainsPopulated = true;
  ALL_TRAINS.splice(0, ALL_TRAINS.length, ...rebuildTrainDirectory());
  TOTAL_TRAINS_COUNT = ALL_TRAINS.length;
}

function ensureTrainsDirectoryReady() {
  if (staticTrainsPopulated) return;
  const cached = getTrainsMetaSync();
  if (cached) {
    populateTrainsFromMeta(cached);
    return;
  }
  if (typeof window !== 'undefined') {
    void ensureTrainsMetaLoaded().then((data) => {
      populateTrainsFromMeta(data);
    });
  }
}

function rebuildTrainDirectory(): TrainSearchItem[] {
  return Array.from(TRAIN_INDEX.values()).sort((a, b) => a.trainName.localeCompare(b.trainName));
}

function loadCachedDynamicTrains() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(DYNAMIC_TRAINS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item?.trainNumber) {
          TRAIN_INDEX.set(String(item.trainNumber).trim(), {
            trainNumber: String(item.trainNumber).trim(),
            trainName: item.trainName || `Train ${item.trainNumber}`,
            trainType: item.trainType || 'Express',
            sourceStation: item.sourceStation || '',
            destinationStation: item.destinationStation || '',
          });
        }
      }
    }
  } catch {
    // Ignore localStorage parse errors
  }
}

loadCachedDynamicTrains();

// All trains indexed and sorted Alphabetically (A to Z); mutated in-place on lazy load
export const ALL_TRAINS: TrainSearchItem[] = rebuildTrainDirectory();

export let TOTAL_TRAINS_COUNT = ALL_TRAINS.length || 10768;

export function getTotalTrainsCount(): number {
  return ALL_TRAINS.length || 10768;
}

export function parseCompactTrainCatalog(raw: string): TrainSearchItem[] {
  if (!raw || typeof raw !== 'string') return [];
  const items: TrainSearchItem[] = [];
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    if (!line || !line.trim()) continue;
    const parts = line.split('|');
    if (parts.length < 2) continue;
    const num = parts[0].trim();
    if (!num || num.toUpperCase() === 'NUMBER') continue;
    items.push({
      trainNumber: num,
      trainName: (parts[1] || `Train ${num}`).trim(),
      trainType: (parts[2] || 'Express').trim(),
      sourceStation: (parts[3] || '').trim(),
      destinationStation: (parts[4] || '').trim(),
    });
  }
  return items;
}

function persistDynamicAdditions() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const extras: TrainSearchItem[] = [];
    for (const [num, item] of TRAIN_INDEX.entries()) {
      const base = STATIC_TRAINS_MAP.get(num);
      if (
        !base ||
        base.trainName !== item.trainName ||
        base.sourceStation !== item.sourceStation ||
        base.destinationStation !== item.destinationStation
      ) {
        extras.push(item);
      }
    }
    window.localStorage.setItem(DYNAMIC_TRAINS_STORAGE_KEY, JSON.stringify(extras));
  } catch {
    // Ignore quota errors
  }
}

export function mergeDynamicTrains(items: TrainSearchItem[]): number {
  if (!Array.isArray(items) || items.length === 0) return ALL_TRAINS.length;
  let changed = false;
  for (const raw of items) {
    if (!raw?.trainNumber) continue;
    const num = String(raw.trainNumber).trim();
    if (!num) continue;
    const nextItem: TrainSearchItem = {
      trainNumber: num,
      trainName: (raw.trainName || `Train ${num}`).trim(),
      trainType: (raw.trainType || 'Express').trim(),
      sourceStation: (raw.sourceStation || '').trim(),
      destinationStation: (raw.destinationStation || '').trim(),
    };
    const prev = TRAIN_INDEX.get(num);
    if (
      !prev ||
      prev.trainName !== nextItem.trainName ||
      prev.sourceStation !== nextItem.sourceStation ||
      prev.destinationStation !== nextItem.destinationStation
    ) {
      TRAIN_INDEX.set(num, nextItem);
      changed = true;
    }
  }
  if (changed) {
    ALL_TRAINS.splice(0, ALL_TRAINS.length, ...rebuildTrainDirectory());
    TOTAL_TRAINS_COUNT = ALL_TRAINS.length || 10768;
    persistDynamicAdditions();
  }
  return getTotalTrainsCount();
}

export async function hydrateTrainCatalogFromBackend(
  apiGet: (url: string) => Promise<any>
): Promise<number> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const lastTs = Number(window.localStorage.getItem(DYNAMIC_TRAINS_SYNC_TS_KEY) || '0');
      if (lastTs > 0 && Date.now() - lastTs < CATALOG_SYNC_TTL_MS && staticTrainsPopulated && ALL_TRAINS.length > STATIC_TRAINS_MAP.size) {
        return getTotalTrainsCount();
      }
    }
    const res = await apiGet('/api/v1/trains/catalog');
    const rawCatalog = typeof res?.data === 'string' ? res.data : '';
    if (!rawCatalog) return getTotalTrainsCount();
    const parsed = parseCompactTrainCatalog(rawCatalog);
    const total = mergeDynamicTrains(parsed);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DYNAMIC_TRAINS_SYNC_TS_KEY, String(Date.now()));
    }
    return total;
  } catch {
    return getTotalTrainsCount();
  }
}

// Backward-compatible alias for existing imports
export const ALPHABETICAL_MAJOR_STATIONS = ALL_STATIONS;
export const ALPHABETICAL_POPULAR_TRAINS = ALL_TRAINS;

function scoreStationMatch(item: StationSearchItem, q: string): number {
  const code = (item.stationCode || '').toLowerCase();
  const name = (item.stationName || '').toLowerCase();
  let score = 0;

  if (code === q) {
    score += 2000;
  } else if (name === q) {
    score += 1500;
  } else if (code.startsWith(q)) {
    score += 1000 - (code.length - q.length) * 10;
  } else if (name.startsWith(q)) {
    score += 900;
  } else if (name.includes(' ' + q) || name.includes('-' + q) || name.includes('/' + q)) {
    score += 600;
  } else if (code.includes(q)) {
    score += 400;
  } else if (name.includes(q)) {
    score += 250;
  } else {
    return -1;
  }

  const catBonus = CATEGORY_SCORES[(item.category || (item as any).newCategory || '')] || 0;
  return score + catBonus;
}

/**
 * Searches all 10,794 stations locally with instant relevance ranking.
 * If query is empty, returns all stations sorted alphabetically (A to Z).
 */
export function searchStationsFast(query?: string, limit = 100): StationSearchItem[] {
  ensureStationsDirectoryReady();
  const q = (query || '').trim().toLowerCase();

  if (!q) {
    return ALL_STATIONS.slice(0, limit);
  }

  const matches: Array<{ item: StationSearchItem; score: number }> = [];

  for (const item of ALL_STATIONS) {
    const score = scoreStationMatch(item, q);
    if (score >= 0) {
      matches.push({ item, score });
    }
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.stationName.localeCompare(b.item.stationName);
  });

  return matches.slice(0, limit).map((m) => m.item);
}

/**
 * Merges backend station search hits with local catalog results and re-ranks by exact/prefix relevance
 * so exact station codes (e.g. MCI when typing "Mci") always appear on top.
 */
export function mergeAndRankStationResults(apiStations: any[], query: string, limit = 50): any[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return ALL_STATIONS.slice(0, limit);

  const byCode = new Map<string, any>();
  for (const s of Array.isArray(apiStations) ? apiStations : []) {
    if (!s?.stationCode) continue;
    const codeKey = String(s.stationCode).trim().toUpperCase();
    byCode.set(codeKey, { ...s, stationCode: codeKey });
  }
  for (const local of searchStationsFast(query, limit)) {
    const codeKey = local.stationCode.toUpperCase();
    if (!byCode.has(codeKey)) {
      byCode.set(codeKey, local);
    }
  }

  return Array.from(byCode.values())
    .sort((a, b) => {
      const sa = scoreStationMatch(a, q);
      const sb = scoreStationMatch(b, q);
      if (sb !== sa) return sb - sa;
      return String(a.stationName || '').localeCompare(String(b.stationName || ''));
    })
    .slice(0, limit);
}

/**
 * Searches all 10,768 trains locally with instant relevance ranking.
 * If query is empty, returns all trains sorted alphabetically (A to Z).
 */
export function searchTrainsFast(query?: string, limit = 100): TrainSearchItem[] {
  ensureTrainsDirectoryReady();
  const q = (query || '').trim().toLowerCase();

  // Empty query -> Return alphabetical A-Z list of all 10,768 trains
  if (!q) {
    return ALL_TRAINS.slice(0, limit);
  }

  const matches: Array<{ item: TrainSearchItem; score: number }> = [];

  for (const item of ALL_TRAINS) {
    const num = item.trainNumber.toLowerCase();
    const name = item.trainName.toLowerCase();
    let score = 0;

    // 1. Exact match on train number
    if (num === q) {
      score += 2500;
    }
    // 2. Train number starts with query (e.g. typing '127' -> 12760, 12724, 12708)
    else if (num.startsWith(q)) {
      score += 1800 - (num.length - q.length) * 10;
    }
    // 3. Exact match on train name
    else if (name === q) {
      score += 1500;
    }
    // 4. Train name starts with query (e.g. typing 'char' -> Charminar Express)
    else if (name.startsWith(q)) {
      score += 1200;
    }
    // 5. Word in train name starts with query (e.g. typing 'express' or 'sf')
    else if (name.includes(' ' + q) || name.includes('-' + q)) {
      score += 700;
    }
    // 6. Train number contains query
    else if (num.includes(q)) {
      score += 500;
    }
    // 7. Train name contains query anywhere
    else if (name.includes(q)) {
      score += 300;
    } else {
      continue;
    }

    matches.push({ item, score });
  }

  // Sort by score descending; break ties alphabetically by train name
  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.trainName.localeCompare(b.item.trainName);
  });

  return matches.slice(0, limit).map((m) => m.item);
}
