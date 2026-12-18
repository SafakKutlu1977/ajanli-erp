import { describe, expect, it } from 'vitest';
import { gibTipi, iadeFisNo, satisFaturaHatasi, satisFaturaHesapla, SATIS_FATURA_TURLERI } from './satisFatura.js';

const satir = { urunId: 'u', miktar: 10, birimFiyat: 100, iskontoOrani: 0, kdvOrani: 20 };

describe('satış faturası', () => {
  it('her türün benzersiz kodu var', () => {
    expect(new Set(SATIS_FATURA_TURLERI.map((t) => t.kod)).size).toBe(SATIS_FATURA_TURLERI.length);
  });
  it('KDV sıfırlanan türlerde KDV hesaplanmaz', () => {
    expect(satisFaturaHesapla('ihracat', [satir]).kdvToplam).toBe(0);
    expect(satisFaturaHesapla('toptan', [satir]).kdvToplam).toBe(200);
  });
  it('tevkifat genel toplamdan düşer', () => {
    const h = satisFaturaHesapla('tevkifatli', [satir], '604');
    expect(h.tevkifatTutari).toBe(100);
    expect(h.genelToplam).toBe(1100);
  });
  it('türe özgü zorunlu alanlar denetlenir', () => {
    expect(satisFaturaHatasi({ evrakTuru: 'toptan', cariId: 'c', satirlar: [satir] })).toMatch(/depo/);
    expect(satisFaturaHatasi({ evrakTuru: 'kdvsiz', cariId: 'c', depoId: 'd', satirlar: [satir] })).toMatch(/istisna/);
    expect(satisFaturaHatasi({ evrakTuru: 'iade', cariId: 'c', depoId: 'd', satirlar: [satir] })).toMatch(/İade nedeni/);
    expect(satisFaturaHatasi({ evrakTuru: 'hizmet', cariId: 'c', satirlar: [satir] })).toBeNull();
  });
  it('GİB tipi ve iade fiş numarası', () => {
    expect(gibTipi('kdvsiz', '351')).toBe('SATIS');
    expect(gibTipi('ihrac_kayitli')).toBe('IHRACKAYITLI');
    expect(iadeFisNo(2026, 7)).toBe('SIF-2026-00007');
  });
});
