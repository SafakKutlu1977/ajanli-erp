import { describe, expect, it } from 'vitest';
import { cariKartTemizle, vknGecerli } from './cariKart.js';
import { tcknGecerli } from './irsaliye.js';

describe('cari kartı', () => {
  it('TC kimlik ve vergi no denetimi', () => {
    expect(tcknGecerli('10000000146')).toBe(true);
    expect(tcknGecerli('11111111111')).toBe(false);
    expect(tcknGecerli('01234567890')).toBe(false);
    const gecerli = Array.from({ length: 10 }, (_, i) => `123456789${i}`).filter(vknGecerli);
    expect(gecerli).toHaveLength(1);
    expect(vknGecerli('12345678')).toBe(false);
  });
  it('bilinmeyen alanları atar, türleri denetler', () => {
    const k = cariKartTemizle({ bilinmeyen: 1, grupIci: true, tevkifatVar: false, satisIskonto: '5,5', bakiyeKontrolu: 'uyar', bolgeKodu: '  ', kategori1: ' Restoran ',
      telefonlar: [{ ad: 'Ayşe', telefon: '0555', eposta: '' }, { ad: '' }], etiketler: ['vip', 'vip', ''], ozelAlanlar: { 'Sözleşme no': 'S-1', bos: '' } });
    expect(k).toEqual({ grupIci: true, satisIskonto: 5.5, bakiyeKontrolu: 'uyar', kategori1: 'Restoran', telefonlar: [{ ad: 'Ayşe', telefon: '0555' }], etiketler: ['vip'], ozelAlanlar: { 'Sözleşme no': 'S-1' } });
  });
  it('hatalı değerleri reddeder', () => {
    expect(() => cariKartTemizle({ bakiyeKontrolu: 'x' })).toThrow(/Bakiye kontrolü/);
    expect(() => cariKartTemizle({ satisIskonto: 150 })).toThrow(/en çok 100/);
    expect(() => cariKartTemizle({ bankalar: [{ banka: 'Ziraat', iban: 'TR12' }] })).toThrow(/IBAN/);
    expect(() => cariKartTemizle({ mutabakatEposta: 'abc' })).toThrow(/e-posta/);
  });
});
