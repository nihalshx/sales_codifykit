import { describe, expect, it } from 'vitest';
import { normalizePhone, whatsappUrl } from '../src/phone';

describe('normalizePhone', () => {
  it('normalises Indian mobiles to E.164', () => {
    expect(normalizePhone('+91 90000 00002')?.e164).toBe('+919000000002');
    expect(normalizePhone('09000000002')?.e164).toBe('+919000000002');
    expect(normalizePhone('9000000002')?.e164).toBe('+919000000002');
    expect(normalizePhone('tel:+919000000002')?.e164).toBe('+919000000002');
    expect(normalizePhone('0091 98470 12345')?.e164).toBe('+919847012345');
  });
  it('reads landlines', () => {
    const p = normalizePhone('+91 484 000 0010');
    expect(p?.e164).toBe('+914840000010');
  });
  it('rejects junk', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });
  it('builds WhatsApp links', () => {
    expect(whatsappUrl('+919000000002', 'Hi there')).toBe('https://wa.me/919000000002?text=Hi%20there');
  });
});
