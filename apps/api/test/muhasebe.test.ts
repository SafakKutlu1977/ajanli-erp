import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

process.env.ENTEGRATOR_ANAHTAR = Buffer.alloc(32, 7).toString('base64');

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
const k: Record<string, string> = {};

beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
  for (const [ad, kod] of [['tedarikci', 'T-001'], ['musteri', 'F-001']]) k[ad] = (await o.admin`SELECT id FROM erp.cari WHERE kod = ${kod} AND firma_id = ${o.veri.merkezId}`)[0].id;
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.kofte = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
  k.kutu = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'AMB-001'`)[0].id;
  k.kasa = (await o.admin`SELECT id FROM erp.finans_hesap WHERE firma_id = ${o.veri.merkezId} AND kod = 'KASA-01'`)[0].id;
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const fisler = async () => (await o.istek(merkez, 'GET', f('/muhasebe/fisler'))).json();
const fisDetay = async (id: string) => (await o.istek(merkez, 'GET', f(`/muhasebe/fisler/${id}`))).json();
const ozet = (d: { satirlar: { hesapKodu: string; borc: number; alacak: number }[] }) =>
  Object.fromEntries(d.satirlar.map((s) => [s.hesapKodu, s.borc || -s.alacak]));

describe('muhasebe', () => {
  it('hesap planı listelenir; ana hesaba alt hesap açılır, hatalı kod reddedilir', async () => {
    const l = (await o.istek(merkez, 'GET', f('/muhasebe/hesaplar'))).json();
    expect(l.find((h: { kod: string }) => h.kod === '120')).toMatchObject({ ad: 'ALICILAR', altVar: true, bakiyeTuru: 'borclu' });
    expect((await o.istek(merkez, 'POST', f('/muhasebe/hesaplar'), { kod: '12A', ad: 'Hatalı' })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'POST', f('/muhasebe/hesaplar'), { kod: '999.01', ad: 'Üstü yok' })).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', f('/muhasebe/hesaplar'), { kod: '102.01.001', ad: 'ZİRAAT ATAŞEHİR', bakiyeTuru: 'borclu' });
    expect(r.statusCode).toBe(201);
    // Kadıköy merkezin planını göremez
    expect((await o.istek(kadikoy, 'GET', f('/muhasebe/hesaplar'))).statusCode).toBe(404);
  });

  it('kasa tahsilatı otomatik tahsil fişi olur; cariye özel hesap açılır ve kartına yazılır', async () => {
    const r = await o.istek(merkez, 'POST', f('/finans/evraklar'), { tur: 'kasa_tahsilat', tarih: '2026-12-10',
      satirlar: [{ hesapId: k.kasa, borc: 1000 }, { cariId: k.musteri, alacak: 1000 }] });
    expect(r.statusCode).toBe(201);
    const l = await fisler();
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ tur: 'tahsil', no: 'TF-2026-00001', kaynakTur: 'finans', kaynakNo: r.json().no, tutar: 1000 });
    expect(ozet(await fisDetay(l[0].id))).toEqual({ '100.01': 1000, '120.01.001': -1000 });
    const c = (await o.istek(merkez, 'GET', f(`/cariler/${k.musteri}`))).json();
    expect(c).toMatchObject({ muhasebeKodu: '120.01.001' });
  });

  it('satış faturası 120 / 600 / 391 olarak muhasebeleşir', async () => {
    await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), { vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB',
      entegrator: { saglayici: 'test', testOrtami: true, gondericiEtiket: 'urn:mail:defaultgb@ornekburger.example' } });
    const s = (await o.istek(merkez, 'POST', f('/siparisler'), { tur: 'satis', cariId: k.musteri, depoId: k.depo,
      satirlar: [{ urunId: k.kofte, miktar: 10, birimFiyat: 24 }, { urunId: k.kutu, miktar: 100, birimFiyat: 2 }] })).json();
    await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/onayla`));
    await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/teslim`), { satirlar: s.satirlar.map((x: { id: string; miktar: number }) => ({ satirId: x.id, miktar: x.miktar })) });
    const fa = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), {})).json();
    const kaynak = (await o.istek(merkez, 'GET', f(`/muhasebe/kaynak/fatura/${fa.id}`))).json();
    expect(kaynak.fisNo).toBe('MF-2026-00001');
    // 240 (%1 → 2,40) + 200 (%20 → 40)
    expect(ozet(await fisDetay(kaynak.fisId))).toEqual({ '120.01.001': 482.4, '600.01': -240, '391.01': -2.4, '600.20': -200, '391.20': -40 });
  });

  it('hesabı eksik evrak bekler; bağlantı tanımlanınca toplu muhasebeleştirilir', async () => {
    // Fire hesabını plandan kaldırmak yerine ayarda geçersiz bir muavin kullanmayalım: fire hesabı ana hesap olsun
    const a = (await o.istek(merkez, 'GET', f('/muhasebe/ayar'))).json();
    expect((await o.istek(merkez, 'PUT', f('/muhasebe/ayar'), { ...a, hesaplar: { ...a.hesaplar, fire: '999.99' } })).statusCode).toBe(400);
    await o.istek(merkez, 'PUT', f('/muhasebe/ayar'), { ...a, hesaplar: { ...a.hesaplar, fire: '689' } });
    await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'giris', depoId: k.depo, tarih: '2026-12-10', satirlar: [{ urunId: k.kofte, miktar: 20, birimMaliyet: 15 }] });
    const ev = await o.istek(merkez, 'POST', f('/stok/evraklar'), { tur: 'fire', depoId: k.depo, tarih: '2026-12-11', satirlar: [{ urunId: k.kofte, miktar: 2, birimMaliyet: 15 }] });
    expect(ev.statusCode).toBe(201);
    const b = (await o.istek(merkez, 'GET', f('/muhasebe/bekleyenler'))).json();
    const fire = b.find((x: { kaynakId: string }) => x.kaynakId === ev.json().id);
    expect(fire.hatalar[0]).toMatch(/689 .* ana hesap/);
    // Ürün için stok bağlantı kodu: fire 689.01
    const bag = (await o.istek(merkez, 'POST', f('/muhasebe/baglantilar'), { tur: 'stok', kod: 'HAM', ad: 'Hammaddeler', hesaplar: { stok: '150.01', fire: '689.01' } })).json();
    const kart = (await o.istek(merkez, 'GET', f(`/urunler/${k.kofte}`))).json();
    const p = await o.istek(merkez, 'PUT', f(`/urunler/${k.kofte}`), { ...kart, muhBaglantiId: bag.id });
    expect(p.statusCode).toBe(200);
    const m = (await o.istek(merkez, 'POST', f('/muhasebe/muhasebelestir'), {})).json();
    expect(m.hatali).toEqual([]);
    const fis = (await o.istek(merkez, 'GET', f(`/muhasebe/kaynak/stok/${ev.json().id}`))).json();
    expect(ozet(await fisDetay(fis.fisId))).toEqual({ '689.01': 30, '150.01': -30 });
    // Muhasebeleştirmeyi geri al: fiş silinir, evrak yeniden bekler
    expect((await o.istek(merkez, 'DELETE', f(`/muhasebe/fisler/${fis.fisId}`))).statusCode).toBe(204);
    expect((await o.istek(merkez, 'GET', f('/muhasebe/bekleyenler'))).json().some((x: { kaynakId: string }) => x.kaynakId === ev.json().id)).toBe(true);
  });

  it('elle fiş denk olmalı; mizan ve muavin üst hesaplara toplar', async () => {
    const yanlis = await o.istek(merkez, 'POST', f('/muhasebe/fisler'), { tur: 'mahsup', tarih: '2026-12-12', satirlar: [
      { hesapKodu: '770.02', borc: 100 }, { hesapKodu: '100.01', alacak: 90 }] });
    expect(yanlis.statusCode).toBe(400);
    expect(yanlis.json().mesaj).toMatch(/denk değil/);
    expect((await o.istek(merkez, 'POST', f('/muhasebe/fisler'), { tur: 'mahsup', satirlar: [{ hesapKodu: '770', borc: 1 }, { hesapKodu: '100.01', alacak: 1 }] })).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', f('/muhasebe/fisler'), { tur: 'tediye', tarih: '2026-12-12', aciklama: 'Aralık kirası', satirlar: [
      { hesapKodu: '770.02', borc: 100 }, { hesapKodu: '100.01', alacak: 100 }] });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ no: 'TD-2026-00001', tutar: 100 });
    const mizan = (await o.istek(merkez, 'GET', f('/muhasebe/mizan?seviye=1'))).json();
    const kasa = mizan.find((x: { kod: string }) => x.kod === '100');
    expect(kasa).toMatchObject({ borc: 1000, alacak: 100, borcBakiye: 900 });
    const toplamB = mizan.reduce((t: number, x: { borc: number }) => t + x.borc, 0), toplamA = mizan.reduce((t: number, x: { alacak: number }) => t + x.alacak, 0);
    expect(Math.round(toplamB * 100)).toBe(Math.round(toplamA * 100));
    const ek = (await o.istek(merkez, 'GET', f('/muhasebe/hareketler?kod=100'))).json();
    expect(ek.satirlar.map((s: { bakiye: number }) => s.bakiye)).toEqual([1000, 900]);
  });

  it('hesap planı Excel aktarımı: eksik üst hesap hatalı, mevcut kodlar atlanır', async () => {
    const satirlar = [
      { kod: '100', ad: 'KASA HESABI', bakiyeTuru: 'Borclu' },
      { kod: '120.01.0001', ad: 'A. SAN. TİCARET LTD. ŞTİ.', bakiyeTuru: 'Borclu' },
      { kod: '199', ad: 'DİĞER DÖNEN VARLIKLAR KARŞILIĞI (-)', bakiyeTuru: 'Alacakli' },
      { kod: '199.01', ad: 'KARŞILIKLAR', bakiyeTuru: 'Alacakli', aktif: 'Seçili' },
      { kod: '777.01.001', ad: 'ÜST HESAP YOK', bakiyeTuru: 'Borclu' },
      { kod: '', ad: 'MERCAN GIDA AŞ', bakiyeTuru: 'Serbest' },
    ];
    const on = (await o.istek(merkez, 'POST', f('/aktarim/hesap'), { satirlar })).json();
    expect(on).toMatchObject({ toplam: 6, eklenecek: 3, atlanacak: 1, hatali: 2, kaydedildi: false });
    const k2 = (await o.istek(merkez, 'POST', f('/aktarim/hesap'), { satirlar, kaydet: true })).json();
    expect(k2.kaydedildi).toBe(true);
    const l = (await o.istek(merkez, 'GET', f('/muhasebe/hesaplar'))).json();
    expect(l.find((h: { kod: string }) => h.kod === '199.01')).toMatchObject({ bakiyeTuru: 'alacakli' });
  });

  it('hareketli hesap silinemez; cariye bağlantı kodu ve hesap atanır', async () => {
    const l = (await o.istek(merkez, 'GET', f('/muhasebe/hesaplar'))).json();
    const kasa = l.find((h: { kod: string }) => h.kod === '100.01');
    expect((await o.istek(merkez, 'DELETE', f(`/muhasebe/hesaplar/${kasa.id}`))).statusCode).toBe(409);
    expect((await o.istek(merkez, 'PUT', f(`/cariler/${k.tedarikci}/muhasebe`), { muhasebeKodu: '320' })).statusCode).toBe(400);
    const r = await o.istek(merkez, 'PUT', f(`/cariler/${k.tedarikci}/muhasebe`), { muhasebeKodu: '320.02' });
    expect(r.json()).toMatchObject({ muhasebeKodu: '320.02', muhasebeHesapAdi: 'YURT DIŞI SATICILAR' });
  });
});
