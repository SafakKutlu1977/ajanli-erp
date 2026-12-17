import { describe, expect, it } from 'vitest';
import { yaslandir, yonetimOzeti } from './yonetim.js';

describe('yönetim özeti', () => {
  it('yaşlandırma en yeni kayıtlardan geriye karşılanır', () => {
    const r = yaslandir(150, [{ tarih: '2026-08-01', tutar: 100 }, { tarih: '2026-11-20', tutar: 50 }, { tarih: '2026-12-10', tutar: 40 }], '2026-12-17');
    // 40 (7 gün) + 50 (27 gün) → 0-30; kalan 60 → 138 gün
    expect(r.kovalar).toEqual([90, 0, 0, 60]);
    expect(r.enEskiGun).toBe(138);
  });

  it('alacak ve borçları gruplar, fark ve dönemleri hesaplar', () => {
    const o = yonetimOzeti({
      bugun: '2026-12-17',
      cariler: [
        { id: 'm1', kod: 'M1', unvan: 'Müşteri 1', tur: 'musteri', riskLimiti: 500, borc: 1000, alacak: 200 },
        { id: 'm2', kod: 'M2', unvan: 'Müşteri 2', tur: 'musteri', riskLimiti: null, borc: 0, alacak: 50 },
        { id: 't1', kod: 'T1', unvan: 'Tedarikçi', tur: 'tedarikci', riskLimiti: null, borc: 100, alacak: 400 },
        { id: 't2', kod: 'T2', unvan: 'Avans', tur: 'tedarikci', riskLimiti: null, borc: 30, alacak: 0 },
        { id: 's', kod: 'S', unvan: 'Sıfır', tur: 'her_ikisi', riskLimiti: null, borc: 10, alacak: 10 },
      ],
      cariHareketler: [
        { cariId: 'm1', tarih: '2026-12-01', belgeTuru: 'fatura', borc: 1000, alacak: 0 },
        { cariId: 'm1', tarih: '2026-12-05', belgeTuru: 'tahsilat', borc: 0, alacak: 200 },
        { cariId: 't1', tarih: '2026-11-10', belgeTuru: 'odeme', borc: 100, alacak: 0 },
      ],
      faturalar: [
        { yon: 'satis', tip: 'SATIS', tarih: '2026-12-01', araToplam: 800, durum: 'kesildi' },
        { yon: 'satis', tip: 'IADE', tarih: '2026-12-03', araToplam: 50, durum: 'hata' },
        { yon: 'alis', tip: 'SATIS', tarih: '2026-11-05', araToplam: 300, durum: 'kabul' },
        { yon: 'satis', tip: 'SATIS', tarih: '2026-12-02', araToplam: 999, durum: 'iptal' },
      ],
      siparisSatirlari: [
        { siparisId: 'a', tur: 'satis', durum: 'kismi', teslimTarihi: '2026-12-01', tutar: 100, miktar: 10, teslimMiktar: 4 },
        { siparisId: 'a', tur: 'satis', durum: 'kismi', teslimTarihi: '2026-12-01', tutar: 50, miktar: 5, teslimMiktar: 5 },
        { siparisId: 'b', tur: 'satinalma', durum: 'taslak', teslimTarihi: null, tutar: 500, miktar: 1, teslimMiktar: 0 },
      ],
      sevkiyatDurumlari: ['planlandi', 'yolda', 'teslim_edildi'],
      stok: { deger: 1000, kalem: 3, kritik: 1, eksi: 0 },
    });
    expect(o.alacaklar.musteriler).toMatchObject({ toplam: 800, adet: 1 });
    expect(o.alacaklar.tedarikciAvanslari.toplam).toBe(30);
    expect(o.borclar.tedarikciler.toplam).toBe(300);
    expect(o.borclar.musteriAvanslari.toplam).toBe(50);
    expect(o.fark).toBe(830 - 350);
    expect(o.netDurum).toBe(480 + 1000);
    expect(o.riskAsanlar).toHaveLength(1);
    expect(o.riskAsanlar[0].riskAsimi).toBe(300);
    expect(o.donem.buAy).toEqual({ satis: 750, alis: 0, tahsilat: 200, odeme: 0 });
    expect(o.donem.gecenAy).toEqual({ satis: 0, alis: 300, tahsilat: 0, odeme: 100 });
    expect(o.siparisler.satis).toEqual({ adet: 1, tutar: 60, geciken: 1 });
    expect(o.siparisler.satinalma.adet).toBe(0);
    expect(o.sevkiyat).toEqual({ bekleyen: 1, yolda: 1 });
    expect(o.efatura.hatali).toBe(1);
    expect(o.yaslandirma.alacak).toEqual([800, 0, 0, 30]);
  });
});
