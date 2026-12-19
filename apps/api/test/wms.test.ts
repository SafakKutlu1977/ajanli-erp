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
  await o.admin`UPDATE erp.urun SET barkod = '8690000000012' WHERE id = ${k.kofte}`;
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const w = (s: string) => f(`/wms${s}`);
type Satir = { id: string; kaynakKod: string | null; hedefKod: string | null; miktar: number; lotNo: string | null; urunId: string; sistemMiktar: number | null; durum: string };
const depoStok = async (urun: string) =>
  (await o.admin`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket WHERE depo_id = ${k.depo} AND urun_id = ${urun}`)[0].m as number;
const lokStok = async (kod: string, urun: string) =>
  (await o.admin`SELECT coalesce(sum(h.miktar), 0)::float8 AS m FROM erp.wms_hareket h JOIN erp.wms_lokasyon l ON l.id = h.lokasyon_id
    WHERE l.depo_id = ${k.depo} AND l.kod = ${kod} AND h.urun_id = ${urun}`)[0].m as number;
const lokId = async (kod: string) => (await o.admin`SELECT id FROM erp.wms_lokasyon WHERE depo_id = ${k.depo} AND kod = ${kod}`)[0].id as string;
async function onayla(gorevId: string, s: Satir, ek: object = {}) {
  const r = await o.istek(merkez, 'POST', w(`/gorevler/${gorevId}/satirlar/${s.id}/onay`), { miktar: s.miktar, ...ek });
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
}
async function onayliSatis(miktar: number) {
  const s = (await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId: k.musteri, depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar, birimFiyat: 25 }] })).json();
  await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/onayla`));
  const sv = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/sevkiyat`), { aracId: k.arac });
  expect(sv.statusCode, sv.body).toBe(201);
  return sv.json();
}

describe('wms', () => {
  it('lokasyonlar: toplu açılış, kod denetimi, tekrar ve franchise görünürlüğü', async () => {
    const r = await o.istek(merkez, 'POST', w('/lokasyonlar/toplu'), { depoId: k.depo, bolge: 'A', koridor: [1, 2], raf: [1, 3], kapasite: 1000 });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toEqual({ eklenen: 6, mevcut: 0 });
    expect((await o.istek(merkez, 'POST', w('/lokasyonlar/toplu'), { depoId: k.depo, bolge: 'A', koridor: [1, 1], raf: [1, 4], kapasite: 1000 })).json()).toEqual({ eklenen: 1, mevcut: 3 });
    expect((await o.istek(merkez, 'POST', w('/lokasyonlar'), { depoId: k.depo, bolge: 'A', kod: 'A 01' })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'POST', w('/lokasyonlar'), { depoId: k.depo, bolge: 'A', koridor: '01', raf: '01' })).statusCode).toBe(409);
    const l = (await o.istek(merkez, 'GET', w(`/lokasyonlar?depoId=${k.depo}`))).json();
    expect(l.map((x: { kod: string }) => x.kod)).toEqual(['A-01-01', 'A-01-02', 'A-01-03', 'A-01-04', 'A-02-01', 'A-02-02', 'A-02-03']);
    expect((await o.istek(kadikoy, 'GET', w('/lokasyonlar'))).statusCode).toBe(404);
  });

  it('yerleşmemiş stok yerleştirilir: öneri kapasiteye göre bölünür, SKT zorunlu, fazlası reddedilir', async () => {
    let m = (await o.istek(merkez, 'GET', w(`/mutabakat?depoId=${k.depo}`))).json();
    expect(m.find((x: { urunId: string }) => x.urunId === k.kofte)).toMatchObject({ depoMiktari: 2400, lokasyonMiktari: 0, fark: 2400 });
    expect((await o.istek(merkez, 'POST', w('/gorevler/yerlestirme'), { depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar: 10 }] })).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', w('/gorevler/yerlestirme'), { depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar: 1500, lotNo: 'L1', skt: '2027-06-30' }] });
    expect(r.statusCode, r.body).toBe(201);
    const g = r.json();
    expect(g.no).toBe('YRL-2026-00001');
    expect(g.satirlar.map((s: Satir) => [s.hedefKod, s.miktar])).toEqual([['A-01-01', 1000], ['A-01-02', 500]]);
    for (const s of g.satirlar) await onayla(g.id, s);
    expect((await o.istek(merkez, 'GET', w(`/gorevler/${g.id}`))).json().durum).toBe('tamamlandi');
    expect(await lokStok('A-01-01', k.kofte)).toBe(1000);
    m = (await o.istek(merkez, 'GET', w(`/mutabakat?depoId=${k.depo}`))).json();
    expect(m.find((x: { urunId: string }) => x.urunId === k.kofte).fark).toBe(900);
    const fazla = await o.istek(merkez, 'POST', w('/gorevler/yerlestirme'), { depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar: 901, skt: '2027-06-30' }] });
    expect(fazla.statusCode).toBe(409);
  });

  it('mal kabul: alış irsaliyesinden kabul alanına, öneriyle ya da başka göze yerleştirme; irsaliye iptali engellenir', async () => {
    const s = (await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satinalma', cariId: k.tedarikci, depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar: 200, birimFiyat: 18 }] })).json();
    await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/onayla`));
    const ir = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/irsaliye`), { belgeNo: 'TED-9', satirlar: [{ satirId: s.satirlar[0].id, miktar: 200 }] })).json();
    const liste = (await o.istek(merkez, 'GET', w('/mal-kabul'))).json();
    expect(liste.find((x: { id: string }) => x.id === ir.id)).toMatchObject({ gorevId: null, toplamMiktar: 200 });
    expect((await o.istek(merkez, 'POST', w('/mal-kabul'), { irsaliyeId: ir.id, satirlar: [{ urunId: k.kofte, miktar: 201, lotNo: 'L2', skt: '2027-03-31' }] })).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', w('/mal-kabul'), { irsaliyeId: ir.id, satirlar: [{ urunId: k.kofte, miktar: 200, lotNo: 'L2', skt: '2027-03-31' }] });
    expect(r.statusCode, r.body).toBe(201);
    const g = r.json();
    expect(g.kabulFarklari).toEqual([]);
    expect(await lokStok('KABUL', k.kofte)).toBe(200);
    expect(g.satirlar.map((x: Satir) => [x.kaynakKod, x.hedefKod, x.miktar])).toEqual([['KABUL', 'A-01-02', 200]]);
    expect((await o.istek(merkez, 'POST', w('/mal-kabul'), { irsaliyeId: ir.id })).statusCode).toBe(409);
    // 50'si önerilenden başka göze okutulur; kalan 150 önerilen göze
    const g2 = await onayla(g.id, { ...g.satirlar[0], miktar: 50 }, { lokasyonId: await lokId('A-02-01') });
    const kalan = g2.satirlar.find((x: Satir) => x.durum === 'bekliyor');
    expect(kalan).toMatchObject({ hedefKod: 'A-01-02', miktar: 150 });
    const son = await onayla(g.id, kalan);
    expect(son.durum).toBe('tamamlandi');
    expect([await lokStok('KABUL', k.kofte), await lokStok('A-02-01', k.kofte), await lokStok('A-01-02', k.kofte)]).toEqual([0, 50, 650]);
    expect((await o.istek(merkez, 'POST', f(`/irsaliyeler/${ir.id}/iptal`))).statusCode).toBe(409);
  });

  it('toplama: FEFO tahsis, elle toplama engeli, sevk alanı, yola çıkışta lokasyondan düşüm', async () => {
    const sv = await onayliSatis(600);
    expect((await o.istek(merkez, 'GET', w('/toplanacak'))).json().map((x: { id: string }) => x.id)).toContain(sv.id);
    const r = await o.istek(merkez, 'POST', w('/gorevler/toplama'), { sevkiyatIdler: [sv.id] });
    expect(r.statusCode, r.body).toBe(201);
    const g = r.json();
    // Önce SKT'si yakın L2 (A-01-02'de 150, A-02-01'de 50), sonra L1
    const dagilim = g.satirlar.map((x: Satir) => [x.kaynakKod, x.lotNo, x.miktar]);
    expect(dagilim.filter((x: unknown[]) => x[1] === 'L2').reduce((t: number, x: unknown[]) => t + (x[2] as number), 0)).toBe(200);
    expect(g.satirlar.reduce((t: number, x: Satir) => t + x.miktar, 0)).toBe(600);
    expect(g.satirlar.every((x: Satir) => x.kaynakKod)).toBe(true);
    expect((await o.istek(merkez, 'POST', f(`/sevkiyatlar/${sv.id}/topla`), { satirlar: [{ satirId: sv.satirlar[0].id, toplanan: 600 }] })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', w('/gorevler/toplama'), { sevkiyatIdler: [sv.id] })).statusCode).toBe(409);
    const once = await depoStok(k.kofte);
    let d = g;
    for (const s of g.satirlar) d = await onayla(g.id, s);
    expect(d.durum).toBe('tamamlandi');
    const svd = (await o.istek(merkez, 'GET', f(`/sevkiyatlar/${sv.id}`))).json();
    expect(svd).toMatchObject({ durum: 'toplandi' });
    expect(svd.satirlar[0].toplanan).toBe(600);
    expect(await lokStok('SEVK', k.kofte)).toBe(600);
    expect(await depoStok(k.kofte)).toBe(once);
    const y = await o.istek(merkez, 'POST', f(`/sevkiyatlar/${sv.id}/yola-cikar`), {});
    expect(y.statusCode, y.body).toBe(200);
    expect(await lokStok('SEVK', k.kofte)).toBe(0);
    expect(await depoStok(k.kofte)).toBe(once - 600);
    const m = (await o.istek(merkez, 'GET', w(`/mutabakat?depoId=${k.depo}`))).json();
    expect(m.find((x: { urunId: string }) => x.urunId === k.kofte).fark).toBe(900);
  });

  it('toplanmış sevkiyat iptal edilince mal geldiği göze döner', async () => {
    const once = await lokStok('A-01-01', k.kofte);
    const sv = await onayliSatis(100);
    const g = (await o.istek(merkez, 'POST', w('/gorevler/toplama'), { sevkiyatIdler: [sv.id] })).json();
    for (const s of g.satirlar) await onayla(g.id, s);
    expect(await lokStok('SEVK', k.kofte)).toBe(100);
    const r = await o.istek(merkez, 'POST', f(`/sevkiyatlar/${sv.id}/iptal`));
    expect(r.statusCode, r.body).toBe(200);
    expect(await lokStok('SEVK', k.kofte)).toBe(0);
    expect(await lokStok('A-01-01', k.kofte)).toBe(once);
  });

  it('kör sayım: sistem miktarı gizli, fark lokasyona ve sayım evrakıyla depo stoğuna yansır', async () => {
    const a1 = await lokId('A-01-01');
    const r = await o.istek(merkez, 'POST', w('/gorevler/sayim'), { depoId: k.depo, lokasyonIdler: [a1], stogaYansit: true });
    expect(r.statusCode, r.body).toBe(201);
    const g = r.json();
    expect(g.satirlar.length).toBeGreaterThan(0);
    expect(g.satirlar.every((s: Satir) => s.sistemMiktar === null)).toBe(true);
    const sistem = await lokStok('A-01-01', k.kofte);
    const depoOnce = await depoStok(k.kofte);
    expect((await o.istek(merkez, 'POST', w(`/gorevler/${g.id}/tamamla`), {})).statusCode).toBe(409);
    await o.istek(merkez, 'POST', w(`/gorevler/${g.id}/sayim`), { satirlar: g.satirlar.map((s: Satir) => ({ satirId: s.id, sayilan: s.urunId === k.kofte ? sistem - 10 : 0 })) });
    const t = await o.istek(merkez, 'POST', w(`/gorevler/${g.id}/tamamla`), {});
    expect(t.statusCode, t.body).toBe(200);
    const son = t.json();
    expect(son.stokEvrakNo).toMatch(/^SAY-2026-\d{5}$/);
    expect(son.satirlar[0].sistemMiktar).toBe(sistem);
    expect(await lokStok('A-01-01', k.kofte)).toBe(sistem - 10);
    expect(await depoStok(k.kofte)).toBe(depoOnce - 10);
  });

  it('adres değiştirme, kapasite engeli, sabit göz ve ikmal görevi', async () => {
    const [a1, a22, a23] = [await lokId('A-01-01'), await lokId('A-02-02'), await lokId('A-02-03')];
    const tr = await o.istek(merkez, 'POST', w('/transfer'), { kaynakLokasyonId: a1, hedefLokasyonId: a22, urunId: k.kofte, miktar: 10, lotNo: 'L1' });
    expect(tr.statusCode, tr.body).toBe(201);
    expect(await lokStok('A-02-02', k.kofte)).toBe(10);
    expect((await o.istek(merkez, 'POST', w('/transfer'), { kaynakLokasyonId: a1, hedefLokasyonId: a22, urunId: k.kofte, miktar: 991, lotNo: 'L1' })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'PUT', w(`/lokasyonlar/${a23}/sabit-urun`), { urunId: k.kofte, asgari: 50, azami: 200 })).statusCode).toBe(200);
    const ik = (await o.istek(merkez, 'GET', w(`/ikmal?depoId=${k.depo}`))).json();
    expect(ik).toHaveLength(1);
    expect(ik[0]).toMatchObject({ hedefKod: 'A-02-03', miktar: 200 });
    const g = (await o.istek(merkez, 'POST', w('/ikmal'), { depoId: k.depo })).json();
    expect(g.tur).toBe('transfer');
    for (const s of g.satirlar) await onayla(g.id, s);
    expect(await lokStok('A-02-03', k.kofte)).toBe(200);
    expect((await o.istek(merkez, 'GET', w(`/ikmal?depoId=${k.depo}`))).json()).toHaveLength(0);
  });

  it('barkod çözümü: lokasyon, GS1 ürün etiketi, bilinmeyen', async () => {
    const l = (await o.istek(merkez, 'GET', w(`/barkod?depoId=${k.depo}&kod=a-01-01`))).json();
    expect(l).toMatchObject({ tur: 'lokasyon', lokasyon: { kod: 'A-01-01' } });
    const u = (await o.istek(merkez, 'GET', w(`/barkod?depoId=${k.depo}&kod=${encodeURIComponent('(01)08690000000012(17)270630(10)L1')}`))).json();
    expect(u).toMatchObject({ tur: 'urun', urun: { id: k.kofte }, lotNo: 'L1', skt: '2027-06-30' });
    expect((await o.istek(merkez, 'GET', w(`/barkod?depoId=${k.depo}&kod=YOK123`))).statusCode).toBe(404);
  });

  it('görev iptali yapılan taşımaları geri alır; özet rakamları', async () => {
    const g = (await o.istek(merkez, 'POST', w('/gorevler/yerlestirme'), { depoId: k.depo, satirlar: [{ urunId: k.ekmek, miktar: 100, skt: '2027-01-15' }] })).json();
    const hedef = g.satirlar[0].hedefKod;
    await onayla(g.id, { ...g.satirlar[0], miktar: 40 });
    expect(await lokStok(hedef, k.ekmek)).toBe(40);
    const i = await o.istek(merkez, 'POST', w(`/gorevler/${g.id}/iptal`));
    expect(i.statusCode, i.body).toBe(200);
    expect(i.json().durum).toBe('iptal');
    expect(await lokStok(hedef, k.ekmek)).toBe(0);
    const oz = (await o.istek(merkez, 'GET', w(`/ozet?depoId=${k.depo}`))).json();
    expect(oz.doluluk.gozSayisi).toBe(7);
    expect(oz.yerlesmemisUrun).toBeGreaterThan(0);
    const h = (await o.istek(merkez, 'GET', w(`/hareketler?gorevId=${g.id}`))).json();
    expect(h.map((x: { tur: string }) => x.tur).sort()).toEqual(['duzeltme', 'yerlestirme']);
  });

  it('sayım: yerleşmemiş stok istenirse sıfırlanır, depo stoğu gözlerdeki toplama eşitlenir', async () => {
    const gir = await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'giris', depoId: k.depo, satirlar: [{ urunId: k.ekmek, miktar: 30 }] });
    expect(gir.statusCode, gir.body).toBe(201);
    const a1 = await lokId('A-01-01');
    const yerlesmis = async () => (await o.admin`SELECT coalesce(sum(miktar), 0)::float8 AS m FROM erp.wms_hareket WHERE depo_id = ${k.depo} AND urun_id = ${k.ekmek}`)[0].m as number;
    expect(await depoStok(k.ekmek)).toBeGreaterThan(await yerlesmis());
    const g = (await o.istek(merkez, 'POST', w('/gorevler/sayim'), { depoId: k.depo, lokasyonIdler: [a1], korSayim: false, stogaYansit: true })).json();
    const sayim = g.satirlar.map((s: Satir) => ({ satirId: s.id, sayilan: s.sistemMiktar ?? 0 }));
    // A-01-01'de ekmek yoksa "bulunan mal" olarak eklenir.
    if (!g.satirlar.some((s: Satir) => s.urunId === k.ekmek)) sayim.push({ lokasyonId: a1, urunId: k.ekmek, lotNo: 'B1', skt: '2027-06-30', sayilan: 5 });
    const sr = await o.istek(merkez, 'POST', w(`/gorevler/${g.id}/sayim`), { satirlar: sayim });
    expect(sr.statusCode, sr.body).toBe(200);
    const t = await o.istek(merkez, 'POST', w(`/gorevler/${g.id}/tamamla`), { stogaYansit: true, yerlesmemisSifirla: true });
    expect(t.statusCode, t.body).toBe(200);
    expect(await depoStok(k.ekmek)).toBe(await yerlesmis());
  });
});
