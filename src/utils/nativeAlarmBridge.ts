import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeAlarmPermissions {
  notifications: boolean;
  overlay: boolean;
  exactAlarm: boolean;
  fullScreenIntent?: boolean;
  location?: boolean;
  batteryOptimization?: boolean;
}

export interface NativeAlarmPluginInterface {
  scheduleExactAlarm(options: {
    seconds: number;
    title?: string;
    body?: string;
    trainNumber?: string;
    trainName?: string;
    stationName?: string;
    stationCode?: string;
    platform?: string;
  }): Promise<{
    scheduled: boolean;
    triggerAtMillis: number;
    seconds: number;
  }>;
  cancelAlarm(options?: { trainNumber?: string; stationCode?: string }): Promise<{ cancelled: boolean }>;
  cancelAdaptiveStationAlarm(options: { trainNumber: string; stationCode: string }): Promise<{ cancelled: boolean }>;
  getActiveAlarms(): Promise<{ alarms: any[] }>;
  armAdaptiveStationAlarm(options: {
    trainNumber: string;
    stationCode: string;
    stationName?: string;
    triggerMinutes?: number;
    expectedArrival?: string;
    scheduledTime?: string;
    distanceKm?: number;
    trainName?: string;
    journeyDate?: string;
    arrivalDayOffset?: number;
    backendUrl?: string;
    backupEmail?: string;
  }): Promise<{
    armed: boolean;
    trainNumber: string;
    stationCode: string;
    triggerMinutes: number;
  }>;
  setCustomAlarmAudio(options: { base64: string }): Promise<{ saved: boolean; path: string; size: number }>;
  startCustomAudioUpload(): Promise<{ ready: boolean }>;
  appendCustomAudioChunk(options: { chunk: string; isLast: boolean }): Promise<{ saved: boolean; isComplete: boolean; size?: number; currentSize?: number }>;
  clearCustomAlarmAudio(): Promise<{ cleared: boolean }>;
  startAlarm(options?: {
    title?: string;
    body?: string;
    trainNumber?: string;
    trainName?: string;
    stationName?: string;
    stationCode?: string;
    platform?: string;
    triggerMinutes?: number;
    backupEmail?: string;
  }): Promise<{ started: boolean }>;
  stopAlarm(): Promise<{ stopped: boolean }>;
  isAlarmPlaying(): Promise<{ isPlaying: boolean }>;
  isAlarmRinging(): Promise<{
    isRinging: boolean;
    alarmId?: string;
    trainNumber?: string;
    trainName?: string;
    stationName?: string;
    stationCode?: string;
    triggerMinutes?: number;
    expectedArrival?: string;
  }>;
  snoozeAlarm(options?: { minutes?: number; trainNumber?: string; stationCode?: string }): Promise<{
    snoozed: boolean;
    snoozeMinutes: number;
    nextTriggerMillis: number;
  }>;
  checkPermissions(): Promise<NativeAlarmPermissions>;
  requestFullScreenIntentPermission(): Promise<{ opened?: boolean; alreadyGranted?: boolean }>;
  requestExactAlarmPermission(): Promise<{ opened?: boolean; alreadyGranted?: boolean }>;
  requestOverlayPermission(): Promise<{ openedSettings?: boolean; alreadyGranted?: boolean }>;
  requestBatteryOptimizationExemption(): Promise<{ openedSettings?: boolean; alreadyGranted?: boolean }>;
  ensureLocationPermission(): Promise<{ granted: boolean }>;
  startNativeGpsWatch(): Promise<{ started: boolean; permissionDenied?: boolean }>;
  getNativeGpsLocation(): Promise<{
    hasFix: boolean;
    permissionDenied?: boolean;
    latitude?: number;
    longitude?: number;
    speed?: number | null;
    bearing?: number | null;
    accuracy?: number | null;
    provider?: string;
    timestamp?: number;
  }>;
  stopNativeGpsWatch(): Promise<{ stopped: boolean }>;
  requestNotificationPermission(): Promise<{ requested: boolean }>;
  openNotificationSettings(): Promise<{ opened: boolean }>;
  sendTestNotification(options: { title?: string; body?: string; id?: number }): Promise<{ sent: boolean }>;
  startNativeMetroTracking(options: {
    routeJson: string;
    currentIndex?: number;
    wakeAlarmEnabled?: boolean;
    wakeTriggerMode?: 'ON_LEAVE_PREV' | 'AT_PREV_STOP';
    simMode?: boolean;
    simSpeed?: number;
    simProgress?: number;
    preserveFiredKeys?: boolean;
  }): Promise<{ started: boolean }>;
  syncNativeMetroProgress(options: {
    currentIndex?: number;
    firedKey?: string;
    wakeAlarmEnabled?: boolean;
    wakeTriggerMode?: 'ON_LEAVE_PREV' | 'AT_PREV_STOP';
    simSpeed?: number;
    simActive?: boolean;
    simProgress?: number;
  }): Promise<{ synced: boolean }>;
  getNativeMetroState(): Promise<{
    active: boolean;
    simMode: boolean;
    simActive: boolean;
    currentIndex: number;
    simProgress: number;
    simSpeed: number;
    firedKeys: string;
  }>;
  stopNativeMetroTracking(): Promise<{ stopped: boolean }>;
  setOnboardGpsAlarmState(options: { trainNumber: string; active: boolean; stationsJson?: string }): Promise<{ updated: boolean }>;
}

const NativeAlarm = registerPlugin<NativeAlarmPluginInterface>('NativeAlarm');

/**
 * Universal Native Invoker:
 * Directly calls Capacitor's native bridge (cap.nativePromise), bypassing
 * any PluginHeaders registration desync or reflection delays on Android.
 */
const callNative = async <T = any>(methodName: string, options: any = {}): Promise<T> => {
  const win = typeof window !== 'undefined' ? (window as any) : null;
  const cap = win?.Capacitor;

  // 1. Direct native bridge call via nativePromise (Primary JNI channel)
  if (cap && typeof cap.nativePromise === 'function') {
    return await cap.nativePromise('NativeAlarm', methodName, options);
  }

  // 2. Direct plugin instance from window.Capacitor.Plugins
  if (cap?.Plugins?.NativeAlarm && typeof cap.Plugins.NativeAlarm[methodName] === 'function') {
    return await cap.Plugins.NativeAlarm[methodName](options);
  }

  // 3. Registered plugin proxy fallback
  if (NativeAlarm && typeof (NativeAlarm as any)[methodName] === 'function') {
    return await (NativeAlarm as any)[methodName](options);
  }

  throw new Error(`NativeAlarm.${methodName} is not available on this platform.`);
};

export const isNativeApp = (): boolean => {
  return Capacitor.isNativePlatform();
};

export const scheduleNativeAlarm = async (
  seconds: number,
  title: string = '🌅 RailTrack Wake-Up Alarm!',
  body: string = 'Your train departure alarm is ringing now! Tap to open.',
  extra?: {
    trainNumber?: string;
    trainName?: string;
    stationName?: string;
    stationCode?: string;
    platform?: string;
  }
) => {
  if (isNativeApp()) {
    return await callNative<{ scheduled: boolean; triggerAtMillis: number; seconds: number }>(
      'scheduleExactAlarm',
      { seconds, title, body, ...(extra || {}) }
    );
  }
  return null;
};

export const cancelNativeAlarm = async (options?: { trainNumber?: string; stationCode?: string }) => {
  if (isNativeApp()) {
    try {
      return await callNative<{ cancelled: boolean }>('cancelAlarm', options || {});
    } catch (e) {
      console.warn('Could not cancel native alarm:', e);
    }
  }
  return null;
};

export const cancelAdaptiveStationAlarm = async (trainNumber: string, stationCode: string) => {
  if (isNativeApp()) {
    try {
      return await callNative<{ cancelled: boolean }>('cancelAdaptiveStationAlarm', { trainNumber, stationCode });
    } catch (e) {
      console.warn('Could not cancel adaptive station alarm:', e);
    }
  }
  return null;
};

export const getNativeActiveAlarms = async () => {
  if (isNativeApp()) {
    try {
      const res = await callNative<{ alarms: any[] }>('getActiveAlarms');
      return res?.alarms || [];
    } catch (e) {
      console.warn('Could not retrieve active native alarms:', e);
    }
  }
  return [];
};

export const armAdaptiveNativeAlarm = async (options: {
  trainNumber: string;
  stationCode: string;
  stationName?: string;
  platform?: string;
  triggerMinutes?: number;
  expectedArrival?: string;
  scheduledTime?: string;
  distanceKm?: number;
  currentDistanceKm?: number;
  trainName?: string;
  journeyDate?: string;
  arrivalDayOffset?: number;
  backendUrl?: string;
  backupEmail?: string;
  stationDistances?: Record<string, number>;
}) => {
  if (isNativeApp()) {
    try {
      const defaultBackend = import.meta.env.VITE_API_BASE_URL || 'https://railway-tracking-backend-gwa2.onrender.com';
      return await callNative('armAdaptiveStationAlarm', {
        ...options,
        backendUrl: options.backendUrl || defaultBackend
      });
    } catch (e) {
      console.warn('Could not arm adaptive native alarm:', e);
    }
  }
  return null;
};

export const updateNativeTrainDistance = async (distanceKm: number) => {
  if (isNativeApp() && distanceKm != null && distanceKm > 0) {
    try {
      return await callNative('updateCurrentDistance', { distanceKm });
    } catch (e) {
      console.warn('Could not update native train distance:', e);
    }
  }
  return null;
};

export const saveNativeRefreshToken = async (token: string): Promise<boolean> => {
  if (!isNativeApp() || !token || !token.trim()) return false;
  try {
    const res = await callNative('saveSecureRefreshToken', { token: token.trim() });
    return Boolean(res?.saved);
  } catch (e) {
    console.warn('Could not save refresh token to Android Keystore:', e);
    return false;
  }
};

export const getNativeRefreshToken = async (): Promise<string | null> => {
  if (!isNativeApp()) return null;
  try {
    const res = await callNative('getSecureRefreshToken', {});
    return res?.token && String(res.token).trim() ? String(res.token).trim() : null;
  } catch {
    return null;
  }
};

export const clearNativeRefreshToken = async (): Promise<void> => {
  if (!isNativeApp()) return;
  try {
    await callNative('clearSecureRefreshToken', {});
  } catch {
    // Ignore cleanup errors
  }
};

export const startNativeAlarm = async (options?: {
  title?: string;
  body?: string;
  trainNumber?: string;
  trainName?: string;
  stationName?: string;
  stationCode?: string;
  platform?: string;
  triggerMinutes?: number;
  backupEmail?: string;
}) => {
  if (isNativeApp()) {
    try {
      return await callNative<{ started: boolean }>('startAlarm', options || {});
    } catch (e) {
      console.warn('Could not start native alarm:', e);
    }
  }
  return null;
};

export const stopNativeAlarm = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{ stopped: boolean }>('stopAlarm');
    } catch (e) {
      console.warn('Could not stop native alarm:', e);
    }
  }
  return null;
};

export const checkNativeAlarmRinging = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{
        isRinging: boolean;
        trainNumber?: string;
        trainName?: string;
        stationName?: string;
        stationCode?: string;
        platform?: string;
        triggerMinutes?: number;
        expectedArrival?: string;
      }>('isAlarmRinging');
    } catch (e) {
      console.warn('Could not check native alarm ringing state:', e);
    }
  }
  return { isRinging: false };
};

export const snoozeNativeAlarm = async (minutes: number = 5, options?: { trainNumber?: string; stationCode?: string }) => {
  if (isNativeApp()) {
    try {
      return await callNative<{
        snoozed: boolean;
        snoozeMinutes: number;
        nextTriggerMillis: number;
      }>('snoozeAlarm', { minutes, ...options });
    } catch (e) {
      console.warn('Could not snooze native alarm:', e);
    }
  }
  return null;
};

export const syncCustomAudioToNative = async (blob: Blob): Promise<boolean> => {
  if (!isNativeApp()) return false;
  try {
    // 1. Initialize fresh temp file on native Android storage
    await callNative('startCustomAudioUpload');

    // 2. Stream chunk-by-chunk using native browser Blob.slice & FileReader (C++ hardware encoding)
    const totalBytes = blob.size;
    const CHUNK_SIZE = 128 * 1024; // 128 KB chunks
    let offset = 0;

    while (offset < totalBytes) {
      const end = Math.min(offset + CHUNK_SIZE, totalBytes);
      const chunkBlob = blob.slice(offset, end);
      const isLast = end >= totalBytes;

      const chunkBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const res = (reader.result as string) || '';
          const b64 = res.includes(',') ? res.split(',')[1] : res;
          resolve(b64);
        };
        reader.onerror = () => reject(new Error('FileReader slice read error'));
        reader.readAsDataURL(chunkBlob);
      });

      await callNative('appendCustomAudioChunk', {
        chunk: chunkBase64,
        isLast
      });

      offset = end;
    }

    console.log(`[NativeAlarmBridge] Successfully streamed full ${totalBytes} bytes (${(totalBytes / 1024).toFixed(1)} KB) of custom alarm audio to Android native storage!`);
    return true;
  } catch (err) {
    console.warn('[NativeAlarmBridge] Failed streaming chunked custom audio to native:', err);
    return false;
  }
};

export const clearNativeCustomAudio = async () => {
  if (isNativeApp()) {
    try {
      await callNative('clearCustomAlarmAudio');
    } catch (err) {
      console.warn('Failed to clear native custom audio:', err);
    }
  }
};

export const checkNativeAlarmPermissions = async (): Promise<NativeAlarmPermissions | null> => {
  if (isNativeApp()) {
    try {
      return await callNative<NativeAlarmPermissions>('checkPermissions');
    } catch (e) {
      console.warn('Error checking native permissions:', e);
    }
  }
  return null;
};

export const requestNativeFullScreenIntentPermission = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{ opened?: boolean; alreadyGranted?: boolean }>(
        'requestFullScreenIntentPermission'
      );
    } catch (e) {
      console.warn('Error requesting full-screen intent permission:', e);
    }
  }
  return null;
};

export const requestNativeExactAlarmPermission = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{ opened?: boolean; alreadyGranted?: boolean }>(
        'requestExactAlarmPermission'
      );
    } catch (e) {
      console.warn('Error requesting exact alarm permission:', e);
    }
  }
  return null;
};

export const requestNativeOverlayPermission = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{ openedSettings?: boolean; alreadyGranted?: boolean }>(
        'requestOverlayPermission'
      );
    } catch (e) {
      console.warn('Error requesting overlay permission:', e);
    }
  }
  return null;
};

export const requestNativeBatteryOptimizationExemption = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{ openedSettings?: boolean; alreadyGranted?: boolean }>(
        'requestBatteryOptimizationExemption'
      );
    } catch (e) {
      console.warn('Error requesting battery optimization exemption:', e);
    }
  }
  return null;
};

export const ensureNativeLocationPermission = async (): Promise<boolean> => {
  if (!isNativeApp()) return true;
  try {
    const res = await callNative<{ granted: boolean }>('ensureLocationPermission');
    return Boolean(res?.granted);
  } catch (e) {
    console.warn('Error requesting native location permission:', e);
    return false;
  }
};

export const startNativeGpsWatch = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<{ started: boolean; permissionDenied?: boolean }>('startNativeGpsWatch');
  } catch (e) {
    console.warn('Error starting native GPS watch:', e);
    return null;
  }
};

export const getNativeGpsLocation = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<{
      hasFix: boolean;
      permissionDenied?: boolean;
      latitude?: number;
      longitude?: number;
      speed?: number | null;
      bearing?: number | null;
    }>('getNativeGpsLocation');
  } catch {
    return null;
  }
};

export const stopNativeGpsWatch = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<{ stopped: boolean }>('stopNativeGpsWatch');
  } catch {
    return null;
  }
};

export const requestNativeNotificationPermission = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{ requested: boolean }>('requestNotificationPermission');
    } catch (e) {
      console.warn('Error requesting notification permission:', e);
    }
  }
  return null;
};

export const openNativeNotificationSettings = async () => {
  if (isNativeApp()) {
    try {
      return await callNative<{ opened: boolean }>('openNotificationSettings');
    } catch (e) {
      console.warn('Error opening notification settings:', e);
    }
  }
  return null;
};

export const triggerTestNotification = async (title?: string, body?: string, id?: number): Promise<boolean> => {
  if (isNativeApp()) {
    try {
      await callNative<{ sent: boolean }>('sendTestNotification', {
        title: title || '🔔 RailTrack Notification Test',
        body: body || 'Real-time train delay alerts and departure alarms are operational on your device!',
        ...(id !== undefined ? { id } : {})
      });
      return true;
    } catch (e) {
      console.warn('Native test notification error:', e);
      throw e;
    }
  }
  return false;
};

/**
 * Sends an expandable head-up status-bar notification on Android Capacitor (with Notification API fallback on Web).
 */
export const sendPhoneNotification = async (
  title: string,
  body: string,
  id = 7702
): Promise<boolean> => {
  if (isNativeApp()) {
    try {
      await callNative<{ sent: boolean }>('sendTestNotification', { title, body, id });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
      return true;
    } catch {
      return false;
    }
  }
  return false;
};

export const startNativeMetroTracking = async (
  routePayload: unknown,
  currentIndex = 0,
  wakeAlarmEnabled = true,
  wakeTriggerMode: 'ON_LEAVE_PREV' | 'AT_PREV_STOP' = 'ON_LEAVE_PREV',
  simOptions?: {
    simMode?: boolean;
    simSpeed?: number;
    simProgress?: number;
    preserveFiredKeys?: boolean;
  }
) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<{ started: boolean }>('startNativeMetroTracking', {
      routeJson: JSON.stringify(routePayload),
      currentIndex,
      wakeAlarmEnabled,
      wakeTriggerMode,
      ...(simOptions ?? {}),
    });
  } catch (e) {
    console.warn('Could not start native background Metro service:', e);
    return null;
  }
};

export const syncNativeMetroProgress = async (
  currentIndex: number,
  firedKey?: string,
  wakeAlarmEnabled?: boolean,
  wakeTriggerMode?: 'ON_LEAVE_PREV' | 'AT_PREV_STOP',
  simOptions?: {
    simSpeed?: number;
    simActive?: boolean;
    simProgress?: number;
  }
) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<{ synced: boolean }>('syncNativeMetroProgress', {
      currentIndex,
      ...(firedKey ? { firedKey } : {}),
      ...(wakeAlarmEnabled !== undefined ? { wakeAlarmEnabled } : {}),
      ...(wakeTriggerMode ? { wakeTriggerMode } : {}),
      ...(simOptions ?? {}),
    });
  } catch {
    return null;
  }
};

export const getNativeMetroState = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<{
      active: boolean;
      simMode: boolean;
      simActive: boolean;
      currentIndex: number;
      simProgress: number;
      simSpeed: number;
      firedKeys: string;
    }>('getNativeMetroState');
  } catch {
    return null;
  }
};

export const stopNativeMetroTracking = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<{ stopped: boolean }>('stopNativeMetroTracking');
  } catch {
    return null;
  }
};

export const setOnboardGpsAlarmState = async (
  trainNumber: string,
  active: boolean,
  stations?: Array<{ code: string; name: string; lat: number; lng: number; distanceKm: number }>
) => {
  if (!isNativeApp() || !trainNumber) return null;
  try {
    return await callNative<{ updated: boolean }>('setOnboardGpsAlarmState', {
      trainNumber,
      active,
      ...(stations && stations.length > 0 ? { stationsJson: JSON.stringify(stations) } : {}),
    });
  } catch {
    return null;
  }
};
