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
  const [d] = await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA' AND firma_id = ${o.veri.merkezId}`;
  const [u1] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`;
  const [u2] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'AMB-001'`;
  Object.assign(k, { depo: d.id, kofte: u1.id, kutu: u2.id });
  await o.admin`UPDATE erp.urun SET marka = 'Kasap Ali' WHERE id = ${u1.id}`;
});
afterAll(() => o?.kapat());

const yol = (s = '') => `/firmalar/${o.veri.merkezId}${s}`;

describe('stok tanımları', () => {
  it('tanım ekler, ek alanları doğrular, çakışmayı engeller', async () => {
    const r = await o.istek(merkez, 'POST', yol('/stok-tanimlari'), { tur: 'otv_grubu', kod: 'OTV1', ad: 'Alkolsüz içecek', ek: { oran: '10', bilinmeyen: 'x' } });
    expect(r.statusCode).toBe(201);
    expect(r.json().ek).toEqual({ oran: 10 });
    expect((await o.istek(merkez, 'POST', yol('/stok-tanimlari'), { tur: 'otv_grubu', kod: 'otv1', ad: 'Başka' })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', yol('/stok-tanimlari'), { tur: 'otv_grubu', kod: 'OTV2', ad: 'Hatalı', ek: { oran: 300 } })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'POST', yol('/stok-tanimlari'), { tur: 'olmayan', kod: 'X', ad: 'Y' })).statusCode).toBe(400);
    const l = (await o.istek(merkez, 'GET', yol('/stok-tanimlari?tur=otv_grubu'))).json();
    expect(l.kayitlar).toHaveLength(1);
  });

  it('marka listesi kart kullanımını sayar, aktarır, adı değişince kartlara yansıtır, kullanılan silinemez', async () => {
    let l = (await o.istek(merkez, 'GET', yol('/stok-tanimlari?tur=marka'))).json();
    expect(l.tanimsiz).toEqual([{ ad: 'Kasap Ali', sayi: 1 }]);
    expect((await o.istek(merkez, 'POST', yol('/stok-tanimlari/aktar'), { tur: 'marka' })).json()).toEqual({ eklenen: 1 });
    l = (await o.istek(merkez, 'GET', yol('/stok-tanimlari?tur=marka'))).json();
    expect(l.tanimsiz).toEqual([]);
    const m = l.kayitlar[0];
    expect(m).toMatchObject({ ad: 'Kasap Ali', kullanim: 1, kod: '001' });
    expect((await o.istek(merkez, 'DELETE', yol(`/stok-tanimlari/${m.id}`))).statusCode).toBe(409);
    const p = await o.istek(merkez, 'PUT', yol(`/stok-tanimlari/${m.id}`), { tur: 'marka', kod: '001', ad: 'Kasap Ali Et' });
    expect(p.statusCode).toBe(200);
    const [u] = await o.admin`SELECT marka FROM erp.urun WHERE id = ${k.kofte}`;
    expect(u.marka).toBe('Kasap Ali Et');
  });

  it('başka firmanın tanımı görünmez, silinemez', async () => {
    const t = (await o.istek(merkez, 'POST', yol('/stok-tanimlari'), { tur: 'sezon', kod: 'YAZ', ad: 'Yaz' })).json();
    const r = await o.istek(kadikoy, 'DELETE', `/firmalar/${o.veri.kadikoyId}/stok-tanimlari/${t.id}`);
    expect(r.statusCode).toBe(404);
    expect((await o.istek(merkez, 'DELETE', yol(`/stok-tanimlari/${t.id}`))).statusCode).toBe(204);
  });
});

describe('partiler, hareket listesi, fiyat listesi, toplu güncelleme', () => {
  it('lotlu hareketlerden parti bakiyesi çıkar', async () => {
    const ev = await o.istek(merkez, 'POST', yol('/stok/evraklar'), {
      tur: 'giris', tarih: '2026-12-10', depoId: k.depo,
      satirlar: [{ urunId: k.kofte, miktar: 50, lotNo: 'L-77', skt: '2027-01-10' }],
    });
    expect(ev.statusCode).toBe(201);
    const p = (await o.istek(merkez, 'GET', yol('/stok/partiler'))).json();
    const l = p.find((x: { lotNo: string }) => x.lotNo === 'L-77');
    expect(l).toMatchObject({ miktar: 50, skt: '2027-01-10', urunKodu: 'HAM-001' });
    const h = (await o.istek(merkez, 'GET', yol('/stok/hareketler?lotlu=1&baslangic=2026-12-01&bitis=2026-12-31'))).json();
    expect(h.length).toBeGreaterThanOrEqual(1);
    expect(h.every((x: { lotNo: string | null }) => x.lotNo)).toBe(true);
  });

  it('fiyat listesi ve eşleştirme döner', async () => {
    const f = (await o.istek(merkez, 'GET', yol('/fiyat-listesi?tur=satis'))).json();
    expect(f.length).toBeGreaterThan(0);
    expect(f[0]).toHaveProperty('grupFiyatlari');
    const e = (await o.istek(merkez, 'GET', yol('/stok-eslestirme'))).json();
    expect(e).toHaveProperty('eslesmeler');
    expect(e).toHaveProperty('eksikler');
  });

  it('seçili kartları toplu günceller, başkasının kartını atlar', async () => {
    const r = await o.istek(merkez, 'POST', yol('/urunler/toplu-guncelle'), { urunIdler: [k.kofte, k.kutu], alanlar: { kategori1: 'Mutfak', rafReyon: 'R-9' } });
    expect(r.statusCode).toBe(200);
    expect(r.json().guncellenen + r.json().atlanan).toBe(2);
    const sahip = await o.admin`SELECT count(*)::int AS n FROM erp.urun WHERE id = ANY(${[k.kofte, k.kutu]}::uuid[]) AND kategori1 = 'Mutfak' AND raf_reyon = 'R-9'`;
    expect(sahip[0].n).toBe(r.json().guncellenen);
    expect((await o.istek(merkez, 'POST', yol('/urunler/toplu-guncelle'), { urunIdler: [k.kofte], alanlar: {} })).statusCode).toBe(400);
    const baska = await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.kadikoyId}/urunler/toplu-guncelle`, { urunIdler: [k.kofte], alanlar: { marka: 'X' } });
    expect(baska.json()).toEqual({ guncellenen: 0, atlanan: 1 });
  });
});
