import { describe, expect, it } from 'vitest';
import { irsaliyeHatasi, irsaliyeTuru } from './irsaliyeTuru.js';

const s = { urunId: 'u', miktar: 5, birimFiyat: 10, iskontoOrani: 0, kdvOrani: 20 };
describe('irsaliye türleri', () => {
  it('iade ve gelen irsaliyelerde zorunlu alanlar', () => {
    expect(irsaliyeHatasi({ evrakTuru: 'toptan_satis', cariId: 'c', depoId: 'd', satirlar: [s] }, '2026-12-18')).toBeNull();
    expect(irsaliyeHatasi({ evrakTuru: 'toptan_alis', cariId: 'c', depoId: 'd', satirlar: [s] }, '2026-12-18')).toMatch(/irsaliye numarası/);
    expect(irsaliyeHatasi({ evrakTuru: 'alis_iade', cariId: 'c', depoId: 'd', satirlar: [s] }, '2026-12-18')).toMatch(/İade nedeni/);
    expect(irsaliyeHatasi({ evrakTuru: 'toptan_satis', cariId: 'c', depoId: 'd', tarih: '2027-01-01', satirlar: [s] }, '2026-12-18')).toMatch(/ileri/);
    expect(irsaliyeHatasi({ evrakTuru: 'toptan_satis', cariId: 'c', depoId: 'd', plaka: 'x', satirlar: [s] }, '2026-12-18')).toMatch(/Plaka/);
  });
  it('bilinmeyen tür yöne göre toptana düşer', () => {
    expect(irsaliyeTuru(null, 'alis').kod).toBe('toptan_alis');
    expect(irsaliyeTuru('satis_iade').stok).toBe('giris');
  });
});
