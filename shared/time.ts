const two = (n: number) => String(n).padStart(2, "0");

/** Minutes a zone is ahead of UTC at a moment. */
function offsetAt(at: number, timeZone: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(at / 60_000) * 60_000) / 60_000;
}

/** "2027-01-20T19:00" on the clocks of a zone, as ISO 8601 with that zone's offset then. */
export function withOffset(local: string, timeZone: string): string {
  const wall = Date.parse(`${local.slice(0, 16)}:00Z`);
  const offset = offsetAt(wall - offsetAt(wall, timeZone) * 60_000, timeZone), size = Math.abs(offset);
  return `${local.slice(0, 16)}:00${offset < 0 ? "-" : "+"}${two(Math.floor(size / 60))}:${two(size % 60)}`;
}
/** The other way: what the clocks of a zone show, for a date and time field. */
export function onClock(iso: string | number, timeZone: string): string {
  const at = typeof iso === "number" ? iso : Date.parse(iso);
  return new Date(at + offsetAt(at, timeZone) * 60_000).toISOString().slice(0, 16);
}
/** `hour` o'clock in a zone, some days from now. */
export const zoned = (now: number, days: number, hour: number, timeZone: string) =>
  withOffset(`${onClock(now + days * 86400_000, timeZone).slice(0, 10)}T${String(hour).padStart(2, "0")}:00`, timeZone);
