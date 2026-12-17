import { describe, expect, it } from 'vitest';
import { STOK_TANIM_TUR_ADLARI, sablonFiyati, stokTanimTuruMu, tanimEkiniDogrula } from './stokTanim.js';

describe('stok tanımları', () => {
  it('türleri tanır', () => {
    expect(STOK_TANIM_TUR_ADLARI).toContain('marka');
    expect(stokTanimTuruMu('sevk_rutu')).toBe(true);
    expect(stokTanimTuruMu('yok')).toBe(false);
  });
  it('ek alanları temizler ve doğrular', () => {
    expect(tanimEkiniDogrula('otv_grubu', { oran: '6,7', fazla: 'x' })).toEqual({ ek: { oran: 6.7 } });
    expect(tanimEkiniDogrula('otv_grubu', { oran: 150 }).hata).toMatch(/100/);
    expect(tanimEkiniDogrula('ek_hizmet', { fiyat: 'abc' }).hata).toMatch(/sayı/);
    expect(tanimEkiniDogrula('sevk_rutu', { bolge: ' Kadıköy ', gunler: '' })).toEqual({ ek: { bolge: 'Kadıköy' } });
  });
  it('fiyat şablonu uygular', () => {
    expect(sablonFiyati(10, 25)).toBe(12.5);
    expect(sablonFiyati(10, 23, 0.5)).toBe(12.5);
    expect(sablonFiyati(10, 20, 1)).toBe(12);
  });
});
