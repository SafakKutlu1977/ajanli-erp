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

const f = (s: string) => `/firmalar/${o.veri.merkezId}/analiz${s}`;

describe('maliyet analizi', () => {
  it('maliyet ayarını varsayılanla döner, doğrular ve kaydeder', async () => {
    const a = (await o.istek(merkez, 'GET', f('/maliyet-ayari'))).json();
    expect(a).toMatchObject({ yontem: 'hareketliOrtalama', receteMaliyeti: true, maliyetYoksa: 'standart' });
    expect((await o.istek(merkez, 'PUT', f('/maliyet-ayari'), { ...a, firePayi: 150 })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f('/maliyet-ayari'), { ...a, yontem: 'lifo' })).statusCode).toBe(400);
    const p = await o.istek(merkez, 'PUT', f('/maliyet-ayari'), { ...a, yontem: 'fifo', firePayi: 2.5, giderPayi: 10 });
    expect(p.statusCode).toBe(200);
    expect(p.json()).toMatchObject({ yontem: 'fifo', firePayi: 2.5, giderPayi: 10 });
    expect((await o.istek(kadikoy, 'GET', f('/maliyet-ayari'))).statusCode).toBe(404);
    await o.istek(merkez, 'PUT', f('/maliyet-ayari'), a);
  });

  it('satış faturalarının maliyetini ve kârını tutarlı hesaplar', async () => {
    const [c] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001' AND firma_id = ${o.veri.merkezId}`;
    const [d] = await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`;
    const [u] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`;
    const fa = await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/satis-faturalari`, { evrakTuru: 'toptan', cariId: c.id, depoId: d.id,
      satirlar: [{ urunId: u.id, miktar: 10, birimFiyat: 100, iskontoOrani: 0, kdvOrani: 20 }] });
    expect(fa.statusCode).toBe(201);
    const r = await o.istek(merkez, 'GET', f('/maliyet?baslangic=2020-01-01'));
    expect(r.statusCode).toBe(200);
    const z = r.json();
    const [b] = await o.admin`SELECT coalesce(sum(CASE WHEN f.tip = 'IADE' THEN -fs.tutar ELSE fs.tutar END), 0)::float8 AS t
      FROM erp.fatura f JOIN erp.fatura_satir fs ON fs.fatura_id = f.id
      WHERE f.firma_id = ${o.veri.merkezId} AND f.yon = 'satis' AND f.durum <> 'iptal' AND f.tarih <= ${z.bitis}`;
    expect(z.ozet.tutar).toBeCloseTo(b.t, 2);
    expect(z.ozet.kar).toBeCloseTo(z.ozet.tutar - z.ozet.smm, 2);
    for (const s of z.satirlar) expect(s.smm).toBeCloseTo(s.miktar * s.birimMaliyet, 1);
    const satir = z.satirlar.find((x: { faturaId: string }) => x.faturaId === fa.json().id);
    expect(satir).toMatchObject({ miktar: 10, tutar: 1000, kaynak: 'hareketliOrtalama' });
    expect(satir.birimMaliyet).toBeGreaterThan(0);
    expect(z.yontemler).toHaveLength(5);
    const st = (await o.istek(merkez, 'GET', f('/maliyet?baslangic=2020-01-01&yontem=standart'))).json();
    expect(st.ayar.yontem).toBe('standart');
    expect(st.satirlar.every((s: { kaynak: string }) => ['standart', 'recete', 'yedekStandart', 'yedekSonAlis', 'yok'].includes(s.kaynak))).toBe(true);
    expect((await o.istek(merkez, 'GET', f('/maliyet?baslangic=2026-02-01&bitis=2026-01-01'))).statusCode).toBe(400);
  });
});
