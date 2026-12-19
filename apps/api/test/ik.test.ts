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

const f = (s: string) => `/firmalar/${o.veri.merkezId}/ik${s}`;
const personel = (ek: object = {}) => ({
  kod: '0001', ad: 'Ayşe', soyad: 'Yılmaz', tckn: '10000000146', iseGiris: '2020-03-01', ucretTipi: 'brut', ucret: 33030, sgkDurumu: 'normal', ...ek,
});

describe('insan kaynakları', () => {
  let ayse: string;
  let mehmet: string;
  let tanimlar: { id: string; tur: string; kod: string }[];
  const tanim = (tur: string, kod: string) => tanimlar.find((t) => t.tur === tur && t.kod === kod)!.id;

  it('varsayılan tanımları kurar; vardiya ve ödeme anahtarını doğrular', async () => {
    const r = await o.istek(merkez, 'GET', f('/tanimlar'));
    expect(r.statusCode).toBe(200);
    tanimlar = r.json();
    expect(tanimlar.some((t) => t.tur === 'izin_turu' && t.kod === 'UCZ')).toBe(true);
    expect((await o.istek(merkez, 'POST', f('/tanimlar'), { tur: 'vardiya', kod: 'X', ad: 'Hatalı', ek: { baslangic: '25:00', bitis: '08:00' } })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'POST', f('/tanimlar'), { tur: 'departman', kod: 'YON', ad: 'Tekrar' })).statusCode).toBe(409);
    const k = await o.istek(merkez, 'POST', f('/tanimlar'), { tur: 'odeme_anahtari', kod: 'KSN', ad: 'Kesinti', ek: { yon: 'kesinti', sgk: true } });
    expect(k.json().ek).toEqual({ yon: 'kesinti', sgk: false, gv: false, dv: false });
    expect((await o.istek(kadikoy, 'GET', f('/tanimlar'))).statusCode).toBe(404);
  });

  it('personel kartı: TCKN, IBAN, yönetici döngüsü ve tekil sicil', async () => {
    expect((await o.istek(merkez, 'POST', f('/personel'), personel({ tckn: '12345678901' }))).statusCode).toBe(400);
    expect((await o.istek(merkez, 'POST', f('/personel'), personel({ iban: 'TR000' }))).statusCode).toBe(400);
    const a = await o.istek(merkez, 'POST', f('/personel'), personel({ departmanId: tanim('departman', 'MUH'), vardiyaId: tanim('vardiya', 'OFS'),
      ekOdemeler: [{ anahtarId: tanim('odeme_anahtari', 'YMK'), tutar: 3000 }] }));
    expect(a.statusCode).toBe(201);
    ayse = a.json().id;
    expect(a.json()).toMatchObject({ adSoyad: 'Ayşe Yılmaz', departman: 'Muhasebe ve finans', aktif: true });
    expect((await o.istek(merkez, 'POST', f('/personel'), personel({ tckn: null }))).statusCode).toBe(409);
    const m = await o.istek(merkez, 'POST', f('/personel'), personel({ kod: '0002', ad: 'Mehmet', soyad: 'Kaya', tckn: null, ucretTipi: 'net', ucret: 40000,
      yoneticiId: ayse, iseGiris: '2026-11-16' }));
    expect(m.statusCode).toBe(201);
    mehmet = m.json().id;
    expect((await o.istek(merkez, 'PUT', f(`/personel/${ayse}`), personel({ yoneticiId: mehmet }))).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', f(`/personel/${ayse}`), personel({ cikisTarihi: '2026-12-31' }))).statusCode).toBe(400);
  });

  it('izin: tatil ve pazarlar sayılmaz, çakışma engellenir; izin durumu', async () => {
    const r = await o.istek(merkez, 'POST', f('/izinler'), { personelId: ayse, izinTuruId: tanim('izin_turu', 'YIL'), baslangic: '2026-05-18', bitis: '2026-05-24' });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ gun: 5, yillik: true });
    expect((await o.istek(merkez, 'POST', f('/izinler'), { personelId: ayse, izinTuruId: tanim('izin_turu', 'MAZ'), baslangic: '2026-05-20', bitis: '2026-05-20' })).statusCode).toBe(409);
    const u = await o.istek(merkez, 'POST', f('/izinler'), { personelId: ayse, izinTuruId: tanim('izin_turu', 'UCZ'), baslangic: '2026-11-09', bitis: '2026-11-11' });
    expect(u.statusCode).toBe(201);
    const d = (await o.istek(merkez, 'GET', f('/izin-durumlari?tarih=2026-12-01'))).json();
    expect(d.find((x: { personelId: string }) => x.personelId === ayse)).toMatchObject({ hakEdilen: 90, kullanilan: 5, kalan: 85, kidem: 6 });
  });

  it('PDKS fazla mesaiyi vardiyaya göre hesaplar', async () => {
    const r = await o.istek(merkez, 'POST', f('/pdks'), { personelId: ayse, tarih: '2026-11-12', giris: '09:10', cikis: '21:00' });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ gecKalma: 10, fazlaMesai: 170, vardiya: 'Ofis' });
    expect((await o.istek(merkez, 'POST', f('/pdks'), { personelId: ayse, tarih: '2026-11-12', giris: '09:00', cikis: '18:00' })).statusCode).toBe(409);
  });

  it('bordro: hesapla, elle düzelt, tahakkuk ve ödeme muhasebeye işlenir, geri alınır', async () => {
    const h = await o.istek(merkez, 'POST', f('/bordrolar/hesapla'), { donem: '2026-11' });
    expect(h.statusCode).toBe(200);
    const b = h.json();
    const a = b.satirlar.find((s: { personelId: string }) => s.personelId === ayse);
    // 3 gün ücretsiz izin, 2,5 saat fazla mesai, yemek kartı (istisna).
    expect(a.girdi).toMatchObject({ gun: 27, fazlaMesaiSaat: 2.5 });
    expect(a.sonuc.ekOdeme).toBe(3000);
    const m = b.satirlar.find((s: { personelId: string }) => s.personelId === mehmet);
    expect(m.girdi.gun).toBe(15);
    expect(b.toplam.kisi).toBe(2);
    const g = await o.istek(merkez, 'PUT', f(`/bordrolar/${b.id}/satirlar/${a.id}`), { ...a.girdi, kesintiler: [{ ad: 'Avans', tutar: 2000 }] });
    expect(g.statusCode).toBe(200);
    const a2 = g.json().satirlar.find((s: { id: string }) => s.id === a.id);
    expect(a2.elle).toBe(true);
    expect(a2.sonuc.odenecek).toBeCloseTo(a2.sonuc.net - 2000, 2);
    // Yeniden hesapta elle düzeltilen satır korunur.
    const h2 = (await o.istek(merkez, 'POST', f('/bordrolar/hesapla'), { donem: '2026-11' })).json();
    expect(h2.satirlar.find((s: { id: string; personelId: string }) => s.personelId === ayse).sonuc.kesinti).toBe(2000);

    await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/muhasebe/hesaplar/standart`, {});
    const t = await o.istek(merkez, 'POST', f(`/bordrolar/${b.id}/tahakkuk`), {});
    expect(t.statusCode).toBe(200);
    expect(t.json()).toMatchObject({ durum: 'tahakkuk' });
    expect(t.json().tahakkukFisi.no).toMatch(/^IKT-2026-\d{5}$/);
    expect(t.json().tahakkukFisi.muhasebeFisNo).toBeTruthy();
    const [mf] = await o.admin`SELECT borc::float8 FROM erp.muhasebe_fis WHERE kaynak_tur = 'ik' AND kaynak_id = ${t.json().tahakkukFisi.id}`;
    expect(mf.borc).toBeGreaterThan(0);
    expect((await o.istek(merkez, 'POST', f('/bordrolar/hesapla'), { donem: '2026-11' })).statusCode).toBe(409);
    const od = await o.istek(merkez, 'POST', f(`/bordrolar/${b.id}/odeme`), { tarih: '2026-12-05', hesap: 'banka' });
    expect(od.json()).toMatchObject({ durum: 'odendi' });
    expect(od.json().odemeFisi.tutar).toBeCloseTo(od.json().toplam.odenecek, 2);
    expect((await o.istek(merkez, 'GET', f('/fisler'))).json()).toHaveLength(2);
    const ga = await o.istek(merkez, 'POST', f(`/bordrolar/${b.id}/geri-al`), {});
    expect(ga.json()).toMatchObject({ durum: 'tahakkuk', odemeFisi: null });
    const [yok] = await o.admin`SELECT 1 FROM erp.muhasebe_fis WHERE kaynak_tur = 'ik' AND kaynak_id = ${od.json().odemeFisi.id}`;
    expect(yok).toBeUndefined();
    expect((await o.istek(merkez, 'DELETE', f(`/bordrolar/${b.id}`))).statusCode).toBe(409);
    expect((await o.istek(merkez, 'DELETE', f(`/personel/${ayse}`))).statusCode).toBe(409);
    const rp = (await o.istek(merkez, 'GET', f('/bordro-raporu?yil=2026'))).json();
    expect(rp).toHaveLength(2);
  });

  it('başka programdan bordro aktarımı: eşleştirir, personel açar, hatalı satırı atlar', async () => {
    const satirlar = [
      { tckn: '10000000146', adSoyad: 'Ayşe Yılmaz', gun: '30', brut: '40.000,00', sgkIsci: '5.600,00', issizlikIsci: '400,00', gelirVergisi: '889,67', damgaVergisi: '52,90', net: '33.057,43' },
      { sicil: 'D-77', adSoyad: 'Deniz Ak', brut: '35000', net: '29000' },
      { tckn: '12345678901', adSoyad: 'Hatalı Kişi', brut: '1000' },
    ];
    const on = (await o.istek(merkez, 'POST', f('/bordrolar/aktar'), { donem: '2026-10', kaynakProgram: 'Logo Bordro Plus', satirlar, personelAc: true, kaydet: false })).json();
    expect(on).toMatchObject({ gecerli: 2, eslesen: 1, yeniPersonel: 1 });
    expect(on.bordroId).toBeUndefined();
    expect(on.satirlar[2].hatalar.length).toBeGreaterThan(0);
    const k = (await o.istek(merkez, 'POST', f('/bordrolar/aktar'), { donem: '2026-10', kaynakProgram: 'Logo Bordro Plus', satirlar, personelAc: true, kaydet: true })).json();
    const b = (await o.istek(merkez, 'GET', f(`/bordrolar/${k.bordroId}`))).json();
    expect(b).toMatchObject({ kaynak: 'aktarim', kaynakProgram: 'Logo Bordro Plus', kisi: 2 });
    expect(b.toplam.brut).toBe(75000);
    expect((await o.istek(merkez, 'POST', f('/bordrolar/hesapla'), { donem: '2026-10' })).statusCode).toBe(409);
    const p = (await o.istek(merkez, 'GET', f('/personel'))).json();
    expect(p.some((x: { kod: string; adSoyad: string }) => x.kod === 'D-77' && x.adSoyad === 'Deniz Ak')).toBe(true);
  });

  it('eğitim ve sınav katılımcıları', async () => {
    const r = await o.istek(merkez, 'POST', f('/egitimler'), { ad: 'Hijyen eğitimi', kategoriId: tanim('egitim_kategori', 'HIJ'), baslangic: '2026-12-01', bitis: '2026-12-01',
      sureSaat: 4, sinavTarihi: '2026-12-01', gecmeNotu: 70, katilimcilar: [{ personelId: ayse, durum: 'katildi', puan: 85 }, { personelId: mehmet, durum: 'kayitli' }] });
    expect(r.statusCode).toBe(201);
    expect(r.json().katilimcilar).toHaveLength(2);
    expect(r.json().kategori).toBe('Gıda hijyeni');
    expect((await o.istek(merkez, 'POST', f('/egitimler'), { ad: 'X eğitimi', baslangic: '2026-12-02', bitis: '2026-12-01' })).statusCode).toBe(400);
  });

  it('franchise sahibi kendi firmasında İK kullanabilir', async () => {
    const r = await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/ik/personel`);
    expect(r.statusCode).toBe(200);
  });
});
