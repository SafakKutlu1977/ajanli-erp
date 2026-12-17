import { describe, expect, it } from 'vitest';
import { envanterHesapla, ortalamaBaslangici } from './envanter.js';

const urunler = [
  { id: 'a', kod: 'A-2', ad: 'Elma', birim: 'KG', aktif: true, hesapTuru: 'ticari_mal', satisFiyati: 20 },
  { id: 'b', kod: 'A-10', ad: 'Armut', birim: 'KG', aktif: true },
  { id: 'c', kod: 'B-1', ad: 'Pasif', birim: 'AD', aktif: false },
];

describe('envanter', () => {
  it('ortalama dönem başlangıcı', () => {
    expect(ortalamaBaslangici('2026-12-17', '1y')).toBe('2025-12-18');
    expect(ortalamaBaslangici('2026-03-31', '3a')).toBe('2026-01-01');
    expect(ortalamaBaslangici('2026-12-17', 'tum')).toBeNull();
  });

  it('miktar, ortalama, son alış ve değişim', () => {
    const { satirlar, toplam } = envanterHesapla({
      urunler,
      miktarlar: [{ urunId: 'a', depoId: 'd1', miktar: 10 }, { urunId: 'a', depoId: 'd2', miktar: -2 }, { urunId: 'b', depoId: 'd1', miktar: 5 }],
      maliyetler: [{ urunId: 'a', girisMiktar: 20, girisTutar: 200, sonAlis: 12 }, { urunId: 'b', girisMiktar: 0, girisTutar: 0, sonAlis: 4 }],
      secenekler: { tarih: '2026-12-17' },
    });
    expect(satirlar.map((s) => s.kod)).toEqual(['A-2', 'A-10']); // sayısal sıralama, pasif yok
    const a = satirlar[0];
    expect(a).toMatchObject({ miktar: 8, ortalama: 10, ortalamaTutar: 80, sonAlis: 12, sonAlisTutar: 96, degisim: 20, satisTutari: 160 });
    expect(satirlar[1]).toMatchObject({ ortalama: 4, ortalamaSonAlistan: true, degisim: null });
    expect(toplam).toMatchObject({ kalem: 2, ortalamaTutar: 100, sonAlisTutar: 116 });
  });

  it('depo bazında ve bakiye süzgeci', () => {
    const { satirlar } = envanterHesapla({
      urunler, depoAdlari: { d1: 'Ana', d2: 'Şube' },
      miktarlar: [{ urunId: 'a', depoId: 'd1', miktar: 10 }, { urunId: 'a', depoId: 'd2', miktar: -2 }],
      maliyetler: [],
      secenekler: { tarih: '2026-12-17', depoGruplu: true, bakiye: 'negatif', aktiflik: 'tumu' },
    });
    expect(satirlar).toHaveLength(1);
    expect(satirlar[0]).toMatchObject({ depoAdi: 'Şube', miktar: -2, ortalama: null });
  });

  it('kod aralığı ve sıfır bakiyeler', () => {
    const { satirlar } = envanterHesapla({ urunler, miktarlar: [], maliyetler: [], secenekler: { tarih: '2026-12-17', kodBas: 'A-3', kodBit: 'B', aktiflik: 'tumu', bakiye: 'sifir' } });
    expect(satirlar.map((s) => s.kod)).toEqual(['B-1']);
  });
});
