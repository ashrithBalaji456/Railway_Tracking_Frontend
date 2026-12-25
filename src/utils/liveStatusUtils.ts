/**
 * Utility functions for reliable railway live status and departure window tracking.
 */

export interface DepartedWindowResult {
  isWithinWindow: boolean;
  elapsedMinutes: number | null;
  formattedElapsed?: string;
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST), shifted by offsetDays.
 * Never uses toISOString().split('T')[0], which drifts back 1 day between 00:00 and 05:29 IST.
 */
export function getIstDateYmd(offsetDays: number = 0): string {
  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  if (offsetDays === 0) return todayIst;
  const [y, m, d] = todayIst.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

/**
 * Shifts a YYYY-MM-DD calendar date by offsetDays without local-timezone drift.
 */
export function shiftIstDateYmd(isoYmd: string, offsetDays: number): string {
  const clean = String(isoYmd || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return getIstDateYmd(offsetDays);
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

/**
 * Extracts 24-hour clock components in Asia/Kolkata (IST) regardless of device timezone.
 */
export function getIstClockParts(date: Date = new Date()): { hours: number; minutes: number; seconds: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const pick = (t: string) => {
    const v = parseInt(parts.find((p) => p.type === t)?.value || '0', 10);
    return Number.isNaN(v) ? 0 : v;
  };
  return { hours: pick('hour') % 24, minutes: pick('minute'), seconds: pick('second') };
}

/**
 * Returns lowercase 3-letter weekday (sun..sat) for a YYYY-MM-DD calendar date in IST.
 */
export function getWeekdayCodeForIstYmd(isoYmd: string): string {
  const codes = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const clean = String(isoYmd || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return codes[new Date().getDay()];
  const [y, m, d] = clean.split('-').map(Number);
  return codes[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/**
 * Checks whether an actual departure occurred within the specified window (default 7 minutes).
 * Handles ISO timestamps with timezone, UTC/local formats, and HH:mm with midnight crossings.
 *
 * Rules:
 * 1. Requires a confirmed actual departure timestamp/time string.
 * 2. Computes the elapsed minutes between the current time and actual departure.
 * 3. Returns isWithinWindow = true ONLY when elapsedMinutes is between 0 and windowMinutes (inclusive).
 * 4. After the window passes, isWithinWindow becomes false.
 */
export function getDepartedWindowInfo(
  actualDepartureStr?: string | null,
  windowMinutes: number = 7
): DepartedWindowResult {
  if (!actualDepartureStr || typeof actualDepartureStr !== 'string') {
    return { isWithinWindow: false, elapsedMinutes: null };
  }

  const clean = actualDepartureStr.trim();
  if (!clean || clean.toLowerCase() === 'null') {
    return { isWithinWindow: false, elapsedMinutes: null };
  }

  const now = new Date();
  let depTimeMs: number | null = null;

  // Case 1: Full ISO string with date & time (e.g. 2026-10-31T14:00:00+05:30 or 2026-10-31 14:00:00)
  if (clean.includes('T') || (clean.includes('-') && clean.includes(':'))) {
    const isoNorm = clean.includes(' ') && !clean.includes('T') ? clean.replace(' ', 'T') : clean;
    const parsed = new Date(isoNorm);
    if (!isNaN(parsed.getTime())) {
      depTimeMs = parsed.getTime();
    }
  }

  // Case 2: Time-only string (e.g. "14:00", "14:00:00", "02:00 PM", "2:00 pm")
  if (depTimeMs === null && clean.includes(':')) {
    let hours = 0;
    let minutes = 0;
    let seconds = 0;
    const isPm = /pm/i.test(clean);
    const isAm = /am/i.test(clean);
    const timeOnly = clean.replace(/(am|pm)/i, '').trim();
    const parts = timeOnly.split(':').map((p) => parseInt(p, 10));

    if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      hours = parts[0];
      minutes = parts[1];
      if (parts.length >= 3 && !isNaN(parts[2])) {
        seconds = parts[2];
      }

      if (isPm && hours < 12) hours += 12;
      if (isAm && hours === 12) hours = 0;

      // Construct candidate instant in Asia/Kolkata (IST) regardless of device timezone
      const nowParts = getIstClockParts(now);
      const nowMins = nowParts.hours * 60 + nowParts.minutes + nowParts.seconds / 60;
      let candMins = hours * 60 + minutes + seconds / 60;
      // Handle midnight crossings (e.g., now 00:04, departure 23:59 -> yesterday)
      if (candMins > nowMins + 1) {
        candMins -= 1440;
      }
      depTimeMs = now.getTime() - (nowMins - candMins) * 60000;
    }
  }

  if (depTimeMs === null) {
    return { isWithinWindow: false, elapsedMinutes: null };
  }

  const diffMs = now.getTime() - depTimeMs;
  const elapsedMinutes = Math.floor(diffMs / 60000);

  // Active within window (e.g. 0 to 7 minutes inclusive)
  const isWithinWindow = elapsedMinutes >= 0 && elapsedMinutes <= windowMinutes;

  return {
    isWithinWindow,
    elapsedMinutes: elapsedMinutes >= 0 ? elapsedMinutes : null,
    formattedElapsed: elapsedMinutes >= 0 ? `${Math.floor(elapsedMinutes / 60)}h ${elapsedMinutes % 60}m ago` : undefined
  };
}

/**
 * Extracts a clean HH:mm representation for display from ISO timestamps or time strings.
 */
export function formatTimeForDisplay(tStr?: string | null): string {
  if (!tStr) return '';
  const clean = tStr.trim();
  if (clean.includes('T')) {
    const idx = clean.indexOf('T');
    return clean.substring(idx + 1, idx + 6);
  }
  if (clean.includes('-') && clean.includes(':')) {
    const parts = clean.split(' ');
    if (parts.length > 1 && parts[1].includes(':')) {
      return parts[1].substring(0, 5);
    }
  }
  if (clean.length > 5 && clean.includes(':') && !clean.toLowerCase().includes('m')) {
    return clean.substring(0, 5);
  }
  return clean;
}

/**
 * Formats train delay strictly in hours + minutes:
 * - < 0 -> 'Early 0h 5m'
 * - 0 or null -> 'On Time'
 * - > 0 -> '+0h 45m', '+18h 6m'
 */
export function formatDelayDisplay(minutes?: number | null): string {
  if (minutes == null || !Number.isFinite(Number(minutes))) return 'On Time';
  const rounded = Math.round(Number(minutes));
  if (rounded === 0) return 'On Time';
  if (rounded < 0) return `Early ${formatDelayInHours(Math.abs(rounded), { zeroText: '0h 0m' })}`;
  return formatDelayInHours(rounded, { includeSign: true, zeroText: 'On Time' });
}

/**
 * Formats delay strictly in hours + minutes (e.g., 109 -> "1h 49m", 44 -> "0h 44m").
 */
export function formatDelayInHours(
  minutes?: number | null,
  options?: { includeSign?: boolean; zeroText?: string }
): string {
  if (minutes == null || !Number.isFinite(Number(minutes))) return 'No Data';
  const rounded = Math.round(Number(minutes));
  if (rounded === 0) return options?.zeroText ?? '0h 0m (On Time)';
  if (rounded < 0) {
    const abs = Math.abs(rounded);
    const hrs = Math.floor(abs / 60);
    const remMins = abs % 60;
    return `-${hrs}h ${remMins}m`;
  }
  const hrs = Math.floor(rounded / 60);
  const remMins = rounded % 60;
  const sign = options?.includeSign ? '+' : '';
  return `${sign}${hrs}h ${remMins}m`;
}

/**
 * Formats any duration (travel time, halt time, ETA, layover) strictly in hours + minutes (e.g., 45 -> "0h 45m", 1086 -> "18h 6m").
 */
export function formatDurationInHours(minutes?: number | null, options?: { zeroText?: string }): string {
  if (minutes == null || !Number.isFinite(Number(minutes))) return options?.zeroText ?? '0h 0m';
  const rounded = Math.max(0, Math.round(Number(minutes)));
  if (rounded === 0) return options?.zeroText ?? '0h 0m';
  const hrs = Math.floor(rounded / 60);
  const remMins = rounded % 60;
  return `${hrs}h ${remMins}m`;
}

/**
 * Returns signed minute difference (actual - scheduled), wrapped into [-720, 720].
 * Negative means early (before time), positive means delayed.
 */
export function computeClockDiffMins(scheduledStr?: string | null, compareStr?: string | null): number | null {
  if (!scheduledStr || !compareStr) return null;
  const parseMins = (val: string): number | null => {
    const clean = formatTimeForDisplay(val);
    const m = clean.match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    const h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    return Number.isNaN(h) || Number.isNaN(min) ? null : h * 60 + min;
  };
  const sch = parseMins(scheduledStr);
  const cmp = parseMins(compareStr);
  if (sch == null || cmp == null) return null;
  let diff = cmp - sch;
  if (diff > 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  return diff;
}

/**
 * Returns semantic Tailwind text color class for timing & delay values.
 * Never renders green text: red for heavy delays (>= 2h), yellow/amber for delays (< 2h),
 * sky for early/before-time arrivals, and neutral slate-white for on-time.
 */
export function getDelayTextColorClass(delayMinutes?: number | null): string {
  const d = Number(delayMinutes ?? 0);
  if (!Number.isFinite(d) || d === 0) return 'text-slate-200';
  if (d < 0) return 'text-sky-300';
  if (d >= 120) return 'text-rose-400';
  return 'text-amber-400';
}

/**
 * Returns semantic pill/badge styling (bg + text + border) for timing status pills.
 * Never renders green pills for On Time or Early trains.
 */
export function getDelayBadgeClasses(delayMinutes?: number | null): string {
  const d = Number(delayMinutes ?? 0);
  if (!Number.isFinite(d) || d === 0) return 'bg-slate-900/90 text-slate-300 border-slate-700/80';
  if (d < 0) return 'bg-sky-950/60 text-sky-300 border-sky-500/40';
  if (d >= 120) return 'bg-rose-950/60 text-rose-300 border-rose-500/45';
  return 'bg-amber-950/55 text-amber-300 border-amber-500/45';
}

export interface PartialRouteStationRef {
  name: string;
  code: string | null;
  isNonRoute: boolean;
}

export interface PartialRouteOverrideInfo {
  newDestination?: PartialRouteStationRef | null;
  newSource?: PartialRouteStationRef | null;
  cancelledFrom?: { name: string; code: string | null } | null;
  cancelledTo?: { name: string; code: string | null } | null;
}

const UPPER_ACRONYMS = new Set(['SMVT', 'MGR', 'CSMT', 'DR', 'LTT', 'KCG', 'NZM', 'ANVT', 'NDLS', 'BZA', 'MAS', 'ADI', 'ASV']);

/**
 * Formats ALL-CAPS NTES station names cleanly into Title Case while keeping acronyms/codes intact.
 */
export function formatStationTitleCase(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word) => {
      const pure = word.replace(/[^A-Za-z0-9]/g, '');
      if (UPPER_ACRONYMS.has(pure.toUpperCase())) return word.toUpperCase();
      if (/^(JN|JN\.|CANTT|CITY|ROAD|HALT|CABIN|CABBIN|SOUTH|NORTH|EAST|WEST|NEW|OLD)$/i.test(pure)) {
        const mapped = pure.toUpperCase() === 'CABBIN' ? 'Cabin' : pure.charAt(0).toUpperCase() + pure.slice(1).toLowerCase();
        return word.replace(pure, mapped);
      }
      if (word.length <= 1) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function parseStationToken(rawToken?: string | null): PartialRouteStationRef | null {
  if (!rawToken) return null;
  let token = rawToken
    .replace(/\[|\]/g, '')
    .replace(/\.{2,}$/, '')
    .trim();
  if (!token) return null;

  const isNonRoute = /\(Non[- ]?Route/i.test(token);
  token = token.replace(/\(Non[- ]?Route[^)]*\)?/gi, '').trim();

  const codeMatch = token.match(/\(([A-Z0-9]{1,6})\)/i);
  const code = codeMatch ? codeMatch[1].toUpperCase() : null;
  const rawName = token.replace(/\([^)]*\)/g, '').trim();
  const name = formatStationTitleCase(rawName) || code || '';
  if (!name) return null;
  return { name, code, isNonRoute };
}

/**
 * Parses Indian Railways / NTES partial-cancellation notices across all zones to extract
 * temporary alternate New Destination or New Source stations (including non-route stations).
 */
export function parsePartialRouteOverride(rawMsg?: string | null): PartialRouteOverrideInfo | null {
  if (!rawMsg) return null;
  const clean = String(rawMsg).replace(/\[|\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  const destMatch = clean.match(
    /\bNew\s+Destination\s*:?\s*([A-Z0-9 .,'&-]+?(?:\([A-Z0-9]{1,6}\))?(?:\s*\(Non[- ]?Route[^)]*\)?)?)(?=\s*\.\s|\s*\.$|\s*,\s*(?:New|Train|Partially|Short)|\s*\||$)/i
  );
  const srcMatch = clean.match(
    /\bNew\s+(?:Source|Origin)\s*:?\s*([A-Z0-9 .,'&-]+?(?:\([A-Z0-9]{1,6}\))?(?:\s*\(Non[- ]?Route[^)]*\)?)?)(?=\s*\.\s|\s*\.$|\s*,\s*(?:New|Train|Partially|Short)|\s*\||$)/i
  );
  const spanMatch = clean.match(
    /\b(?:Partially\s+Cancelled|Short[- ]?Terminated|Short[- ]?Originated)\s+(?:from|between)\s*:?\s*([^|;]+?(?:\([A-Z0-9]{1,6}\))?)\s+(?:to|and|-)\s+([^|;]+?(?:\([A-Z0-9]{1,6}\))?)(?=\s*(?:\.\s|\.$|,|\||;|New\s+(?:Destination|Source|Origin)|Train\s+|Now\s+it|Partially|Short[- ]?|$))/i
  );

  const newDestination = destMatch ? parseStationToken(destMatch[1]) : null;
  const newSource = srcMatch ? parseStationToken(srcMatch[1]) : null;
  const fromRef = spanMatch ? parseStationToken(spanMatch[1]) : null;
  const toRef = spanMatch ? parseStationToken(spanMatch[2]) : null;

  if (!newDestination && !newSource && !(fromRef && toRef)) return null;
  return {
    newDestination,
    newSource,
    cancelledFrom: fromRef ? { name: fromRef.name, code: fromRef.code } : null,
    cancelledTo: toRef ? { name: toRef.name, code: toRef.code } : null,
  };
}

/**
 * Structures raw NTES / RailRadar disruption notices into crisp, easy-to-read sentences
 * with Title Case station names, 12-hour AM/PM clocks, and Xh Ym delay durations.
 */
export function formatCleanDisruptionMessage(rawMsg?: string | null): string {
  if (!rawMsg) return '';
  const stripped = String(rawMsg).replace(/\[|\]/g, '').replace(/\s+/g, ' ').trim();
  if (!stripped) return '';

  const formatEndpoint = (st?: { name: string; code: string | null } | null) => {
    if (!st) return '';
    return st.code ? `${st.name} (${st.code})` : st.name;
  };

  // 1. Structured Partial Cancellation (handles New Destination / New Source cleanly across any train)
  const partialInfo = parsePartialRouteOverride(stripped);
  if (partialInfo && /partial|short[- ]?terminat|short[- ]?originat|new destination|new source|new origin/i.test(stripped)) {
    const cancelSpan =
      partialInfo.cancelledFrom && partialInfo.cancelledTo
        ? `Cancelled: ${formatEndpoint(partialInfo.cancelledFrom)} → ${formatEndpoint(partialInfo.cancelledTo)}`
        : '';

    if (partialInfo.newDestination && partialInfo.newSource) {
      return `Starts from ${formatEndpoint(partialInfo.newSource)} • Ends at ${formatEndpoint(partialInfo.newDestination)}${cancelSpan ? ` • ${cancelSpan}` : ''}`;
    }
    if (partialInfo.newDestination) {
      return `Ends at ${formatEndpoint(partialInfo.newDestination)} (Temporary Terminal)${cancelSpan ? ` • ${cancelSpan}` : ''}`;
    }
    if (partialInfo.newSource) {
      return `Starts from ${formatEndpoint(partialInfo.newSource)} (Temporary Origin)${cancelSpan ? ` • ${cancelSpan}` : ''}`;
    }
    if (cancelSpan) {
      return `Partially ${cancelSpan}`;
    }
  }

  // 2. Structured Reschedule advisory (12h AM/PM + Xh Ym late)
  const reschedMatch = stripped.match(
    /start\s+from\s+(?:Train\s+Source\s*:?\s*)?([^(]+?(?:\([A-Z0-9]{1,6}\))?)\s+at\s+(\d{1,2}:\d{2})(?:\s+([0-9]{1,2}-[A-Za-z]{3}))?(?:\s*\(([^)]+)\))?(?:\s*\(Tentative\))?/i
  );
  if (reschedMatch) {
    const srcRef = parseStationToken(reschedMatch[1]);
    const time12 = formatClock12hWithDelay(reschedMatch[2], 0);
    const datePart = reschedMatch[3] ? reschedMatch[3] : '';
    let latePart = reschedMatch[4] || '';
    if (/^tentative$/i.test(latePart.trim())) {
      latePart = '';
    }
    const hmMatch = latePart.match(/(\d{1,2}):(\d{2})\s*hrs?\.?\s*late/i);
    if (hmMatch) {
      latePart = `${parseInt(hmMatch[1], 10)}h ${parseInt(hmMatch[2], 10)}m late`;
    }
    const meta = [datePart, latePart].filter(Boolean).join(' • ');
    return `Rescheduled: Starts from ${formatEndpoint(srcRef) || 'Origin'} at ${time12}${meta ? ` (${meta})` : ''}`;
  }

  // 3. Generic cleanup: tidy station(CODE) spacing, remove (Non-Route S...) / (Tentative), and normalize hrs. late
  return stripped
    .replace(/\(Non[- ]?Route[^)]*\)?/gi, '')
    .replace(/\(\s*Tentative\s*\)/gi, '')
    .replace(/\b([A-Z][A-Z .,'&-]{2,})\(([A-Z0-9]{1,6})\)/g, (_m, n, c) => `${formatStationTitleCase(n)} (${c.toUpperCase()})`)
    .replace(/\((\d{1,2}):(\d{2})\s*hrs?\.?\s*late\)/gi, (_m, h, m) => `(${parseInt(h, 10)}h ${parseInt(m, 10)}m late)`)
    .replace(/short[- ]terminated/gi, 'ends early')
    .replace(/short[- ]originated/gi, 'starts late')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Formats HH:mm or HH:mm:ss into 12h clock (e.g. "15:46" -> "3:46 PM") and optionally adds delay minutes.
 */
export function formatClock12hWithDelay(
  timeStr?: string | null,
  delayMinutes?: number | null
): string {
  if (!timeStr) return '--';
  const clean = formatTimeForDisplay(timeStr);
  const match = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return clean;
  let totalMins = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  if (delayMinutes != null && Number.isFinite(Number(delayMinutes))) {
    totalMins += Math.round(Number(delayMinutes));
  }
  totalMins = ((totalMins % 1440) + 1440) % 1440;
  const h24 = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}


