import { describe, expect, it } from 'vitest';
import { VARSAYILAN_MALIYET_AYARI, maliyetAnalizi, maliyetAyariHatasi, maliyetGrupla, type MaliyetGirdisi } from './maliyetAnalizi.js';

const u = (id: string, standart: number | null = null, hedefMarj: number | null = null) =>
  ({ id, kod: id.toUpperCase(), ad: id, birim: 'ADET', kategori: id === 'menu' ? 'Menüler' : 'Hammadde', hesapTuru: null, standart, hedefMarj });
const h = (urunId: string, tarih: string, sira: number, yon: 1 | -1, miktar: number, birimMaliyet: number | null = null) =>
  ({ urunId, tarih, sira, yon, miktar, birimMaliyet, alis: yon === 1 && birimMaliyet !== null });
const s = (urunId: string, tarih: string, miktar: number, tutar: number, iade = false) =>
  ({ faturaId: `f${tarih}${urunId}`, faturaNo: 'SF', tarih, cariId: 'c1', cariAd: 'Müşteri', urunId, miktar, tutar, iade });

const girdi = (ayar = {}): MaliyetGirdisi => ({
  baslangic: '2026-01-01', bitis: '2026-01-31', ayar: { ...VARSAYILAN_MALIYET_AYARI, ...ayar },
  urunler: [u('a', 12), u('b'), u('menu')],
  hareketler: [h('a', '2026-01-01', 1, 1, 10, 10), h('a', '2026-01-05', 2, 1, 10, 20), h('a', '2026-01-10', 3, -1, 15)],
  satislar: [s('a', '2026-01-10', 15, 450)],
  bilesenler: [],
});

describe('maliyet analizi', () => {
  it('yönteme göre satışın maliyetini bulur', () => {
    const ort = maliyetAnalizi(girdi());
    expect(ort.satirlar[0].birimMaliyet).toBe(15); // (10*10 + 10*20) / 20
    expect(ort.ozet.smm).toBe(225);
    expect(ort.ozet.kar).toBe(225);
    const fifo = maliyetAnalizi(girdi({ yontem: 'fifo' }));
    expect(fifo.satirlar[0].birimMaliyet).toBeCloseTo((10 * 10 + 5 * 20) / 15, 4);
    expect(fifo.urunler[0].dokum.partiler).toEqual([{ tarih: '2026-01-05', miktar: 5, birimMaliyet: 20 }]);
    expect(maliyetAnalizi(girdi({ yontem: 'sonAlis' })).satirlar[0].birimMaliyet).toBe(20);
    expect(maliyetAnalizi(girdi({ yontem: 'standart' })).satirlar[0].birimMaliyet).toBe(12);
    expect(ort.yontemler.find((y) => y.yontem === 'fifo')!.smm).toBe(200);
  });

  it('fire ve gider payını ekler, reçeteden ve yedek maliyetten hesaplar', () => {
    const r = maliyetAnalizi(girdi({ firePayi: 10, giderPayi: 20 }));
    expect(r.satirlar[0].birimMaliyet).toBeCloseTo(15 * 1.1 * 1.2, 4);
    const g = girdi({ maliyetYoksa: 'sifir' });
    g.satislar.push(s('b', '2026-01-12', 2, 100), s('menu', '2026-01-12', 4, 400));
    g.bilesenler = [{ urunId: 'menu', bilesenId: 'a', miktar: 2 }];
    const x = maliyetAnalizi(g);
    expect(x.urunler.find((y) => y.urunId === 'b')!.durum).toBe('maliyetsiz');
    const menu = x.urunler.find((y) => y.urunId === 'menu')!;
    expect(menu.kaynak).toBe('recete');
    expect(menu.birimMaliyet).toBe(30);
    expect(menu.dokum.hareketliOrtalama).toBe(30);
    expect(menu.dokum.recete![0]).toMatchObject({ kod: 'A', miktar: 2, birimMaliyet: 15, tutar: 30 });
    const st = girdi(); st.satislar.push(s('b', '2026-01-12', 2, 100)); st.urunler[1].standart = 40;
    const b = maliyetAnalizi(st).urunler.find((y) => y.urunId === 'b')!;
    expect(b).toMatchObject({ kaynak: 'yedekStandart', smm: 80, durum: 'hedefAlti' });
  });

  it('iadeleri düşer, hedef marjı uygular ve gruplar', () => {
    const g = girdi({ hedefMarj: 60 }); g.satislar.push(s('a', '2026-01-20', 1, 30, true));
    const r = maliyetAnalizi(g);
    expect(r.ozet.tutar).toBe(420); expect(r.ozet.iadeTutari).toBe(30);
    expect(r.urunler[0].durum).toBe('hedefAlti');
    expect(maliyetAnalizi({ ...g, ayar: { ...g.ayar, iadeleriDus: false } }).ozet.tutar).toBe(450);
    expect(maliyetGrupla(r.satirlar, 'ay')).toHaveLength(1);
    expect(maliyetGrupla(r.satirlar, 'kategori')[0]).toMatchObject({ ad: 'Hammadde', tutar: 420 });
    const hz = girdi(); hz.urunler.push({ ...u('h'), hesapTuru: 'hizmet' }); hz.satislar.push(s('h', '2026-01-15', 1, 500));
    expect(maliyetAnalizi(hz).urunler.find((y) => y.urunId === 'h')).toMatchObject({ kaynak: 'hizmet', smm: 0, durum: 'iyi' });
    expect(maliyetAyariHatasi({ ...VARSAYILAN_MALIYET_AYARI, firePayi: 120 })).toMatch(/Fire/);
  });
});
