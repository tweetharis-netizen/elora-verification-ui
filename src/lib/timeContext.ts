/**
 * Authoritative Time & Temporal Context Utility
 * 
 * Provides trustworthy, browser-resolved local temporal context for Elora Copilot.
 * Ensures the AI receives exact, authoritative date/time metadata without hallucinations,
 * and performs application-side relative calculations for assignment deadlines.
 */

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export interface AuthoritativeTimeContext {
  /** ISO format YYYY-MM-DD in user's local timezone */
  currentDateIso: string;
  /** ISO format HH:mm:ss in user's local timezone */
  currentTimeIso: string;
  /** Human-readable formatted local date & time (e.g. "Wednesday, 19 August 2026, 11:45 PM") */
  formattedDateTime: string;
  /** Full day name (e.g. "Wednesday") */
  dayOfWeek: string;
  /** Time of day classification: morning (5-11), afternoon (12-16), evening (17-20), night (21-4) */
  timeOfDay: TimeOfDay;
  /** Resolved IANA timezone (e.g. "Asia/Singapore", "America/New_York", "UTC") */
  timezone: string;
  /** Timezone offset from UTC in minutes (same as Date.prototype.getTimezoneOffset, e.g. -480 for UTC+8) */
  timezoneOffsetMinutes: number;
}

/**
 * Safely resolves the user's timezone from standard browser/runtime APIs.
 * Falls back safely to UTC if unresolved.
 */
export function resolveSafeTimezone(overrideTimezone?: string): string {
  if (overrideTimezone && typeof overrideTimezone === 'string' && overrideTimezone.trim()) {
    try {
      // Validate that Intl accepts this timezone
      Intl.DateTimeFormat(undefined, { timeZone: overrideTimezone });
      return overrideTimezone.trim();
    } catch {
      // Invalid override, continue to browser detection
    }
  }

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === 'string' && tz.trim().length > 0) {
      return tz.trim();
    }
  } catch (err) {
    // Graceful fallback if Intl fails in restricted environments
  }

  return 'UTC';
}

/**
 * Classifies the hour of day (0-23 in local timezone) into a high-level bucket.
 */
export function classifyTimeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

/**
 * Generates authoritative local temporal context from the user's browser/system environment.
 * 
 * @param overrideDate Optional date override for testing/reproducibility
 * @param overrideTimezone Optional timezone override for testing/reproducibility
 */
export function getAuthoritativeTimeContext(
  overrideDate?: Date,
  overrideTimezone?: string
): AuthoritativeTimeContext {
  const now = overrideDate instanceof Date && !isNaN(overrideDate.getTime()) ? overrideDate : new Date();
  const timezone = resolveSafeTimezone(overrideTimezone);

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      weekday: 'long',
    });

    const parts = formatter.formatToParts(now);
    const partMap: Record<string, string> = {};
    for (const part of parts) {
      partMap[part.type] = part.value;
    }

    const year = partMap.year || `${now.getFullYear()}`;
    const month = partMap.month || `${String(now.getMonth() + 1).padStart(2, '0')}`;
    const day = partMap.day || `${String(now.getDate()).padStart(2, '0')}`;
    const hour = partMap.hour || `${String(now.getHours()).padStart(2, '0')}`;
    const minute = partMap.minute || `${String(now.getMinutes()).padStart(2, '0')}`;
    const second = partMap.second || `${String(now.getSeconds()).padStart(2, '0')}`;
    const dayOfWeek = partMap.weekday || new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'long' }).format(now);

    const monthLong = new Intl.DateTimeFormat('en-US', { timeZone: timezone, month: 'long' }).format(now);
    const time12 = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(now);

    const hourNum = parseInt(hour, 10);
    const timeOfDay = classifyTimeOfDay(isNaN(hourNum) ? now.getHours() : hourNum);

    const currentDateIso = `${year}-${month}-${day}`;
    const currentTimeIso = `${hour}:${minute}:${second}`;
    const formattedDateTime = `${dayOfWeek}, ${parseInt(day, 10)} ${monthLong} ${year}, ${time12}`;

    let timezoneOffsetMinutes = now.getTimezoneOffset();
    if (overrideTimezone) {
      try {
        const utcDate = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
        const tzDate = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
        timezoneOffsetMinutes = Math.round((utcDate.getTime() - tzDate.getTime()) / (60 * 1000));
      } catch {
        timezoneOffsetMinutes = now.getTimezoneOffset();
      }
    }

    return {
      currentDateIso,
      currentTimeIso,
      formattedDateTime,
      dayOfWeek,
      timeOfDay,
      timezone,
      timezoneOffsetMinutes,
    };
  } catch (err) {
    // Ultimate failsafe: standard local Date object
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');
    const secs = String(now.getSeconds()).padStart(2, '0');

    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    const hour12 = now.getHours() % 12 || 12;
    const ampm = now.getHours() >= 12 ? 'PM' : 'AM';

    return {
      currentDateIso: `${year}-${month}-${day}`,
      currentTimeIso: `${hours}:${mins}:${secs}`,
      formattedDateTime: `${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]} ${year}, ${hour12}:${mins} ${ampm}`,
      dayOfWeek: days[now.getDay()],
      timeOfDay: classifyTimeOfDay(now.getHours()),
      timezone: 'UTC',
      timezoneOffsetMinutes: now.getTimezoneOffset(),
    };
  }
}

/**
 * Calculates a human-readable relative deadline string in application code.
 * Examples:
 * - "Due in 2 days"
 * - "Due today at 5:00 PM"
 * - "Overdue by 3 hours"
 * - "Due tomorrow at 5:00 PM"
 * - "Overdue by 2 days"
 */
export function formatRelativeDueDate(
  dueDateInput: string | Date | number | null | undefined,
  reference?: AuthoritativeTimeContext | Date
): string {
  if (!dueDateInput) return '';

  let targetDate: Date;
  let hasExplicitTime = true;
  let dateOnlyTargetDay: string | null = null;

  if (dueDateInput instanceof Date) {
    targetDate = dueDateInput;
  } else if (typeof dueDateInput === 'number') {
    targetDate = new Date(dueDateInput);
  } else if (typeof dueDateInput === 'string') {
    const raw = dueDateInput.trim();
    if (!raw) return '';

    // Check if input is date-only (e.g. YYYY-MM-DD)
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      hasExplicitTime = false;
      dateOnlyTargetDay = raw;
      const [y, m, d] = raw.split('-').map(Number);
      targetDate = new Date(y, m - 1, d, 23, 59, 59);
    } else {
      targetDate = new Date(raw);
    }
  } else {
    return '';
  }

  if (isNaN(targetDate.getTime())) {
    return typeof dueDateInput === 'string' ? dueDateInput : '';
  }

  let now: Date;
  let timezone: string;

  if (reference instanceof Date) {
    now = reference;
    timezone = resolveSafeTimezone();
  } else if (reference && typeof reference === 'object' && 'timezone' in reference) {
    timezone = reference.timezone || resolveSafeTimezone();
    if (reference.currentDateIso && reference.currentTimeIso) {
      const offset = typeof reference.timezoneOffsetMinutes === 'number' ? reference.timezoneOffsetMinutes : 0;
      const sign = offset <= 0 ? '+' : '-';
      const absOffset = Math.abs(offset);
      const offH = String(Math.floor(absOffset / 60)).padStart(2, '0');
      const offM = String(absOffset % 60).padStart(2, '0');
      const isoWithOffset = `${reference.currentDateIso}T${reference.currentTimeIso}${sign}${offH}:${offM}`;
      const parsedNow = new Date(isoWithOffset);
      now = isNaN(parsedNow.getTime()) ? new Date() : parsedNow;
    } else {
      now = new Date();
    }
  } else {
    now = new Date();
    timezone = resolveSafeTimezone();
  }

  const formatTime = (d: Date): string => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(d);
    } catch {
      const h = d.getHours() % 12 || 12;
      const m = String(d.getMinutes()).padStart(2, '0');
      const a = d.getHours() >= 12 ? 'PM' : 'AM';
      return `${h}:${m} ${a}`;
    }
  };

  const getLocalDateString = (d: Date): string => {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(d);
      const m: Record<string, string> = {};
      for (const p of parts) m[p.type] = p.value;
      return `${m.year}-${m.month}-${m.day}`;
    } catch {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  };

  const nowDayStr = getLocalDateString(now);
  // A date-only deadline is a calendar date in the chosen timezone, not a
  // midnight/end-of-day instant in the machine's timezone (which may be UTC in CI).
  const targetDayStr = dateOnlyTargetDay ?? getLocalDateString(targetDate);

  const [ny, nm, nd] = nowDayStr.split('-').map(Number);
  const [ty, tm, td] = targetDayStr.split('-').map(Number);

  const nowMidnight = Date.UTC(ny, nm - 1, nd);
  const targetMidnight = Date.UTC(ty, tm - 1, td);

  const dayDiff = Math.round((targetMidnight - nowMidnight) / (24 * 60 * 60 * 1000));
  const diffMs = targetDate.getTime() - now.getTime();
  const diffMinutes = Math.round(diffMs / (60 * 1000));
  const diffHours = Math.round(diffMs / (60 * 60 * 1000));

  // Same day
  if (dayDiff === 0) {
    if (!hasExplicitTime) {
      return 'Due today';
    }
    if (diffMs > 0) {
      if (diffMinutes < 60) {
        return `Due in ${Math.max(1, diffMinutes)} minute${diffMinutes === 1 ? '' : 's'}`;
      }
      return `Due today at ${formatTime(targetDate)}`;
    } else {
      const absMinutes = Math.abs(diffMinutes);
      const absHours = Math.abs(diffHours);
      if (absMinutes < 60) {
        return `Overdue by ${Math.max(1, absMinutes)} minute${absMinutes === 1 ? '' : 's'}`;
      }
      return `Overdue by ${Math.max(1, absHours)} hour${absHours === 1 ? '' : 's'}`;
    }
  }

  // Tomorrow
  if (dayDiff === 1) {
    if (hasExplicitTime) {
      return `Due tomorrow at ${formatTime(targetDate)}`;
    }
    return 'Due tomorrow';
  }

  // Future (> 1 day)
  if (dayDiff > 1) {
    return `Due in ${dayDiff} days`;
  }

  // Yesterday
  if (dayDiff === -1) {
    const absHours = Math.abs(diffHours);
    if (hasExplicitTime && absHours < 24) {
      return `Overdue by ${Math.max(1, absHours)} hour${absHours === 1 ? '' : 's'}`;
    }
    return 'Overdue by 1 day';
  }

  // Past (< -1 day)
  return `Overdue by ${Math.abs(dayDiff)} days`;
}
