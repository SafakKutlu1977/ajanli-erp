import { describe, expect, it } from 'vitest';
import { aktarimPlanla, cariSatiriDogrula, otomatikEsle, sayiOku, urunSatiriDogrula } from './aktarim.js';

describe('sayiOku', () => {
  it.each([
    ['1.234,56', 1234.56], ['1,234.56', 1234.56], ['1234,5', 1234.5], ['1234.5', 1234.5],
    ['12.500', 12500], ['-3.000,00 TL', -3000], [42, 42], ['', undefined], ['abc', NaN],
  ])('%s → %s', (girdi, beklenen) => {
    expect(sayiOku(girdi)).toEqual(beklenen);
  });
});

describe('otomatikEsle', () => {
  it('Logo tarzı cari başlıklarını eşler', () => {
    expect(otomatikEsle('cari', ['Cari Kodu', 'Cari Adı/Ünvanı', 'Vergi No', 'Vergi Dairesi', 'Telefon 1', 'Bakiye'])).toEqual({
      kod: 'Cari Kodu', unvan: 'Cari Adı/Ünvanı', vergiNo: 'Vergi No', vergiDairesi: 'Vergi Dairesi', telefon: 'Telefon 1', bakiye: 'Bakiye',
    });
  });
  it('Mikro tarzı stok başlıklarını eşler', () => {
    expect(otomatikEsle('urun', ['STOK KODU', 'STOK İSMİ', 'BİRİM', 'KDV %', 'MİKTAR'])).toEqual({
      kod: 'STOK KODU', ad: 'STOK İSMİ', birim: 'BİRİM', kdvOrani: 'KDV %', miktar: 'MİKTAR',
    });
  });
});

describe('doğrulama', () => {
  it('geçerli cari satırını temizler', () => {
    const d = cariSatiriDogrula({ kod: ' C1 ', unvan: 'Deneme Ltd.', tur: 'Satıcı', vergiNo: '123 456 7890', bakiye: '-1.500,00' });
    expect(d.veri).toMatchObject({ kod: 'C1', tur: 'tedarikci', vergiNo: '1234567890', bakiye: -1500 });
  });
  it('hatalı cari satırının tüm hatalarını listeler', () => {
    expect(cariSatiriDogrula({ kod: '', unvan: 'X', vergiNo: '12' }).hatalar).toHaveLength(3);
  });
  it('ürün birimi ve KDV oranını yorumlar', () => {
    expect(urunSatiriDogrula({ kod: 'U1', ad: 'Un', birim: 'Kg', kdvOrani: '0,10', miktar: '25' }).veri)
      .toMatchObject({ birim: 'KG', kdvOrani: 10, miktar: 25 });
    expect(urunSatiriDogrula({ kod: 'U2', ad: 'Su', birim: 'şişe' }).hatalar[0]).toContain('Birim');
  });
});

describe('aktarimPlanla', () => {
  it('tekrarları, mevcutları ve boş satırları ayıklar', () => {
    const { gecerli, sonuc } = aktarimPlanla([
      { kod: 'A', unvan: 'Birinci' }, { kod: 'a', unvan: 'Tekrar' }, { kod: '', unvan: '' },
      { kod: 'VAR', unvan: 'Zaten var' }, { kod: 'B', unvan: '' },
    ], cariSatiriDogrula, new Set(['VAR']));
    expect(gecerli.map((g) => g.veri.kod)).toEqual(['A']);
    expect(sonuc).toMatchObject({ toplam: 4, eklenecek: 1, atlanacak: 1, hatali: 2 });
    expect(sonuc.hatalar.map((h) => h.satir)).toEqual([2, 5]);
  });
});
