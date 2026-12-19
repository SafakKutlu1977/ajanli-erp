import { describe, expect, it } from 'vitest';
import {
  belgeUyarilari, birimOlcu, ehliyetYeterli, konumBul, kusUcusuKm, maliyetDagit, navlunHesapla, rotaOptimize, rotaOzeti, seferMaliyeti,
  seferNo, sureYaz, yuklemePlani, zamanindaTeslimOrani,
} from './tms.js';

describe('tms', () => {
  it('numara, il merkezi ve mesafe', () => {
    expect(seferNo(2026, 3)).toBe('SFR-2026-00003');
    expect(konumBul({ il: 'ankara' })).toMatchObject({ yaklasik: true });
    expect(konumBul({ il: 'İzmit' })).toEqual(konumBul({ il: 'Kocaeli' }));
    expect(konumBul({ enlem: 41, boylam: 29, il: 'Ankara' })).toEqual({ enlem: 41, boylam: 29, yaklasik: false });
    expect(konumBul({ il: 'Yok' })).toBeUndefined();
    const km = kusUcusuKm(konumBul({ il: 'İstanbul' })!, konumBul({ il: 'Ankara' })!);
    expect(km).toBeGreaterThan(340);
    expect(km).toBeLessThan(360);
  });

  it('rota optimizasyonu zikzak yerine sıralı gider ve konumsuzu sona koyar', () => {
    const depo = { id: 'd', enlem: 41.0, boylam: 29.0 };
    const duraklar = [
      { id: 'uzak', enlem: 41.0, boylam: 29.3 },
      { id: 'yakin', enlem: 41.0, boylam: 29.1 },
      { id: 'konumsuz' },
      { id: 'orta', enlem: 41.0, boylam: 29.2 },
    ];
    const r = rotaOptimize(depo, duraklar);
    expect(r.sira).toEqual(['yakin', 'orta', 'uzak', 'konumsuz']);
    expect(r.konumsuz).toEqual(['konumsuz']);
    const o = rotaOzeti(depo, r.sira.map((id) => duraklar.find((d) => d.id === id)!), { donus: true });
    expect(o.bacaklar[0].mesafeKm).toBeGreaterThan(9);
    expect(o.bacaklar[3]).toMatchObject({ mesafeKm: null, varisDk: null });
    expect(o.konumsuzDurak).toBe(1);
    expect(o.toplamKm).toBeGreaterThan(o.donusKm);
    expect(o.bacaklar[1].varisDk!).toBeGreaterThan(o.bacaklar[0].varisDk! + 15);
    expect(sureYaz(135)).toBe('2 sa 15 dk');
    expect(sureYaz(40)).toBe('40 dk');
  });

  it('yükleme planı kapasiteyi denetler, yükleme sırası tersidir', () => {
    const o = birimOlcu({ agirlikKg: 2, enCm: 30, boyCm: 20, yukseklikCm: 10 });
    expect(o).toMatchObject({ kg: 2, desi: 2, olcuVar: true });
    expect(o.m3).toBeCloseTo(0.006, 6);
    const p = yuklemePlani([{ id: 'a', kg: 600, m3: 2, desi: 666 }, { id: 'b', kg: 500, m3: 1, desi: 333 }], { kapasiteKg: 1000, kapasiteM3: 10 });
    expect(p.kg).toBe(1100);
    expect(p.kgOran).toBe(110);
    expect(p.m3Oran).toBe(30);
    expect(p.asimlar).toHaveLength(1);
    expect(p.yuklemeSirasi).toEqual(['b', 'a']);
  });

  it('navlun tarifesi ve asgari ücret', () => {
    const t = { sabitUcret: 100, kmUcreti: 5, kgUcreti: 0.1, desiUcreti: 0, durakUcreti: 20, asgariUcret: 500 };
    expect(navlunHesapla(t, { km: 50, kg: 100, desi: 0, durak: 3 })).toMatchObject({ araToplam: 420, asgariUygulandi: true, tutar: 500 });
    expect(navlunHesapla(t, { km: 100, kg: 1000, desi: 0, durak: 3 }).tutar).toBe(760);
  });

  it('sefer maliyeti: yakıt tahmini ya da gerçek masraf, km başına maliyet', () => {
    const tahmin = seferMaliyeti({ km: 200, yakitTuketimi: 12, yakitFiyati: 45, masraflar: [{ tur: 'otoyol', tutar: 120 }] });
    expect(tahmin).toMatchObject({ toplam: 1200, yakitTahmini: true, kmBasina: 6 });
    const gercek = seferMaliyeti({ km: 200, yakitTuketimi: 12, yakitFiyati: 45, masraflar: [{ tur: 'yakit', tutar: 900, litre: 20 }], navlun: 300 });
    expect(gercek).toMatchObject({ toplam: 1200, yakitTahmini: false, gercekTuketim: 10 });
    expect(gercek.kalemler.navlun).toBe(300);
  });

  it('maliyet dağıtımı kuruşu kaybetmez', () => {
    const d = maliyetDagit(100, [{ id: 'a', kg: 1, desi: 0 }, { id: 'b', kg: 1, desi: 0 }, { id: 'c', kg: 1, desi: 0 }], 'agirlik');
    expect(Object.values(d).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
    expect(d.a).toBe(33.34);
    expect(maliyetDagit(90, [{ id: 'a', kg: 2, desi: 0 }, { id: 'b', kg: 1, desi: 0 }], 'agirlik')).toEqual({ a: 60, b: 30 });
    expect(maliyetDagit(10, [{ id: 'a', kg: 0, desi: 0 }, { id: 'b', kg: 0, desi: 0 }], 'desi')).toEqual({ a: 5, b: 5 });
  });

  it('belge uyarıları, ehliyet ve zamanında teslim', () => {
    const u = belgeUyarilari('34ABC12', { Muayene: '2026-12-01', Sigorta: '2027-01-10', Kasko: '2027-06-01', Boş: null }, '2026-12-19');
    expect(u.map((x) => [x.belge, x.durum, x.kalanGun])).toEqual([['Muayene', 'gecti', -18], ['Sigorta', 'yaklasiyor', 22]]);
    expect(ehliyetYeterli('B', 'Panelvan')).toBe(true);
    expect(ehliyetYeterli('B', 'Kamyon')).toBe(false);
    expect(ehliyetYeterli('CE', 'Tır')).toBe(true);
    expect(ehliyetYeterli('B', 'Kamyonet', 5000)).toBe(false);
    expect(zamanindaTeslimOrani([10, 50, -5, null])).toBe(66.7);
  });
});
