import axios from 'axios';
import { clearSessionAndUserLocalData } from '../utils/userSessionCleanup';
import {
  getNativeRefreshToken,
  isNativeApp,
  saveNativeRefreshToken,
} from '../utils/nativeAlarmBridge';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://railway-tracking-backend-gwa2.onrender.com';

// On hosted web (e.g. Vercel), route REST calls through same-origin /api rewrite proxy
// so HttpOnly; Secure; SameSite=Strict refresh cookies work across Safari, Brave & Chrome.
// Android APK and local dev call API_BASE_URL directly; SSE streams continue using API_BASE_URL.
function resolveRestBaseUrl(): string {
  if (typeof window === 'undefined' || isNativeApp()) return API_BASE_URL;
  if (import.meta.env.VITE_DISABLE_SAME_ORIGIN_PROXY === 'true') return API_BASE_URL;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.');
  return isLocal ? API_BASE_URL : '';
}

const REST_BASE_URL = resolveRestBaseUrl();

const api = axios.create({
  baseURL: REST_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

// Single-flight refresh promise prevents parallel 401s from rotating twice (false replay alarm)
let refreshInFlight: Promise<string | null> | null = null;

async function requestNewAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const native = isNativeApp();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      let body: Record<string, string> = {};
      if (native) {
        const storedRefresh = await getNativeRefreshToken();
        if (!storedRefresh) return null;
        headers['X-Client-Platform'] = 'android';
        body = { refreshToken: storedRefresh };
      }
      const res = await axios.post(`${REST_BASE_URL}/api/v1/auth/refresh`, body, {
        withCredentials: true,
        headers,
      });
      const data = res?.data?.data;
      if (!res?.data?.success || !data?.token) return null;
      localStorage.setItem('accessToken', data.token);
      if (native && data.refreshToken) {
        await saveNativeRefreshToken(data.refreshToken);
      }
      return data.token as string;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// Interceptor to inject JWT token (and identify native Android APK for Keystore mode)
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (config.headers) {
      config.headers['X-Requested-With'] = 'XMLHttpRequest';
      if (isNativeApp()) {
        config.headers['X-Client-Platform'] = 'android';
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor: single-flight silent refresh on 401 before clearing session
api.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const originalConfig = error.config;
    const isAuthRequest = originalConfig?.url?.includes('/api/v1/auth/');
    const hadSessionToken = Boolean(localStorage.getItem('accessToken'));

    if (
      error.response &&
      error.response.status === 401 &&
      !isAuthRequest &&
      originalConfig &&
      !originalConfig._retryAfterRefresh &&
      hadSessionToken
    ) {
      originalConfig._retryAfterRefresh = true;
      const freshToken = await requestNewAccessToken();
      if (freshToken) {
        originalConfig.headers = originalConfig.headers || {};
        originalConfig.headers.Authorization = `Bearer ${freshToken}`;
        return api.request(originalConfig);
      }
      clearSessionAndUserLocalData();
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    } else if (error.response && error.response.status === 401 && !isAuthRequest) {
      clearSessionAndUserLocalData();
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    const message = error.response?.data?.message || 'Something went wrong';
    return Promise.reject(new Error(message));
  }
);

const DISRUPTIONS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes client-side cache
const disruptionsMemoryCache = new Map<string, { data: any; fetchedAt: number }>();
const disruptionsInFlight = new Map<string, Promise<any>>();

function readDisruptionsCache(key: string): { data: any; fetchedAt: number } | null {
  const mem = disruptionsMemoryCache.get(key);
  if (mem && Date.now() - mem.fetchedAt < DISRUPTIONS_CACHE_TTL_MS) {
    return mem;
  }
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.fetchedAt === 'number' && Date.now() - parsed.fetchedAt < DISRUPTIONS_CACHE_TTL_MS) {
        disruptionsMemoryCache.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function writeDisruptionsCache(key: string, data: any): void {
  const entry = { data, fetchedAt: Date.now() };
  disruptionsMemoryCache.set(key, entry);
  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

export const getCachedDisruptionsSnapshot = (type?: string): { data: any; fetchedAt: number } | null => {
  const key = `rt_disruptions_${type && type !== 'ALL' ? type : 'ALL'}`;
  return readDisruptionsCache(key);
};

export const getCachedDisruptionsSummarySnapshot = (): { data: any; fetchedAt: number } | null => {
  return readDisruptionsCache('rt_disruptions_summary');
};

export const getDisruptions = async (type?: string, forceRefresh = false, date?: string): Promise<any> => {
  const normalizedType = type && type !== 'ALL' ? type : 'ALL';
  const normDate = date ? date.trim() : '';
  const cacheKey = `rt_disruptions_${normalizedType}${normDate ? `_${normDate}` : ''}`;

  if (!forceRefresh) {
    const cached = readDisruptionsCache(cacheKey);
    if (cached) return cached.data;

    const existingReq = disruptionsInFlight.get(cacheKey);
    if (existingReq) return existingReq;
  }

  const params = new URLSearchParams();
  if (normalizedType !== 'ALL') params.set('type', normalizedType);
  if (normDate) params.set('date', normDate);
  if (forceRefresh) params.set('refresh', 'true');
  const qs = params.toString();
  const url = qs ? `/api/v1/disruptions/exceptions?${qs}` : '/api/v1/disruptions/exceptions';

  const req = api
    .get(url)
    .then((res) => {
      writeDisruptionsCache(cacheKey, res);
      return res;
    })
    .finally(() => {
      disruptionsInFlight.delete(cacheKey);
    });

  disruptionsInFlight.set(cacheKey, req);
  return req;
};

export const lookupTrainDisruption = async (trainNumber: string, date?: string): Promise<any> => {
  const params = new URLSearchParams({ trainNumber });
  if (date) params.set('date', date);
  return api.get(`/api/v1/disruptions/lookup?${params.toString()}`);
};

export const getDisruptionDates = async (): Promise<any> => {
  const cacheKey = 'rt_disruptions_dates';
  const cached = readDisruptionsCache(cacheKey);
  if (cached) return cached.data;
  const existingReq = disruptionsInFlight.get(cacheKey);
  if (existingReq) return existingReq;
  const req = api
    .get('/api/v1/disruptions/dates')
    .then((res) => {
      writeDisruptionsCache(cacheKey, res);
      return res;
    })
    .finally(() => {
      disruptionsInFlight.delete(cacheKey);
    });
  disruptionsInFlight.set(cacheKey, req);
  return req;
};

export const getDisruptionsSummary = async (forceRefresh = false): Promise<any> => {
  const cacheKey = 'rt_disruptions_summary';

  if (!forceRefresh) {
    const cached = readDisruptionsCache(cacheKey);
    if (cached) return cached.data;

    const existingReq = disruptionsInFlight.get(cacheKey);
    if (existingReq) return existingReq;
  }

  const req = api
    .get('/api/v1/disruptions/summary')
    .then((res) => {
      writeDisruptionsCache(cacheKey, res);
      return res;
    })
    .finally(() => {
      disruptionsInFlight.delete(cacheKey);
    });

  disruptionsInFlight.set(cacheKey, req);
  return req;
};

export const getTrainDelayReport = async (trainNumber: string): Promise<any> => {
  return api.get(`/api/v1/trains/${trainNumber}/delay`);
};

export const getTrainFare = async (trainNumber: string, source: string, destination: string): Promise<any> => {
  return api.get(`/api/v1/trains/${trainNumber}/fare?source=${encodeURIComponent(source)}&destination=${encodeURIComponent(destination)}`);
};

export const getTrainCoaches = async (trainNumber: string, refresh = false): Promise<any> => {
  const qs = refresh ? '?refresh=true' : '';
  return api.get(`/api/v1/trains/${encodeURIComponent(trainNumber)}/coaches${qs}`);
};

export const getTrainCoachesAtStation = async (
  trainNumber: string,
  stationCode: string,
  refresh = false
): Promise<any> => {
  const qs = refresh ? '?refresh=true' : '';
  return api.get(`/api/v1/trains/${encodeURIComponent(trainNumber)}/coaches/${encodeURIComponent(stationCode)}${qs}`);
};

export const getTrainCorridor = async (
  trainNumber: string,
  centerStation?: string,
  radius = 4,
  journeyDate?: string
): Promise<any> => {
  const params = new URLSearchParams({ radius: String(radius) });
  if (centerStation && centerStation.trim()) params.set('centerStation', centerStation.trim());
  if (journeyDate && journeyDate.trim()) params.set('journeyDate', journeyDate.trim());
  return api.get(`/api/v1/trains/${encodeURIComponent(trainNumber)}/corridor?${params.toString()}`);
};

export const getTrainsBetween = async (from: string, to: string, date?: string): Promise<any> => {
  const dateQuery = date ? `&date=${encodeURIComponent(date)}` : '';
  return api.get(`/api/v1/trains/between?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${dateQuery}`);
};

export const getLocalTrainCities = async (): Promise<any> => {
  return api.get('/api/v1/trains/local/cities');
};

export const getLocalTrainsByCity = async (
  city: string,
  query?: string,
  limit = 200
): Promise<any> => {
  const params = new URLSearchParams({ city, limit: String(limit) });
  if (query && query.trim()) params.set('q', query.trim());
  return api.get(`/api/v1/trains/local?${params.toString()}`);
};

export const getLocalTrainsByStation = async (
  stationCode: string,
  query?: string,
  limit = 200
): Promise<any> => {
  const params = new URLSearchParams({ stationCode, limit: String(limit) });
  if (query && query.trim()) params.set('q', query.trim());
  return api.get(`/api/v1/trains/local/station?${params.toString()}`);
};

export const searchPanIndiaLocalCatalog = async (
  query: string,
  limit = 100
): Promise<any> => {
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  return api.get(`/api/v1/trains/local/search?${params.toString()}`);
};

export const getViewportRadar = async (
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number; hub?: string },
  signal?: AbortSignal
): Promise<any> => {
  const params = new URLSearchParams({
    minLat: bounds.minLat.toFixed(4),
    maxLat: bounds.maxLat.toFixed(4),
    minLng: bounds.minLng.toFixed(4),
    maxLng: bounds.maxLng.toFixed(4),
  });
  if (bounds.hub) params.set('hub', bounds.hub);
  return api.get(`/api/v1/stations/radar?${params.toString()}`, { signal });
};

export const getJourneyOverlay = async (requestBody: any): Promise<any> => {
  return api.post('/api/v1/journey/overlay', requestBody);
};

export const emailJourneyItinerary = async (payload: {
  recipientEmail?: string;
  recipientName?: string;
  travelDate?: string;
  journey: any;
}): Promise<any> => {
  return api.post('/api/v1/journey/email-itinerary', payload);
};

export const getBlogs = async (category?: string, query?: string): Promise<any> => {
  const params = new URLSearchParams();
  if (category && category !== 'All') params.append('category', category);
  if (query && query.trim()) params.append('q', query.trim());
  const qs = params.toString();
  return api.get(qs ? `/api/v1/blogs?${qs}` : '/api/v1/blogs');
};

export const getBlogBySlug = async (slug: string): Promise<any> => {
  return api.get(`/api/v1/blogs/${encodeURIComponent(slug)}`);
};

export const getFeaturedBlogs = async (): Promise<any> => {
  return api.get('/api/v1/blogs/featured');
};

export const getBlogCategories = async (): Promise<any> => {
  return api.get('/api/v1/blogs/categories');
};

export const getArticleTips = async (slug: string): Promise<any> => {
  return api.get(`/api/v1/blogs/${encodeURIComponent(slug)}/tips`);
};

const stationCoordsMemoryCache = new Map<
  string,
  { lat: number; lng: number; stationCode?: string; stationName?: string } | null
>();

export const getStationCoordsCached = async (
  rawToken: string,
  explicitCode?: string | null
): Promise<{ lat: number; lng: number; stationCode?: string; stationName?: string } | null> => {
  const key = (explicitCode || rawToken || '').trim().toUpperCase();
  if (!key) return null;
  if (stationCoordsMemoryCache.has(key)) {
    return stationCoordsMemoryCache.get(key) ?? null;
  }

  try {
    if (explicitCode && explicitCode.trim().length >= 2) {
      const res: any = await api.get(`/api/v1/stations/${encodeURIComponent(explicitCode.trim().toUpperCase())}`);
      const st = res?.data;
      if (st && typeof st.latitude === 'number' && typeof st.longitude === 'number') {
        const val = {
          lat: st.latitude,
          lng: st.longitude,
          stationCode: st.stationCode,
          stationName: st.stationName,
        };
        stationCoordsMemoryCache.set(key, val);
        return val;
      }
    }

    const q = rawToken.replace(/\([^)]*\)/g, '').trim();
    if (q.length >= 3) {
      const searchRes: any = await api.get(`/api/v1/stations?query=${encodeURIComponent(q)}`);
      const list: any[] = Array.isArray(searchRes?.data) ? searchRes.data : [];
      const hit = list.find((st) => typeof st?.latitude === 'number' && typeof st?.longitude === 'number');
      if (hit) {
        const val = {
          lat: hit.latitude,
          lng: hit.longitude,
          stationCode: hit.stationCode,
          stationName: hit.stationName,
        };
        stationCoordsMemoryCache.set(key, val);
        return val;
      }
    }
  } catch {
    // Ignore transient failure and negative-cache for this session
  }

  stationCoordsMemoryCache.set(key, null);
  return null;
};

export const addArticleTip = async (slug: string, tip: any): Promise<any> => {
  return api.post(`/api/v1/blogs/${encodeURIComponent(slug)}/tips`, tip);
};

export const likeArticleTip = async (slug: string, tipId: string): Promise<any> => {
  return api.post(`/api/v1/blogs/${encodeURIComponent(slug)}/tips/${encodeURIComponent(tipId)}/like`);
};

export default api;
