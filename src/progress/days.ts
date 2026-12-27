/** Days as texts, "2026-12-27", and the weeks they are in. */

const DAY_MS = 86_400_000;

/** The day of a moment, by the player's own calendar. */
export function dayOf(moment: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
}

export const today = (): string => dayOf(new Date());

const readDay = (day: string): Date => new Date(`${day}T00:00:00Z`);

export const isDay = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(readDay(text).getTime());

/** Days since 1970: for whatever goes round day by day. */
export const dayNumber = (day: string): number => Math.floor(readDay(day).getTime() / DAY_MS);

export const addDays = (day: string, by: number): string => new Date(readDay(day).getTime() + by * DAY_MS).toISOString().slice(0, 10);

/** "27 December", and with the day of the week "Sunday 27 December". */
export function dayWords(day: string, weekday = false): string {
  return readDay(day).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(weekday ? { weekday: 'long' } : {}) });
}

/** The week of a day, from Monday to Sunday. */
export function weekOf(day: string): readonly string[] {
  const monday = addDays(day, -((readDay(day).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Weeks without a gap among the days that were played: each is a line in the calendar. */
export function fullWeeks(days: Readonly<Record<string, unknown>>): number {
  const mondays = new Set(Object.keys(days).filter(isDay).map((d) => weekOf(d)[0] as string));
  return [...mondays].filter((monday) => weekOf(monday).every((d) => days[d])).length;
}
