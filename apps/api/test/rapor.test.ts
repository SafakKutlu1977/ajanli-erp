import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
});
afterAll(() => o?.kapat());

const calistir = (token: string, tanim: object) => o.istek(token, 'POST', '/raporlar/calistir', { tanim });

describe('rapor çalıştırma', () => {
  it('merkez tüm ağın stoğunu firmalara göre görür', async () => {
    const r = await calistir(merkez, { veriSeti: 'anlik_stok', satirlar: ['urunKodu'], sutunlar: ['firma'], degerler: ['miktar'], filtreler: [{ alan: 'urunKodu', degerler: ['HAM-001'] }], gorunum: 'tablo' });
    expect(r.statusCode).toBe(200);
    expect(r.json().satirlar).toEqual([
      { urunKodu: 'HAM-001', firma: 'Kadıköy Burger Ltd. Şti.', miktar: 240 },
      { urunKodu: 'HAM-001', firma: 'Örnek Burger Gıda A.Ş.', miktar: 2400 },
    ]);
  });

  it('franchise firma listesi verse bile yalnızca kendi verisini görür', async () => {
    const r = await calistir(kadikoy, { veriSeti: 'anlik_stok', satirlar: ['firma'], sutunlar: [], degerler: ['miktar'], filtreler: [],
      firmaIdler: [o.veri.merkezId, o.veri.kadikoyId], gorunum: 'tablo' });
    expect(r.json().satirlar.map((s: { firma: string }) => s.firma)).toEqual(['Kadıköy Burger Ltd. Şti.']);
  });

  it('yalnızca başka firmayı isteyen franchise reddedilir', async () => {
    const r = await calistir(kadikoy, { veriSeti: 'anlik_stok', satirlar: ['firma'], sutunlar: [], degerler: ['miktar'], filtreler: [],
      firmaIdler: [o.veri.merkezId], gorunum: 'tablo' });
    expect(r.statusCode).toBe(403);
  });

  it('tanımsız alan ile SQL enjeksiyonu denemesi reddedilir', async () => {
    const r = await calistir(merkez, { veriSeti: 'anlik_stok', satirlar: ['firma_id"; DROP TABLE erp.firma; --'], sutunlar: [], degerler: ['miktar'], filtreler: [], gorunum: 'tablo' });
    expect(r.statusCode).toBe(400);
  });

  it('cari hareketleri ölçüleri ve sıralama', async () => {
    const r = await calistir(merkez, { veriSeti: 'cari_hareketleri', satirlar: ['cari'], sutunlar: [], degerler: ['bakiye', 'hareketSayisi'],
      filtreler: [], siralama: { alan: 'bakiye', yon: 'azalan' }, firmaIdler: [o.veri.merkezId], gorunum: 'tablo' });
    expect(r.json().satirlar).toEqual([
      { cari: 'Kadıköy Burger Ltd. Şti.', bakiye: 18250, hareketSayisi: 1 },
      { cari: 'Anadolu Et Ürünleri A.Ş.', bakiye: -44400, hareketSayisi: 1 },
    ]);
  });

  it('stok hareketlerinde tarih aralığı ve türkçe etiketler', async () => {
    const bugun = new Date().toISOString().slice(0, 10);
    const r = await calistir(merkez, { veriSeti: 'stok_hareketleri', satirlar: ['tur'], sutunlar: [], degerler: ['giris', 'girisTutari'],
      filtreler: [], tarihAraligi: { baslangic: '2020-01-01' }, firmaIdler: [o.veri.merkezId], gorunum: 'tablo' });
    expect(r.json().satirlar).toEqual([{ tur: 'Açılış', giris: 13600, girisTutari: 44400 + 11160 + 6300 + 18000 + 8100 }]);
    const bos = await calistir(merkez, { veriSeti: 'stok_hareketleri', satirlar: ['tur'], sutunlar: [], degerler: ['giris'], filtreler: [],
      tarihAraligi: { bitis: '2020-01-01' }, gorunum: 'tablo' });
    expect(bos.json().satirlar).toEqual([]);
    expect(bugun).toBeTruthy();
  });

  it('filtre için alan değerlerini listeler', async () => {
    const r = await o.istek(kadikoy, 'POST', '/raporlar/alan-degerleri', {
      alan: 'depo', tanim: { veriSeti: 'anlik_stok', satirlar: [], sutunlar: [], degerler: ['miktar'], filtreler: [], gorunum: 'tablo' } });
    expect(r.json()).toEqual(['Kadıköy Moda Mutfak']);
  });
});

describe('kayıtlı raporlar', () => {
  const tanim = { veriSeti: 'anlik_stok', satirlar: ['urun'], sutunlar: [], degerler: ['miktar'], filtreler: [], gorunum: 'cubuk' };

  it('kişisel rapor yalnızca sahibine görünür', async () => {
    expect((await o.istek(kadikoy, 'POST', '/raporlar', { ad: 'Benim stoğum', tanim })).statusCode).toBe(201);
    expect((await o.istek(kadikoy, 'GET', '/raporlar')).json().map((r: { ad: string }) => r.ad)).toEqual(['Benim stoğum']);
    expect((await o.istek(merkez, 'GET', '/raporlar')).json()).toEqual([]);
  });

  it('franchise ağ geneline paylaşamaz, merkez paylaşır', async () => {
    expect((await o.istek(kadikoy, 'POST', '/raporlar', { ad: 'Paylaş', tanim, paylasim: 'ag' })).statusCode).toBe(403);
    const r = await o.istek(merkez, 'POST', '/raporlar', { ad: 'Ağ stoğu', tanim, paylasim: 'ag' });
    expect(r.statusCode).toBe(201);
    const gorulen = (await o.istek(kadikoy, 'GET', '/raporlar')).json();
    expect(gorulen.map((x: { ad: string; benim: boolean }) => [x.ad, x.benim])).toEqual([['Ağ stoğu', false], ['Benim stoğum', true]]);
    expect((await o.istek(kadikoy, 'DELETE', `/raporlar/${r.json().id}` as never)).statusCode).toBe(404);
  });
});
