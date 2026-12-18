import { describe, expect, it } from 'vitest';
import { uyarilarHesapla, type UyariGirdisi } from './uyari.js';

const bos: UyariGirdisi = { bugun: '2026-12-18', cariler: [], urunler: [], depolar: [{ aktif: true }], finansHesaplari: [{ tur: 'kasa', aktif: true, ad: 'Kasa', muhasebeKodu: '100.01', bakiye: 0 }, { tur: 'banka', aktif: true, ad: 'Banka', muhasebeKodu: '102.01', bakiye: 0 }], cekler: [], siparisler: [], vadeliler: [] };

describe('uyarılar', () => {
  it('eksiksiz veride uyarı çıkmaz', () => {
    expect(uyarilarHesapla(bos)).toEqual([]);
  });
  it('eksik tanım ve kayıtları sonucuyla sıralı verir', () => {
    const u = uyarilarHesapla({ ...bos, depolar: [],
      muhasebe: { hesapSayisi: 0, otomatik: true, eksikBaglantilar: [], eksikKdv: [], bekleyenler: [], mizanFarki: 0 },
      cariler: [
        { id: 'a', kod: 'C1', unvan: 'Vergisiz', aktif: true, tur: 'musteri', vergiNo: null, vergiDairesi: null, adres: 'x', il: 'y', riskLimiti: 100, bakiye: 500, eposta: 'a@b.c', telefon: null },
        { id: 'b', kod: 'C2', unvan: 'Aday', aktif: true, sinif: 'aday', tur: 'musteri', vergiNo: null, vergiDairesi: null, adres: null, il: null, riskLimiti: null, bakiye: 0, eposta: null, telefon: null },
      ],
      urunler: [{ id: 'u', kod: 'U1', ad: 'Köfte', aktif: true, hesapTuru: 'ticari_mal', barkod: '1', kritikStok: 10, toplamStok: -2, satisFiyati: null, alisFiyati: 5 }],
    });
    const kod = u.map((x) => x.kod);
    expect(kod).toEqual(expect.arrayContaining(['hesap-plani', 'depo-yok', 'cari-vergi', 'cari-risk', 'urun-satis-fiyat', 'urun-kritik', 'urun-eksi']));
    expect(u[0].seviye).toBe('kritik');
    expect(u.find((x) => x.kod === 'cari-vergi')).toMatchObject({ adet: 1, ornekler: [{ ad: 'C1 · Vergisiz', rota: 'carikart-a' }] });
    expect(u.find((x) => x.kod === 'hesap-plani')!.sonuc).toMatch(/muhasebeleşmez/);
  });
});
