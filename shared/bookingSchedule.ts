// Saskatoon observes CST year-round. Do not use the browser/server's local timezone.
const dayMs = 86_400_000;
const minuteMs = 60_000;
export const MAX_BOOKING_SLOTS = 200;
export const BOOKING_HORIZON_DAYS = 60;
export const BOOKING_DURATIONS = [30, 45, 60, 90, 120, 180, 240] as const;
export const BOOKING_GAPS = [0, 15, 30, 60] as const;
export type ScheduleDates = { mode: "dates"; dates: string[] } |
  { mode: "weekly"; from: string; through: string; weekdays: number[] };
export type BookingSchedule = ScheduleDates & {
  start: string; end: string; duration: number; gap: number;
};
export type BookingWindow = { startAt: Date; endAt: Date };
export function saskatoonDate(date: Date): string {
  return new Date(date.getTime() - 6 * 3600000).toISOString().slice(0, 10);
}
export function localDateBounds(date: string): { startAt: Date; endAt: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Choose a valid date.");
  const startAt = new Date(date + "T00:00:00-06:00");
  if (!Number.isFinite(startAt.getTime()) || saskatoonDate(startAt) !== date) throw new Error("Choose a valid date.");
  return { startAt, endAt: new Date(startAt.getTime() + dayMs) };
}
function minutes(time: string): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Choose valid start and end times.");
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
export function validBookingWindow(start: Date, end: Date, now: Date): boolean {
  const a = start.getTime(), duration = end.getTime() - a;
  return Number.isFinite(a) && a >= now.getTime() + 60 * minuteMs &&
    a <= now.getTime() + BOOKING_HORIZON_DAYS * dayMs && duration >= 30 * minuteMs &&
    duration <= 240 * minuteMs;
}
export function planBookingSchedule(schedule: BookingSchedule, now = new Date()): BookingWindow[] {
  const { start, end, duration, gap } = schedule;
  const from = minutes(start), to = minutes(end);
  if (!BOOKING_DURATIONS.some(v => v === duration) || !BOOKING_GAPS.some(v => v === gap))
    throw new Error("Choose a supported appointment duration and break.");
  if (to - from < duration) throw new Error("The daily time window must fit at least one appointment.");
  const today = saskatoonDate(now), last = saskatoonDate(new Date(now.getTime() + BOOKING_HORIZON_DAYS * dayMs));
  const checkedDay = (date: string) => {
    const {startAt} = localDateBounds(date);
    if (date < today || date > last) throw new Error("Choose dates within the next 60 days.");
    return startAt.getTime();
  };
  let dates: number[];
  if (schedule.mode === "dates") {
    if (!schedule.dates.length || schedule.dates.length > 61) throw new Error("Select at least one date, within 60 days.");
    dates = [...new Set(schedule.dates.map(checkedDay))].sort((a,b) => a-b);
  } else {
    const first = checkedDay(schedule.from), lastDay = checkedDay(schedule.through);
    if (lastDay < first) throw new Error("The last date must be on or after the first date.");
    if (!schedule.weekdays.length || schedule.weekdays.some(d => !Number.isInteger(d) || d < 0 || d > 6))
      throw new Error("Select at least one weekday.");
    dates = [];
    for (let day = first; day <= lastDay; day += dayMs) {
      if (schedule.weekdays.includes(new Date(day - 6 * 3600000).getUTCDay())) dates.push(day);
    }
    if (!dates.length) throw new Error("No selected weekdays fall within this date range.");
  }
  const windows: BookingWindow[] = [];
  for (const day of dates) {
    for (let m = from; m + duration <= to; m += duration + gap) {
      const startAt = new Date(day + m * minuteMs), endAt = new Date(day + (m + duration) * minuteMs);
      if (!validBookingWindow(startAt, endAt, now)) throw new Error("All appointments must start at least one hour ahead, within 60 days.");
      windows.push({ startAt, endAt });
      if (windows.length > MAX_BOOKING_SLOTS) throw new Error("Publish at most 200 appointments at a time. Shorten your date range.");
    }
  }
  return windows;
}
