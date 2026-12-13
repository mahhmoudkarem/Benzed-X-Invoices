const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Arabic-Indic / Persian digits and Arabic separators to plain ASCII. */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)))
    .replace(/[٫,،]/g, (c) => (c === '٫' ? '.' : c === '،' ? '' : ''))
    .replace(/٬/g, '');
}

/** Keeps only a valid, non-negative decimal string while the user types. */
export function sanitizeDecimalInput(value: string): string {
  let v = normalizeDigits(value).replace(/[^\d.]/g, '');
  const firstDot = v.indexOf('.');
  if (firstDot !== -1) {
    v = v.slice(0, firstDot + 1) + v.slice(firstDot + 1).replace(/\./g, '');
  }
  return v;
}

/** Parses any user value (string with Arabic digits, number, empty) into a finite number. */
export function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  const cleaned = sanitizeDecimalInput(value);
  if (!cleaned || cleaned === '.') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/** Rounds money to 2 decimals, avoiding binary floating point drift (e.g. 1.005). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Quantity × unit price, rounded to piasters. */
export function lineTotal(quantity: number, unitPrice: number): number {
  return roundMoney(quantity * unitPrice);
}

export function sumMoney(values: number[]): number {
  return roundMoney(values.reduce((s, v) => s + v, 0));
}

const moneyFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const quantityFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

/** 1250.5 → "1,250.50" */
export function formatMoney(value: number): string {
  return moneyFormatter.format(roundMoney(value || 0));
}

/** 12.5 → "12.5" (up to 3 decimals) */
export function formatQuantity(value: number): string {
  return quantityFormatter.format(value || 0);
}
