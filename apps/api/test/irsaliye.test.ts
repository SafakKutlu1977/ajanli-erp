import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

process.env.ENTEGRATOR_ANAHTAR = Buffer.alloc(32, 7).toString('base64');

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
const k: Record<string, string> = {};

beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
  k.musteri = (await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001'`)[0].id;
  k.tedarikci = (await o.admin`SELECT id FROM erp.cari WHERE kod = 'T-001'`)[0].id;
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.kofte = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
  k.ekmek = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-002'`)[0].id;
  k.arac = (await o.admin`SELECT id FROM erp.arac WHERE plaka = '34DWN101'`)[0].id;
  await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), {
    vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB',
    entegrator: { saglayici: 'test', testOrtami: true, gondericiEtiket: 'urn:mail:defaultgb@ornekburger.example' },
  });
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const bakiye = async (urun: string) =>
  (await o.admin`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket WHERE depo_id = ${k.depo} AND urun_id = ${urun}`)[0].m as number;

async function onayli(tur: 'satis' | 'satinalma', satirlar: object[], cariId?: string) {
  const s = (await o.istek(merkez, 'POST', f('/siparisler'), {
    tur, cariId: cariId ?? (tur === 'satis' ? k.musteri : k.tedarikci), depoId: k.depo, satirlar,
  })).json();
  await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/onayla`));
  return s;
}

describe('irsaliye', () => {
  it('siparişten satış irsaliyesi: stok düşer, teslim ilerler, fazlası reddedilir', async () => {
    const s = await onayli('satis', [{ urunId: k.kofte, miktar: 50, birimFiyat: 25 }, { urunId: k.ekmek, miktar: 40, birimFiyat: 8 }]);
    const once = await bakiye(k.kofte);
    const r = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), {
      tarih: '2026-12-15', plaka: '34 abc 12', soforAd: 'Ali Kaya',
      satirlar: [{ satirId: s.satirlar[0].id, miktar: 30 }, { satirId: s.satirlar[1].id, miktar: 0 }],
    });
    expect(r.statusCode).toBe(201);
    const ir = r.json();
    expect(ir).toMatchObject({ yon: 'satis', no: 'IRS-2026-00001', plaka: '34ABC12', durum: 'acik', siparisNo: s.no, tutar: 750 });
    expect(ir.satirlar).toHaveLength(1);
    expect(await bakiye(k.kofte)).toBe(once - 30);
    const [h] = await o.admin`SELECT irsaliye_id, belge_no FROM erp.stok_hareket WHERE siparis_id = ${s.id}`;
    expect(h).toMatchObject({ irsaliye_id: ir.id, belge_no: 'IRS-2026-00001' });

    const sip = (await o.istek(merkez, 'GET', f(`/siparisler/${s.id}`))).json();
    expect(sip.durum).toBe('kismi');
    expect(sip.irsaliyeler.map((x: { no: string }) => x.no)).toEqual(['IRS-2026-00001']);

    const fazla = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 21 }] });
    expect(fazla.statusCode).toBe(400);
    // Geçersiz şoför TCKN reddedilir
    expect((await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), {
      soforTckn: '12345678901', satirlar: [{ satirId: s.satirlar[0].id, miktar: 1 }] })).statusCode).toBe(400);
  });

  it('alış irsaliyesi belge no ister, stoğu artırır', async () => {
    const s = await onayli('satinalma', [{ urunId: k.ekmek, miktar: 100, birimFiyat: 5 }]);
    const once = await bakiye(k.ekmek);
    expect((await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 100 }] })).statusCode).toBe(400);
    const ir = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), {
      belgeNo: 'TED-778', satirlar: [{ satirId: s.satirlar[0].id, miktar: 100 }] })).json();
    expect(ir).toMatchObject({ yon: 'alis', belgeNo: 'TED-778', durum: 'acik' });
    expect(ir.no).toMatch(/^AIR-2026-\d{5}$/);
    expect(await bakiye(k.ekmek)).toBe(once + 100);
    expect((await o.istek(merkez, 'GET', f(`/siparisler/${s.id}`))).json().durum).toBe('tamamlandi');
    const liste = (await o.istek(merkez, 'GET', f('/irsaliyeler?yon=alis'))).json();
    expect(liste.map((x: { id: string }) => x.id)).toContain(ir.id);
  });

  it('birden fazla irsaliye tek faturaya çevrilir; farklı cari reddedilir', async () => {
    const s1 = await onayli('satis', [{ urunId: k.kofte, miktar: 20, birimFiyat: 25 }]);
    const s2 = await onayli('satis', [{ urunId: k.ekmek, miktar: 10, birimFiyat: 8 }]);
    const i1 = (await o.istek(merkez, 'POST', f(`/siparisler/${s1.id}/irsaliye`), { satirlar: [{ satirId: s1.satirlar[0].id, miktar: 20 }] })).json();
    const i2 = (await o.istek(merkez, 'POST', f(`/siparisler/${s2.id}/irsaliye`), { satirlar: [{ satirId: s2.satirlar[0].id, miktar: 10 }] })).json();
    const fr = await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [i1.id, i2.id] });
    expect(fr.statusCode).toBe(201);
    const fa = fr.json();
    expect(fa.satirlar).toHaveLength(2);
    expect(fa.araToplam).toBe(580);
    expect(fa.irsaliyeler.map((x: { id: string }) => x.id).sort()).toEqual([i1.id, i2.id].sort());
    const d1 = (await o.istek(merkez, 'GET', f(`/irsaliyeler/${i1.id}`))).json();
    expect(d1.durum).toBe('faturalandi');
    expect(d1.faturalar.map((x: { id: string }) => x.id)).toEqual([fa.id]);
    expect((await o.istek(merkez, 'GET', f(`/siparisler/${s1.id}`))).json().satirlar[0].faturaMiktar).toBe(20);
    // Aynı irsaliye ikinci kez faturalanmaz, iptal de edilemez
    expect((await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [i1.id] })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/irsaliyeler/${i1.id}/iptal`))).statusCode).toBe(409);

    const a = await onayli('satinalma', [{ urunId: k.ekmek, miktar: 5, birimFiyat: 5 }]);
    const ia = (await o.istek(merkez, 'POST', f(`/siparisler/${a.id}/irsaliye`), { belgeNo: 'X-1', satirlar: [{ satirId: a.satirlar[0].id, miktar: 5 }] })).json();
    const s3 = await onayli('satis', [{ urunId: k.ekmek, miktar: 1, birimFiyat: 8 }]);
    const i3 = (await o.istek(merkez, 'POST', f(`/siparisler/${s3.id}/irsaliye`), { satirlar: [{ satirId: s3.satirlar[0].id, miktar: 1 }] })).json();
    expect((await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [ia.id, i3.id] })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'GET', f('/irsaliyeler?durum=faturalanmamis'))).json().map((x: { id: string }) => x.id)).toEqual(
      expect.arrayContaining([ia.id, i3.id]));
  });

  it('siparişten fatura açık irsaliye satırlarını kapatır', async () => {
    const s = await onayli('satis', [{ urunId: k.kofte, miktar: 12, birimFiyat: 25 }]);
    const i1 = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 5 }] })).json();
    const i2 = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 7 }] })).json();
    const fr = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), {});
    expect(fr.statusCode).toBe(201);
    for (const id of [i1.id, i2.id]) expect((await o.istek(merkez, 'GET', f(`/irsaliyeler/${id}`))).json().durum).toBe('faturalandi');
  });

  it('iptal stoğu geri alır, teslim miktarını düşürür', async () => {
    const s = await onayli('satis', [{ urunId: k.kofte, miktar: 9, birimFiyat: 25 }]);
    const once = await bakiye(k.kofte);
    const ir = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 9 }] })).json();
    expect(await bakiye(k.kofte)).toBe(once - 9);
    const r = await o.istek(merkez, 'POST', f(`/irsaliyeler/${ir.id}/iptal`));
    expect(r.statusCode).toBe(200);
    expect(r.json().durum).toBe('iptal');
    expect(await bakiye(k.kofte)).toBe(once);
    const sip = (await o.istek(merkez, 'GET', f(`/siparisler/${s.id}`))).json();
    expect(sip.durum).toBe('onaylandi');
    expect(sip.satirlar[0].teslimMiktar).toBe(0);
    // İptal edilen irsaliye faturalanamaz
    expect((await o.istek(merkez, 'POST', f('/faturalar/irsaliyelerden'), { irsaliyeIdler: [ir.id] })).statusCode).toBe(409);
  });

  it('sevkiyat yola çıkınca irsaliye oluşur', async () => {
    const s = await onayli('satis', [{ urunId: k.ekmek, miktar: 15, birimFiyat: 8 }]);
    const p = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), { aracId: k.arac })).json();
    await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/topla`), { satirlar: [{ satirId: p.satirlar[0].id, toplanan: 15 }] });
    const y = (await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/yola-cikar`), {})).json();
    expect(y.irsaliyeId).toBeTruthy();
    const ir = (await o.istek(merkez, 'GET', f(`/irsaliyeler/${y.irsaliyeId}`))).json();
    expect(ir).toMatchObject({ sevkiyatId: p.id, plaka: '34DWN101', toplamMiktar: 15 });
    // Sevkiyata bağlı irsaliye buradan iptal edilmez
    expect((await o.istek(merkez, 'POST', f(`/irsaliyeler/${ir.id}/iptal`))).statusCode).toBe(409);
  });

  it('franchise merkezin irsaliyelerini göremez', async () => {
    expect((await o.istek(kadikoy, 'GET', f('/irsaliyeler'))).statusCode).toBe(404);
    const [i] = await o.admin`SELECT id FROM erp.irsaliye WHERE firma_id = ${o.veri.merkezId} LIMIT 1`;
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/irsaliyeler/${i.id}`)).statusCode).toBe(404);
  });
});
