// Dates in the form. A club in France reads and writes times in Paris, whatever the server's zone,
// so a `datetime-local` value (no zone) is a Paris wall-clock time, and the database stores UTC.

const ZONE = 'Europe/Paris';

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** The wall-clock time in Paris at this instant, as if it were UTC. */
function parisWallClock(instant: Date): number {
  const get = (type: string) =>
    Number(formatter.formatToParts(instant).find((part) => part.type === type)!.value);
  return Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
}

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * Reads a `YYYY-MM-DDTHH:mm` value as Paris time. Blank is null; anything else that is not a real
 * date and time gives `undefined`. A time that does not exist (the hour skipped when the clocks go
 * forward) is read as the hour after.
 */
export function parseParisDateTime(value: string): Date | null | undefined {
  const text = value.trim();
  if (text === '') return null;
  const match = PATTERN.exec(text);
  if (!match) return undefined;

  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wall);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return undefined;
  }

  // The offset can differ between the guess and the answer around a clock change: refine once.
  let instant = new Date(wall - (parisWallClock(new Date(wall)) - wall));
  instant = new Date(wall - (parisWallClock(instant) - instant.getTime()));
  return instant;
}

/** The value of a `datetime-local` input for this instant, in Paris time. Null gives ''. */
export function formatParisDateTime(instant: Date | null): string {
  if (!instant) return '';
  return new Date(parisWallClock(instant)).toISOString().slice(0, 16);
}
