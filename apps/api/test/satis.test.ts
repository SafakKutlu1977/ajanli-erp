import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

let o: TestOrtami;
let merkez: string;
const k: Record<string, string> = {};

beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  const id = async (q: Promise<{ id: string }[]>) => (await q)[0].id;
  k.musteri = await id(o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001' AND firma_id = ${o.veri.merkezId}`);
  k.tedarikci = await id(o.admin`SELECT id FROM erp.cari WHERE kod = 'T-001' AND firma_id = ${o.veri.merkezId}`);
  k.depo = await id(o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`);
  k.kofte = await id(o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`);
});
afterAll(() => o?.kapat());
const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const stok = async () => Number((await o.admin`SELECT coalesce(sum(yon * miktar), 0) AS m FROM erp.stok_hareket WHERE depo_id = ${k.depo} AND urun_id = ${k.kofte}`)[0].m);
const satir = (ek: Record<string, unknown> = {}) => ({ urunId: k.kofte, miktar: 10, birimFiyat: 100, iskontoOrani: 0, kdvOrani: 20, ...ek });

describe('satış faturaları', () => {
  it('toptan satış faturası stoğu düşer, cariyi borçlandırır, GİB numarası ve XML üretir', async () => {
    const once = await stok();
    const r = await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'toptan', cariId: k.musteri, depoId: k.depo, satirlar: [satir()] });
    expect(r.statusCode).toBe(201);
    const fa = r.json();
    expect(fa).toMatchObject({ evrakTuru: 'toptan', tip: 'SATIS', araToplam: 1000, kdvToplam: 200, genelToplam: 1200, depoAdi: expect.any(String) });
    expect(fa.no).toMatch(/^[A-Z0-9]{3}2\d{3}\d{9}$/);
    expect(await stok()).toBe(once - 10);
    const [h] = await o.admin`SELECT borc::float8 FROM erp.cari_hareket WHERE fatura_id = ${fa.id}`;
    expect(h.borc).toBe(1200);
    const xml = await o.istek(merkez, 'GET', f(`/faturalar/${fa.id}/xml`));
    expect(xml.body).toContain('<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>');
  });

  it('ihracat KDV\'siz ve istisna kodlu, tevkifatlıda KDV\'nin bir kısmı düşer', async () => {
    const ih = (await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'ihracat', cariId: k.musteri, depoId: k.depo, satirlar: [satir()] })).json();
    expect(ih).toMatchObject({ tip: 'ISTISNA', kdvToplam: 0, genelToplam: 1000, istisnaKodu: '301' });
    const xml = (await o.istek(merkez, 'GET', f(`/faturalar/${ih.id}/xml`))).body;
    expect(xml).toContain('<cbc:TaxExemptionReasonCode>301</cbc:TaxExemptionReasonCode>');
    const tv = (await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'tevkifatli', cariId: k.musteri, depoId: k.depo, tevkifatKodu: '604', satirlar: [satir()] })).json();
    expect(tv).toMatchObject({ tip: 'TEVKIFAT', kdvToplam: 200, tevkifatTutari: 100, genelToplam: 1100 });
    expect((await o.istek(merkez, 'GET', f(`/faturalar/${tv.id}/xml`))).body).toContain('WithholdingTaxTotal');
    expect((await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'kdvsiz', cariId: k.musteri, depoId: k.depo, satirlar: [satir()] })).statusCode).toBe(400);
  });

  it('hizmet faturası stoğa dokunmaz; satınalma fiyat farkı yalnızca tedarikçiye kesilir', async () => {
    const once = await stok();
    expect((await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'hizmet', cariId: k.musteri, satirlar: [satir()] })).statusCode).toBe(201);
    expect(await stok()).toBe(once);
    expect((await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'alis_fiyat_farki', cariId: k.musteri, satirlar: [satir()] })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'alis_fiyat_farki', cariId: k.tedarikci, satirlar: [satir()] })).statusCode).toBe(201);
  });

  it('iade fişi iade nedeni ister, stoğu artırır, cariyi alacaklandırır; rapor neti iadeyi düşer', async () => {
    expect((await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'iade', cariId: k.musteri, depoId: k.depo, satirlar: [satir()] })).statusCode).toBe(400);
    const n = (await o.istek(merkez, 'POST', f('/satis-tanimlari'), { tur: 'iade_nedeni', kod: 'HSR', ad: 'Hasarlı ürün' })).json();
    expect((await o.istek(merkez, 'POST', f('/satis-tanimlari'), { tur: 'iade_nedeni', kod: 'HSR', ad: 'Kopya' })).statusCode).toBe(409);
    const once = await stok();
    const r = await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'iade', cariId: k.musteri, depoId: k.depo, iadeNedeniId: n.id, iadeFaturaNo: 'ABC2026000000001',
      satirlar: [satir({ miktar: 2 })] });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ evrakTuru: 'iade', tip: 'IADE', iadeNedeni: 'Hasarlı ürün', genelToplam: 240 });
    expect(r.json().no).toMatch(/^SIF-\d{4}-00001$/);
    expect(await stok()).toBe(once + 2);
    const rapor = (await o.istek(merkez, 'GET', f('/satis-raporu?grup=tur'))).json();
    expect(rapor.find((x: { anahtar: string }) => x.anahtar === 'Satış İade Faturası')).toMatchObject({ iade: 200, net: -200 });
    const liste = (await o.istek(merkez, 'GET', f('/faturalar?yon=satis&evrakTuru=iade'))).json();
    expect(liste).toHaveLength(1);
  });

  it('eksi stoğa satış yapılmaz, başka firmanın carisine fatura kesilmez', async () => {
    expect((await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'toptan', cariId: k.musteri, depoId: k.depo, satirlar: [satir({ miktar: 999999 })] })).statusCode).toBe(409);
    const baska = (await o.admin`SELECT id FROM erp.cari WHERE firma_id = ${o.veri.kadikoyId} LIMIT 1`)[0].id;
    expect((await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'toptan', cariId: baska, depoId: k.depo, satirlar: [satir()] })).statusCode).toBe(404);
  });
});
