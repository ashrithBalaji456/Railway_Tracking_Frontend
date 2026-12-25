// Lazy on-demand loaders for large static Indian Railways datasets.
// Keeps the initial entry bundle tiny while populating synchronous caches in memory
// as soon as any search, map, corridor, or metadata helper needs them.

export type StationMetaTuple = [string, string, string, string, string];
export type StationMetaMap = Record<string, StationMetaTuple>;
export type TrainMetaRow = [string, string, string, string, string];
export type StationCoordsMap = Record<string, [number, number]>;

let stationsMetaCache: StationMetaMap | null = null;
let stationsMetaPromise: Promise<StationMetaMap> | null = null;

let trainsMetaCache: TrainMetaRow[] | null = null;
let trainsMetaPromise: Promise<TrainMetaRow[]> | null = null;

let stationCoordsCache: StationCoordsMap | null = null;
let stationCoordsPromise: Promise<StationCoordsMap> | null = null;

const isBrowser = typeof window !== 'undefined';

export function ensureStationsMetaLoaded(): Promise<StationMetaMap> {
  if (stationsMetaCache) {
    return Promise.resolve(stationsMetaCache);
  }
  if (!stationsMetaPromise) {
    stationsMetaPromise = import('../data/allStationsMeta.json')
      .then((mod) => {
        const data = ((mod as any).default ?? mod) as StationMetaMap;
        stationsMetaCache = data;
        if (isBrowser) {
          window.dispatchEvent(new CustomEvent('railtrack:stations-meta-ready'));
        }
        return data;
      })
      .catch((err) => {
        stationsMetaPromise = null;
        throw err;
      });
  }
  return stationsMetaPromise;
}

export function ensureTrainsMetaLoaded(): Promise<TrainMetaRow[]> {
  if (trainsMetaCache) {
    return Promise.resolve(trainsMetaCache);
  }
  if (!trainsMetaPromise) {
    trainsMetaPromise = import('../data/allTrainsMeta.json')
      .then((mod) => {
        const data = ((mod as any).default ?? mod) as TrainMetaRow[];
        trainsMetaCache = data;
        if (isBrowser) {
          window.dispatchEvent(new CustomEvent('railtrack:trains-meta-ready'));
        }
        return data;
      })
      .catch((err) => {
        trainsMetaPromise = null;
        throw err;
      });
  }
  return trainsMetaPromise;
}

export function ensureStationCoordsLoaded(): Promise<StationCoordsMap> {
  if (stationCoordsCache) {
    return Promise.resolve(stationCoordsCache);
  }
  if (!stationCoordsPromise) {
    stationCoordsPromise = import('../data/stationCoordinates.json')
      .then((mod) => {
        const data = ((mod as any).default ?? mod) as StationCoordsMap;
        stationCoordsCache = data;
        if (isBrowser) {
          window.dispatchEvent(new CustomEvent('railtrack:station-coords-ready'));
        }
        return data;
      })
      .catch((err) => {
        stationCoordsPromise = null;
        throw err;
      });
  }
  return stationCoordsPromise;
}

export function getStationsMetaSync(): StationMetaMap | null {
  if (!stationsMetaCache && isBrowser) {
    void ensureStationsMetaLoaded();
  }
  return stationsMetaCache;
}

export function getTrainsMetaSync(): TrainMetaRow[] | null {
  if (!trainsMetaCache && isBrowser) {
    void ensureTrainsMetaLoaded();
  }
  return trainsMetaCache;
}

export function getStationCoordsSync(): StationCoordsMap | null {
  if (!stationCoordsCache && isBrowser) {
    void ensureStationCoordsLoaded();
  }
  return stationCoordsCache;
}
