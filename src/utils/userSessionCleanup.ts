/**
 * Storage scoping keeps guest data and signed-in user data completely separated:
 * - Guest (logged out): `guest_<key>` — NEVER wiped on login or logout.
 * - Signed-in user: `u_<userId>_<key>` (mirrored to PostgreSQL) — wiped on logout / 401
 *   so no private account data leaks to guests or other users on the same device.
 * Device-only hardware prefs (custom ringtones, alarms, language) stay unscoped.
 */
import { clearNativeRefreshToken } from './nativeAlarmBridge';

const AUTH_AND_SENSITIVE_KEYS = [
  'accessToken',
  'username',
  'email',
  'userId',
  'roles',
  'whatsapp_phone',
];

const LEGACY_UNSCOPED_USER_KEYS = [
  'rail_pnr_history',
  'rail_liked_tips',
  'rail_tracker_saved_stories',
  'rail_search_history',
];

export function getStorageScopePrefix(): string {
  try {
    const token = localStorage.getItem('accessToken');
    const userId = localStorage.getItem('userId');
    if (token && userId && userId.trim()) {
      return `u_${userId.trim()}_`;
    }
  } catch {
    // Fallback to guest scope
  }
  return 'guest_';
}

export function scopedKey(baseKey: string): string {
  return `${getStorageScopePrefix()}${baseKey}`;
}

export function clearSessionAndUserLocalData(): void {
  try {
    for (const key of AUTH_AND_SENSITIVE_KEYS) {
      localStorage.removeItem(key);
    }
    for (const key of LEGACY_UNSCOPED_USER_KEYS) {
      localStorage.removeItem(key);
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      // NEVER touch `guest_*` keys! Wipe only signed-in `u_<id>_*` and legacy unscoped caches.
      if (k.startsWith('u_') || k.startsWith('rail_story_') || k.startsWith('rail_article_tips_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
    clearNativeRefreshToken().catch(() => {});
    window.dispatchEvent(new CustomEvent('search-history-updated'));
    window.dispatchEvent(new CustomEvent('rail-auth-changed'));
  } catch {
    // Ignore storage errors in restricted webviews
  }
}

export function notifyAuthChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent('rail-auth-changed'));
  } catch {
    // Ignore
  }
}
