export const SUPPORTED_CURRENCIES: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  AED: 'د.إ',
  SGD: 'S$',
  THB: '฿',
};

export function currencySymbol(code: string): string {
  return SUPPORTED_CURRENCIES[code.toUpperCase()] ?? code;
}

export function formatCurrency(
  paise: number,
  currency = 'INR',
  showZeroDecimals = false
): string {
  const isNeg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const sym = currencySymbol(currency);
  const locale = currency.toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  const majorStr = major.toLocaleString(locale);
  const sign = isNeg ? '-' : '';
  if (minor === 0 && !showZeroDecimals) {
    return `${sign}${sym}${majorStr}`;
  }
  return `${sign}${sym}${majorStr}.${String(minor).padStart(2, '0')}`;
}

export function parseToPaise(input: string): number {
  const cleaned = input.trim().replace(/,/g, '').replace(/\s+/g, '');
  if (!cleaned) throw new Error('Amount cannot be empty.');
  const neg = cleaned.startsWith('-');
  const unsigned = neg ? cleaned.slice(1) : cleaned;
  const parts = unsigned.split('.');
  if (parts.length > 2) throw new Error('Invalid amount format.');
  const major = parts[0] === '' ? 0 : Number.parseInt(parts[0], 10);
  if (Number.isNaN(major)) throw new Error('Invalid amount.');
  let minor = 0;
  if (parts.length === 2) {
    if (parts[1].length > 2) throw new Error('Maximum 2 decimal places allowed.');
    minor = Number.parseInt(parts[1].padEnd(2, '0'), 10);
    if (Number.isNaN(minor)) throw new Error('Invalid decimal amount.');
  }
  const total = major * 100 + minor;
  return neg ? -total : total;
}

export function toEditableAmount(paise: number): string {
  const major = Math.trunc(paise / 100);
  const minor = Math.abs(paise) % 100;
  if (minor === 0) return String(major);
  return `${major}.${String(minor).padStart(2, '0')}`;
}
