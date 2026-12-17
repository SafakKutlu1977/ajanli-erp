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

const yol = (s = '') => `/firmalar/${o.veri.merkezId}/analiz/mali${s}`;
const bul = (r: { borclar: { kod: string }[]; varliklar: { kod: string }[] }, kod: string) =>
  [...r.borclar, ...r.varliklar].find((k) => k.kod === kod) as { otomatik: number | null; elle: number; bakiye: number; elleAciklama: string | null };

describe('mali analiz raporu', () => {
  it('cari bakiyeleri ve stok değeri kayıtlarla tutarlıdır', async () => {
    const r = await o.istek(merkez, 'GET', yol());
    expect(r.statusCode).toBe(200);
    const z = r.json();
    const [b] = await o.admin`SELECT coalesce(sum(CASE WHEN b.bakiye > 0 THEN b.bakiye END), 0)::float8 AS a,
        coalesce(sum(CASE WHEN b.bakiye < 0 THEN -b.bakiye END), 0)::float8 AS b
      FROM erp.cari_bakiye b WHERE b.firma_id = ${o.veri.merkezId}`;
    expect(bul(z, 'musteriler').bakiye + bul(z, 'verilen_avans').bakiye).toBeCloseTo(b.a, 2);
    expect(bul(z, 'saticilar').bakiye + bul(z, 'alinan_avans').bakiye).toBeCloseTo(b.b, 2);
    expect(z.stokIzni).toBe(true);
    const ozet = (await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/yonetim/ozet`)).json();
    const stok = ['hammadde', 'mamul', 'ticari_mal', 'demirbas'].reduce((t, k) => t + bul(z, k).bakiye, 0);
    expect(stok).toBeCloseTo(ozet.stok.deger, 0);
    expect(z.net).toBeCloseTo(z.toplamVarlik - z.toplamBorc, 2);
  });

  it('elle girilen kalemi kaydeder, düzeltme olarak ekler, sıfırla siler', async () => {
    const once = (await o.istek(merkez, 'GET', yol())).json();
    const p = await o.istek(merkez, 'PUT', yol('/kalemler'), { kalemler: [{ kod: 'kasa', tutar: 15000, aciklama: 'Gün sonu sayımı' }, { kod: 'saticilar', tutar: 250 }] });
    expect(p.statusCode).toBe(204);
    let z = (await o.istek(merkez, 'GET', yol())).json();
    expect(bul(z, 'kasa')).toMatchObject({ otomatik: null, elle: 15000, bakiye: 15000, elleAciklama: 'Gün sonu sayımı' });
    expect(bul(z, 'saticilar').bakiye).toBeCloseTo(bul(once, 'saticilar').bakiye + 250, 2);
    expect(z.toplamVarlik).toBeCloseTo(once.toplamVarlik + 15000, 2);
    await o.istek(merkez, 'PUT', yol('/kalemler'), { kalemler: [{ kod: 'kasa', tutar: 0 }] });
    z = (await o.istek(merkez, 'GET', yol())).json();
    expect(bul(z, 'kasa').bakiye).toBe(0);
    expect((await o.istek(merkez, 'PUT', yol('/kalemler'), { kalemler: [{ kod: 'olmayan', tutar: 1 }] })).statusCode).toBe(400);
  });

  it('franchise başka firmanın raporunu göremez, kendi kalemleri ayrı tutulur', async () => {
    expect((await o.istek(kadikoy, 'GET', yol())).statusCode).toBe(404);
    expect((await o.istek(kadikoy, 'PUT', yol('/kalemler'), { kalemler: [{ kod: 'kasa', tutar: 5 }] })).statusCode).toBe(404);
    const k = (await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/analiz/mali`)).json();
    expect(bul(k, 'saticilar').elle).toBe(0);
  });
});
