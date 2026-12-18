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
const f = (id: string) => `/firmalar/${id}/sirket-bilgileri`;

describe('şirket bilgileri', () => {
  it('merkez künyesini kaydeder; adres parçalardan üretilir', async () => {
    const once = (await o.istek(merkez, 'GET', f(o.veri.merkezId))).json();
    expect(once).toMatchObject({ tur: 'merkez', vergiNo: '1111111111', kunye: {} });
    const r = await o.istek(merkez, 'PUT', f(o.veri.merkezId), {
      ...once, unvan: 'Örnek Burger Gıda A.Ş.', telefon: '0216 555 00 00', iban: 'TR33 0006 1005 1978 6457 8413 26',
      kunye: { kisaAd: 'Örnek Burger', mersisNo: '0473078324900001', mahalle: 'ORHANTEPE MAH.', cadde: 'ÇINAR CAD.', binaNo: '13 B', postaKodu: '34865',
        naceKodu: '46.39.03', efaturaPk: 'urn:mail:pk@ornek.example', sirketDurumu: 'faal', ozelAlanlar: { 'Şube sayısı': '12' }, fazla: 'x' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ adres: 'ORHANTEPE MAH. ÇINAR CAD. No:13 B 34865', telefon: '0216 555 00 00',
      kunye: { kisaAd: 'Örnek Burger', mersisNo: '0473078324900001', ozelAlanlar: { 'Şube sayısı': '12' } } });
    expect(r.json().kunye.fazla).toBeUndefined();
    const [d] = await o.admin`SELECT tablo FROM erp.denetim_kaydi WHERE kayit_id = ${o.veri.merkezId} AND islem = 'guncelle' ORDER BY zaman DESC LIMIT 1`;
    expect(d.tablo).toBe('firma');
  });

  it('hatalı alanlar ve geçersiz yeni vergi no reddedilir', async () => {
    const once = (await o.istek(merkez, 'GET', f(o.veri.merkezId))).json();
    expect((await o.istek(merkez, 'PUT', f(o.veri.merkezId), { ...once, kunye: { mersisNo: '12' } })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f(o.veri.merkezId), { ...once, vergiNo: '1234567891' })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f(o.veri.merkezId), { ...once, unvan: '' })).statusCode).toBe(400);
  });

  it('franchise kullanıcısı düzenleyemez, başka firmayı göremez', async () => {
    const k = (await o.istek(kadikoy, 'GET', f(o.veri.kadikoyId))).json();
    expect((await o.istek(kadikoy, 'PUT', f(o.veri.kadikoyId), k)).statusCode).toBe(403);
    expect((await o.istek(kadikoy, 'GET', f(o.veri.merkezId))).statusCode).toBe(404);
  });
});
