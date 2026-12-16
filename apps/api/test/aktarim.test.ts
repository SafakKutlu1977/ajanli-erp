import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

let o: TestOrtami;
let kadikoy: string;
beforeAll(async () => { o = await testOrtamiKur(); kadikoy = await o.giris('kadikoy@ornek.test'); });
afterAll(() => o?.kapat());

const yol = (tur: string) => `/firmalar/${o.veri.kadikoyId}/aktarim/${tur}`;

describe('cari aktarımı', () => {
  const satirlar = [
    { kod: 'A-1', unvan: 'Alfa Gıda', tur: 'müşteri', bakiye: '1.250,50' },
    { kod: 'A-2', unvan: 'Beta Ambalaj', tur: 'satıcı', vergiNo: '1234567890', bakiye: '-800' },
    { kod: 'A-3', unvan: '', tur: 'x' },
    { kod: 'M-001', unvan: 'Zaten var' },
  ];

  it('önizleme hiçbir şey yazmaz', async () => {
    const r = await o.istek(kadikoy, 'POST', yol('cari'), { satirlar });
    expect(r.json()).toMatchObject({ toplam: 4, eklenecek: 2, atlanacak: 1, hatali: 1, kaydedildi: false });
    expect(r.json().hatalar[0]).toMatchObject({ satir: 3 });
    const [{ n }] = await o.admin`SELECT count(*)::int AS n FROM erp.cari WHERE kod LIKE 'A-%'`;
    expect(n).toBe(0);
  });

  it('kaydet cari ve açılış bakiyelerini yazar', async () => {
    const r = await o.istek(kadikoy, 'POST', yol('cari'), { satirlar, kaydet: true, kaynak: 'logo.xlsx' });
    expect(r.json()).toMatchObject({ eklenecek: 2, kaydedildi: true });
    const liste = (await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/cariler?ara=A-`)).json();
    expect(liste.map((c: { kod: string; bakiye: number }) => [c.kod, c.bakiye])).toEqual([['A-1', 1250.5], ['A-2', -800]]);
    const [olay] = await o.admin`SELECT veri FROM erp.outbox WHERE olay_turu = 'AktarimTamamlandi'`;
    expect(olay.veri).toMatchObject({ tur: 'cari', kaynak: 'logo.xlsx', eklenen: 2 });
  });

  it('aynı dosya ikinci kez aktarılınca kayıtlar atlanır', async () => {
    const r = await o.istek(kadikoy, 'POST', yol('cari'), { satirlar, kaydet: true });
    expect(r.json()).toMatchObject({ eklenecek: 0, atlanacak: 3 });
  });
});

describe('ürün aktarımı', () => {
  it('açılış stoğu için depo ister', async () => {
    const r = await o.istek(kadikoy, 'POST', yol('urun'), { satirlar: [{ kod: 'Y-1', ad: 'Yağ', miktar: '10' }], kaydet: true });
    expect(r.statusCode).toBe(400);
  });

  it('ürünleri ve açılış stoğunu yazar; merkezin ortak kodlarını atlar', async () => {
    const depolar = (await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/depolar`)).json();
    const r = await o.istek(kadikoy, 'POST', yol('urun'), {
      depoId: depolar[0].id, kaydet: true,
      satirlar: [
        { kod: 'Y-1', ad: 'Ayçiçek yağı', birim: 'lt', kdvOrani: '%1', miktar: '18', birimMaliyet: '62,5' },
        { kod: 'Y-2', ad: 'Tuz', birim: 'kg' },
        { kod: 'HAM-001', ad: 'Merkezde zaten var' },
      ],
    });
    expect(r.json()).toMatchObject({ eklenecek: 2, atlanacak: 1, kaydedildi: true });
    const stok = (await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/stok?depoId=${depolar[0].id}`)).json();
    expect(stok.find((s: { urunKodu: string }) => s.urunKodu === 'Y-1')).toMatchObject({ miktar: 18, birim: 'LT' });
  });

  it('başka firmanın deposu reddedilir', async () => {
    const merkez = await o.giris('merkez@ornek.test');
    const md = (await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/depolar`)).json()[0].id;
    const r = await o.istek(kadikoy, 'POST', yol('urun'), { depoId: md, kaydet: true, satirlar: [{ kod: 'Y-9', ad: 'Biber', miktar: 1 }] });
    expect(r.statusCode).toBe(404);
  });
});
