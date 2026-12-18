import { describe, expect, it } from 'vitest';
import { ebelgeNo, ebelgeSirasi, evrakNo, evrakOnEki, evrakOnEkiHatasi, seriKoduHatasi, ublNoDegistir, uygunSeriTurleri } from './numaralandirma.js';

describe('numaralandırma', () => {
  it('seri 3 karakter, ön ek 2-4 harf', () => {
    expect(seriKoduHatasi('AYM')).toBeNull();
    expect(seriKoduHatasi('TS1')).toBeNull();
    expect(seriKoduHatasi('AY')).not.toBeNull();
    expect(seriKoduHatasi('aym')).not.toBeNull();
    expect(evrakOnEkiHatasi('SF')).toBeNull();
    expect(evrakOnEkiHatasi('S1')).not.toBeNull();
  });
  it('numaralar ve sıra okuma', () => {
    expect(evrakNo('SF', 2026, 7)).toBe('SF-2026-00007');
    expect(evrakOnEki('satis_fatura', { satis_fatura: 'STF' })).toBe('STF');
    expect(evrakOnEki('satis_iade')).toBe('SIF');
    expect(ebelgeNo('AYM', 2026, 17)).toBe('AYM2026000000017');
    expect(ebelgeSirasi('AYM2026000000017', 'AYM', 2026)).toBe(17);
    expect(ebelgeSirasi('AYM2025000000017', 'AYM', 2026)).toBe(0);
  });
  it('senaryoya uygun seriler ve UBL numarası', () => {
    expect(uygunSeriTurleri('EARSIVFATURA')).toEqual(['earsiv', 'eticaret']);
    expect(uygunSeriTurleri('TICARIFATURA', 'ihracat')[0]).toBe('eihracat');
    expect(uygunSeriTurleri('KAGIT')).toEqual([]);
    expect(ublNoDegistir('<cbc:ID>SF-2026-00001</cbc:ID><x>#Signature_SF-2026-00001</x>', 'SF-2026-00001', 'AYM2026000000001'))
      .toBe('<cbc:ID>AYM2026000000001</cbc:ID><x>#Signature_AYM2026000000001</x>');
  });
});
