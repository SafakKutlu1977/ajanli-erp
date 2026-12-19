import { describe, expect, it } from 'vitest';
import {
  dolulukOzeti, gs1Coz, ikmalOnerileri, lokasyonKodu, lokasyonKoduGecerli, sayimDogrulugu, sayimFarklari, takipHatasi, tekrarlananSeriler,
  toplamaTahsisi, topluLokasyonlar, wmsGorevNo, yerlestirmeEngeli, yerlestirmeOner, yurumeSirasinaDiz, type YerlestirmeLokasyonu,
} from './wms.js';

const lok = (id: string, kod: string, ek: Partial<YerlestirmeLokasyonu> = {}): YerlestirmeLokasyonu => ({
  id, kod, tip: 'raf', aktif: true, karisikUrun: false, icerik: [], kapasite: 100, ...ek,
});

describe('wms', () => {
  it('lokasyon kodu, toplu üretim ve görev numarası', () => {
    expect(lokasyonKodu({ bolge: 'a', koridor: '01', raf: '03', seviye: '2' })).toBe('A-01-03-2');
    expect(lokasyonKoduGecerli('A-01-03-2')).toBe(true);
    expect(lokasyonKoduGecerli('A--1')).toBe(false);
    const l = topluLokasyonlar({ bolge: 'B', koridor: [1, 2], raf: [1, 3], seviye: [1, 2] });
    expect(l).toHaveLength(12);
    expect(lokasyonKodu(l[0])).toBe('B-01-01-01');
    expect(() => topluLokasyonlar({ bolge: 'B', koridor: [3, 1], raf: [1, 1] })).toThrow();
    expect(wmsGorevNo('toplama', 2026, 7)).toBe('TPL-2026-00007');
  });

  it('yürüme sırası yılan rotadır: tek koridor artan, çift koridor azalan', () => {
    const s = yurumeSirasinaDiz([
      { kod: 'A-02-01' }, { kod: 'A-01-05' }, { kod: 'A-02-09' }, { kod: 'A-01-01' }, { kod: null }, { kod: 'A-03-02' },
    ]).map((x) => x.kod);
    expect(s).toEqual(['A-01-01', 'A-01-05', 'A-02-09', 'A-02-01', 'A-03-02', null]);
  });

  it('GS1-128 çözümü: ayraçlı ve ham', () => {
    expect(gs1Coz('(01)08690000000012(17)271231(10)LOT-7')).toEqual({ gtin: '08690000000012', barkod: '8690000000012', skt: '2027-12-31', lot: 'LOT-7' });
    expect(gs1Coz('010869000000001217270200\u001d10ABC\u001d21SN1')).toMatchObject({ barkod: '8690000000012', skt: '2027-02-28', lot: 'ABC', seri: 'SN1' });
    expect(gs1Coz(']C1010000000012345630000012')).toMatchObject({ barkod: '00123456', miktar: 12 });
    expect(gs1Coz('8690000000012')).toBeUndefined();
    expect(gs1Coz('(01)123')).toBeUndefined();
  });

  it('yerleştirme önerisi: sabit göz, aynı ürün, bölge, kapasiteye göre bölme', () => {
    const l = [
      lok('l1', 'A-01-01', { icerik: [{ urunId: 'x', miktar: 95 }] }),
      lok('l2', 'A-01-02', { icerik: [{ urunId: 'u', lotNo: 'L1', miktar: 60 }] }),
      lok('l3', 'A-01-03'),
      lok('l4', 'B-01-01'),
      lok('l5', 'A-02-01', { sabitUrunId: 'u', icerik: [{ urunId: 'u', miktar: 80 }] }),
      lok('k', 'KABUL', { tip: 'kabul', kapasite: null }),
    ];
    const r = yerlestirmeOner('u', 150, l, 'L1');
    expect(r.oneriler.map((o) => [o.kod, o.miktar])).toEqual([['A-02-01', 20], ['A-01-02', 40], ['A-01-03', 90]]);
    expect(r.kalan).toBe(0);
    const t = yerlestirmeOner('u', 500, l);
    expect(t.kalan).toBe(500 - 20 - 40 - 100 - 100);
    expect(yerlestirmeEngeli(l[0], 'u', 1)).toMatch(/başka ürün/);
    expect(yerlestirmeEngeli(l[2], 'u', 101)).toMatch(/kapasitesi/);
    expect(yerlestirmeEngeli(l[4], 'z', 1)).toMatch(/ayrılmış/);
    expect(yerlestirmeEngeli(l[2], 'u', 100)).toBeUndefined();
  });

  it('toplama tahsisi FEFO, süresi geçeni ve karantinayı atlar, ayrılanı düşer', () => {
    const r = toplamaTahsisi(30, [
      { lokasyonId: 'a', kod: 'A-01-01', tip: 'raf', lotNo: 'L2', skt: '2027-05-01', seriNo: null, miktar: 50 },
      { lokasyonId: 'b', kod: 'A-01-02', tip: 'raf', lotNo: 'L1', skt: '2027-01-01', seriNo: null, miktar: 20, ayrilan: 5 },
      { lokasyonId: 'c', kod: 'A-01-03', tip: 'raf', lotNo: 'L0', skt: '2026-01-01', seriNo: null, miktar: 100 },
      { lokasyonId: 'q', kod: 'KRN', tip: 'karantina', lotNo: 'L1', skt: '2026-12-31', seriNo: null, miktar: 100 },
    ], '2026-12-19');
    expect(r.satirlar.map((s) => [s.kod, s.miktar])).toEqual([['A-01-02', 15], ['A-01-01', 15]]);
    expect(r.eksik).toBe(0);
    expect(toplamaTahsisi(10, [], '2026-12-19').eksik).toBe(10);
  });

  it('sayım farkları ve doğruluk', () => {
    const s = [
      { urunId: 'u', lotNo: null, sistem: 10, sayilan: 8 },
      { urunId: 'u', lotNo: null, sistem: 5, sayilan: 6 },
      { urunId: 'v', lotNo: 'L', sistem: 3, sayilan: 3 },
      { urunId: 'w', lotNo: null, sistem: 4, sayilan: null },
    ];
    expect(sayimFarklari(s)).toEqual([{ urunId: 'u', lotNo: null, fark: -1 }]);
    expect(sayimDogrulugu(s)).toBe(33.3);
  });

  it('ikmal önerisi rezervden azamiye tamamlar', () => {
    const r = ikmalOnerileri(
      [{ lokasyonId: 'p', kod: 'A-01-01', urunId: 'u', asgari: 10, azami: 50, mevcut: 4 }],
      [
        { urunId: 'u', lokasyonId: 'p', kod: 'A-01-01', tip: 'raf', lotNo: null, skt: null, seriNo: null, miktar: 4 },
        { urunId: 'u', lokasyonId: 'r', kod: 'C-05-01', tip: 'raf', lotNo: null, skt: null, seriNo: null, miktar: 100 },
      ],
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ hedefKod: 'A-01-01', miktar: 46, eksik: 0 });
    expect(r[0].kaynaklar[0].kod).toBe('C-05-01');
  });

  it('lot, SKT ve seri zorunluluğu', () => {
    const u = { ad: 'Telefon', lotTakibi: true, sktTakibi: false, seriTakibi: true };
    expect(takipHatasi(u, { miktar: 1 })).toMatch(/lot/);
    expect(takipHatasi(u, { lotNo: 'L', miktar: 2, seriNo: 'S' })).toMatch(/1 birim/);
    expect(takipHatasi(u, { lotNo: 'L', miktar: 1, seriNo: 'S' })).toBeUndefined();
    expect(tekrarlananSeriler([{ urunId: 'u', seriNo: 'A' }, { urunId: 'u', seriNo: 'A' }, { urunId: 'v', seriNo: 'A' }])).toEqual(['A']);
  });

  it('doluluk özeti', () => {
    expect(dolulukOzeti([
      { tip: 'raf', aktif: true, kapasite: 100, miktar: 50 }, { tip: 'raf', aktif: true, kapasite: 100, miktar: 0 },
      { tip: 'kabul', aktif: true, kapasite: null, miktar: 10 },
    ])).toEqual({ gozSayisi: 2, bosGoz: 1, doluGoz: 1, dolulukYuzde: 25 });
  });
});
