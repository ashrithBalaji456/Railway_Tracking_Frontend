/**
 * Utility functions for reliable railway live status and departure window tracking.
 */

export interface DepartedWindowResult {
  isWithinWindow: boolean;
  elapsedMinutes: number | null;
  formattedElapsed?: string;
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

      // Construct a Date object for today in user's local timezone (IST)
      const candidateDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, seconds);

      // Handle midnight crossings:
      // If candidateDate is in the future compared to now (e.g., now is 00:04, departure was 23:59),
      // candidateDate must have been yesterday.
      if (candidateDate.getTime() > now.getTime() + 60000) {
        candidateDate.setDate(candidateDate.getDate() - 1);
      }
      depTimeMs = candidateDate.getTime();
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


