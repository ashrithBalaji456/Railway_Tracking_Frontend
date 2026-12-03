export interface RunDateCandidate {
  dateStr: string;
  weekdayShort: string;
  formattedDate: string;
  relativeLabel: string;
}

export interface TrainScheduleStatus {
  hasScheduleInfo: boolean;
  activeDaysMask: boolean[]; // [Sun, Mon, Tue, Wed, Thu, Fri, Sat]
  activeDayLabels: string[];
  selectedDateFormatted: string;
  selectedWeekdayShort: string;
  runsOnSelectedDate: boolean;
  previousRun: RunDateCandidate | null;
  nextRun: RunDateCandidate | null;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_TOKENS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

/**
 * Parses any runningDays string format from RailRadar / backend DB
 * ("Daily", "Mon,Wed,Fri", "1,3,5", "1111111", "S M T W T F S") into a 7-boolean Sun..Sat mask.
 */
export function parseActiveWeekdaysMask(runningDays?: string | null): {
  known: boolean;
  mask: boolean[];
} {
  const allTrue = [true, true, true, true, true, true, true];
  if (!runningDays || !runningDays.trim()) {
    return { known: false, mask: allTrue };
  }

  const raw = runningDays.trim().toUpperCase();
  if (
    raw.includes('DAILY') ||
    raw.includes('ALL') ||
    raw.includes('LIVE DATA') ||
    raw === '1111111' ||
    raw === 'YYYYYYY'
  ) {
    return { known: true, mask: allTrue };
  }

  // 1. Named weekdays (e.g. "Mon,Tue,Wed" or "MON, FRI")
  const namedMask = WEEKDAY_TOKENS.map((tok) => raw.includes(tok));
  if (namedMask.some(Boolean)) {
    return { known: true, mask: namedMask };
  }

  // 2. 7-character binary/Y-N mask e.g. "1010100" (ISO Mon..Sun) or "YNNYNNY"
  const compact = raw.replace(/[\s,|/-]+/g, '');
  if (/^[01YN]{7}$/.test(compact)) {
    // Interpret 7-bit Indian Railway bitmask Mon..Sun -> map into Sun..Sat [6,0,1,2,3,4,5]
    const mask = [false, false, false, false, false, false, false];
    for (let i = 0; i < 7; i++) {
      const ch = compact[i];
      const on = ch === '1' || ch === 'Y';
      const jsDay = (i + 1) % 7; // Mon=1..Sat=6, Sun=0
      mask[jsDay] = on;
    }
    if (mask.some(Boolean)) {
      return { known: true, mask };
    }
  }

  // 3. Numeric list e.g. "1,2,3,4,5,6,7" or "1, 3, 5"
  const nums = raw
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => n >= 0 && n <= 7);
  if (nums.length > 0) {
    const mask = [false, false, false, false, false, false, false];
    const hasZero = nums.includes(0);
    for (const n of nums) {
      if (hasZero && n <= 6) {
        mask[n] = true; // 0=Sun..6=Sat
      } else if (n >= 1 && n <= 7) {
        // 1=Sun..7=Sat vs ISO 1=Mon..7=Sun -> Station/RailRadar uses 1=Mon..7=Sun when 7 present or ISO
        const jsDay = n % 7; // 1->Mon, ..., 6->Sat, 7->Sun(0)
        mask[jsDay] = true;
      }
    }
    if (mask.some(Boolean)) {
      return { known: true, mask };
    }
  }

  return { known: false, mask: allTrue };
}

function addDaysYmd(ymd: string, deltaDays: number): Date {
  const base = new Date(`${ymd}T12:00:00+05:30`);
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + deltaDays);
    return fallback;
  }
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base;
}

function formatYmdIst(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function getWeekdayIndexIst(date: Date): number {
  const short = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);
  const idx = WEEKDAY_SHORT.findIndex((d) => d.toLowerCase() === short.toLowerCase());
  return idx >= 0 ? idx : date.getDay();
}

function formatDisplayDateIst(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function getRelativeLabel(deltaDays: number): string {
  if (deltaDays === 0) return 'Selected date';
  if (deltaDays === -1) return '1 day before';
  if (deltaDays === 1) return '1 day after';
  return deltaDays < 0 ? `${Math.abs(deltaDays)} days before` : `in ${deltaDays} days`;
}

/**
 * Evaluates whether a train operates on selectedDateYmd, and if not,
 * computes both its most recent previous run date and upcoming next run date.
 */
export function evaluateTrainRunningSchedule(
  runningDays: string | undefined | null,
  selectedDateYmd: string
): TrainScheduleStatus {
  const { known, mask } = parseActiveWeekdaysMask(runningDays);
  const safeYmd =
    selectedDateYmd && /^\d{4}-\d{2}-\d{2}$/.test(selectedDateYmd)
      ? selectedDateYmd
      : formatYmdIst(new Date());

  const selectedDate = addDaysYmd(safeYmd, 0);
  const selectedDayIdx = getWeekdayIndexIst(selectedDate);
  const selectedDateFormatted = formatDisplayDateIst(selectedDate);
  const selectedWeekdayShort = WEEKDAY_SHORT[selectedDayIdx];
  const runsOnSelectedDate = !known || mask[selectedDayIdx];

  const activeDayLabels = WEEKDAY_SHORT.filter((_, idx) => mask[idx]);

  let previousRun: RunDateCandidate | null = null;
  let nextRun: RunDateCandidate | null = null;

  if (!runsOnSelectedDate) {
    for (let d = 1; d <= 7; d++) {
      const prevD = addDaysYmd(safeYmd, -d);
      const prevIdx = getWeekdayIndexIst(prevD);
      if (mask[prevIdx] && !previousRun) {
        previousRun = {
          dateStr: formatYmdIst(prevD),
          weekdayShort: WEEKDAY_SHORT[prevIdx],
          formattedDate: formatDisplayDateIst(prevD),
          relativeLabel: getRelativeLabel(-d),
        };
      }

      const nextD = addDaysYmd(safeYmd, d);
      const nextIdx = getWeekdayIndexIst(nextD);
      if (mask[nextIdx] && !nextRun) {
        nextRun = {
          dateStr: formatYmdIst(nextD),
          weekdayShort: WEEKDAY_SHORT[nextIdx],
          formattedDate: formatDisplayDateIst(nextD),
          relativeLabel: getRelativeLabel(d),
        };
      }
      if (previousRun && nextRun) break;
    }
  }

  return {
    hasScheduleInfo: known,
    activeDaysMask: mask,
    activeDayLabels,
    selectedDateFormatted,
    selectedWeekdayShort,
    runsOnSelectedDate,
    previousRun,
    nextRun,
  };
}
