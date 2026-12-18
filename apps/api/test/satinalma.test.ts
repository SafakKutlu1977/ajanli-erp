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
const kaydet = (g: Record<string, unknown>) => o.istek(merkez, 'POST', f('/alis-faturalari'), g);

describe('satınalma faturaları', () => {
  it('toptan alış stoğu maliyetiyle artırır, tedarikçiyi alacaklandırır; aynı belge no ikinci kez girilemez', async () => {
    const once = await stok();
    expect((await kaydet({ evrakTuru: 'alis', cariId: k.tedarikci, depoId: k.depo, satirlar: [satir()] })).statusCode).toBe(400);
    const r = await kaydet({ evrakTuru: 'alis', cariId: k.tedarikci, depoId: k.depo, belgeNo: 'TDR2026000000123', satirlar: [satir({ iskontoOrani: 10 })] });
    expect(r.statusCode).toBe(201);
    const fa = r.json();
    expect(fa).toMatchObject({ yon: 'alis', evrakTuru: 'alis', no: 'TDR2026000000123', araToplam: 900, genelToplam: 1080 });
    expect(await stok()).toBe(once + 10);
    const [h] = await o.admin`SELECT birim_maliyet::float8 AS m FROM erp.stok_hareket WHERE fatura_id = ${fa.id}`;
    expect(h.m).toBe(90);
    const [c] = await o.admin`SELECT alacak::float8 FROM erp.cari_hareket WHERE fatura_id = ${fa.id}`;
    expect(c.alacak).toBe(1080);
    expect((await kaydet({ evrakTuru: 'alis', cariId: k.tedarikci, depoId: k.depo, belgeNo: 'TDR2026000000123', satirlar: [satir()] })).statusCode).toBe(409);
    expect((await kaydet({ evrakTuru: 'alis', cariId: k.musteri, depoId: k.depo, belgeNo: 'X1', satirlar: [satir()] })).statusCode).toBe(400);
  });

  it('ithalat KDV\'siz; tevkifatlı alışta tedarikçiye kalan tutar yazılır, tevkif edilen KDV ödenecek KDV\'ye gider', async () => {
    const ith = (await kaydet({ evrakTuru: 'ithalat', cariId: k.tedarikci, depoId: k.depo, belgeNo: 'IMP-1', satirlar: [satir()] })).json();
    expect(ith).toMatchObject({ kdvToplam: 0, genelToplam: 1000 });
    const tv = (await kaydet({ evrakTuru: 'alis_tevkifatli', cariId: k.tedarikci, depoId: k.depo, belgeNo: 'TEV-1', tevkifatKodu: '604', satirlar: [satir()] })).json();
    expect(tv).toMatchObject({ kdvToplam: 200, tevkifatTutari: 100, genelToplam: 1100 });
    const satirlar = await o.admin`SELECT s.hesap_kodu, s.borc::float8, s.alacak::float8 FROM erp.muhasebe_fis_satir s JOIN erp.muhasebe_fis f ON f.id = s.fis_id
      WHERE f.kaynak_id = ${tv.id}`;
    expect(satirlar.length).toBeGreaterThan(0);
    {
      expect(satirlar.find((x) => x.hesap_kodu === '360.02')).toMatchObject({ alacak: 100 });
      expect(satirlar.find((x) => x.hesap_kodu.startsWith('191'))).toMatchObject({ borc: 200 });
      expect(satirlar.reduce((t, x) => t + x.borc - x.alacak, 0)).toBeCloseTo(0);
    }
  });

  it('alınan hizmet stoğa dokunmaz; satış alınan fiyat farkı müşteriden gelir', async () => {
    const once = await stok();
    expect((await kaydet({ evrakTuru: 'alis_hizmet', cariId: k.tedarikci, belgeNo: 'HZM-1', satirlar: [satir()] })).statusCode).toBe(201);
    expect(await stok()).toBe(once);
    expect((await kaydet({ evrakTuru: 'alinan_satis_fiyat_farki', cariId: k.tedarikci, belgeNo: 'FF-1', satirlar: [satir()] })).statusCode).toBe(400);
    expect((await kaydet({ evrakTuru: 'alinan_satis_fiyat_farki', cariId: k.musteri, belgeNo: 'FF-1', satirlar: [satir()] })).statusCode).toBe(201);
  });

  it('satınalma iade fişi iade nedeni ister, stoğu düşer, tedarikçiyi borçlandırır; alış raporu neti iadeyi düşer', async () => {
    expect((await kaydet({ evrakTuru: 'alis_iade', cariId: k.tedarikci, depoId: k.depo, satirlar: [satir()] })).statusCode).toBe(400);
    const n = (await o.istek(merkez, 'POST', f('/satis-tanimlari'), { tur: 'sa_iade_nedeni', kod: 'BOZ', ad: 'Bozuk geldi' })).json();
    const once = await stok();
    const r = await kaydet({ evrakTuru: 'alis_iade', cariId: k.tedarikci, depoId: k.depo, iadeNedeniId: n.id, satirlar: [satir({ miktar: 3 })] });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ tip: 'IADE', iadeNedeni: 'Bozuk geldi', genelToplam: 360 });
    expect(r.json().no).toMatch(/^SAIF-\d{4}-00001$/);
    expect(await stok()).toBe(once - 3);
    const [c] = await o.admin`SELECT borc::float8 FROM erp.cari_hareket WHERE fatura_id = ${r.json().id}`;
    expect(c.borc).toBe(360);
    const rapor = (await o.istek(merkez, 'GET', f('/satis-raporu?grup=tur&yon=alis'))).json();
    expect(rapor.find((x: { anahtar: string }) => x.anahtar === 'Satınalma İade Faturası')).toMatchObject({ iade: 300, net: -300 });
    expect((await o.istek(merkez, 'GET', f('/satis-raporu?grup=tur'))).json().some((x: { anahtar: string }) => x.anahtar.startsWith('Satınalma'))).toBe(false);
  });
});
