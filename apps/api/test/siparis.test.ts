import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
const k: Record<string, string> = {};

beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
  const [t] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'T-001'`;
  const [m] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001'`;
  const [d] = await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`;
  const [u1] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`;
  const [u2] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'AMB-001'`;
  Object.assign(k, { tedarikci: t.id, musteri: m.id, depo: d.id, kofte: u1.id, kutu: u2.id });
});
afterAll(() => o?.kapat());

const yol = (s = '') => `/firmalar/${o.veri.merkezId}/siparisler${s}`;
const bakiye = async (urun: string) =>
  (await o.admin`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket WHERE depo_id = ${k.depo} AND urun_id = ${urun}`)[0].m as number;

describe('siparişler', () => {
  it('satınalma siparişi: oluştur, onayla, kısmi ve tam mal kabul stoğu artırır', async () => {
    const r = await o.istek(merkez, 'POST', yol(), {
      tur: 'satinalma', cariId: k.tedarikci, depoId: k.depo, tarih: '2026-12-10',
      satirlar: [{ urunId: k.kofte, miktar: 1000, birimFiyat: 20, iskontoOrani: 10 }],
    });
    expect(r.statusCode).toBe(201);
    const s = r.json();
    expect(s.no).toBe('SA-2026-00001');
    expect(s.durum).toBe('taslak');
    // 1000 × 20 × %90 = 18.000; KDV %1 = 180
    expect([s.araToplam, s.kdvToplam, s.genelToplam]).toEqual([18000, 180, 18180]);

    // Taslakken teslim alınamaz
    expect((await o.istek(merkez, 'POST', yol(`/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 1 }] })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', yol(`/${s.id}/onayla`))).json().durum).toBe('onaylandi');

    const once = await bakiye(k.kofte);
    const kismi = (await o.istek(merkez, 'POST', yol(`/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 400 }] })).json();
    expect(kismi.durum).toBe('kismi');
    expect(await bakiye(k.kofte)).toBe(once + 400);
    // Kalandan fazlası reddedilir
    expect((await o.istek(merkez, 'POST', yol(`/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 601 }] })).statusCode).toBe(400);
    const tam = (await o.istek(merkez, 'POST', yol(`/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 600 }] })).json();
    expect(tam.durum).toBe('tamamlandi');
    expect(await bakiye(k.kofte)).toBe(once + 1000);

    const [h] = await o.admin`SELECT tur, birim_maliyet::float8 AS m, siparis_id FROM erp.stok_hareket WHERE siparis_id = ${s.id} LIMIT 1`;
    expect(h).toMatchObject({ tur: 'kabul', m: 18, siparis_id: s.id });
    // Tamamlanan sipariş iptal edilemez
    expect((await o.istek(merkez, 'POST', yol(`/${s.id}/iptal`))).statusCode).toBe(409);
  });

  it('satış siparişi sevkiyatı stoğu düşer, yetersiz stokta reddedilir', async () => {
    const s = (await o.istek(merkez, 'POST', yol(), {
      tur: 'satis', cariId: k.musteri, depoId: k.depo,
      satirlar: [{ urunId: k.kutu, miktar: 7000, birimFiyat: 2 }, { urunId: k.kofte, miktar: 100, birimFiyat: 25 }],
    })).json();
    expect(s.no).toMatch(/^SS-\d{4}-00001$/);
    expect(s.satirlar.map((x: { kdvOrani: number }) => x.kdvOrani)).toEqual([20, 1]);
    await o.istek(merkez, 'POST', yol(`/${s.id}/onayla`));
    const fazla = await o.istek(merkez, 'POST', yol(`/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 7000 }] });
    expect(fazla.statusCode).toBe(409);
    expect(fazla.json().kod).toBe('yetersiz_stok');
    const once = await bakiye(k.kofte);
    const r = await o.istek(merkez, 'POST', yol(`/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[1].id, miktar: 100 }] });
    expect(r.json().durum).toBe('kismi');
    expect(await bakiye(k.kofte)).toBe(once - 100);
  });

  it('satış siparişinde tedarikçi seçilemez', async () => {
    const r = await o.istek(merkez, 'POST', yol(), { tur: 'satis', cariId: k.tedarikci, depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar: 1, birimFiyat: 1 }] });
    expect(r.statusCode).toBe(400);
  });

  it('franchise merkezin siparişlerini göremez, kendi siparişini açabilir', async () => {
    expect((await o.istek(kadikoy, 'GET', yol())).statusCode).toBe(404);
    const [c] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'M-001'`;
    const [d] = await o.admin`SELECT id FROM erp.depo WHERE kod = 'KDK-MUTFAK'`;
    const r = await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.kadikoyId}/siparisler`, {
      tur: 'satis', cariId: c.id, depoId: d.id, satirlar: [{ urunId: k.kofte, miktar: 10, birimFiyat: 30 }],
    });
    expect(r.statusCode).toBe(201);
    // Merkezin carisiyle franchise adına sipariş açılamaz
    const r2 = await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.kadikoyId}/siparisler`, {
      tur: 'satis', cariId: k.musteri, depoId: d.id, satirlar: [{ urunId: k.kofte, miktar: 1, birimFiyat: 1 }],
    });
    expect(r2.statusCode).toBe(404);
    const liste = (await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/siparisler?tur=satis`)).json();
    expect(liste).toHaveLength(1);
  });

  it('sipariş veri seti raporda kullanılabilir', async () => {
    const r = await o.istek(merkez, 'POST', '/raporlar/calistir', { tanim: {
      veriSeti: 'siparisler', satirlar: ['siparisTuru'], sutunlar: [], degerler: ['tutar', 'teslimMiktar'], filtreler: [], gorunum: 'tablo',
      firmaIdler: [o.veri.merkezId],
    } });
    expect(r.statusCode).toBe(200);
    const satirlar = r.json().satirlar as { siparisTuru: string; tutar: number }[];
    expect(satirlar.find((x) => x.siparisTuru === 'Satınalma')!.tutar).toBe(18000);
  });
});
