/**
 * The arithmetic of «نبض», kept free of the database so it can be checked on its own.
 *
 * The browser sends a heartbeat about every 30 seconds. The time between two heartbeats is
 * added to one bucket (active, idle or break). A gap longer than MAX_GAP_SECONDS means the
 * employee was offline: it is recorded as offline time and never counted as work.
 */

/** Longest gap between two heartbeats that still counts as connected time. */
export const MAX_GAP_SECONDS = 90;
/** A manager sees «انقطع الاتصال» when no heartbeat arrived for longer than this. */
export const DISCONNECTED_AFTER_SECONDS = 80;
/**
 * With several tabs open, a hidden tab reports "inactive" while the visible one is in use.
 * An inactive heartbeat this soon after an active one is still treated as active.
 */
export const ACTIVE_GRACE_SECONDS = 35;

export interface BeatInput {
  now: Date;
  lastBeatAt: Date;
  lastActiveAt?: Date | null;
  /** What the browser reported: visible and used within the idle limit. */
  reportedActive: boolean;
  onBreak: boolean;
  strictIdle: boolean;
}

export interface BeatResult {
  bucket: "active" | "idle" | "break" | "offline";
  seconds: number;
  /** Whether this heartbeat counts as activity (used for the next grace check). */
  active: boolean;
}

export function applyBeat(input: BeatInput): BeatResult {
  const gap = Math.max(0, Math.round((input.now.getTime() - input.lastBeatAt.getTime()) / 1000));
  const recentlyActive =
    !!input.lastActiveAt && (input.now.getTime() - input.lastActiveAt.getTime()) / 1000 <= ACTIVE_GRACE_SECONDS;
  const active = input.reportedActive || recentlyActive;

  if (gap > MAX_GAP_SECONDS) return { bucket: "offline", seconds: gap, active };
  if (input.onBreak) return { bucket: "break", seconds: gap, active };
  if (!input.strictIdle || active) return { bucket: "active", seconds: gap, active };
  return { bucket: "idle", seconds: gap, active };
}

/** YYYY-MM-DD of `d` in `timeZone`. */
export function dayKey(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Day of the week (0 = Sunday) of `d` in `timeZone`. */
export function weekdayOf(d: Date, timeZone: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(d);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}

export type LiveState =
  | "not_started"
  | "active"
  | "idle"
  | "break"
  | "disconnected"
  | "ended"
  | "completed";

/** What a manager sees for one employee right now. */
export function liveStateOf(
  day: { status: string; lastBeatAt: Date; lastActive: boolean; strictIdle: boolean } | null | undefined,
  now: Date
): LiveState {
  if (!day) return "not_started";
  if (day.status === "ended") return "ended";
  if (day.status === "completed") return "completed";
  if ((now.getTime() - new Date(day.lastBeatAt).getTime()) / 1000 > DISCONNECTED_AFTER_SECONDS) return "disconnected";
  if (day.status === "break") return "break";
  if (day.strictIdle && !day.lastActive) return "idle";
  return "active";
}
