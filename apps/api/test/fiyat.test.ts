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
  for (const [ad, kod] of [['kdk', 'F-001'], ['tedarikci', 'T-001']]) k[ad] = (await o.admin`SELECT id FROM erp.cari WHERE kod = ${kod}`)[0].id;
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.kofte = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
  k.ekmek = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-002'`)[0].id;
  k.bayi = (await o.admin`SELECT id FROM erp.fiyat_grubu WHERE kod = 'BAYI'`)[0].id;
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;

describe('fiyat grupları', () => {
  it('grup tanımı: liste, tekil kod/ad, cari ve ürün sayısı', async () => {
    const l = (await o.istek(merkez, 'GET', f('/fiyat-gruplari'))).json();
    expect(l.find((g: { kod: string }) => g.kod === 'BAYI')).toMatchObject({ ad: 'Franchise bayi', tur: 'satis', cariSayisi: 1, urunSayisi: 1 });
    const r = await o.istek(merkez, 'POST', f('/fiyat-gruplari'), { kod: 'IND', ad: 'İndirimli grubum' });
    expect(r.statusCode).toBe(201);
    expect((await o.istek(merkez, 'POST', f('/fiyat-gruplari'), { kod: 'ind', ad: 'Başka' })).statusCode).toBe(409);
    // Franchise merkezin gruplarını göremez
    expect((await o.istek(kadikoy, 'GET', f('/fiyat-gruplari'))).statusCode).toBe(404);
  });

  it('fiyat çözümleme: grup, miktar kademesi, genel ve varsayılan fiyat', async () => {
    const sor = async (q: string) => (await o.istek(merkez, 'GET', f(`/fiyat?${q}`))).json();
    expect(await sor(`urunId=${k.kofte}&cariId=${k.kdk}`)).toMatchObject({ birimFiyat: 24, kaynak: 'grup', grupAdi: 'Franchise bayi' });
    expect(await sor(`urunId=${k.kofte}&cariId=${k.kdk}&miktar=600`)).toMatchObject({ birimFiyat: 23, minMiktar: 500 });
    expect(await sor(`urunId=${k.kofte}`)).toMatchObject({ birimFiyat: 26, kaynak: 'genel' });
    expect(await sor(`urunId=${k.ekmek}&cariId=${k.kdk}`)).toMatchObject({ birimFiyat: 8.4, iskontoOrani: 2.5, kaynak: 'varsayilan' });
  });

  it('sipariş fiyatı boş bırakılınca carinin grubundan gelir', async () => {
    const s = (await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId: k.kdk, depoId: k.depo,
      satirlar: [{ urunId: k.kofte, miktar: 600 }, { urunId: k.ekmek, miktar: 10 }, { urunId: k.kofte, miktar: 1, birimFiyat: 30 }] })).json();
    expect(s.satirlar.map((x: { birimFiyat: number; iskontoOrani: number }) => [x.birimFiyat, x.iskontoOrani])).toEqual([[23, 0], [8.4, 2.5], [30, 0]]);
    const yok = await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId: k.kdk, depoId: k.depo,
      satirlar: [{ urunId: (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-003'`)[0].id, miktar: 1 }] });
    expect(yok.statusCode).toBe(400);
  });

  it('carilere toplu uygulama: tür denetimi, ekleme ve çıkarma', async () => {
    const yol = f(`/fiyat-gruplari/${k.bayi}/cariler`);
    expect((await o.istek(merkez, 'PUT', yol, { cariIdler: [k.tedarikci] })).statusCode).toBe(400);
    const yeni = (await o.istek(merkez, 'POST', f('/cariler'), { kod: 'F-009', tur: 'musteri', unvan: 'Yeni Bayi Ltd.' })).json();
    expect((await o.istek(merkez, 'PUT', yol, { cariIdler: [yeni.id] })).json()).toEqual({ eklenen: 1, cikarilan: 1, toplam: 1 });
    const c = (await o.istek(merkez, 'GET', f(`/cariler/${yeni.id}`))).json();
    expect(c).toMatchObject({ satisFiyatGrubuId: k.bayi, satisFiyatGrubu: 'Franchise bayi' });
    expect((await o.istek(merkez, 'GET', f(`/cariler/${k.kdk}`))).json().satisFiyatGrubuId).toBeNull();
    // Tek cari için atama; müşteriye alış grubu verilemez
    const alis = (await o.istek(merkez, 'GET', f('/fiyat-gruplari'))).json().find((g: { tur: string }) => g.tur === 'alis');
    expect((await o.istek(merkez, 'PUT', f(`/cariler/${k.kdk}/fiyat-gruplari`), { alisFiyatGrubuId: alis.id })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f(`/cariler/${k.kdk}/fiyat-gruplari`), { satisFiyatGrubuId: k.bayi })).statusCode).toBe(200);
  });

  it('stok kartı: grup fiyatı, varsayılan fiyatlar, maliyet; çakışan ve yanlış türdeki grup reddedilir', async () => {
    const kart = (await o.istek(merkez, 'GET', f(`/urunler/${k.kofte}`))).json();
    expect(kart.fiyatAyar).toMatchObject({ satisFiyati: 27, alisFiyati: 18.5, hedefKarlilik: 30 });
    expect(kart.maliyet).toMatchObject({ sonAlis: 18.5, ortalama: 18.5 });
    expect(kart.fiyatlar.find((x: { fiyatGrubuId: string; minMiktar: number }) => x.fiyatGrubuId === k.bayi && x.minMiktar === 500)).toMatchObject({ liste: 'Franchise bayi', fiyat: 23 });

    const ekle = (fiyatlar: object[], fiyatAyar: object = kart.fiyatAyar) => o.istek(merkez, 'PUT', f(`/urunler/${k.kofte}`), { ...kart, fiyatlar, fiyatAyar, guncelleme: undefined });
    const temel = { tur: 'satis', birim: 'ADET', fiyat: 22, paraBirimi: 'TRY', kdvDahil: false, fiyatGrubuId: k.bayi, minMiktar: 1 };
    expect((await ekle([temel, { ...temel, fiyat: 21 }])).statusCode).toBe(400);
    const alis = (await o.istek(merkez, 'GET', f('/fiyat-gruplari'))).json().find((g: { tur: string }) => g.tur === 'alis');
    expect((await ekle([{ ...temel, fiyatGrubuId: alis.id }])).statusCode).toBe(400);
    const r = await ekle([temel, { ...temel, fiyat: 19, baslangic: '2027-01-01' }], { ...kart.fiyatAyar, satisFiyati: 28, satisKdvDahil: true });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().fiyatAyar).toMatchObject({ satisFiyati: 28, satisKdvDahil: true });
    expect((await o.istek(merkez, 'GET', f(`/fiyat?urunId=${k.kofte}&cariId=${k.kdk}&tarih=2027-02-01`))).json().birimFiyat).toBe(19);
  });
});

describe('grup fiyat listesi', () => {
  it('grubun tüm stok fiyatlarını listeler, toplu yazar ve siler; cariye yansır; kademe korunur', async () => {
    let l = (await o.istek(merkez, 'GET', f(`/fiyat-gruplari/${k.bayi}/fiyatlar`))).json();
    expect(l.grup.ad).toBe('Franchise bayi');
    const kofte = l.satirlar.find((s: { urunId: string }) => s.urunId === k.kofte);
    expect(kofte.grupFiyati).toBeGreaterThan(0);
    expect(kofte.digerSatir).toBe(1);
    expect(l.satirlar.find((s: { urunId: string }) => s.urunId === k.ekmek).grupFiyati).toBeNull();
    const p = await o.istek(merkez, 'PUT', f(`/fiyat-gruplari/${k.bayi}/fiyatlar`), { fiyatlar: [{ urunId: k.ekmek, fiyat: 7.75 }, { urunId: k.kofte, fiyat: 22.5 }] });
    expect(p.json()).toEqual({ yazilan: 2, silinen: 0 });
    const sor = async (q: string) => (await o.istek(merkez, 'GET', f(`/fiyat?${q}`))).json();
    expect(await sor(`urunId=${k.ekmek}&cariId=${k.kdk}`)).toMatchObject({ birimFiyat: 7.75, kaynak: 'grup' });
    expect(await sor(`urunId=${k.kofte}&cariId=${k.kdk}`)).toMatchObject({ birimFiyat: 22.5 });
    // Kademeli / farklı birimli grup satırı korunur
    const sonra = (await o.istek(merkez, 'GET', f(`/fiyat-gruplari/${k.bayi}/fiyatlar`))).json();
    expect(sonra.satirlar.find((s: { urunId: string }) => s.urunId === k.kofte)).toMatchObject({ grupFiyati: 22.5, digerSatir: 1 });
    await o.istek(merkez, 'PUT', f(`/fiyat-gruplari/${k.bayi}/fiyatlar`), { fiyatlar: [{ urunId: k.ekmek, fiyat: null }] });
    l = (await o.istek(merkez, 'GET', f(`/fiyat-gruplari/${k.bayi}/fiyatlar`))).json();
    expect(l.satirlar.find((s: { urunId: string }) => s.urunId === k.ekmek).grupFiyati).toBeNull();
    expect((await o.istek(kadikoy, 'GET', f(`/fiyat-gruplari/${k.bayi}/fiyatlar`))).statusCode).toBe(404);
  });
});
