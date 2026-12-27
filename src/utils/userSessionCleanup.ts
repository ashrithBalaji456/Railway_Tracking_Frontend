/**
 * Clears auth tokens and all account-tied localStorage caches on logout / 401
 * so a second user (or guest) on the same device never inherits the prior user's
 * PNR history, bookmarks, search history, liked tips, or WhatsApp number.
 * Device-local hardware prefs (custom ringtones) remain untouched.
 */
const USER_SCOPED_KEYS = [
  'accessToken',
  'username',
  'email',
  'userId',
  'roles',
  'whatsapp_phone',
  'rail_pnr_history',
  'rail_liked_tips',
  'rail_tracker_saved_stories',
  'rail_search_history',
];

export function clearSessionAndUserLocalData(): void {
  try {
    for (const key of USER_SCOPED_KEYS) {
      localStorage.removeItem(key);
    }
    const dynamicKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('rail_story_') || k.startsWith('rail_article_tips_'))) {
        dynamicKeys.push(k);
      }
    }
    for (const k of dynamicKeys) {
      localStorage.removeItem(k);
    }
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
