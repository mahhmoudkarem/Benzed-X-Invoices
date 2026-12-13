/** Today's local date as yyyy-mm-dd. */
export function todayIso(): string {
  return toIsoDate(new Date());
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parses yyyy-mm-dd as a local date (no timezone shift). */
export function parseIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isValidIsoDate(iso: string): boolean {
  return parseIsoDate(iso) !== null;
}

const arFormatter = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const enFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

/** "26 نوفمبر 2026" */
export function formatDateAr(iso: string): string {
  const d = parseIsoDate(iso) ?? (iso ? new Date(iso) : null);
  return d && !Number.isNaN(d.getTime()) ? arFormatter.format(d) : '';
}

/** "26 Nov 2026" — used in PDFs. */
export function formatDateEn(iso: string): string {
  const d = parseIsoDate(iso) ?? (iso ? new Date(iso) : null);
  return d && !Number.isNaN(d.getTime()) ? enFormatter.format(d) : '';
}

/** Adds days to a yyyy-mm-dd date. */
export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso) ?? new Date();
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Work week in Egypt starts on Saturday: returns the Saturday on or before `iso`. */
export function startOfWeek(iso: string): string {
  const d = parseIsoDate(iso) ?? new Date();
  const back = (d.getDay() + 1) % 7; // Sat → 0, Sun → 1 … Fri → 6
  d.setDate(d.getDate() - back);
  return toIsoDate(d);
}

/** The 7 dates of the week starting at `startIso`. */
export function weekDates(startIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(startIso, i));
}

const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "السبت" */
export function dayNameAr(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? AR_DAYS[d.getDay()] : '';
}

/** "Sat" */
export function dayNameEn(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? EN_DAYS[d.getDay()] : '';
}

/** "22/11" */
export function dayMonth(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? `${d.getDate()}/${d.getMonth() + 1}` : '';
}
