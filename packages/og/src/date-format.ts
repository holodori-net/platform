// One way to write dates and times across the site (canvas note
// rules-datetime): "2026/12/05 18:21", 24-hour and zero-padded, "2026/12/05"
// where only the day matters, and "01/12" for a birthday, which has no year.
// Every language uses the same form.

/**
 * The time zone of texts drawn on the server for anyone to read, such as link
 * previews and their images: Taiwan (UTC+8).
 */
export const shareTimeZone = 'Asia/Taipei';

/**
 * `Intl` options that write the site's form in the `ja-JP` locale, whose
 * numeric pattern is exactly `yyyy/MM/dd HH:mm`. `<NuxtTime>` takes options
 * rather than a pattern, so components that let the browser pick its own time
 * zone use these.
 */
export const timeLocale = 'ja-JP';
export const dateOptions = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
} as const satisfies Intl.DateTimeFormatOptions;
export const dateTimeOptions = {
  ...dateOptions,
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
} as const satisfies Intl.DateTimeFormatOptions;

function parts(
  value: Date | number | string,
  timeZone: string | undefined,
): Record<string, string> {
  const found: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat('en-US', {
    ...dateTimeOptions,
    timeZone,
  }).formatToParts(new Date(value)))
    found[part.type] = part.value;
  return found;
}

/**
 * "2026/12/05" in a time zone, or in the runtime's own without one.
 * @param value - An ISO time, a timestamp or a date.
 * @param timeZone - An IANA time zone.
 */
export function formatDate(
  value: Date | number | string,
  timeZone?: string,
): string {
  const { day, month, year } = parts(value, timeZone);
  return `${year}/${month}/${day}`;
}

/**
 * "2026/12/05 18:21" in a time zone, or in the runtime's own without one.
 * @param value - An ISO time, a timestamp or a date.
 * @param timeZone - An IANA time zone.
 */
export function formatDateTime(
  value: Date | number | string,
  timeZone?: string,
): string {
  const { hour, minute } = parts(value, timeZone);
  return `${formatDate(value, timeZone)} ${hour}:${minute}`;
}

/**
 * "01/12", a day that comes back every year, such as a birthday.
 * @param month - 1 to 12.
 * @param day - 1 to 31.
 */
export function formatMonthDay(month: number, day: number): string {
  return `${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`;
}
