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

const kodlu = <T extends { kod: string }>(liste: T[], kod: string) => liste.find((x) => x.kod === kod)!;

describe('/ben', () => {
  it('firma unvanlarını ve izinleri döner', async () => {
    const r = await o.istek(kadikoy, 'GET', '/ben');
    expect(r.json().firmalar).toEqual([
      expect.objectContaining({ id: o.veri.kadikoyId, unvan: 'Kadıköy Burger Ltd. Şti.', tur: 'franchise' }),
    ]);
    expect(r.json().firmalar[0].izinler).toContain('stok.yaz');
  });
});

describe('cari', () => {
  it('cari açılır, hareket girilir, bakiye hesaplanır', async () => {
    const yol = `/firmalar/${o.veri.kadikoyId}/cariler`;
    const r = await o.istek(kadikoy, 'POST', yol, {
      kod: 'M-002', tur: 'musteri', unvan: 'Bahariye Catering', vergiNo: '', eposta: '',
    });
    expect(r.statusCode).toBe(201);
    const id = r.json().id;
    expect((await o.istek(kadikoy, 'POST', `${yol}/${id}/hareketler`, { belgeTuru: 'fatura', borc: 1500 })).statusCode).toBe(201);
    expect((await o.istek(kadikoy, 'POST', `${yol}/${id}/hareketler`, { belgeTuru: 'tahsilat', alacak: 400 })).statusCode).toBe(201);
    const d = (await o.istek(kadikoy, 'GET', `${yol}/${id}`)).json();
    expect(d.bakiye).toBe(1100);
    expect(d.hareketler).toHaveLength(2);
    expect(d.hareketler[0].bakiye).toBe(1100);
  });

  it('cari pasife alınır: bakiye sıfırsa; bakiye ya da açık sipariş varken engellenir', async () => {
    const yol = `/firmalar/${o.veri.kadikoyId}/cariler`;
    const id = (await o.istek(kadikoy, 'POST', yol, { kod: 'M-PAS', tur: 'musteri', unvan: 'Pasif deneme' })).json().id;
    await o.istek(kadikoy, 'POST', `${yol}/${id}/hareketler`, { belgeTuru: 'fatura', borc: 250 });
    const engel = await o.istek(kadikoy, 'POST', `${yol}/${id}/aktiflik`, { aktif: false });
    expect(engel.statusCode).toBe(409);
    expect(engel.json().kod).toBe('bakiye_var');
    await o.istek(kadikoy, 'POST', `${yol}/${id}/hareketler`, { belgeTuru: 'tahsilat', alacak: 250 });
    expect((await o.istek(kadikoy, 'POST', `${yol}/${id}/aktiflik`, { aktif: false })).json()).toEqual({ id, aktif: false });
    expect((await o.istek(kadikoy, 'GET', `${yol}/${id}`)).json().aktif).toBe(false);
    // Pasif cariye hareket girilmez; yeniden aktif edilebilir
    expect((await o.istek(kadikoy, 'POST', `${yol}/${id}/hareketler`, { belgeTuru: 'fatura', borc: 1 })).statusCode).toBe(409);
    expect((await o.istek(kadikoy, 'POST', `${yol}/${id}/aktiflik`, { aktif: true })).json().aktif).toBe(true);
    // Açık siparişi olan cari pasife alınamaz
    const [u] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`;
    const [dp] = await o.admin`SELECT id FROM erp.depo WHERE kod = 'KDK-MUTFAK'`;
    await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.kadikoyId}/siparisler`, { tur: 'satis', cariId: id, depoId: dp.id, satirlar: [{ urunId: u.id, miktar: 1, birimFiyat: 1 }] });
    expect((await o.istek(kadikoy, 'POST', `${yol}/${id}/aktiflik`, { aktif: false })).json().kod).toBe('acik_siparis');
    // Başka firmanın carisi
    expect((await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.merkezId}/cariler/${id}/aktiflik`, { aktif: false })).statusCode).toBe(404);
  });

  it('hem borç hem alacak girilemez', async () => {
    const liste = (await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/cariler`)).json();
    const r = await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.kadikoyId}/cariler/${liste[0].id}/hareketler`,
      { belgeTuru: 'fatura', borc: 10, alacak: 10 });
    expect(r.statusCode).toBe(400);
  });

  it('franchise, merkezin carilerini göremez', async () => {
    const r = await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.merkezId}/cariler`);
    expect(r.statusCode).toBe(404);
  });

  it('merkez kendi carilerinde arama yapar', async () => {
    const r = await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/cariler?ara=anadolu`);
    expect(r.json().map((c: { kod: string }) => c.kod)).toEqual(['T-001']);
    expect(r.json()[0].bakiye).toBe(-44400);
  });

  it('başka firmanın cari id’si ile hareket girilemez', async () => {
    const mc = (await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/cariler`)).json();
    const r = await o.istek(kadikoy, 'POST', `/firmalar/${o.veri.kadikoyId}/cariler/${mc[0].id}/hareketler`,
      { belgeTuru: 'fatura', borc: 1 });
    expect(r.statusCode).toBe(404);
  });
});

describe('ürün ve depo', () => {
  it('franchise merkezin ortak ürünlerini görür, kendi stok toplamıyla', async () => {
    const r = await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/urunler`);
    const kofte = kodlu(r.json(), 'HAM-001');
    expect(kofte.ortak).toBe(true);
    expect(kofte.toplamStok).toBe(240);
  });

  it('franchise ortak ürün tanımlayamaz ama kendi ürününü tanımlar', async () => {
    const yol = `/firmalar/${o.veri.kadikoyId}/urunler`;
    expect((await o.istek(kadikoy, 'POST', yol, { kod: 'X-1', ad: 'Deneme', ortak: true })).statusCode).toBe(403);
    const r = await o.istek(kadikoy, 'POST', yol, { kod: 'YRL-001', ad: 'Yerel limonata', birim: 'LT', kdvOrani: 10 });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ ortak: false, birim: 'LT', kdvOrani: 10 });
  });

  it('franchise başka franchise’ın yerel ürününü göremez', async () => {
    const r = await o.istek(merkez, 'GET', `/firmalar/${o.veri.cankayaId}/urunler`);
    expect(r.json().map((u: { kod: string }) => u.kod)).not.toContain('YRL-001');
  });

  it('depo açılır ve listelenir', async () => {
    const yol = `/firmalar/${o.veri.kadikoyId}/depolar`;
    const r = await o.istek(kadikoy, 'POST', yol, { kod: 'KDK-SOGUK', ad: 'Soğuk oda' });
    expect(r.statusCode).toBe(201);
    const liste = (await o.istek(kadikoy, 'GET', yol)).json();
    expect(liste.map((d: { kod: string }) => d.kod)).toEqual(['KDK-MUTFAK', 'KDK-SOGUK']);
  });
});

describe('stok hareketleri', () => {
  const firma = () => o.veri.kadikoyId;
  async function kimlikler() {
    const depolar = (await o.istek(kadikoy, 'GET', `/firmalar/${firma()}/depolar`)).json();
    const urunler = (await o.istek(kadikoy, 'GET', `/firmalar/${firma()}/urunler`)).json();
    return { mutfak: kodlu(depolar, 'KDK-MUTFAK').id, soguk: kodlu(depolar, 'KDK-SOGUK').id,
             kofte: kodlu(urunler, 'HAM-001').id, ekmek: kodlu(urunler, 'HAM-002').id };
  }

  it('giriş ve çıkış bakiyeyi günceller', async () => {
    const k = await kimlikler();
    const yol = `/firmalar/${firma()}/stok/hareketler`;
    let r = await o.istek(kadikoy, 'POST', yol, { depoId: k.mutfak, urunId: k.kofte, tur: 'giris', miktar: 60, birimMaliyet: 18.5 });
    expect(r.json().bakiye).toBe(300);
    r = await o.istek(kadikoy, 'POST', yol, { depoId: k.mutfak, urunId: k.kofte, tur: 'cikis', miktar: 50 });
    expect(r.json().bakiye).toBe(250);
  });

  it('stoktan fazla çıkış reddedilir', async () => {
    const k = await kimlikler();
    const r = await o.istek(kadikoy, 'POST', `/firmalar/${firma()}/stok/hareketler`,
      { depoId: k.mutfak, urunId: k.kofte, tur: 'cikis', miktar: 100000 });
    expect(r.statusCode).toBe(409);
    expect(r.json().kod).toBe('yetersiz_stok');
  });

  it('kritik seviyenin altına inince olay yazılır', async () => {
    const k = await kimlikler();
    // Ekmek: 120 adet, kritik 150 → zaten altında; önce yukarı çıkar, sonra in.
    const yol = `/firmalar/${firma()}/stok/hareketler`;
    await o.istek(kadikoy, 'POST', yol, { depoId: k.mutfak, urunId: k.ekmek, tur: 'giris', miktar: 100 });
    await o.istek(kadikoy, 'POST', yol, { depoId: k.mutfak, urunId: k.ekmek, tur: 'fire', miktar: 80 });
    const olaylar = await o.admin`SELECT veri FROM erp.outbox WHERE olay_turu = 'StokKritikSeviyede' AND kayit_id = ${k.ekmek}`;
    expect(olaylar).toHaveLength(1);
    expect(olaylar[0].veri).toMatchObject({ miktar: 140, kritikStok: 150 });
  });

  it('transfer iki depoyu birlikte günceller', async () => {
    const k = await kimlikler();
    const r = await o.istek(kadikoy, 'POST', `/firmalar/${firma()}/stok/transfer`,
      { kaynakDepoId: k.mutfak, hedefDepoId: k.soguk, urunId: k.kofte, miktar: 30 });
    expect(r.statusCode).toBe(201);
    expect(r.json().cikis.bakiye).toBe(220);
    expect(r.json().giris.bakiye).toBe(30);
    const stok = (await o.istek(kadikoy, 'GET', `/firmalar/${firma()}/stok?depoId=${k.soguk}`)).json();
    expect(stok).toEqual([expect.objectContaining({ urunKodu: 'HAM-001', miktar: 30 })]);
  });

  it('başka firmanın deposuna hareket girilemez', async () => {
    const k = await kimlikler();
    const md = (await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/depolar`)).json()[0].id;
    const r = await o.istek(kadikoy, 'POST', `/firmalar/${firma()}/stok/hareketler`,
      { depoId: md, urunId: k.kofte, tur: 'giris', miktar: 1 });
    expect(r.statusCode).toBe(404);
  });

  it('eşzamanlı çıkışlar stoğu eksiye düşüremez', async () => {
    const k = await kimlikler();
    const yol = `/firmalar/${firma()}/stok/hareketler`;
    const [{ miktar }] = (await o.istek(kadikoy, 'GET', `/firmalar/${firma()}/stok?depoId=${k.soguk}`)).json();
    const sonuclar = await Promise.all(Array.from({ length: 5 }, () =>
      o.istek(kadikoy, 'POST', yol, { depoId: k.soguk, urunId: k.kofte, tur: 'cikis', miktar: miktar / 2 })));
    expect(sonuclar.filter((r) => r.statusCode === 201)).toHaveLength(2);
    const [son] = (await o.istek(kadikoy, 'GET', `/firmalar/${firma()}/stok?depoId=${k.soguk}`)).json();
    expect(son.miktar).toBe(0);
  });

  it('hareket geçmişi listelenir', async () => {
    const k = await kimlikler();
    const r = await o.istek(kadikoy, 'GET', `/firmalar/${firma()}/stok/hareketler?urunId=${k.kofte}`);
    expect(r.json().length).toBeGreaterThanOrEqual(5);
  });
});
