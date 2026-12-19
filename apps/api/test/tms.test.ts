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
  await o.admin`UPDATE erp.urun SET eticaret = '{"agirlikKg": 0.5, "enCm": 10, "boyCm": 10, "yukseklikCm": 6}'::jsonb WHERE id = ${k.kofte}`;
  // İkinci müşteri: Ankara'da
  const [c] = await o.admin`INSERT INTO erp.cari (firma_id, kod, tur, unvan, il, ilce, adres) VALUES (${o.veri.merkezId}, 'F-ANK', 'musteri', 'Çankaya Burger', 'Ankara', 'Çankaya', 'Tunalı Hilmi Cad.') RETURNING id`;
  k.ankara = c.id;
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const t = (s: string) => f(`/tms${s}`);
const depoStok = async (urun: string) =>
  (await o.admin`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket WHERE depo_id = ${k.depo} AND urun_id = ${urun}`)[0].m as number;

async function toplanmisSevkiyat(cariId: string, miktar: number) {
  const s = (await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId, depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar, birimFiyat: 25 }] })).json();
  await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/onayla`));
  const sv = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), {})).json();
  await o.istek(merkez, 'POST', f(`/sevkiyatlar/${sv.id}/topla`), { satirlar: [{ satirId: sv.satirlar[0].id, toplanan: miktar }] });
  return sv;
}

describe('tms', () => {
  it('ayar, depo ve cari konumu, şoför ve araç kartları, belge uyarıları', async () => {
    expect((await o.istek(merkez, 'PUT', t('/ayar'), { yakitFiyati: 45, yolKatsayisi: 1.3, ortalamaHiz: 60, durakSuresi: 20, dagitimYontemi: 'agirlik', depoyaDonus: true, kapasiteAsimiEngelle: true })).statusCode).toBe(200);
    expect((await o.istek(merkez, 'PUT', t(`/depolar/${k.depo}/konum`), { enlem: 40.99, boylam: 29.12, il: 'İstanbul' })).statusCode).toBe(200);
    expect((await o.istek(merkez, 'PUT', t(`/cariler/${k.musteri}/konum`), { enlem: 40.987, boylam: 29.03 })).statusCode).toBe(200);
    expect((await o.istek(merkez, 'POST', t('/soforler'), { adSoyad: 'Ali Kaya', tckn: '12345678901' })).statusCode).toBe(400);
    const s = await o.istek(merkez, 'POST', t('/soforler'), { adSoyad: 'Ali Kaya', tckn: '10000000146', telefon: '0532 000 00 00', ehliyetSinifi: 'B', ehliyetBitis: '2030-01-01', srcBitis: '2027-01-05' });
    expect(s.statusCode, s.body).toBe(201);
    k.sofor = s.json().id;
    const a = await o.istek(merkez, 'POST', t('/araclar'), { plaka: '34 tms 01', tip: 'Panelvan', kapasiteKg: 1000, kapasiteM3: 8, yakitTuketimi: 12, km: 1000,
      muayeneBitis: '2027-06-01', sigortaBitis: '2027-01-10', soforId: k.sofor });
    expect(a.statusCode, a.body).toBe(201);
    k.arac = a.json().id;
    const eski = await o.istek(merkez, 'POST', t('/araclar'), { plaka: '34 tms 02', tip: 'Panelvan', muayeneBitis: '2020-01-01' });
    k.eskiArac = eski.json().id;
    expect((await o.istek(merkez, 'POST', t('/araclar'), { plaka: '34 tms 03', sahiplik: 'taseron' })).statusCode).toBe(400);
    const l = (await o.istek(merkez, 'GET', t('/araclar'))).json();
    const arac = l.find((x: { id: string }) => x.id === k.arac);
    expect(arac).toMatchObject({ plaka: '34TMS01', soforAdi: 'Ali Kaya', km: 1000 });
    const u = (await o.istek(merkez, 'GET', t('/uyarilar?gun=60'))).json();
    expect(u.find((x: { kaynak: string }) => x.kaynak === '34TMS02')).toMatchObject({ belge: 'Muayene', durum: 'gecti' });
    expect((await o.istek(kadikoy, 'GET', t('/araclar'))).statusCode).toBe(404);
  });

  it('sefer planı: rota optimizasyonu, yük ve kapasite, araç belgesi ve sevkiyat engelleri', async () => {
    const ank = await toplanmisSevkiyat(k.ankara, 400);
    const ist = await toplanmisSevkiyat(k.musteri, 600);
    k.svAnk = ank.id; k.svIst = ist.id;
    const p = (await o.istek(merkez, 'GET', t('/planlanacak'))).json();
    expect(p.find((x: { id: string }) => x.id === ist.id)).toMatchObject({ agirlikKg: 300, desi: 120 });
    expect((await o.istek(merkez, 'POST', t('/seferler'), { depoId: k.depo, aracId: k.eskiArac, sevkiyatIdler: [ist.id] })).statusCode).toBe(409);
    const r = await o.istek(merkez, 'POST', t('/seferler'), { depoId: k.depo, aracId: k.arac, sevkiyatIdler: [ank.id, ist.id], planlananCikis: '2026-12-19T06:00:00Z' });
    expect(r.statusCode, r.body).toBe(201);
    const s = r.json();
    k.sefer = s.id;
    expect(s.no).toBe('SFR-2026-00001');
    expect(s.soforAdi).toBe('Ali Kaya');
    // İstanbul içi müşteri önce, Ankara sonra
    expect(s.duraklar.map((d: { sevkiyatId: string }) => d.sevkiyatId)).toEqual([ist.id, ank.id]);
    expect(s.duraklar[0].mesafeKm).toBeLessThan(20);
    expect(s.duraklar[1].mesafeKm).toBeGreaterThan(300);
    expect(s.planlananKm).toBeGreaterThan(800);
    expect(s.yukleme).toMatchObject({ kg: 500, kgOran: 50, asimlar: [] });
    expect(s.yukleme.yuklemeSirasi).toEqual([s.duraklar[1].id, s.duraklar[0].id]);
    expect(new Date(s.duraklar[0].planlananVaris).getTime()).toBeGreaterThan(Date.parse('2026-12-19T06:00:00Z'));
    // Aynı sevkiyat ikinci sefere eklenemez; seferdeki sevkiyat elle yola çıkarılamaz
    expect((await o.istek(merkez, 'POST', t('/seferler'), { depoId: k.depo, aracId: k.arac, sevkiyatIdler: [ist.id] })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${ist.id}/yola-cikar`), {})).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${ist.id}/iptal`))).statusCode).toBe(409);
    // Kapasite aşımı engellenir
    await o.admin`UPDATE erp.arac SET kapasite_kg = 400 WHERE id = ${k.arac}`;
    const asim = await o.istek(merkez, 'POST', t(`/seferler/${s.id}/yukle`));
    expect(asim.statusCode).toBe(409);
    expect(asim.json().kod).toBe('kapasite_asimi');
    await o.admin`UPDATE erp.arac SET kapasite_kg = 1000 WHERE id = ${k.arac}`;
    // Elle durak sırası
    const ters = (await o.istek(merkez, 'PUT', t(`/seferler/${s.id}`), { sira: [s.duraklar[1].id, s.duraklar[0].id] })).json();
    expect(ters.duraklar[0].sevkiyatId).toBe(ank.id);
    expect(ters.planlananKm).toBeGreaterThanOrEqual(s.planlananKm);
    const opt = (await o.istek(merkez, 'POST', t(`/seferler/${s.id}/optimize`))).json();
    expect(opt.duraklar[0].sevkiyatId).toBe(ist.id);
  });

  it('yola çıkış, teslimat takibi, masraf ve dönüş: stok düşer, irsaliye oluşur, maliyet duraklara dağıtılır', async () => {
    expect((await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/yukle`))).json().durum).toBe('yukleniyor');
    const once = await depoStok(k.kofte);
    const c = await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/cikis`), { baslangicKm: 1000 });
    expect(c.statusCode, c.body).toBe(200);
    const s = c.json();
    expect(s.durum).toBe('yolda');
    expect(s.duraklar.every((d: { sevkiyatDurumu: string; irsaliyeBelgeNo: string | null }) => d.sevkiyatDurumu === 'yolda' && d.irsaliyeBelgeNo)).toBe(true);
    expect(await depoStok(k.kofte)).toBe(once - 1000);
    const sv = (await o.istek(merkez, 'GET', f(`/sevkiyatlar/${k.svIst}`))).json();
    expect(sv).toMatchObject({ plaka: '34TMS01', soforAd: 'Ali Kaya', soforTckn: '10000000146' });
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${k.svIst}/teslim`), { teslimAlan: 'X Y' })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'GET', t('/takip'))).json().map((x: { id: string }) => x.id)).toContain(k.sefer);

    const [d1, d2] = s.duraklar;
    expect((await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/tamamla`), { bitisKm: 1900 })).statusCode).toBe(409);
    await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/duraklar/${d1.id}/varis`), { enlem: 40.987, boylam: 29.03 });
    const te = (await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/duraklar/${d1.id}/teslim`), { teslimAlan: 'Zeynep Ak' })).json();
    expect(te.duraklar[0]).toMatchObject({ durum: 'teslim_edildi', teslimAlan: 'Zeynep Ak', sevkiyatDurumu: 'teslim_edildi' });
    expect(te.sonKonum).toMatchObject({ enlem: 40.987 });
    expect((await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/duraklar/${d2.id}/teslim-edilemedi`), { neden: 'Bilinmeyen' })).statusCode).toBe(400);
    const ed = (await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/duraklar/${d2.id}/teslim-edilemedi`), { neden: 'İşyeri kapalı', notlar: 'Pazartesi tekrar' })).json();
    expect(ed.ilerleme).toMatchObject({ teslim: 1, edilemedi: 1 });
    expect((await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/olay`), { tur: 'konum' })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/olay`), { tur: 'konum', enlem: 40.5, boylam: 30.5 })).statusCode).toBe(201);
    await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/masraflar`), { tur: 'yakit', tutar: 4500, litre: 100 });
    const m = (await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/masraflar`), { tur: 'otoyol', tutar: 500 })).json();
    expect(m.masraflar).toHaveLength(2);
    expect((await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/tamamla`), { bitisKm: 900 })).statusCode).toBe(400);
    const son = (await o.istek(merkez, 'POST', t(`/seferler/${k.sefer}/tamamla`), { bitisKm: 1900 })).json();
    expect(son).toMatchObject({ durum: 'tamamlandi', kmGercek: 900, maliyetToplami: 5000 });
    expect(son.maliyet).toMatchObject({ yakitTahmini: false, gercekTuketim: 11.1 });
    expect(son.duraklar.reduce((a: number, d: { maliyetPayi: number }) => a + d.maliyetPayi, 0)).toBeCloseTo(5000, 2);
    // Ağırlığa göre: İstanbul 300 kg, Ankara 200 kg
    expect(son.duraklar.find((d: { sevkiyatId: string }) => d.sevkiyatId === k.svIst).maliyetPayi).toBe(3000);
    expect((await o.admin`SELECT km::float8 AS km FROM erp.arac WHERE id = ${k.arac}`)[0].km).toBe(1900);
    // Teslim edilemeyen sevkiyat yolda kalır (iade irsaliyesiyle geri alınır)
    const ankSv = (await o.istek(merkez, 'GET', f(`/sevkiyatlar/${k.svAnk}`))).json();
    expect(ankSv.durum, JSON.stringify(son.duraklar.map((d: object) => d))).toBe('yolda');
  });

  it('taşeron tarifesiyle navlun, maliyet raporu ve rapor veri seti', async () => {
    const tf = await o.istek(merkez, 'POST', t('/tarifeler'), { ad: 'Anadolu Nakliyat', taseronCariId: k.tedarikci, sabitUcret: 200, kmUcreti: 10, durakUcreti: 50, asgariUcret: 500 });
    expect(tf.statusCode, tf.body).toBe(201);
    const a = (await o.istek(merkez, 'POST', t('/araclar'), { plaka: '06 nak 55', tip: 'Kamyonet', sahiplik: 'taseron', taseronCariId: k.tedarikci, kapasiteKg: 3000 })).json();
    const sv = await toplanmisSevkiyat(k.musteri, 100);
    const s = (await o.istek(merkez, 'POST', t('/seferler'), { depoId: k.depo, aracId: a.id, sevkiyatIdler: [sv.id] })).json();
    expect(s.tarifeAdi).toBe('Anadolu Nakliyat');
    expect(s.navlun.tutar).toBeGreaterThanOrEqual(500);
    const cx = await o.istek(merkez, 'POST', t(`/seferler/${s.id}/cikis`), { baslangicKm: 0, soforAd: 'Hasan Nakliyeci', soforTckn: '10000000146' });
    expect(cx.statusCode, cx.body).toBe(200);
    await o.istek(merkez, 'POST', t(`/seferler/${s.id}/duraklar/${s.duraklar[0].id}/teslim`), { teslimAlan: 'Zeynep Ak' });
    const son = (await o.istek(merkez, 'POST', t(`/seferler/${s.id}/tamamla`), { bitisKm: 40, navlunBelgeNo: 'ANT2026000001' })).json();
    // 200 + 40 km × 10 + 1 durak × 50 = 650; taşeron araçta yakıt tahmini yok
    expect(son).toMatchObject({ navlunTutari: 650, maliyetToplami: 650, navlunBelgeNo: 'ANT2026000001' });
    const r = (await o.istek(merkez, 'GET', t('/maliyet-raporu'))).json();
    expect(r.toplam.sefer).toBe(2);
    expect(r.toplam.maliyet).toBe(5650);
    expect(r.cariler[0].unvan).toBe('Kadıköy Burger Ltd. Şti.');
    const rows = await o.admin`SELECT * FROM erp.rv_seferler WHERE sefer_no = ${s.no}`;
    expect(rows[0]).toMatchObject({ durak_durumu: 'Teslim edildi', navlun_maliyeti: 650 });
  });

  it('iptal: planlanan sefer iptal edilince sevkiyat serbest kalır', async () => {
    const sv = await toplanmisSevkiyat(k.musteri, 10);
    const s = (await o.istek(merkez, 'POST', t('/seferler'), { depoId: k.depo, aracId: k.arac, sevkiyatIdler: [sv.id] })).json();
    expect((await o.istek(merkez, 'POST', t(`/seferler/${s.id}/iptal`))).json().durum).toBe('iptal');
    expect((await o.istek(merkez, 'POST', t(`/seferler/${s.id}/cikis`), {})).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${sv.id}/yola-cikar`), {})).statusCode).toBe(400);
  });
});
