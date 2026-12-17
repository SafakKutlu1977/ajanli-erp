import { describe, expect, it } from 'vitest';
import { eanGecerli, eanKontrolHanesi, magazaIciBarkod } from './barkod.js';

describe('barkod', () => {
  it('bilinen EAN-13 kontrol hanesini hesaplar', () => {
    expect(eanKontrolHanesi('869000000001')).toBe(2);
    expect(eanKontrolHanesi('400638133393')).toBe(1); // 4006381333931
    expect(eanGecerli('4006381333931')).toBe(true);
    expect(eanGecerli('4006381333932')).toBe(false);
    expect(eanGecerli('96385074')).toBe(true); // EAN-8
    expect(eanGecerli('abc')).toBe(false);
  });
  it('mağaza içi barkod 27 ile başlar ve geçerlidir', () => {
    const b = magazaIciBarkod(42);
    expect(b).toMatch(/^270000000042\d$/);
    expect(eanGecerli(b)).toBe(true);
    expect(() => magazaIciBarkod(-1)).toThrow();
  });
});
