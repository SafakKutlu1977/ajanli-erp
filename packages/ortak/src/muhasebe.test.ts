import { describe, expect, it } from 'vitest';
import {
  HesapCozucu, VARSAYILAN_MUHASEBE_AYARI, standartHesapPlani, faturaFisi, finansFisi, stokFisi, cariHareketFisi, mizanHesapla,
  sonrakiAltKod, hesapSatiriDogrula, eksikUstHesaplar, varsayilanBakiyeTuru, fisHatasi, hesapKoduKarsilastir, type MuhHesap,
} from './index.js';

const plan = () => new Map(standartHesapPlani().map((h) => [h.kod, h] as [string, MuhHesap]));
const cozucu = (h = plan()) => new HesapCozucu(h, VARSAYILAN_MUHASEBE_AYARI, new Map());
const musteri = { id: 'c1', kod: 'M1', unvan: 'Moda Kafe', tur: 'musteri' as const };
const urun = { id: 'u1', kod: 'K1', ad: 'Kola' };

describe('muhasebe', () => {
  it('kod yardımcıları', () => {
    expect(sonrakiAltKod('120.01', ['120.01.0001', '120.01.0007', '120.02'])).toBe('120.01.0008');
    expect(sonrakiAltKod('120.01', ['120.01'])).toBe('120.01.001');
    expect(varsayilanBakiyeTuru('391.01')).toBe('alacakli');
    expect(varsayilanBakiyeTuru('621.01')).toBe('borclu');
    expect(varsayilanBakiyeTuru('600.20')).toBe('alacakli');
    expect(varsayilanBakiyeTuru('257')).toBe('alacakli');
    expect(['600.10', '600.2', '100', '600.01'].sort(hesapKoduKarsilastir)).toEqual(['100', '600.01', '600.2', '600.10']);
    expect(eksikUstHesaplar(new Set(['120', '120.01.001']))).toEqual(['120.01']);
    expect(hesapSatiriDogrula({ kod: '100.01', ad: 'KASA', bakiyeTuru: 'Borclu', aktif: 'Seçili' }).veri?.bakiyeTuru).toBe('borclu');
    expect(hesapSatiriDogrula({ kod: '', ad: 'MERCAN' }).hatalar.length).toBe(1);
  });

  it('satış faturası: cari hesabı açılır, satış ve KDV ayrı hesaplara', () => {
    const c = cozucu();
    const f = faturaFisi({ yon: 'satis', tip: 'SATIS', no: 'ABC2026000000001', tarih: '2026-12-01', cari: musteri,
      satirlar: [{ urun, tutar: 1000, kdvOrani: 20 }, { urun, tutar: 100, kdvOrani: 1 }] }, c);
    expect(f.hatalar).toEqual([]);
    expect(f.yeniHesaplar).toEqual([{ kod: '120.01.001', ad: 'MODA KAFE', bakiyeTuru: 'borclu', cariId: 'c1' }]);
    const ozet = Object.fromEntries(f.satirlar.map((s) => [s.hesapKodu, s.borc || -s.alacak]));
    expect(ozet).toEqual({ '120.01.001': 1301, '600.20': -1000, '391.20': -200, '600.01': -100, '391.01': -1 });
    expect(fisHatasi(f.satirlar)).toBeUndefined();
  });

  it('alış iade ve eksik hesap hatası', () => {
    const tedarikci = { id: 't1', kod: 'T1', unvan: 'Ege', tur: 'tedarikci' as const, muhasebeKodu: '320.01' };
    const f = faturaFisi({ yon: 'alis', tip: 'IADE', no: 'X1', tarih: '2026-12-01', cari: tedarikci, satirlar: [{ urun, tutar: 50, kdvOrani: 10 }] }, cozucu());
    expect(Object.fromEntries(f.satirlar.map((s) => [s.hesapKodu, s.borc || -s.alacak]))).toEqual({ '320.01': 55, '153.01': -50, '391.10': -5 });
    const h = plan(); h.delete('600.20');
    const g = faturaFisi({ yon: 'satis', tip: 'SATIS', no: 'X2', tarih: '2026-12-01', cari: musteri, satirlar: [{ urun, tutar: 10, kdvOrani: 20 }] }, cozucu(h));
    expect(g.hatalar[0]).toMatch(/600.20 hesap planında yok/);
    expect(g.satirlar).toEqual([]);
  });

  it('ana hesaba kayıt yapılamaz', () => {
    const g = faturaFisi({ yon: 'satis', tip: 'SATIS', no: 'X3', tarih: '2026-12-01', cari: { ...musteri, muhasebeKodu: '120' }, satirlar: [{ urun, tutar: 10, kdvOrani: 20 }] }, cozucu());
    expect(g.hatalar[0]).toMatch(/ana hesap/);
  });

  it('finans, stok ve cari hareket fişleri', () => {
    const t = finansFisi({ tur: 'kasa_tahsilat', no: 'KT-1', tarih: '2026-12-02', satirlar: [
      { borc: 500, alacak: 0, hesap: { id: 'k', tur: 'kasa', ad: 'Kasa' } },
      { borc: 0, alacak: 500, cari: { ...musteri, muhasebeKodu: '120.01' } },
    ] }, cozucu(), 'Kasa tahsilatı');
    expect(t.tur).toBe('tahsil');
    expect(t.satirlar.map((s) => [s.hesapKodu, s.borc, s.alacak])).toEqual([['100.01', 500, 0], ['120.01', 0, 500]]);
    const s = stokFisi({ tur: 'sayim', no: 'SY-1', tarih: '2026-12-03', satirlar: [
      { urun, yon: -1, miktar: 2, birimMaliyet: 10 }, { urun, yon: 1, miktar: 1, birimMaliyet: 10 }] }, cozucu());
    expect(s.satirlar.map((x) => [x.hesapKodu, x.borc, x.alacak])).toEqual([['197.01', 20, 0], ['153.01', 10, 0], ['153.01', 0, 20], ['397.01', 0, 10]]);
    expect(stokFisi({ tur: 'transfer', no: 'TR-1', tarih: '2026-12-03', satirlar: [] }, cozucu()).gerekmez).toBe(true);
    const a = cariHareketFisi({ belgeTuru: 'acilis', tarih: '2026-01-01', borc: 0, alacak: 300, cari: { ...musteri, tur: 'tedarikci', muhasebeKodu: '320.01' } }, cozucu());
    expect(a.tur).toBe('acilis');
    expect(a.satirlar.map((x) => [x.hesapKodu, x.borc, x.alacak])).toEqual([['549.01', 300, 0], ['320.01', 0, 300]]);
  });

  it('mizan üst hesaplara toplar', () => {
    const m = mizanHesapla(standartHesapPlani(), new Map([['120.01.001', { borc: 100, alacak: 30 }], ['600.20', { borc: 0, alacak: 70 }]]));
    expect(m.map((x) => [x.kod, x.borcBakiye, x.alacakBakiye])).toEqual([
      ['120', 70, 0], ['120.01', 70, 0], ['120.01.001', 70, 0], ['600', 0, 70], ['600.20', 0, 70]]);
    expect(mizanHesapla(standartHesapPlani(), new Map([['600.20', { borc: 0, alacak: 70 }]]), 1).map((x) => x.kod)).toEqual(['600']);
  });
});
