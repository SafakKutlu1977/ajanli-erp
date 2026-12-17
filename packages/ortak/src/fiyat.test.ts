import { describe, expect, it } from 'vitest';
import { fiyatCoz, hedefSatisFiyati, karOrani, type FiyatSatiri } from './fiyat.js';

const S = (x: Partial<FiyatSatiri>): FiyatSatiri => ({ tur: 'satis', birim: 'ADET', fiyat: 10, paraBirimi: 'TRY', kdvDahil: false, ...x });
const soru = { tur: 'satis' as const, birim: 'ADET', miktar: 1, tarih: '2026-12-17', kdvOrani: 20 };

describe('fiyat çözümleme', () => {
  const satirlar = [
    S({ fiyat: 30 }),
    S({ fiyatGrubuId: 'bayi', fiyat: 25 }),
    S({ fiyatGrubuId: 'bayi', fiyat: 22, minMiktar: 100 }),
    S({ fiyatGrubuId: 'bayi', fiyat: 20, baslangic: '2026-12-20' }),
    S({ fiyatGrubuId: 'bayi', fiyat: 24, baslangic: '2026-12-01', bitis: '2026-12-31' }),
    S({ birim: 'KOLI', fiyat: 1300 }),
  ];
  it('grubun geçerli ve en yeni fiyatı', () => {
    expect(fiyatCoz(satirlar, { ...soru, fiyatGrubuId: 'bayi' })).toMatchObject({ birimFiyat: 24, kaynak: 'grup' });
  });
  it('asgari miktar kademesi', () => {
    expect(fiyatCoz(satirlar, { ...soru, fiyatGrubuId: 'bayi', miktar: 150 })).toMatchObject({ birimFiyat: 22, minMiktar: 100 });
  });
  it('grubu olmayan cariye genel fiyat, başka birime o birimin fiyatı', () => {
    expect(fiyatCoz(satirlar, soru)).toMatchObject({ birimFiyat: 30, kaynak: 'genel' });
    expect(fiyatCoz(satirlar, { ...soru, birim: 'KOLI' })?.birimFiyat).toBe(1300);
  });
  it('liste yoksa varsayılan fiyat; KDV dahil fiyat nete çevrilir, iskonto gelir', () => {
    expect(fiyatCoz([], soru, { fiyat: 120, paraBirimi: 'TRY', kdvDahil: true, iskonto: 5 }))
      .toMatchObject({ birimFiyat: 100, fiyat: 120, iskontoOrani: 5, kaynak: 'varsayilan' });
    expect(fiyatCoz([], soru, { fiyat: null, paraBirimi: 'TRY', kdvDahil: false, iskonto: 0 })).toBeNull();
  });
  it('kârlılık', () => {
    expect(hedefSatisFiyati(80, 25)).toBe(100);
    expect(karOrani(100, 80)).toBe(25);
    expect(karOrani(100, 0)).toBeNull();
  });
});
