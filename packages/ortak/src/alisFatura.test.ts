import { describe, expect, it } from 'vitest';
import { alisFaturaHatasi, alisFaturaHesapla, alisIadeFisNo } from './alisFatura.js';

const satir = { urunId: 'u', miktar: 10, birimFiyat: 100, iskontoOrani: 0, kdvOrani: 20 };

describe('alış faturası', () => {
  it('ithalatta KDV yok, tevkifatlıda tevkif edilen KDV düşer', () => {
    expect(alisFaturaHesapla('ithalat', [satir]).genelToplam).toBe(1000);
    expect(alisFaturaHesapla('alis_tevkifatli', [satir], '612')).toMatchObject({ tevkifatTutari: 180, genelToplam: 1020 });
  });
  it('tedarikçi fatura no, depo ve iade nedeni denetlenir', () => {
    expect(alisFaturaHatasi({ evrakTuru: 'alis', cariId: 'c', depoId: 'd', satirlar: [satir] })).toMatch(/fatura numarası/);
    expect(alisFaturaHatasi({ evrakTuru: 'alis', cariId: 'c', belgeNo: 'X', satirlar: [satir] })).toMatch(/depo/);
    expect(alisFaturaHatasi({ evrakTuru: 'alis_iade', cariId: 'c', depoId: 'd', satirlar: [satir] })).toMatch(/İade nedeni/);
    expect(alisFaturaHatasi({ evrakTuru: 'alis_hizmet', cariId: 'c', belgeNo: 'X', satirlar: [satir] })).toBeNull();
    expect(alisIadeFisNo(2026, 3)).toBe('SAIF-2026-00003');
  });
});
