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
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.kofte = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
  k.ekmek = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-002'`)[0].id;
  k.arac = (await o.admin`SELECT id FROM erp.arac WHERE plaka = '34DWN101'`)[0].id;
  await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), {
    vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB', irsaliyeOnEki: 'ORI',
    entegrator: { saglayici: 'test', testOrtami: true, gondericiEtiket: 'urn:mail:defaultgb@ornekburger.example' },
  });
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const bakiye = async (urun: string) =>
  (await o.admin`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket WHERE depo_id = ${k.depo} AND urun_id = ${urun}`)[0].m as number;

async function onayliSatis(satirlar: object[]) {
  const s = (await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId: k.musteri, depoId: k.depo, satirlar })).json();
  await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/onayla`));
  return s;
}

describe('sevkiyat', () => {
  it('araç: plaka düzenlenir, geçersiz TCKN ve aynı plaka reddedilir', async () => {
    const r = await o.istek(merkez, 'POST', f('/araclar'), { plaka: '34 abc 12', soforAd: 'Ali Kaya', kapasiteKg: 800 });
    expect(r.statusCode).toBe(201);
    expect(r.json().plaka).toBe('34ABC12');
    expect((await o.istek(merkez, 'POST', f('/araclar'), { plaka: '34ABC12' })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f('/araclar'), { plaka: '06 X 99', soforTckn: '12345678901' })).statusCode).toBe(400);
    const l = (await o.istek(merkez, 'GET', f('/araclar'))).json();
    expect(l.map((a: { plaka: string }) => a.plaka)).toEqual(['34ABC12', '34DWN101']);
    // Franchise merkezin araçlarını görmez
    expect((await o.istek(kadikoy, 'GET', f('/araclar'))).statusCode).toBe(404);
  });

  it('planla → topla → yola çıkar → teslim: stok düşer, sipariş ilerler, e-İrsaliye üretilir ve gönderilir', async () => {
    const s = await onayliSatis([{ urunId: k.kofte, miktar: 300, birimFiyat: 25 }, { urunId: k.ekmek, miktar: 200, birimFiyat: 8 }]);
    const sv = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), { aracId: k.arac, planTarihi: '2026-12-18' }));
    expect(sv.statusCode).toBe(201);
    const p = sv.json();
    expect(p).toMatchObject({ no: 'SV-2026-00001', durum: 'planlandi', plaka: '34DWN101', soforAd: 'Mehmet Demir', il: 'İstanbul', eIrsaliye: true });
    expect(p.satirlar.map((x: { miktar: number }) => x.miktar)).toEqual([300, 200]);
    expect(p.satirlar[0].rafReyon).toBe('S1-A-01');

    // Tamamı açık sevkiyatta: ikinci plan ve doğrudan teslim reddedilir
    expect((await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), {})).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 1 }] })).statusCode).toBe(400);
    // Açık sevkiyatı olan sipariş iptal edilemez
    expect((await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/iptal`))).statusCode).toBe(409);

    // Toplama listesi raf sırasında: S1-A-01 köfte, K2-B-04 ekmek → K2 önce gelir
    const tl = (await o.istek(merkez, 'GET', f('/toplama-listesi'))).json();
    expect(tl.map((x: { urunKodu: string }) => x.urunKodu)).toEqual(['HAM-002', 'HAM-001']);

    // Toplanmadan yola çıkılamaz
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/yola-cikar`), {})).statusCode).toBe(409);
    // Fazla toplama reddedilir; köftenin 280'i bulunur
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/topla`), { satirlar: [{ satirId: p.satirlar[0].id, toplanan: 301 }] })).statusCode).toBe(400);
    const t = (await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/topla`), {
      satirlar: [{ satirId: p.satirlar[0].id, toplanan: 280 }, { satirId: p.satirlar[1].id, toplanan: 200 }] })).json();
    expect(t.durum).toBe('toplandi');

    const once = [await bakiye(k.kofte), await bakiye(k.ekmek)];
    const y = await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/yola-cikar`), {});
    expect(y.statusCode).toBe(200);
    const yol = y.json();
    expect(yol).toMatchObject({ durum: 'yolda', irsaliyeNo: 'ORI2026000000001', eDurum: 'hazir' });
    expect([await bakiye(k.kofte), await bakiye(k.ekmek)]).toEqual([once[0] - 280, once[1] - 200]);
    const [h] = await o.admin`SELECT tur, belge_no, sevkiyat_id FROM erp.stok_hareket WHERE sevkiyat_id = ${p.id} LIMIT 1`;
    expect(h).toMatchObject({ tur: 'sevk', belge_no: 'ORI2026000000001' });

    const sip = (await o.istek(merkez, 'GET', f(`/siparisler/${s.id}`))).json();
    expect(sip.durum).toBe('kismi');
    expect(sip.satirlar.map((x: { teslimMiktar: number }) => x.teslimMiktar)).toEqual([280, 200]);
    // Eksik kalan 20 köfte yeniden planlanabilir
    const ikinci = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), {})).json();
    expect(ikinci.satirlar).toHaveLength(1);
    expect(ikinci.satirlar[0].miktar).toBe(20);
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${ikinci.id}/iptal`))).json().durum).toBe('iptal');

    const xml = await o.istek(merkez, 'GET', f(`/sevkiyatlar/${p.id}/xml`));
    expect(xml.body).toContain('<cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>');
    expect(xml.body).toContain('<cbc:LicensePlateID schemeID="PLAKA">34DWN101</cbc:LicensePlateID>');
    expect(xml.body).toContain('<cbc:DeliveredQuantity unitCode="C62">280</cbc:DeliveredQuantity>');

    const g = (await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/gonder`))).json();
    expect(g).toMatchObject({ eDurum: 'gonderildi', entegrator: 'test' });
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/gonder`))).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/durum`))).json().eDurum).toBe('kabul');

    // Yoldaki sevkiyat iptal edilemez; teslim alan zorunlu
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/iptal`))).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/teslim`), { teslimAlan: '' })).statusCode).toBe(400);
    const te = (await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/teslim`), { teslimAlan: 'Zeynep Ak' })).json();
    expect(te).toMatchObject({ durum: 'teslim_edildi', teslimAlan: 'Zeynep Ak' });

    // Sevk edilen miktar faturalanabilir
    const fa = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), {});
    expect(fa.statusCode).toBe(201);
    expect(fa.json().satirlar.map((x: { miktar: number }) => x.miktar)).toEqual([280, 200]);

    // Rapor
    const r = (await o.istek(merkez, 'POST', '/raporlar/calistir', { tanim: { veriSeti: 'sevkiyatlar', satirlar: ['plaka'], sutunlar: [], degerler: ['sevkEdilen'], filtreler: [], gorunum: 'tablo' } }));
    expect(r.statusCode, r.body).toBe(200);
    expect(JSON.stringify(r.json())).toContain('34DWN101');
  });

  it('e-İrsaliye etiketi olmayan cariye kâğıt irsaliye; yetersiz stokta yola çıkılamaz', async () => {
    await o.admin`UPDATE erp.cari SET eirsaliye_etiket = NULL WHERE id = ${k.musteri}`;
    const s = await onayliSatis([{ urunId: k.ekmek, miktar: 99999, birimFiyat: 1 }, { urunId: k.kofte, miktar: 10, birimFiyat: 25 }]);
    const p = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), {
      satirlar: [{ satirId: s.satirlar[0].id, miktar: 99999 }] })).json();
    await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/topla`), { satirlar: [{ satirId: p.satirlar[0].id, toplanan: 99999 }] });
    // Plaka olmadan çıkılamaz
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/yola-cikar`), {})).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p.id}/yola-cikar`), { plaka: '34 ZZ 99' });
    expect(r.statusCode).toBe(409);
    expect(r.json().kod).toBe('yetersiz_stok');
    // İşlem geri alındı: irsaliye numarası harcanmadı
    expect((await o.istek(merkez, 'GET', f(`/sevkiyatlar/${p.id}`))).json()).toMatchObject({ durum: 'toplandi', irsaliyeNo: null });

    const p2 = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), {
      satirlar: [{ satirId: s.satirlar[1].id, miktar: 10 }] })).json();
    await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p2.id}/topla`), { satirlar: [{ satirId: p2.satirlar[0].id, toplanan: 10 }] });
    const y = (await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p2.id}/yola-cikar`), { plaka: '34 ZZ 99' })).json();
    expect(y).toMatchObject({ durum: 'yolda', plaka: '34ZZ99', irsaliyeNo: 'ORI2026000000002', eDurum: null });
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${p2.id}/gonder`))).statusCode).toBe(409);
  });

  it('irsaliye ön eki fatura ön ekiyle aynı olamaz, irsaliye kesildikten sonra değişmez', async () => {
    const temel = { vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB',
      entegrator: { saglayici: 'test', testOrtami: true } };
    expect((await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), { ...temel, irsaliyeOnEki: 'ORB' })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), { ...temel, irsaliyeOnEki: 'XYZ' })).statusCode).toBe(409);
  });
});
