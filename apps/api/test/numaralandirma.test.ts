import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

let o: TestOrtami;
let merkez: string;
const k: Record<string, string> = {};

beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  k.musteri = (await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001' AND firma_id = ${o.veri.merkezId}`)[0].id;
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.urun = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
  await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), {
    vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB',
    entegrator: { saglayici: 'test', testOrtami: true, gondericiEtiket: 'urn:mail:defaultgb@ornekburger.example' },
  });
});
afterAll(() => o?.kapat());
const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const fatura = async () => (await o.istek(merkez, 'POST', f('/satis-faturalari'), { evrakTuru: 'toptan', cariId: k.musteri, depoId: k.depo,
  satirlar: [{ urunId: k.urun, miktar: 1, birimFiyat: 10, iskontoOrani: 0, kdvOrani: 20 }] })).json();

describe('numaralandırma', () => {
  it('seri 3 karakter olmalı, aynı kod iki kez tanımlanamaz', async () => {
    expect((await o.istek(merkez, 'POST', f('/ebelge-seriler'), { tur: 'efatura', kod: 'AY' })).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', f('/ebelge-seriler'), { tur: 'efatura', kod: 'aym', aciklama: 'Ana seri' });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ kod: 'AYM', varsayilan: false });
    expect((await o.istek(merkez, 'POST', f('/ebelge-seriler'), { tur: 'earsiv', kod: 'AYM' })).statusCode).toBe(409);
    const l = (await o.istek(merkez, 'GET', f('/ebelge-seriler'))).json();
    expect(l.map((x: { kod: string }) => x.kod)).toEqual(expect.arrayContaining(['ORB', 'AYM']));
  });

  it('gönderimde seçilen seriden GİB numarası verilir, sıra seriye göre ilerler', async () => {
    const aym = (await o.istek(merkez, 'GET', f('/ebelge-seriler'))).json().find((x: { kod: string }) => x.kod === 'AYM');
    const a = await fatura();
    const b = await fatura();
    expect(a.no).toMatch(/^SF-/);
    const ga = (await o.istek(merkez, 'POST', f(`/faturalar/${a.id}/gonder`), { seriId: aym.id })).json();
    const gb = (await o.istek(merkez, 'POST', f(`/faturalar/${b.id}/gonder`), { seriId: aym.id })).json();
    const yil = a.tarih.slice(0, 4);
    expect(ga.ebelgeNo).toBe(`AYM${yil}000000001`);
    expect(gb.ebelgeNo).toBe(`AYM${yil}000000002`);
    const son = (await o.istek(merkez, 'GET', f('/ebelge-seriler'))).json().find((x: { kod: string }) => x.kod === 'AYM').sonNumaralar;
    expect(son[0]).toMatchObject({ yil: Number(yil), sira: 2 });
    // e-İrsaliye serisi faturada kullanılamaz
    const irs = (await o.istek(merkez, 'POST', f('/ebelge-seriler'), { tur: 'eirsaliye', kod: 'AYI' })).json();
    const c = await fatura();
    expect((await o.istek(merkez, 'POST', f(`/faturalar/${c.id}/gonder`), { seriId: irs.id })).statusCode).toBe(400);
  });

  it('evrak ön ekleri firmaya özeldir', async () => {
    expect((await o.istek(merkez, 'PUT', f('/evrak-numaralari'), [{ evrak: 'satis_fatura', onEk: 'S1' }])).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f('/evrak-numaralari'), [{ evrak: 'satis_fatura', onEk: 'stf' }])).statusCode).toBe(200);
    expect((await fatura()).no).toMatch(/^STF-\d{4}-\d{5}$/);
    const l = (await o.istek(merkez, 'GET', f('/evrak-numaralari'))).json();
    expect(l.find((x: { evrak: string }) => x.evrak === 'satis_iade').onEk).toBe('SIF');
  });
});
