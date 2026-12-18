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
  k.musteri = (await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001' AND firma_id = ${o.veri.merkezId}`)[0].id;
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.kofte = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
});
afterAll(() => o?.kapat());
const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;

describe('cari kartı', () => {
  it('yeni cari ek bilgileriyle açılır, kart güncellenir', async () => {
    const r = await o.istek(merkez, 'POST', f('/cariler'), {
      kod: '120.34.533', tur: 'her_ikisi', unvan: 'Adafas Gıda', vergiNo: '10000000146',
      kart: { kisaAd: 'Adafas', kisiTuru: 'sahis', bakiyeKontrolu: 'uyar', satisIskonto: 5, grupIci: true, telefonlar: [{ ad: 'Ali Veli', telefon: '0532 000 00 00' }], bilinmeyen: 'x' },
    });
    expect(r.statusCode).toBe(201);
    const c = r.json();
    expect(c.kart).toEqual({ kisaAd: 'Adafas', kisiTuru: 'sahis', bakiyeKontrolu: 'uyar', satisIskonto: 5, grupIci: true, telefonlar: [{ ad: 'Ali Veli', telefon: '0532 000 00 00' }] });
    const g = await o.istek(merkez, 'PUT', f(`/cariler/${c.id}`), {
      kod: '120.34.533', tur: 'musteri', unvan: 'Adafas Gıda Ltd.', vergiNo: '10000000146',
      kart: { ...c.kart, bagliCariId: k.musteri, bankalar: [{ banka: 'Ziraat', iban: 'TR33 0006 1005 1978 6457 8413 26' }], etiketler: ['vip'] },
    });
    expect(g.statusCode).toBe(200);
    expect(g.json()).toMatchObject({ unvan: 'Adafas Gıda Ltd.', tur: 'musteri', kart: { bagliCariId: k.musteri, bankalar: [{ banka: 'Ziraat', iban: 'TR330006100519786457841326' }], etiketler: ['vip'] } });
  });

  it('hatalı kart bilgisi, kendine bağlanma ve çakışan kod reddedilir; başka firma göremez', async () => {
    expect((await o.istek(merkez, 'POST', f('/cariler'), { kod: 'X-1', tur: 'musteri', unvan: 'Hatalı', kart: { satisIskonto: 150 } })).statusCode).toBe(400);
    const c = (await o.istek(merkez, 'POST', f('/cariler'), { kod: 'X-2', tur: 'musteri', unvan: 'Deneme' })).json();
    expect((await o.istek(merkez, 'PUT', f(`/cariler/${c.id}`), { kod: 'X-2', tur: 'musteri', unvan: 'Deneme', kart: { bagliCariId: c.id } })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f(`/cariler/${c.id}`), { kod: 'F-001', tur: 'musteri', unvan: 'Deneme' })).statusCode).toBe(409);
    expect((await o.istek(kadikoy, 'PUT', f(`/cariler/${c.id}`), { kod: 'X-2', tur: 'musteri', unvan: 'Deneme' })).statusCode).toBe(404);
  });

  it('satış durumu pasif cariye satış siparişi açılmaz', async () => {
    const c = (await o.istek(merkez, 'POST', f('/cariler'), { kod: 'X-3', tur: 'musteri', unvan: 'Satışı kapalı', kart: { satisDurumuPasif: true } })).json();
    const r = await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId: c.id, depoId: k.depo, satirlar: [{ urunId: k.kofte, miktar: 1, birimFiyat: 10 }] });
    expect(r.statusCode).toBe(409);
    expect(r.json().mesaj ?? r.json().message).toMatch(/satış durumu pasif/);
  });
});
