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
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.depo2 = (await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/depolar`, { kod: 'YDK', ad: 'Yedek depo' })).json().id;
  k.kofte = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
  k.ekmek = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-002'`)[0].id;
  k.kdk = (await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001'`)[0].id;
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const stok = async (depo: string, urun: string) =>
  Number((await o.admin`SELECT coalesce(sum(yon * miktar), 0) AS m FROM erp.stok_hareket WHERE depo_id = ${depo} AND urun_id = ${urun}`)[0].m);

describe('stok evrakları', () => {
  it('örnek verinin açılış hareketleri evraka bağlanmıştır', async () => {
    const l = (await o.istek(merkez, 'GET', f(`/stok/evraklar?urunId=${k.kofte}`))).json();
    expect(l.some((e: { tur: string; no: string; duzenlenebilir: boolean }) => e.tur === 'acilis' && /^ACL-\d{4}-\d{5}$/.test(e.no) && e.duzenlenebilir)).toBe(true);
    expect(Number((await o.admin`SELECT count(*) AS n FROM erp.stok_hareket WHERE evrak_id IS NULL AND siparis_id IS NULL AND sevkiyat_id IS NULL`)[0].n)).toBe(0);
  });

  it('çok satırlı giriş evrakı açılır, düzenlenir ve silinir', async () => {
    const once = await stok(k.depo, k.kofte);
    const r = await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'giris', depoId: k.depo, belgeNo: 'IRS-55', satirlar: [
      { urunId: k.kofte, miktar: 100, birimMaliyet: 19 }, { urunId: k.ekmek, miktar: 50 }] });
    expect(r.statusCode).toBe(201);
    const ev = r.json();
    expect(ev).toMatchObject({ tur: 'giris', belgeNo: 'IRS-55', duzenlenebilir: true });
    expect(ev.no).toMatch(/^GRS-\d{4}-\d{5}$/);
    expect(ev.satirlar).toHaveLength(2);
    expect(await stok(k.depo, k.kofte)).toBe(once + 100);

    // Düzenle: köfte 100 → 40, ekmek satırı çıkar
    const d = await o.istek(merkez, 'PUT', f(`/stok/evraklar/${ev.id}`), { tur: 'giris', depoId: k.depo, belgeNo: 'IRS-55', satirlar: [{ urunId: k.kofte, miktar: 40 }] });
    expect(d.statusCode).toBe(200);
    expect(d.json().satirlar).toHaveLength(1);
    expect(await stok(k.depo, k.kofte)).toBe(once + 40);
    expect((await o.istek(merkez, 'PUT', f(`/stok/evraklar/${ev.id}`), { tur: 'cikis', depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar: 1 }] })).statusCode).toBe(400);

    expect((await o.istek(merkez, 'DELETE', f(`/stok/evraklar/${ev.id}`))).statusCode).toBe(204);
    expect(await stok(k.depo, k.kofte)).toBe(once);
    expect((await o.istek(merkez, 'GET', f(`/stok/evraklar/${ev.id}`))).statusCode).toBe(404);
  });

  it('girişi silmek stoğu eksiye düşürecekse izin verilmez', async () => {
    const yeni = (await o.istek(merkez, 'POST', f('/urunler'), { kod: 'TST-01', ad: 'Test ürünü' })).json();
    const g = (await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'giris', depoId: k.depo, satirlar: [{ urunId: yeni.id, miktar: 10 }] })).json();
    await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'cikis', depoId: k.depo, satirlar: [{ urunId: yeni.id, miktar: 8 }] });
    expect((await o.istek(merkez, 'DELETE', f(`/stok/evraklar/${g.id}`))).json()).toMatchObject({ kod: 'yetersiz_stok' });
    const az = await o.istek(merkez, 'PUT', f(`/stok/evraklar/${g.id}`), { tur: 'giris', depoId: k.depo, satirlar: [{ urunId: yeni.id, miktar: 5 }] });
    expect(az.statusCode).toBe(409);
    expect(await stok(k.depo, yeni.id)).toBe(2);
    // Hareketi olan kart silinemez
    const sil = await o.istek(merkez, 'DELETE', f(`/urunler/${yeni.id}`));
    expect(sil.statusCode).toBe(409);
    expect(sil.json().mesaj).toContain('hareket');
  });

  it('transfer ve sayım evrakı; sistem belgeleri düzenlenemez', async () => {
    const t = (await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'transfer', depoId: k.depo, hedefDepoId: k.depo2,
      satirlar: [{ urunId: k.kofte, miktar: 30 }] })).json();
    expect(t).toMatchObject({ tur: 'transfer', hedefDepoAdi: 'Yedek depo' });
    expect(t.satirlar).toHaveLength(1);
    expect(await stok(k.depo2, k.kofte)).toBe(30);
    expect((await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'sayim', depoId: k.depo2, satirlar: [{ urunId: k.kofte, miktar: 2 }] })).statusCode).toBe(400);
    const s = (await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'sayim', depoId: k.depo2, satirlar: [{ urunId: k.kofte, miktar: 2, yon: -1 }] })).json();
    expect(s.satirlar[0]).toMatchObject({ tur: 'sayim_eksigi', yon: -1 });
    expect(await stok(k.depo2, k.kofte)).toBe(28);
    // Eski uç da evrak açar
    const h = (await o.istek(merkez, 'POST', f('/stok/hareketler'), { depoId: k.depo, urunId: k.ekmek, tur: 'fire', miktar: 3 })).json();
    expect(h.evrakNo).toMatch(/^FIR-/);
    // Sipariş teslimi listede düzenlenemez görünür
    const sp = (await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId: k.kdk, depoId: k.depo, satirlar: [{ urunId: k.ekmek, miktar: 5, birimFiyat: 8 }] })).json();
    await o.istek(merkez, 'POST', f(`/siparisler/${sp.id}/onayla`));
    await o.istek(merkez, 'POST', f(`/siparisler/${sp.id}/teslim`), { satirlar: [{ satirId: sp.satirlar[0].id, miktar: 5 }] });
    const l = (await o.istek(merkez, 'GET', f(`/stok/evraklar?urunId=${k.ekmek}`))).json();
    const sis = l.find((e: { kaynak: string }) => e.kaynak === 'siparis');
    expect(sis).toMatchObject({ no: sp.no, duzenlenebilir: false, kaynakId: sp.id });
    // Franchise merkezin evrakını göremez
    expect((await o.istek(kadikoy, 'GET', f(`/stok/evraklar/${t.id}`))).statusCode).toBe(404);
  });
});

describe('ekstreler ve stok silme', () => {
  it('stok ekstresi devir ve yürüyen bakiye verir', async () => {
    const e = (await o.istek(merkez, 'GET', f(`/urunler/${k.kofte}/ekstre?depoId=${k.depo}`))).json();
    expect(e.devir).toBe(0);
    expect(e.satirlar[0]).toMatchObject({ tur: 'acilis', giris: 2400, bakiye: 2400 });
    expect(e.sonBakiye).toBe(await stok(k.depo, k.kofte));
    expect(e.sonBakiye).toBe(Math.round((e.toplamGiris - e.toplamCikis) * 1000) / 1000);
    // Evrak tarihi sunucunun yerel gününe göre atanır; UTC "yarın" gece yarısından önce aynı güne düşebilir.
    const son = e.satirlar.map((x: { tarih: string }) => x.tarih).sort().at(-1) as string;
    const yarin = new Date(Date.parse(`${son}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
    const bos = (await o.istek(merkez, 'GET', f(`/urunler/${k.kofte}/ekstre?depoId=${k.depo}&baslangic=${yarin}`))).json();
    expect(bos).toMatchObject({ devir: e.sonBakiye, satirlar: [], sonBakiye: e.sonBakiye });
  });

  it('cari ekstresi ve cari hareket listesi', async () => {
    const e = (await o.istek(merkez, 'GET', f(`/cariler/${k.kdk}/ekstre`))).json();
    expect(e.cari.unvan).toContain('Kadıköy');
    const bakiye = Number((await o.admin`SELECT coalesce(sum(borc - alacak), 0) AS b FROM erp.cari_hareket WHERE cari_id = ${k.kdk}`)[0].b);
    expect(e.sonBakiye).toBe(bakiye);
    const l = (await o.istek(merkez, 'GET', f('/cari-hareketler'))).json();
    expect(l.length).toBeGreaterThan(0);
    expect(l[0]).toHaveProperty('cariUnvan');
    expect((await o.istek(merkez, 'GET', f(`/cari-hareketler?cariId=${k.kdk}`))).json().every((x: { cariId: string }) => x.cariId === k.kdk)).toBe(true);
  });

  it('stok pasife alınır: hareketsiz ya da fişle sıfırlanmışsa; miktar varken engellenir', async () => {
    const bos = (await o.istek(merkez, 'POST', f('/urunler'), { kod: 'PAS-01', ad: 'Hareketsiz' })).json();
    const r = await o.istek(merkez, 'POST', f(`/urunler/${bos.id}/aktiflik`), { aktif: false });
    expect(r.json()).toEqual({ id: bos.id, aktif: false });
    expect((await o.istek(merkez, 'GET', f(`/urunler/${bos.id}`))).json().aktif).toBe(false);

    const u = (await o.istek(merkez, 'POST', f('/urunler'), { kod: 'PAS-02', ad: 'Fişle sıfırlanan' })).json();
    await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'giris', depoId: k.depo, satirlar: [{ urunId: u.id, miktar: 7 }] });
    const engel = await o.istek(merkez, 'POST', f(`/urunler/${u.id}/aktiflik`), { aktif: false });
    expect(engel.statusCode).toBe(409);
    expect(engel.json()).toMatchObject({ kod: 'stok_var' });
    // Kart kaydında da aynı kural geçerli
    const kart = (await o.istek(merkez, 'GET', f(`/urunler/${u.id}`))).json();
    expect((await o.istek(merkez, 'PUT', f(`/urunler/${u.id}`), { ...kart, aktif: false })).statusCode).toBe(409);
    await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'cikis', depoId: k.depo, satirlar: [{ urunId: u.id, miktar: 7 }] });
    expect((await o.istek(merkez, 'POST', f(`/urunler/${u.id}/aktiflik`), { aktif: false })).json().aktif).toBe(false);
    // Pasif karta hareket girilemez, yeniden aktif edilebilir
    expect((await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'giris', depoId: k.depo, satirlar: [{ urunId: u.id, miktar: 1 }] })).statusCode).toBeGreaterThanOrEqual(400);
    expect((await o.istek(merkez, 'POST', f(`/urunler/${u.id}/aktiflik`), { aktif: true })).json().aktif).toBe(true);
    // Franchise merkezin ortak kartını pasife alamaz
    const ortak = (await o.istek(merkez, 'POST', f('/urunler'), { kod: 'ORT-PAS', ad: 'Ortak', ortak: true })).json();
    expect((await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.kadikoyId}/urunler/${ortak.id}/aktiflik`, { aktif: false })).statusCode).toBe(403);
  });

  it('hareketi olmayan stok kartı silinir; ortak kartı franchise silemez', async () => {
    const yeni = (await o.istek(merkez, 'POST', f('/urunler'), { kod: 'SIL-01', ad: 'Silinecek', fiyatlar: [{ tur: 'satis', birim: 'ADET', fiyat: 5 }] })).json();
    expect((await o.istek(merkez, 'DELETE', f(`/urunler/${yeni.id}`))).statusCode).toBe(204);
    expect((await o.istek(merkez, 'GET', f(`/urunler/${yeni.id}`))).statusCode).toBe(404);
    const ortak = (await o.istek(merkez, 'POST', f('/urunler'), { kod: 'ORT-09', ad: 'Ortak deneme', ortak: true })).json();
    expect((await o.istek(kadikoy, 'DELETE', `/firmalar/${o.veri.kadikoyId}/urunler/${ortak.id}`)).statusCode).toBe(403);
    const liste = (await o.istek(merkez, 'GET', f('/urunler'))).json();
    expect(liste.find((u: { kod: string }) => u.kod === 'HAM-001')).toMatchObject({ hareketVar: true, satisFiyati: 27, alisFiyati: 18.5 });
  });
});
