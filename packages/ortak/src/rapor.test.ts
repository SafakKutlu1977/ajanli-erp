import { describe, expect, it } from 'vitest';
import { pivotla, raporTanimiDenetle, raporuBellekteCalistir, type RaporTanimi } from './rapor.js';

const kayitlar = [
  { firma: 'A', depo: 'Mutfak', urun: 'Köfte', gun: '2026-12-01', ay: '2026-12', tur: 'Giriş', netMiktar: 10, giris: 10, cikis: 0, fire: 0, girisTutari: 185 },
  { firma: 'A', depo: 'Mutfak', urun: 'Köfte', gun: '2026-12-02', ay: '2026-12', tur: 'Çıkış', netMiktar: -4, giris: 0, cikis: 4, fire: 0, girisTutari: 0 },
  { firma: 'A', depo: 'Soğuk', urun: 'Köfte', gun: '2026-12-02', ay: '2026-12', tur: 'Giriş', netMiktar: 6, giris: 6, cikis: 0, fire: 0, girisTutari: 111 },
  { firma: 'B', depo: 'Mutfak', urun: 'Ekmek', gun: '2026-12-03', ay: '2026-12', tur: 'Fire', netMiktar: -2, giris: 0, cikis: 2, fire: 2, girisTutari: 0 },
];
const temel: RaporTanimi = { veriSeti: 'stok_hareketleri', satirlar: ['urun'], sutunlar: [], degerler: ['netMiktar', 'hareketSayisi'], filtreler: [], gorunum: 'tablo' };

describe('rapor motoru', () => {
  it('boyuta göre gruplar ve toplar', () => {
    const s = raporuBellekteCalistir(temel, kayitlar);
    expect(s.satirlar).toEqual([{ urun: 'Ekmek', netMiktar: -2, hareketSayisi: 1 }, { urun: 'Köfte', netMiktar: 12, hareketSayisi: 3 }]);
  });
  it('filtre ve tarih aralığı uygular', () => {
    const s = raporuBellekteCalistir({ ...temel, filtreler: [{ alan: 'depo', degerler: ['Mutfak'] }], tarihAraligi: { bitis: '2026-12-02' } }, kayitlar);
    expect(s.satirlar).toEqual([{ urun: 'Köfte', netMiktar: 6, hareketSayisi: 2 }]);
  });
  it('ölçüye göre azalan sıralar', () => {
    const s = raporuBellekteCalistir({ ...temel, satirlar: ['depo'], siralama: { alan: 'netMiktar', yon: 'azalan' } }, kayitlar);
    expect(s.satirlar.map((r) => r.depo)).toEqual(['Soğuk', 'Mutfak']);
  });
  it('pivot satır, sütun ve genel toplamları hesaplar', () => {
    const t = { ...temel, satirlar: ['urun'], sutunlar: ['depo'], degerler: ['netMiktar'] };
    const p = pivotla(t, raporuBellekteCalistir(t, kayitlar));
    expect(p.sutunBasliklari).toEqual([['Mutfak'], ['Soğuk']]);
    expect(p.hucreler).toEqual([[[-2], [null]], [[6], [6]]]);
    expect(p.satirToplamlari).toEqual([[-2], [12]]);
    expect(p.genelToplam).toEqual([10]);
  });
  it('geçersiz alanları reddeder', () => {
    expect(raporTanimiDenetle({ ...temel, satirlar: ['sifre'] })).toContain('boyut');
    expect(raporTanimiDenetle({ ...temel, degerler: [] })).toContain('ölçü');
    expect(raporTanimiDenetle({ ...temel, sutunlar: ['urun'] })).toContain('hem satırda');
  });
});
