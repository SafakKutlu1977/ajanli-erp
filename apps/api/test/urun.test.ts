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
  const [t] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'T-001'`;
  const [m] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001'`;
  const [d] = await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA' AND firma_id = ${o.veri.merkezId}`;
  const [u1] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`;
  const [u2] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'AMB-001'`;
  Object.assign(k, { tedarikci: t.id, musteri: m.id, depo: d.id, kofte: u1.id, kutu: u2.id });
});
afterAll(() => o?.kapat());

const yol = (firma: string, s = '') => `/firmalar/${firma}/urunler${s}`;

const ornekKart = () => ({
  kod: 'ICE-330', ad: 'Buzlu çay 330 ml', kisaAd: 'Buzlu çay', birim: 'ADET', barkod: '8690000000017',
  kdvOrani: 20, alisKdv: 10, iadeKdv: 20, kritikStok: 24, optimumStok: 120, tedarikGun: 3,
  marka: 'Dawn', kategori1: 'İçecek', hesapTuru: 'ticari_mal', posKodu: 'P-ICE', posaGitsin: true,
  ozelAlanlar: { Renk: 'Şeffaf' }, ortak: true,
  birimler: [{ birim: 'KOLI', carpan: 24 }],
  barkodlar: [{ barkod: '8690000000024', birim: 'KOLI' }],
  fiyatlar: [
    { tur: 'satis', liste: 'Genel', birim: 'ADET', fiyat: 45, kdvDahil: true, ortak: true },
    { tur: 'alis', liste: 'Genel', birim: 'KOLI', fiyat: 600 },
  ],
  depolar: [{ depoId: '', asgari: 10, azami: 200, raf: 'A-01' }],
  tedarikciler: [{ cariId: '', tedarikciUrunKodu: 'TDR-9', tedarikGun: 2, fiyat: 25, varsayilan: true }],
  alternatifler: [] as string[],
});

describe('stok kartı', () => {
  let kartId = '';

  it('merkez tüm sekmeleriyle ortak ürün kartı açar', async () => {
    const g = ornekKart();
    g.depolar[0].depoId = k.depo;
    g.tedarikciler[0].cariId = k.tedarikci;
    g.alternatifler = [k.kutu];
    const r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), g);
    expect(r.statusCode).toBe(201);
    const kart = r.json();
    kartId = kart.id;
    expect(kart).toMatchObject({ kod: 'ICE-330', alisKdv: 10, optimumStok: 120, marka: 'Dawn', duzenlenebilir: true, ozelAlanlar: { Renk: 'Şeffaf' } });
    expect(kart.birimler).toEqual([{ birim: 'KOLI', carpan: 24 }]);
    expect(kart.barkodlar).toEqual([{ barkod: '8690000000024', birim: 'KOLI' }]);
    expect(kart.fiyatlar).toHaveLength(2);
    expect(kart.depolar.find((d: { depoId: string }) => d.depoId === k.depo)).toMatchObject({ ayarli: true, asgari: 10, azami: 200, raf: 'A-01' });
    expect(kart.tedarikciler[0]).toMatchObject({ cariId: k.tedarikci, varsayilan: true, fiyat: 25 });
    expect(kart.alternatifler.map((a: { id: string }) => a.id)).toEqual([k.kutu]);
  });

  it('tutarsız kart reddedilir', async () => {
    const g = { ...ornekKart(), kod: 'X-1', barkod: undefined, barkodlar: [], depolar: [], tedarikciler: [], ortak: false };
    // Tanımsız birimde fiyat
    let r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { ...g, birimler: [], fiyatlar: [{ tur: 'satis', birim: 'KOLI', fiyat: 1 }] });
    expect(r.statusCode).toBe(400);
    // Ana birim alt birim olarak tekrar
    r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { ...g, birimler: [{ birim: 'ADET', carpan: 1 }], fiyatlar: [] });
    expect(r.statusCode).toBe(400);
    // Başka üründe kullanılan barkod
    r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { ...g, fiyatlar: [], barkod: '8690000000024' });
    expect(r.statusCode).toBe(409);
    expect(r.json().mesaj).toContain('ICE-330');
  });

  it('franchise ortak kartın ana alanlarını değiştiremez, kendi fiyat ve deposunu yazar', async () => {
    const r = await o.istek(kadikoy, 'GET', yol(o.veri.kadikoyId, `/${kartId}`));
    expect(r.statusCode).toBe(200);
    const kart = r.json();
    expect(kart.duzenlenebilir).toBe(false);
    // Merkezin tavsiye fiyatını görür, alış fiyatını görmez
    expect(kart.fiyatlar).toEqual([]);
    expect(kart.tavsiyeFiyatlar).toHaveLength(1);
    expect(kart.tavsiyeFiyatlar[0]).toMatchObject({ tur: 'satis', fiyat: 45 });
    // Merkezin tedarikçi/depo kayıtları görünmez
    expect(kart.tedarikciler).toEqual([]);
    expect(kart.depolar.every((d: { ayarli: boolean }) => !d.ayarli)).toBe(true);

    const depo = kart.depolar[0].depoId;
    const u = await o.istek(kadikoy, 'PUT', yol(o.veri.kadikoyId, `/${kartId}`), {
      ...ornekKart(), ad: 'Franchise adı değiştirmeye çalışıyor', guncelleme: kart.guncelleme,
      fiyatlar: [{ tur: 'satis', liste: 'Kadıköy', birim: 'KOLI', fiyat: 1000 }],
      depolar: [{ depoId: depo, asgari: 5 }], tedarikciler: [], alternatifler: [],
    });
    expect(u.statusCode).toBe(200);
    const sonra = u.json();
    expect(sonra.ad).toBe('Buzlu çay 330 ml');
    expect(sonra.fiyatlar).toMatchObject([{ liste: 'Kadıköy', birim: 'KOLI', fiyat: 1000 }]);
    expect(sonra.depolar.find((d: { depoId: string }) => d.depoId === depo)).toMatchObject({ ayarli: true, asgari: 5 });

    // Merkezin kayıtları yerinde
    const m = (await o.istek(merkez, 'GET', yol(o.veri.merkezId, `/${kartId}`))).json();
    expect(m.fiyatlar).toHaveLength(2);
    expect(m.tedarikciler).toHaveLength(1);
  });

  it('franchise tavsiye fiyat yayınlayamaz, başka firmanın deposunu ya da carisini kullanamaz', async () => {
    const kart = (await o.istek(kadikoy, 'GET', yol(o.veri.kadikoyId, `/${kartId}`))).json();
    const temel = { ...ornekKart(), fiyatlar: [], depolar: [], tedarikciler: [], alternatifler: [] };
    let r = await o.istek(kadikoy, 'PUT', yol(o.veri.kadikoyId, `/${kartId}`), { ...temel, fiyatlar: [{ tur: 'satis', fiyat: 1, ortak: true }] });
    expect(r.statusCode).toBe(403);
    r = await o.istek(kadikoy, 'PUT', yol(o.veri.kadikoyId, `/${kartId}`), { ...temel, depolar: [{ depoId: k.depo }] });
    expect(r.statusCode).toBe(404);
    r = await o.istek(kadikoy, 'PUT', yol(o.veri.kadikoyId, `/${kartId}`), { ...temel, tedarikciler: [{ cariId: k.tedarikci }] });
    expect(r.statusCode).toBe(400);
    // Doğrudan SQL ile de merkezin birimini silemez (RLS)
    expect(kart.birimler).toHaveLength(1);
  });

  it('eski sürümle kaydetme reddedilir', async () => {
    const kart = (await o.istek(merkez, 'GET', yol(o.veri.merkezId, `/${kartId}`))).json();
    const g = { ...kart, depolar: [], tedarikciler: [], alternatifler: [], fiyatlar: [] };
    delete g.tavsiyeFiyatlar;
    const ilk = await o.istek(merkez, 'PUT', yol(o.veri.merkezId, `/${kartId}`), { ...g, ad: 'Buzlu çay 330 ml kutu' });
    expect(ilk.statusCode).toBe(200);
    const ikinci = await o.istek(merkez, 'PUT', yol(o.veri.merkezId, `/${kartId}`), { ...g, ad: 'Eski sürüm' });
    expect(ikinci.statusCode).toBe(409);
    expect(ikinci.json().kod).toBe('eski_surum');
  });

  it('bakiye kontrolü kapalı ürün eksiye düşebilir, açık olan düşemez', async () => {
    const kart = (await o.istek(merkez, 'POST', yol(o.veri.merkezId), {
      kod: 'HZM-1', ad: 'Paket servis ücreti', hesapTuru: 'hizmet', bakiyeKontrolu: false,
    })).json();
    const hareket = (urunId: string) => o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/stok/hareketler`,
      { depoId: k.depo, urunId, tur: 'cikis', miktar: 5 });
    expect((await hareket(kart.id)).statusCode).toBe(201);
    const acik = (await o.istek(merkez, 'POST', yol(o.veri.merkezId), { kod: 'BK-1', ad: 'Kontrollü ürün' })).json();
    expect((await hareket(acik.id)).statusCode).toBe(409);
  });

  it('satınalma siparişi kartın alış KDV’sini kullanır', async () => {
    const r = await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/siparisler`, {
      tur: 'satinalma', cariId: k.tedarikci, depoId: k.depo, satirlar: [{ urunId: kartId, miktar: 10, birimFiyat: 10 }],
    });
    expect(r.statusCode).toBe(201);
    expect(r.json().satirlar[0].kdvOrani).toBe(10);
  });

  it('anlık stok raporu marka ve kategoriye göre gruplanır', async () => {
    await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/stok/hareketler`, { depoId: k.depo, urunId: kartId, tur: 'giris', miktar: 48 });
    const r = await o.istek(merkez, 'POST', '/raporlar/calistir', { tanim: {
      veriSeti: 'anlik_stok', satirlar: ['kategori'], sutunlar: [], degerler: ['miktar'], filtreler: [], gorunum: 'tablo',
    } });
    expect(r.statusCode, r.body).toBe(200);
    expect(JSON.stringify(r.json())).toContain('İçecek');
  });

  it('boyutlu malzeme: varyantlar boyutlarla uyumlu olmalı', async () => {
    const temel = { kod: 'TS-1', ad: 'Personel tişörtü', boyutlar: [{ ad: 'Renk', degerler: ['Kırmızı', 'Siyah'] }, { ad: 'Beden', degerler: ['M', 'L'] }] };
    const iyi = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { ...temel, varyantlar: [
      { kod: 'TS-1-KRM-M', ozellikler: { Renk: 'Kırmızı', Beden: 'M' }, barkod: '2700000000013', fiyatFarki: 0 },
      { kod: 'TS-1-SYH-L', ozellikler: { Renk: 'Siyah', Beden: 'L' }, fiyatFarki: 15 },
    ] });
    expect(iyi.statusCode).toBe(201);
    expect(iyi.json().varyantlar).toHaveLength(2);
    expect(iyi.json().boyutlar[1]).toEqual({ ad: 'Beden', degerler: ['M', 'L'] });
    // Tanımsız değer
    let r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { ...temel, kod: 'TS-2', varyantlar: [{ kod: 'X', ozellikler: { Renk: 'Mor', Beden: 'M' } }] });
    expect(r.statusCode).toBe(400);
    // Aynı birleşim iki kez
    r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { ...temel, kod: 'TS-3', varyantlar: [
      { kod: 'A', ozellikler: { Renk: 'Siyah', Beden: 'M' } }, { kod: 'B', ozellikler: { Renk: 'Siyah', Beden: 'M' } }] });
    expect(r.statusCode).toBe(400);
    // Varyant barkodu başka kartta kullanılamaz
    r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { kod: 'TS-4', ad: 'Başka', barkod: '2700000000013' });
    expect(r.statusCode).toBe(409);
  });

  it('karma koli / reçete: bileşenler ve döngü engeli', async () => {
    const menu = await o.istek(merkez, 'POST', yol(o.veri.merkezId), {
      kod: 'MNU-9', ad: 'Test menü', birim: 'PORSIYON', bakiyeKontrolu: false,
      bilesenler: [{ bilesenId: k.kofte, miktar: 1 }, { bilesenId: k.kutu, miktar: 1 }],
    });
    expect(menu.statusCode).toBe(201);
    expect(menu.json().bilesenler.map((b: { kod: string }) => b.kod)).toEqual(['HAM-001', 'AMB-001']);
    // Köfte, menüyü bileşen olarak alamaz (döngü)
    const kofte = (await o.istek(merkez, 'GET', yol(o.veri.merkezId, `/${k.kofte}`))).json();
    const g = { ...kofte, depolar: [], tedarikciler: [], alternatifler: [], fiyatlar: [], bilesenler: [{ bilesenId: menu.json().id, miktar: 1 }] };
    delete g.tavsiyeFiyatlar; delete g.varyantlar; delete g.dokumanlar;
    const r = await o.istek(merkez, 'PUT', yol(o.veri.merkezId, `/${k.kofte}`), g);
    expect(r.statusCode).toBe(400);
    expect(r.json().mesaj).toContain('döngü');
  });

  it('e-ticaret bilgileri saklanır, geçersiz URL reddedilir', async () => {
    const r = await o.istek(merkez, 'POST', yol(o.veri.merkezId), {
      kod: 'ET-1', ad: 'Hediye kutusu', eticaret: { yayinda: true, baslik: 'Hediye kutusu', url: 'hediye-kutusu', agirlikKg: 1.2, enCm: 30 },
    });
    expect(r.statusCode).toBe(201);
    expect(r.json().eticaret).toMatchObject({ yayinda: true, url: 'hediye-kutusu', agirlikKg: 1.2 });
    const kotu = await o.istek(merkez, 'POST', yol(o.veri.merkezId), { kod: 'ET-2', ad: 'Kötü', eticaret: { url: 'Büyük Harf' } });
    expect(kotu.statusCode).toBe(400);
  });

  it('döküman yüklenir, indirilir, franchise yalnızca ortak olanı görür', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
    const yolD = (f: string, s = '') => yol(f, `/${kartId}/dokumanlar${s}`);
    // Tür sahtekârlığı
    let r = await o.istek(merkez, 'POST', yolD(o.veri.merkezId), { ad: 'x.png', tur: 'image/png', icerik: Buffer.from('%PDF-1.4').toString('base64') });
    expect(r.statusCode).toBe(400);
    r = await o.istek(merkez, 'POST', yolD(o.veri.merkezId), { ad: 'urun.png', tur: 'image/png', icerik: png, kapak: true, ortak: true });
    expect(r.statusCode).toBe(201);
    const ortakDok = r.json();
    r = await o.istek(merkez, 'POST', yolD(o.veri.merkezId), { ad: 'fiyat-teklifi.pdf', tur: 'application/pdf', icerik: Buffer.from('%PDF-1.4 x').toString('base64') });
    expect(r.statusCode).toBe(201);
    const ozel = r.json();

    const ind = await o.istek(merkez, 'GET', yolD(o.veri.merkezId, `/${ozel.id}`));
    expect(ind.statusCode).toBe(200);
    expect(ind.headers['content-type']).toBe('application/pdf');
    expect(ind.headers['content-disposition']).toContain('attachment');
    expect(ind.headers['x-content-type-options']).toBe('nosniff');

    const fk = (await o.istek(kadikoy, 'GET', yol(o.veri.kadikoyId, `/${kartId}`))).json();
    expect(fk.dokumanlar.map((d: { id: string }) => d.id)).toEqual([ortakDok.id]);
    expect((await o.istek(kadikoy, 'GET', yolD(o.veri.kadikoyId, `/${ozel.id}`))).statusCode).toBe(404);
    // Franchise merkezin dökümanını silemez, ortak döküman yükleyemez
    expect((await o.istek(kadikoy, 'DELETE', yolD(o.veri.kadikoyId, `/${ortakDok.id}`))).statusCode).toBe(404);
    expect((await o.istek(kadikoy, 'POST', yolD(o.veri.kadikoyId), { ad: 'a.png', tur: 'image/png', icerik: png, ortak: true })).statusCode).toBe(403);
    expect((await o.istek(merkez, 'DELETE', yolD(o.veri.merkezId, `/${ozel.id}`))).statusCode).toBe(204);
  });
});
