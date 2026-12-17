import { describe, expect, it } from 'vitest';
import { irsaliyeNo, plakaDuzenle, sevkiyatNo, tcknGecerli, toplamaListesi, ublIrsaliyeXml } from './irsaliye.js';

describe('irsaliye', () => {
  it('numaralar', () => {
    expect(irsaliyeNo('ORI', 2026, 7)).toBe('ORI2026000000007');
    expect(sevkiyatNo(2026, 12)).toBe('SV-2026-00012');
  });

  it('plaka ve TCKN denetimi', () => {
    expect(plakaDuzenle('34 dwn 101')).toBe('34DWN101');
    expect(plakaDuzenle('06-ab-1234')).toBe('06AB1234');
    expect(plakaDuzenle('99 X 12')).toBeUndefined();
    expect(tcknGecerli('10000000146')).toBe(true);
    expect(tcknGecerli('10000000147')).toBe(false);
    expect(tcknGecerli('01234567890')).toBe(false);
  });

  it('toplama listesi ürünleri birleştirir ve raf sırasına dizer', () => {
    const l = toplamaListesi([
      { urunId: 'a', urunKodu: 'A', urunAdi: 'A', birim: 'ADET', rafReyon: 'S1-A-10', miktar: 5, sevkiyatNo: 'SV1', cari: 'X' },
      { urunId: 'b', urunKodu: 'B', urunAdi: 'B', birim: 'ADET', rafReyon: null, miktar: 1, sevkiyatNo: 'SV1', cari: 'X' },
      { urunId: 'c', urunKodu: 'C', urunAdi: 'C', birim: 'KG', rafReyon: 'S1-A-2', miktar: 2.5, sevkiyatNo: 'SV2', cari: 'Y' },
      { urunId: 'a', urunKodu: 'A', urunAdi: 'A', birim: 'ADET', rafReyon: 'S1-A-10', miktar: 3, sevkiyatNo: 'SV2', cari: 'Y' },
    ]);
    expect(l.map((x) => x.urunKodu)).toEqual(['C', 'A', 'B']);
    expect(l[1]).toMatchObject({ miktar: 8, dagilim: [{ sevkiyatNo: 'SV1', miktar: 5 }, { sevkiyatNo: 'SV2', miktar: 3 }] });
  });

  it('e-İrsaliye XML: profil, plaka, şoför ve satırlar', () => {
    const xml = ublIrsaliyeXml({
      no: 'ORI2026000000001', ettn: '00000000-0000-4000-8000-000000000001', tarih: '2026-12-17', saat: '09:30:00',
      notlar: ['A & B'], siparis: { no: 'SS-2026-00001', tarih: '2026-12-16' },
      gonderici: { vknTckn: '1111111111', unvan: 'Örnek Burger Gıda A.Ş.', il: 'İstanbul', ilce: 'Ataşehir' },
      alici: { vknTckn: '2222222222', unvan: 'Kadıköy Burger Ltd. Şti.' },
      teslimAdresi: { adres: 'Moda Cad. No:10', il: 'İstanbul', ilce: 'Kadıköy' },
      sevk: { tarih: '2026-12-17', saat: '09:30:00', plaka: '34DWN101', sofor: { ad: 'Mehmet Demir', tckn: '10000000146' } },
      satirlar: [{ sira: 1, urunKodu: 'HAM-001', urunAdi: 'Köfte', miktar: 120, birim: 'ADET' }],
    });
    expect(xml).toContain('<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"');
    expect(xml).toContain('<cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>');
    expect(xml).toContain('<cbc:DespatchAdviceTypeCode>SEVK</cbc:DespatchAdviceTypeCode>');
    expect(xml).toContain('<cbc:LicensePlateID schemeID="PLAKA">34DWN101</cbc:LicensePlateID>');
    expect(xml).toContain('<cbc:FirstName>Mehmet</cbc:FirstName>');
    expect(xml).toContain('<cbc:NationalityID>10000000146</cbc:NationalityID>');
    expect(xml).toContain('<cbc:DeliveredQuantity unitCode="C62">120</cbc:DeliveredQuantity>');
    expect(xml).toContain('A &amp; B');
  });
});
