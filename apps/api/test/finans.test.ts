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
  const [m] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001'`;
  const [t] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'T-001'`;
  const h = await o.admin`SELECT id, kod FROM erp.finans_hesap WHERE firma_id = ${o.veri.merkezId}`;
  const hk = Object.fromEntries(h.map((x) => [x.kod, x.id]));
  Object.assign(k, { musteri: m.id, tedarikci: t.id, kasa: hk['KASA-01'], banka: hk['BNK-01'], pos: hk['POS-01'] });
});
afterAll(() => o?.kapat());

const yol = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;
const evrak = (g: object) => o.istek(merkez, 'POST', yol('/finans/evraklar'), { tarih: '2026-12-10', ...g });
const bakiye = async (id: string) => (await o.istek(merkez, 'GET', yol('/finans/hesaplar'))).json().find((h: { id: string }) => h.id === id).bakiye;
const cariBakiye = async (id: string) => (await o.istek(merkez, 'GET', yol(`/cariler/${id}`))).json().bakiye;

describe('finans hesapları', () => {
  it('kasa, banka, POS hesaplarını listeler; yeni hesap açar, IBAN denetler', async () => {
    const l = (await o.istek(merkez, 'GET', yol('/finans/hesaplar'))).json();
    expect(l.map((h: { tur: string }) => h.tur).sort()).toEqual(['banka', 'kasa', 'pos']);
    expect(l.find((h: { tur: string }) => h.tur === 'pos')).toMatchObject({ bankaHesapAdi: 'Ziraat Bankası TL', komisyonOrani: 1.6 });
    expect((await o.istek(merkez, 'POST', yol('/finans/hesaplar'), { tur: 'banka', kod: 'BNK-02', ad: 'İş Bankası', iban: 'TR12' })).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', yol('/finans/hesaplar'), { tur: 'banka', kod: 'BNK-02', ad: 'İş Bankası', iban: 'TR64 0006 4000 0011 2345 6789 01' });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ iban: 'TR640006400000112345678901', bakiye: 0 });
    // Kadıköy merkez hesaplarını görmez.
    const kl = (await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/finans/hesaplar`)).json();
    expect(kl.map((h: { kod: string }) => h.kod)).toEqual(['KASA-01']);
    expect((await o.istek(kadikoy, 'GET', yol('/finans/hesaplar'))).statusCode).toBe(404);
  });
});

describe('finans evrakları', () => {
  it('kasa tahsilatı cariye alacak, kasaya giriş yazar; kasa eksiye düşmez', async () => {
    const once = await cariBakiye(k.musteri);
    const r = await evrak({ tur: 'kasa_tahsilat', aciklama: 'Nakit tahsilat',
      satirlar: [{ hesapId: k.kasa, borc: 5000 }, { cariId: k.musteri, alacak: 5000 }] });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ no: 'KT-2026-00001', tutar: 5000 });
    expect(await bakiye(k.kasa)).toBe(5000);
    expect(await cariBakiye(k.musteri)).toBe(once - 5000);

    const fazla = await evrak({ tur: 'kasa_odeme', satirlar: [{ cariId: k.tedarikci, borc: 7000 }, { hesapId: k.kasa, alacak: 7000 }] });
    expect(fazla.statusCode).toBe(409);
    expect(fazla.json().mesaj).toMatch(/Merkez kasa bakiyesi yetersiz/);
    expect(await bakiye(k.kasa)).toBe(5000);

    const yanlis = await evrak({ tur: 'banka_gelen', satirlar: [{ hesapId: k.kasa, borc: 10 }, { cariId: k.musteri, alacak: 10 }] });
    expect(yanlis.statusCode).toBe(400);
    expect(yanlis.json().mesaj).toMatch(/banka hesabı/);
  });

  it('virman ve POS tahsilatı; hesap ekstresi yürüyen bakiyeyle', async () => {
    expect((await evrak({ tur: 'virman', satirlar: [{ hesapId: k.banka, borc: 3000 }, { hesapId: k.kasa, alacak: 3000 }] })).statusCode).toBe(201);
    expect((await evrak({ tur: 'pos_tahsilat', satirlar: [{ hesapId: k.pos, borc: 1200 }, { cariId: k.musteri, alacak: 1200 }] })).statusCode).toBe(201);
    expect(await bakiye(k.kasa)).toBe(2000);
    const e = (await o.istek(merkez, 'GET', yol(`/finans/hesaplar/${k.kasa}/ekstre`))).json();
    expect(e.satirlar.map((s: { giris: number; cikis: number; bakiye: number }) => [s.giris, s.cikis, s.bakiye])).toEqual([[5000, 0, 5000], [0, 3000, 2000]]);
    expect(e.satirlar[1].karsi).toBe('Ziraat Bankası TL');
    const h = (await o.istek(merkez, 'GET', yol('/finans/hareketler?tur=banka'))).json();
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ evrakTuru: 'virman', giris: 3000, karsi: 'Merkez kasa' });
  });

  it('evrak iptali ters kayıt üretir, iki kez iptal edilemez', async () => {
    const r = (await evrak({ tur: 'banka_giden', satirlar: [{ cariId: k.tedarikci, borc: 1000 }, { hesapId: k.banka, alacak: 1000 }] })).json();
    const once = await cariBakiye(k.tedarikci);
    const i = await o.istek(merkez, 'POST', yol(`/finans/evraklar/${r.id}/iptal`));
    expect(i.statusCode).toBe(200);
    expect(i.json().iptalEdenNo).toBe('BC-2026-00002');
    expect(await cariBakiye(k.tedarikci)).toBe(once - 1000);
    expect(await bakiye(k.banka)).toBe(3000);
    expect((await o.istek(merkez, 'POST', yol(`/finans/evraklar/${r.id}/iptal`))).statusCode).toBe(409);
    const liste = (await o.istek(merkez, 'GET', yol('/finans/evraklar?grup=banka'))).json();
    expect(liste.find((x: { id: string }) => x.id === r.id)).toMatchObject({ iptal: true });
  });

  it('çek giriş, tahsil ve ödenmemiş çek listesi', async () => {
    const g = await evrak({ tur: 'cek_giris', satirlar: [
      { yeniCek: { tur: 'cek', no: 'A-100', banka: 'Garanti', vade: '2027-01-15', kesideci: 'Kadıköy Burger' }, borc: 4000 },
      { yeniCek: { tur: 'senet', no: 'S-1', vade: '2027-02-15' }, borc: 2500 },
      { cariId: k.musteri, alacak: 6500 }] });
    expect(g.statusCode).toBe(201);
    let cekler = (await o.istek(merkez, 'GET', yol('/finans/cekler?acik=1'))).json();
    expect(cekler.map((c: { no: string; durum: string }) => `${c.no}:${c.durum}`)).toEqual(['A-100:portfoy', 'S-1:portfoy']);
    const cek = cekler[0];
    expect(cek).toMatchObject({ cariUnvan: 'Kadıköy Burger Ltd. Şti.', girisEvrakNo: 'CG-2026-00001' });

    expect((await evrak({ tur: 'cek_tahsil', satirlar: [{ hesapId: k.banka, borc: 3999 }, { cekId: cek.id, alacak: 3999 }] })).statusCode).toBe(400);
    expect((await evrak({ tur: 'cek_tahsil', satirlar: [{ hesapId: k.banka, borc: 4000 }, { cekId: cek.id, alacak: 4000 }] })).statusCode).toBe(201);
    const tekrar = await evrak({ tur: 'cek_tahsil', satirlar: [{ hesapId: k.banka, borc: 4000 }, { cekId: cek.id, alacak: 4000 }] });
    expect(tekrar.json().mesaj).toMatch(/tahsil edildi/);
    cekler = (await o.istek(merkez, 'GET', yol('/finans/cekler?acik=1'))).json();
    expect(cekler.map((c: { no: string }) => c.no)).toEqual(['S-1']);

    // Senedi tedarikçiye ciro: çıkış bordrosu.
    const ciro = await evrak({ tur: 'cek_cikis', satirlar: [{ cariId: k.tedarikci, borc: 2500 }, { cekId: cekler[0].id, alacak: 2500 }] });
    expect(ciro.statusCode).toBe(201);
    const s = (await o.istek(merkez, 'GET', yol('/finans/cekler'))).json().find((c: { no: string }) => c.no === 'S-1');
    expect(s).toMatchObject({ durum: 'ciro', sonCariUnvan: 'Anadolu Et Ürünleri A.Ş.' });
    expect((await o.istek(merkez, 'POST', yol(`/finans/evraklar/${ciro.json().id}/iptal`))).statusCode).toBe(409);

    const cariEvrak = (await o.istek(merkez, 'GET', yol(`/finans/evraklar?grup=cari&cariId=${k.tedarikci}`))).json();
    expect(cariEvrak.map((x: { tur: string }) => x.tur)).toContain('cek_cikis');
  });

  it('toplu fiş (mahsup) dengede olmalı; vadeli hareketler açık kalemleri verir', async () => {
    expect((await evrak({ tur: 'mahsup', satirlar: [{ cariId: k.musteri, borc: 100 }, { cariId: k.tedarikci, alacak: 90 }] })).statusCode).toBe(400);
    const m = await evrak({ tur: 'mahsup', aciklama: 'Karşılıklı borç mahsubu',
      satirlar: [{ cariId: k.musteri, borc: 100, vade: '2026-11-01' }, { cariId: k.tedarikci, alacak: 100 }] });
    expect(m.statusCode).toBe(201);
    const v = (await o.istek(merkez, 'GET', yol(`/finans/vadeli?cariId=${k.musteri}`))).json();
    expect(v.length).toBeGreaterThan(0);
    expect(v[0]).toMatchObject({ cariUnvan: 'Kadıköy Burger Ltd. Şti.' });
    expect(v.every((x: { kalan: number }) => x.kalan > 0)).toBe(true);
  });

  it('cari adayına hareket girilmez; cariye dönüştürülür', async () => {
    const c = (await o.istek(merkez, 'POST', yol('/cariler'), { kod: 'ADAY-1', tur: 'musteri', unvan: 'Yeni Restoran', sinif: 'aday' })).json();
    expect(c.sinif).toBe('aday');
    const adaylar = (await o.istek(merkez, 'GET', yol('/cariler?sinif=aday'))).json();
    expect(adaylar.map((x: { kod: string }) => x.kod)).toEqual(['ADAY-1']);
    const r = await evrak({ tur: 'kasa_tahsilat', satirlar: [{ hesapId: k.kasa, borc: 10 }, { cariId: c.id, alacak: 10 }] });
    expect(r.json().mesaj).toMatch(/cari adayı/);
    expect((await o.istek(merkez, 'POST', yol(`/cariler/${c.id}/sinif`), { sinif: 'normal' })).json()).toEqual({ id: c.id, sinif: 'normal' });
    expect((await evrak({ tur: 'kasa_tahsilat', satirlar: [{ hesapId: k.kasa, borc: 10 }, { cariId: c.id, alacak: 10 }] })).statusCode).toBe(201);
    expect((await o.istek(merkez, 'POST', yol(`/cariler/${c.id}/sinif`), { sinif: 'aday' })).statusCode).toBe(409);
  });

  it('Ba-Bs mutabakat listesi faturalardan aylık toplar', async () => {
    const r = await o.istek(merkez, 'GET', yol('/finans/babs?ay=2026-12&esik=5000'));
    expect(r.statusCode).toBe(200);
    expect(Array.isArray(r.json())).toBe(true);
  });
});
