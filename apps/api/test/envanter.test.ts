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
  k.depo2 = (await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/depolar`, { kod: 'ENV', ad: 'Envanter deposu' })).json().id;
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
type Satir = { kod: string; depoAdi: string | null; miktar: number; ortalama: number | null; sonAlis: number | null; degisim: number | null; satisFiyati: number | null };

describe('stok envanter raporu', () => {
  it('tarihe göre miktar, ağırlıklı ortalama ve son alış', async () => {
    const u = (await o.istek(merkez, 'POST', f('/urunler'), { kod: 'ENV-01', ad: 'Envanter ürünü', birim: 'KG' })).json();
    const ev = (tarih: string, satirlar: unknown[], tur = 'giris', depoId = k.depo) => o.istek(merkez, 'POST', f('/stok/evraklar'), { tur, tarih, depoId, satirlar });
    expect((await ev('2026-01-10', [{ urunId: u.id, miktar: 10, birimMaliyet: 10 }])).statusCode).toBe(201);
    expect((await ev('2026-02-10', [{ urunId: u.id, miktar: 30, birimMaliyet: 14 }], 'giris', k.depo2)).statusCode).toBe(201);
    expect((await ev('2026-03-01', [{ urunId: u.id, miktar: 5 }], 'cikis')).statusCode).toBe(201);

    const r = await o.istek(merkez, 'GET', f('/raporlar/stok-envanteri?tarih=2026-03-31&kodBas=ENV&kodBit=ENV'));
    expect(r.statusCode).toBe(200);
    const s = r.json().satirlar as Satir[];
    expect(s).toHaveLength(1);
    // (10*10 + 30*14) / 40 = 13
    expect(s[0]).toMatchObject({ miktar: 35, ortalama: 13, sonAlis: 14 });
    expect(s[0].degisim).toBeCloseTo(7.69, 2);
    expect(r.json().toplam).toMatchObject({ kalem: 1, ortalamaTutar: 455, sonAlisTutar: 490 });

    // Geçmiş tarih: yalnızca ilk giriş
    const once = (await o.istek(merkez, 'GET', f('/raporlar/stok-envanteri?tarih=2026-01-31&ara=ENV-01'))).json().satirlar as Satir[];
    expect(once[0]).toMatchObject({ miktar: 10, ortalama: 10, sonAlis: 10 });

    // Depo bazında
    const dg = (await o.istek(merkez, 'GET', f('/raporlar/stok-envanteri?tarih=2026-03-31&ara=ENV-01&depoGruplu=true'))).json().satirlar as Satir[];
    expect(dg.map((x) => [x.depoAdi, x.miktar]).sort()).toEqual([['Envanter deposu', 30], ['Merkez Ana Depo', 5]].sort());
    // Tek depo ve hariç depo
    expect((await o.istek(merkez, 'GET', f(`/raporlar/stok-envanteri?tarih=2026-03-31&ara=ENV-01&depoId=${k.depo2}`))).json().satirlar[0].miktar).toBe(30);
    expect((await o.istek(merkez, 'GET', f(`/raporlar/stok-envanteri?tarih=2026-03-31&ara=ENV-01&haricDepoId=${k.depo2}`))).json().satirlar[0].miktar).toBe(5);
    // Bakiye süzgeci
    expect((await o.istek(merkez, 'GET', f('/raporlar/stok-envanteri?tarih=2026-03-31&ara=ENV-01&bakiye=negatif'))).json().satirlar).toHaveLength(0);
  });

  it('fiyat grubu seçilince satış fiyatı ve tutarı gelir', async () => {
    const u = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'ENV-01'`)[0];
    const g = (await o.istek(merkez, 'POST', f('/fiyat-gruplari'), { kod: 'ENVB', ad: 'Envanter bayi', tur: 'satis' })).json();
    expect(g.id).toBeTruthy();
    await o.admin`INSERT INTO erp.urun_fiyat_ayar (firma_id, urun_id, satis_fiyati) VALUES (${o.veri.merkezId}, ${u.id}, 25)
      ON CONFLICT (urun_id, firma_id) DO UPDATE SET satis_fiyati = 25`;
    const genel = (await o.istek(merkez, 'GET', f('/raporlar/stok-envanteri?tarih=2026-03-31&ara=ENV-01&fiyatGrubu=genel'))).json();
    expect(genel.fiyatGrubuAdi).toBe('Genel fiyat');
    expect(genel.satirlar[0].satisFiyati).toBe(25);
    expect(genel.toplam.satisTutari).toBe(875);
  });

  it('başka firmanın fiyat grubu ve yetkisiz firma reddedilir', async () => {
    const g = (await o.admin`SELECT id FROM erp.fiyat_grubu WHERE kod = 'ENVB'`)[0];
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/raporlar/stok-envanteri?fiyatGrubu=${g.id}`)).statusCode).toBe(404);
    expect((await o.istek(kadikoy, 'GET', f('/raporlar/stok-envanteri'))).statusCode).toBe(404);
  });
});
