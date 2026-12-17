import { describe, expect, it } from 'vitest';
import { kodAraligindaMi, maliAnaliz, type MaliAnalizGirdisi } from './maliAnaliz.js';

const girdi = (ek: Partial<MaliAnalizGirdisi> = {}): MaliAnalizGirdisi => ({
  tarih: '2026-12-15',
  cariler: [
    { id: 'm1', kod: 'M001', unvan: 'Müşteri A', tur: 'musteri' },
    { id: 'm2', kod: 'M002', unvan: 'Peşin ödeyen', tur: 'musteri' },
    { id: 't1', kod: 'T001', unvan: 'Tedarikçi B', tur: 'tedarikci' },
    { id: 't2', kod: 'T002', unvan: 'Avans verilen', tur: 'tedarikci' },
  ],
  cariHareketler: [
    { cariId: 'm1', tarih: '2026-12-01', borc: 1000, alacak: 0 },
    { cariId: 'm1', tarih: '2026-12-20', borc: 500, alacak: 0 }, // rapor tarihinden sonra
    { cariId: 'm2', tarih: '2026-12-02', borc: 0, alacak: 300 },
    { cariId: 't1', tarih: '2026-12-03', borc: 0, alacak: 800 },
    { cariId: 't2', tarih: '2026-12-04', borc: 200, alacak: 0 },
  ],
  faturalar: [
    { yon: 'satis', tip: 'SATIS', tarih: '2026-12-05', kdvToplam: 200, durum: 'gonderildi' },
    { yon: 'alis', tip: 'SATIS', tarih: '2026-12-06', kdvToplam: 500, durum: 'kayitli' },
    { yon: 'alis', tip: 'SATIS', tarih: '2026-11-06', kdvToplam: 999, durum: 'kayitli' }, // geçen ay
    { yon: 'satis', tip: 'SATIS', tarih: '2026-12-07', kdvToplam: 999, durum: 'iptal' },
  ],
  stok: [
    { hesapTuru: 'hammadde', kategori: 'Et', tutar: 400 },
    { hesapTuru: 'sarf', kategori: 'Ambalaj', tutar: 100 },
    { hesapTuru: 'mamul', kategori: null, tutar: 250 },
    { hesapTuru: 'ticari_mal', kategori: 'İçecek', tutar: 50 },
    { hesapTuru: 'hizmet', kategori: null, tutar: 999 },
  ],
  elle: [{ kod: 'kasa', tutar: 1200, aciklama: 'Gün sonu' }, { kod: 'saticilar', tutar: 100 }],
  ...ek,
});
const bul = (a: ReturnType<typeof maliAnaliz>, kod: string) => [...a.borclar, ...a.varliklar].find((k) => k.kod === kod)!;

describe('mali analiz', () => {
  it('cari bakiyeleri rapor tarihine göre dört kaleme ayırır, elle tutarı düzeltme olarak ekler', () => {
    const a = maliAnaliz(girdi());
    expect(bul(a, 'musteriler')).toMatchObject({ otomatik: 1000, bakiye: 1000 });
    expect(bul(a, 'alinan_avans').bakiye).toBe(300);
    expect(bul(a, 'saticilar')).toMatchObject({ otomatik: 800, elle: 100, bakiye: 900 });
    expect(bul(a, 'verilen_avans').bakiye).toBe(200);
    expect(bul(a, 'kasa')).toMatchObject({ otomatik: null, elle: 1200, elleAciklama: 'Gün sonu' });
  });

  it('KDV farkını devreden ya da ödenecek olarak yazar, stok değerini hesap türüne göre böler', () => {
    const a = maliAnaliz(girdi());
    expect(a.kdv).toEqual({ donem: '2026-12', hesaplanan: 200, indirilecek: 500 });
    expect(bul(a, 'devreden_kdv').bakiye).toBe(300);
    expect(bul(a, 'vergi_dairesi').bakiye).toBe(0);
    expect(bul(a, 'hammadde')).toMatchObject({ bakiye: 500, detay: [{ ad: 'Et', tutar: 400 }, { ad: 'Ambalaj', tutar: 100 }] });
    expect(bul(a, 'mamul').bakiye).toBe(250);
    expect(bul(a, 'ticari_mal').bakiye).toBe(50);
    expect(a.toplamVarlik).toBe(1000 + 200 + 1200 + 300 + 500 + 250 + 50);
    expect(a.toplamBorc).toBe(900 + 300);
    expect(a.net).toBe(a.toplamVarlik - a.toplamBorc);
  });

  it('stok izni yoksa stok kalemleri boş, cari kod aralığı uygulanır', () => {
    const a = maliAnaliz(girdi({ stok: null, cariBas: 'T', cariBit: 'T' }));
    expect(a.stokIzni).toBe(false);
    expect(bul(a, 'hammadde').otomatik).toBeNull();
    expect(bul(a, 'musteriler').bakiye).toBe(0);
    expect(bul(a, 'saticilar').otomatik).toBe(800);
    expect(kodAraligindaMi('m005', 'M001', 'M010')).toBe(true);
    expect(kodAraligindaMi('M011', 'M001', 'M010')).toBe(false);
  });
});
