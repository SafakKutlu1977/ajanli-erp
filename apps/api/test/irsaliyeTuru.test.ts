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
const satir = (ek: Record<string, unknown> = {}) => ({ urunId: k.kofte, miktar: 10, birimFiyat: 100, iskontoOrani: 0, kdvOrani: 1, ...ek });
const irs = (g: Record<string, unknown>) => o.istek(merkez, 'POST', f('/irsaliyeler'), { depoId: k.depo, ...g });

describe('siparişsiz irsaliyeler', () => {
  it('alış irsaliyesi stoğu artırır, satış irsaliyesi düşürür; ikisi de fiyatıyla faturalanır', async () => {
    const once = await stok();
    expect((await irs({ evrakTuru: 'toptan_alis', cariId: k.tedarikci, satirlar: [satir()] })).statusCode).toBe(400);
    const al = await irs({ evrakTuru: 'toptan_alis', cariId: k.tedarikci, belgeNo: 'TIR-77', satirlar: [satir({ miktar: 40, birimFiyat: 20 })] });
    expect(al.statusCode).toBe(201);
    expect(al.json()).toMatchObject({ yon: 'alis', evrakTuru: 'toptan_alis', siparisId: null, tutar: 800, durum: 'acik' });
    expect(await stok()).toBe(once + 40);
    const sa = await irs({ evrakTuru: 'toptan_satis', cariId: k.musteri, plaka: '34 abc 123', satirlar: [satir({ miktar: 15, iskontoOrani: 10 })] });
    expect(sa.statusCode).toBe(201);
    expect(sa.json()).toMatchObject({ yon: 'satis', plaka: '34ABC123', tutar: 1350 });
    expect(await stok()).toBe(once + 25);
    const fa = await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [sa.json().id] });
    expect(fa.statusCode).toBe(201);
    expect(fa.json()).toMatchObject({ yon: 'satis', evrakTuru: 'toptan', araToplam: 1350 });
    expect((await o.istek(merkez, 'GET', f(`/irsaliyeler/${sa.json().id}`))).json().durum).toBe('faturalandi');
    const af = await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [al.json().id], belgeNo: 'TDR-FAT-77' });
    expect(af.json()).toMatchObject({ yon: 'alis', evrakTuru: 'alis', genelToplam: 808 });
    // Faturası kesilmiş irsaliyede stok yeniden oynamaz
    expect(await stok()).toBe(once + 25);
  });

  it('satış iade irsaliyesi stoğu geri alır, faturalanınca iade fişi olur ve müşteri alacaklanır', async () => {
    const n = (await o.istek(merkez, 'POST', f('/satis-tanimlari'), { tur: 'iade_nedeni', kod: 'IRS-HSR', ad: 'Hasarlı' })).json();
    const once = await stok();
    expect((await irs({ evrakTuru: 'satis_iade', cariId: k.musteri, belgeNo: 'MUS-IR-1', satirlar: [satir()] })).statusCode).toBe(400);
    const r = await irs({ evrakTuru: 'satis_iade', cariId: k.musteri, belgeNo: 'MUS-IR-1', iadeNedeniId: n.id, satirlar: [satir({ miktar: 3 })] });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ evrakTuru: 'satis_iade', iadeNedeni: 'Hasarlı' });
    expect(await stok()).toBe(once + 3);
    const normal = await irs({ evrakTuru: 'toptan_satis', cariId: k.musteri, satirlar: [satir({ miktar: 1 })] });
    expect((await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [r.json().id, normal.json().id] })).statusCode).toBe(400);
    const fis = await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [r.json().id] });
    expect(fis.statusCode).toBe(201);
    expect(fis.json()).toMatchObject({ evrakTuru: 'iade', tip: 'IADE', senaryo: 'KAGIT', genelToplam: 303, iadeNedeni: 'Hasarlı' });
    expect(fis.json().no).toMatch(/^SIF-/);
    const [c] = await o.admin`SELECT alacak::float8 FROM erp.cari_hareket WHERE fatura_id = ${fis.json().id}`;
    expect(c.alacak).toBe(303);
    expect(await stok()).toBe(once + 2);
  });

  it('satınalma iade irsaliyesi stoğu düşer, iptal edilince geri gelir; müşteriye alış irsaliyesi düzenlenmez', async () => {
    const n = (await o.istek(merkez, 'POST', f('/satis-tanimlari'), { tur: 'sa_iade_nedeni', kod: 'IRS-BZK', ad: 'Bozuk' })).json();
    const once = await stok();
    const r = await irs({ evrakTuru: 'alis_iade', cariId: k.tedarikci, iadeNedeniId: n.id, satirlar: [satir({ miktar: 4 })] });
    expect(r.statusCode).toBe(201);
    expect(await stok()).toBe(once - 4);
    expect((await o.istek(merkez, 'POST', f(`/irsaliyeler/${r.json().id}/iptal`))).statusCode).toBe(200);
    expect(await stok()).toBe(once);
    expect((await irs({ evrakTuru: 'toptan_alis', cariId: k.musteri, belgeNo: 'X', satirlar: [satir()] })).statusCode).toBe(400);
    expect((await irs({ evrakTuru: 'toptan_satis', cariId: k.musteri, satirlar: [satir({ miktar: 999999 })] })).statusCode).toBe(409);
    const liste = (await o.istek(merkez, 'GET', f('/irsaliyeler?yon=alis&evrakTuru=alis_iade'))).json();
    expect(liste.every((x: { evrakTuru: string }) => x.evrakTuru === 'alis_iade')).toBe(true);
  });

  it('sevkiyatsız e-İrsaliye posta kutusundan gönderilir ve durumu sorgulanır', async () => {
    await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), {
      vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB', irsaliyeOnEki: 'ORI',
      entegrator: { saglayici: 'test', testOrtami: true, gondericiEtiket: 'urn:mail:defaultgb@ornekburger.example' },
    });
    await o.admin`UPDATE erp.cari SET eirsaliye_etiket = 'urn:mail:irsaliyepk@ornek.example' WHERE id = ${k.musteri}`;
    const sa = (await irs({ evrakTuru: 'toptan_satis', cariId: k.musteri, satirlar: [satir({ miktar: 1 })] })).json();
    expect(sa.xmlVar).toBe(true);
    expect(sa.eDurum).toBe('hazir');
    const g = await o.istek(merkez, 'POST', f(`/irsaliyeler/${sa.id}/gonder`));
    expect(g.statusCode).toBe(200);
    expect(['gonderildi', 'kabul', 'hata']).toContain(g.json().eDurum);
    expect((await o.istek(merkez, 'POST', f(`/irsaliyeler/${sa.id}/gonder`))).statusCode).toBe(g.json().eDurum === 'hata' ? 200 : 409);
  });
});
