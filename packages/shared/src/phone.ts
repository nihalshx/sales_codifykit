import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

export type PhoneType = 'mobile' | 'landline' | 'unknown';

export interface NormalizedPhone {
  e164: string;
  type: PhoneType;
  /** '+91 90000 00002' */
  display: string;
}

/**
 * Normalises a phone number to E.164. Numbers without a country code are read as Indian (+91).
 * Returns null when the number can't be a real phone number.
 */
export function normalizePhone(
  raw: string | null | undefined,
  region: CountryCode = 'IN',
): NormalizedPhone | null {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/^tel:/i, '')
    .replace(/[^\d+]/g, '')
    .replace(/^00/, '+');
  if (cleaned.replace(/\D/g, '').length < 6) return null;
  const p = parsePhoneNumberFromString(cleaned, region);
  if (!p || !p.isPossible()) return null;
  const t = p.getType();
  const type: PhoneType =
    t === 'MOBILE'
      ? 'mobile'
      : t === 'FIXED_LINE'
        ? 'landline'
        : t === 'FIXED_LINE_OR_MOBILE'
          ? 'mobile'
          : 'unknown';
  return { e164: p.number, type, display: p.formatInternational() };
}

/** Quick check used by forms. */
export function isValidPhone(raw: string | null | undefined): boolean {
  return normalizePhone(raw) !== null;
}

/** wa.me link with optional pre-filled text. */
export function whatsappUrl(e164: string, text?: string | null): string {
  const digits = e164.replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** '+91 90000 00002' style display for an E.164 number. */
export function displayPhone(e164: string): string {
  const p = parsePhoneNumberFromString(e164);
  return p ? p.formatInternational() : e164;
}
