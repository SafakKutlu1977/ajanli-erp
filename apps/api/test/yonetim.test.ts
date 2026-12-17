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

describe('yönetim özeti', () => {
  it('alacak, borç, fark ve stok değeri örnek veriyle tutarlıdır', async () => {
    const r = await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/yonetim/ozet`);
    expect(r.statusCode).toBe(200);
    const z = r.json();
    const [b] = await o.admin`SELECT coalesce(sum(CASE WHEN b.bakiye > 0 THEN b.bakiye END), 0)::float8 AS a,
        coalesce(sum(CASE WHEN b.bakiye < 0 THEN -b.bakiye END), 0)::float8 AS b
      FROM erp.cari_bakiye b WHERE b.firma_id = ${o.veri.merkezId}`;
    expect(z.alacaklar.toplam).toBeCloseTo(b.a, 2);
    expect(z.borclar.toplam).toBeCloseTo(b.b, 2);
    expect(z.fark).toBeCloseTo(b.a - b.b, 2);
    expect(z.stok.deger).toBeGreaterThan(0);
    expect(z.netDurum).toBeCloseTo(z.fark + z.stok.deger, 2);
    const yasToplam = z.yaslandirma.alacak.reduce((t: number, x: number) => t + x, 0);
    expect(yasToplam).toBeCloseTo(z.alacaklar.toplam, 1);
    // Merkez tüm ağı görür: firma karşılaştırması gelir
    expect(z.ag.length).toBeGreaterThan(1);
    expect(z.ag.find((f: { firmaId: string }) => f.firmaId === o.veri.merkezId).alacak).toBeCloseTo(z.alacaklar.toplam, 2);
  });

  it('franchise yalnızca kendi özetini görür, başka firmayı göremez', async () => {
    const r = await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/yonetim/ozet`);
    expect(r.statusCode).toBe(200);
    expect(r.json().ag).toEqual([]);
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.merkezId}/yonetim/ozet`)).statusCode).toBe(404);
  });
});

describe('ürün kârlılığı', () => {
  it('satış faturalarından kâr ve oranları hesaplar', async () => {
    const r = await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/yonetim/karlilik?donem=buYil`);
    expect(r.statusCode).toBe(200);
    const k = r.json();
    const [b] = await o.admin`SELECT coalesce(sum(CASE WHEN f.tip = 'IADE' THEN -fs.tutar ELSE fs.tutar END), 0)::float8 AS t
      FROM erp.fatura f JOIN erp.fatura_satir fs ON fs.fatura_id = f.id
      WHERE f.firma_id = ${o.veri.merkezId} AND f.yon = 'satis' AND f.durum <> 'iptal' AND f.tarih >= date_trunc('year', current_date)`;
    expect(k.toplam.satisTutari).toBeCloseTo(b.t, 2);
    for (const s of k.satirlar) {
      if (s.kar !== null) expect(s.kar).toBeCloseTo(s.satisTutari - s.maliyetTutari, 2);
    }
    expect((await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/yonetim/karlilik?donem=yanlis`)).statusCode).toBe(400);
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.merkezId}/yonetim/karlilik`)).statusCode).toBe(404);
  });

  it('depo süzgeci yalnızca o deponun siparişlerinden kesilen faturaları sayar', async () => {
    const yeni = (await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/depolar`, { kod: 'KRL', ad: 'Kârlılık deposu' })).json();
    const k = (await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/yonetim/karlilik?donem=buYil&depoId=${yeni.id}`)).json();
    expect(k.satirlar).toEqual([]);
    expect(k.toplam.satisTutari).toBe(0);
  });
});
