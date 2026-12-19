import { beforeEach, describe, expect, it } from 'vitest';
import { demoApi } from '../src/api/demo';
import { uyariVerisiTopla } from '../src/sayfalar/Uyarilar';
import { devreyeAlmaVerisi } from '../src/sayfalar/DevreyeAlma';

// Demo API, önizlemede sunucudaki kuralların aynısını uygulamalı.
describe('demo API', () => {
  let api: ReturnType<typeof demoApi>;
  beforeEach(() => { api = demoApi(); api.sifirla(); });

  it('ERP yalnızca merkezindir, franchise şubeleri cari kart olarak durur', async () => {
    await expect(api.giris('kadikoy@ornek.test', 'demo')).rejects.toMatchObject({ durum: 401 });
    await api.giris('merkez@ornek.test', 'demo');
    expect((await api.ben()).firmalar.map((f) => f.id)).toEqual(['f-merkez']);
    const kodlar = (await api.cariler('f-merkez')).map((c) => c.kod);
    expect(kodlar).toEqual(expect.arrayContaining(['F-001', 'F-002']));
    await expect(api.cariler('f-kadikoy')).rejects.toMatchObject({ durum: 404 });
  });

  it('yanlış parola reddedilir', async () => {
    await expect(api.giris('merkez@ornek.test', 'x')).rejects.toMatchObject({ durum: 401 });
  });

  it('eksi stoğa izin vermez, transfer iki depoyu günceller', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    await expect(api.stokHareketEkle('f-merkez', { depoId: 'd-ana', urunId: 'u1', tur: 'cikis', miktar: 99999 }))
      .rejects.toMatchObject({ kod: 'yetersiz_stok' });
    const miktar = async (depoId: string) => (await api.stok('f-merkez')).find((s) => s.depoId === depoId && s.urunId === 'u1')?.miktar ?? 0;
    const ana = await miktar('d-ana');
    await api.transfer('f-merkez', { kaynakDepoId: 'd-ana', hedefDepoId: 'd-soguk', urunId: 'u1', miktar: 34 });
    expect(await miktar('d-ana')).toBe(ana - 34);
    expect(await miktar('d-soguk')).toBe(34);
  });

  it('cari bakiyesi yürüyen toplamla hesaplanır', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const c = await api.cari('f-merkez', 'c1');
    // 14.400 TL fatura alacağı − 5.000 TL örnek havale ödemesi
    expect(c.bakiye).toBe(-9400);
    expect(c.hareketler[0].bakiye).toBe(-9400);
  });

  it('finans: tahsilat kasaya ve cariye yazılır, kasa eksiye düşmez, iptal ters kayıt üretir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const kasa = async () => (await api.finansHesaplari('f-merkez', 'kasa')).find((h) => h.id === 'fh-kasa')!.bakiye;
    const once = await kasa();
    const cariOnce = (await api.cari('f-merkez', 'c3')).bakiye;
    const e = await api.finansEvrakEkle('f-merkez', { tur: 'kasa_tahsilat', satirlar: [{ hesapId: 'fh-kasa', borc: 700, alacak: 0 }, { cariId: 'c3', borc: 0, alacak: 700 }] });
    expect(e.no).toMatch(/^KT-\d{4}-\d{5}$/);
    expect(await kasa()).toBe(once + 700);
    expect((await api.cari('f-merkez', 'c3')).bakiye).toBe(cariOnce - 700);
    await expect(api.finansEvrakEkle('f-merkez', { tur: 'kasa_odeme', satirlar: [{ cariId: 'c1', borc: 1e7, alacak: 0 }, { hesapId: 'fh-kasa', borc: 0, alacak: 1e7 }] })).rejects.toThrow(/bakiyesi yetersiz/);
    const ip = await api.finansEvrakIptal('f-merkez', e.id);
    expect(ip.iptalEdenNo).toBeTruthy();
    expect(await kasa()).toBe(once);
    expect((await api.cekler('f-merkez', { acik: true })).length).toBe(3);
    await expect(api.finansEvrakEkle('f-merkez', { tur: 'kasa_tahsilat', satirlar: [{ hesapId: 'fh-kasa', borc: 1, alacak: 0 }, { cariId: 'c-aday', borc: 0, alacak: 1 }] })).rejects.toThrow(/cari adayı/);
  });

  it('önizleme asistanı açıkça işaretlenir, kritik stok ve rapor önerisi verir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const k = await api.ajanSor('Hangi ürünler kritik seviyede?');
    expect(k.onizleme).toBe(true);
    expect(k.stokUyarilari!.every((u) => u.firma.startsWith('Örnek'))).toBe(true);
    const r = await api.ajanSor('ürün bazında fire raporu');
    expect(r.raporOnerisi!.tanim.veriSeti).toBe('stok_hareketleri');
  });

  it('sipariş akışı: taslak, onay, kısmi sevk stoğu düşer', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const once = (await api.stok('f-merkez')).find((x) => x.depoId === 'd-ana' && x.urunId === 'u1')!.miktar;
    const s = await api.siparisEkle('f-merkez', { tur: 'satis', cariId: 'c4', depoId: 'd-ana', satirlar: [{ urunId: 'u1', miktar: 20, birimFiyat: 30, iskontoOrani: 0 }] });
    expect(s.no).toMatch(/^SS-\d{4}-\d{5}$/);
    await expect(api.siparisTeslim('f-merkez', s.id, { satirlar: [{ satirId: s.satirlar[0].id, miktar: 5 }] })).rejects.toMatchObject({ durum: 409 });
    await api.siparisOnayla('f-merkez', s.id);
    const t = await api.siparisTeslim('f-merkez', s.id, { satirlar: [{ satirId: s.satirlar[0].id, miktar: 5 }] });
    expect(t.durum).toBe('kismi');
    expect((await api.stok('f-merkez')).find((x) => x.depoId === 'd-ana' && x.urunId === 'u1')!.miktar).toBe(once - 5);
    await expect(api.siparisEkle('f-merkez', { tur: 'satinalma', cariId: 'c4', depoId: 'd-ana', satirlar: [{ urunId: 'u1', miktar: 1, birimFiyat: 1, iskontoOrani: 0 }] }))
      .rejects.toMatchObject({ durum: 400 });
  });

  it('teslim edilen sipariş faturalanır, e-Fatura XML üretilir ve cari borçlanır', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const once = (await api.cari('f-merkez', 'c3')).bakiye;
    // Açık sevkiyattaki miktar doğrudan teslim edilemez
    await expect(api.siparisTeslim('f-merkez', 'sp2', { satirlar: [{ satirId: 'sp2-1', miktar: 100 }] })).rejects.toMatchObject({ durum: 400 });
    await api.sevkiyatIptal('f-merkez', 'sv2');
    await api.siparisTeslim('f-merkez', 'sp2', { satirlar: [{ satirId: 'sp2-1', miktar: 100 }] });
    const f = await api.siparisFaturala('f-merkez', 'sp2', {});
    expect(f.senaryo).toBe('TICARIFATURA');
    expect(f.genelToplam).toBe(2424);
    expect(f.no).toMatch(/^SF-\d{4}-\d{5}$/);
    expect(f.ebelgeNo ?? null).toBeNull();
    expect((await api.cari('f-merkez', 'c3')).bakiye).toBe(once + 2424);
    expect(await api.faturaXml('f-merkez', f.id)).toContain('<cbc:PayableAmount currencyID="TRY">2424.00</cbc:PayableAmount>');
    await expect(api.siparisFaturala('f-merkez', 'sp2', {})).rejects.toMatchObject({ durum: 409 });
    // GİB numarası gönderimde seçilen seriden verilir
    const seriler = await api.ebelgeSeriler('f-merkez');
    const yedek = seriler.find((x) => x.kod === 'ORY')!;
    const g = await api.faturaGonder('f-merkez', f.id, yedek.id);
    expect(g.durum).toBe('gonderildi');
    expect(g.ebelgeNo).toMatch(/^ORY\d{4}000000001$/);
    expect(await api.faturaXml('f-merkez', f.id)).toContain(`<cbc:ID>${g.ebelgeNo}</cbc:ID>`);
    expect((await api.faturaDurum('f-merkez', f.id)).durum).toBe('kabul');
    await expect(api.ebelgeSeriKaydet('f-merkez', { tur: 'efatura', kod: 'AB' })).rejects.toMatchObject({ durum: 400 });
    await expect(api.ebelgeSeriKaydet('f-merkez', { tur: 'earsiv', kod: 'ORY' })).rejects.toMatchObject({ durum: 409 });
    expect((await api.ebelgeSeriler('f-merkez')).find((x) => x.kod === 'ORY')!.sonNumaralar![0].sira).toBe(1);
  });

  it('sevkiyat: topla, yola çıkar, e-İrsaliye gönder, teslim et', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const tl = await api.toplamaListesi('f-merkez');
    expect(tl.map((x) => x.rafReyon)).toEqual(['K1-A-01', 'S1-A-01']);
    await api.sevkiyatTopla('f-merkez', 'sv2', [{ satirId: 'sv2-1', toplanan: 390 }, { satirId: 'sv2-2', toplanan: 1000 }]);
    await expect(api.sevkiyatYolaCikar('f-merkez', 'sv2', { soforTckn: '12345678901' })).rejects.toMatchObject({ durum: 400 });
    const y = await api.sevkiyatYolaCikar('f-merkez', 'sv2', {});
    expect(y).toMatchObject({ durum: 'yolda', irsaliyeNo: 'ORI2026000000005', eDurum: 'hazir', plaka: '34DWN101' });
    expect(await api.irsaliyeXml('f-merkez', 'sv2')).toContain('<cbc:DeliveredQuantity unitCode="C62">390</cbc:DeliveredQuantity>');
    const sp = await api.siparis('f-merkez', 'sp2');
    expect(sp.durum).toBe('kismi');
    expect((await api.irsaliyeGonder('f-merkez', 'sv2')).eDurum).toBe('gonderildi');
    expect((await api.sevkiyatTeslim('f-merkez', 'sv2', 'Zeynep Ak')).durum).toBe('teslim_edildi');
    // Kalan 10 köfte yeniden planlanır
    const yeni = await api.sevkiyatPlanla('f-merkez', 'sp2', {});
    expect(yeni.satirlar.map((x) => x.miktar)).toEqual([10]);
  });

  it('fiyat grupları: carinin grubu, kademe ve genel fiyat siparişe gelir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    // Kadıköy (c3) Franchise bayi grubunda: 24 TL, 500 ve üstü 23 TL
    expect(await api.fiyat('f-merkez', { urunId: 'u1', cariId: 'c3', miktar: 10 })).toMatchObject({ birimFiyat: 24, kaynak: 'grup', grupAdi: 'Franchise bayi' });
    expect(await api.fiyat('f-merkez', { urunId: 'u1', cariId: 'c3', miktar: 600 })).toMatchObject({ birimFiyat: 23, minMiktar: 500 });
    // Çankaya (c4) grupsuz: genel fiyat 26; HAM-002 yalnızca kart fiyatı (iskontolu)
    expect(await api.fiyat('f-merkez', { urunId: 'u1', cariId: 'c4' })).toMatchObject({ birimFiyat: 26, kaynak: 'genel' });
    expect(await api.fiyat('f-merkez', { urunId: 'u2', cariId: 'c4' })).toMatchObject({ birimFiyat: 8.4, iskontoOrani: 2.5, kaynak: 'varsayilan' });

    const gruplar = await api.fiyatGruplari('f-merkez');
    const toptan = gruplar.find((g) => g.kod === 'TOPTAN')!;
    await expect(api.fiyatGrubuKaydet('f-merkez', { kod: 'bayi', ad: 'Başka', tur: 'satis', aktif: true })).rejects.toMatchObject({ durum: 409 });
    // Tedarikçiye satış grubu uygulanamaz; Çankaya'yı Bayi grubuna al
    await expect(api.fiyatGrubuCarileri('f-merkez', toptan.id, ['c1'])).rejects.toMatchObject({ durum: 400 });
    const bayi = gruplar.find((g) => g.kod === 'BAYI')!;
    expect(await api.fiyatGrubuCarileri('f-merkez', bayi.id, ['c3', 'c4'])).toEqual({ eklenen: 1, cikarilan: 0, toplam: 2 });
    expect((await api.cari('f-merkez', 'c4')).satisFiyatGrubu).toBe('Franchise bayi');

    // Fiyatsız satır: sunucu fiyatı gruptan bulur, elle yazılan fiyat korunur
    const sp = await api.siparisEkle('f-merkez', { tur: 'satis', cariId: 'c4', depoId: 'd-ana', satirlar: [
      { urunId: 'u1', miktar: 500 }, { urunId: 'u3', miktar: 10, birimFiyat: 3 },
    ] });
    expect(sp.satirlar.map((x) => x.birimFiyat)).toEqual([23, 3]);
    // Fiyatı hiç olmayan ürün reddedilir
    await expect(api.siparisEkle('f-merkez', { tur: 'satis', cariId: 'c4', depoId: 'd-ana', satirlar: [{ urunId: 'u4', miktar: 1 }] }))
      .rejects.toMatchObject({ durum: 400 });

    // Stok kartı: grup fiyatı ağa tavsiye edilemez; aynı kademe iki kez girilemez
    const k = await api.urun('f-merkez', 'u1');
    expect(k.fiyatAyar).toMatchObject({ satisFiyati: 27, hedefKarlilik: 30 });
    // Ortalama maliyete örnek üretim fişinin (100 adet burger köftesi) üretim maliyeti de girer.
    expect(k.maliyet?.ortalama).toBe(19.594);
    const { id: _i, sahipFirmaId: _s, duzenlenebilir: _d, tavsiyeFiyatlar: _t, dokumanlar: _k, maliyet: _m, ...g } = k;
    const girdi = { ...g, depolar: [], tedarikciler: [], alternatifler: [], bilesenler: [] } as never;
    const fiyatlar = k.fiyatlar.map((f) => (f.fiyatGrubuId ? { ...f, ortak: true } : f));
    await expect(api.urunGuncelle('f-merkez', 'u1', { ...(girdi as object), fiyatlar } as never)).rejects.toMatchObject({ durum: 400 });
    await expect(api.urunGuncelle('f-merkez', 'u1', { ...(girdi as object), fiyatlar: [...k.fiyatlar, k.fiyatlar[1]] } as never)).rejects.toMatchObject({ durum: 400 });
  });

  it('stok evrakı: aç, düzenle, sil; eksi stok ve hareketli kart silme engellenir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const l = await api.evraklar('f-merkez', { urunId: 'u1' });
    expect(l.some((e) => e.tur === 'acilis' && e.duzenlenebilir)).toBe(true);
    expect(l.some((e) => e.kaynak === 'evrak' && e.tur === 'cikis')).toBe(true);
    expect((await api.evraklar('f-merkez', { urunId: 'u2' })).some((e) => e.kaynak === 'siparis' && !e.duzenlenebilir)).toBe(true);
    const once = (await api.stokEkstresi('f-merkez', 'u1', { depoId: 'd-ana' })).sonBakiye;
    const ev = await api.evrakKaydet('f-merkez', { tur: 'giris', depoId: 'd-ana', satirlar: [{ urunId: 'u1', miktar: 100 }, { urunId: 'u2', miktar: 5 }] });
    expect(ev.no).toMatch(/^GRS-\d{4}-\d{5}$/);
    expect((await api.stokEkstresi('f-merkez', 'u1', { depoId: 'd-ana' })).sonBakiye).toBe(once + 100);
    await api.evrakKaydet('f-merkez', { tur: 'giris', depoId: 'd-ana', satirlar: [{ urunId: 'u1', miktar: 40 }] }, ev.id);
    expect((await api.evrak('f-merkez', ev.id)).satirlar).toHaveLength(1);
    expect((await api.stokEkstresi('f-merkez', 'u1', { depoId: 'd-ana' })).sonBakiye).toBe(once + 40);
    // Tüm stoğu çık, sonra girişi silmek eksiye düşürür
    await api.evrakKaydet('f-merkez', { tur: 'cikis', depoId: 'd-ana', satirlar: [{ urunId: 'u1', miktar: once + 40 }] });
    await expect(api.evrakSil('f-merkez', ev.id)).rejects.toMatchObject({ kod: 'yetersiz_stok' });
    expect((await api.stokEkstresi('f-merkez', 'u1', { depoId: 'd-ana' })).sonBakiye).toBe(0);
    await expect(api.urunSil('f-merkez', 'u1')).rejects.toMatchObject({ durum: 409 });
    const yeni = await api.urunEkle('f-merkez', { kod: 'SIL-1', ad: 'Silinecek kart' });
    expect((await api.urunler('f-merkez')).find((u) => u.id === yeni.id)?.hareketVar).toBe(false);
    await api.urunSil('f-merkez', yeni.id);
    await expect(api.urun('f-merkez', yeni.id)).rejects.toMatchObject({ durum: 404 });
  });

  it('cari ekstresi devir ve yürüyen bakiye verir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const t = await api.cariEkstresi('f-merkez', 'c1');
    expect(t.sonBakiye).toBe((await api.cari('f-merkez', 'c1')).bakiye);
    const son = t.satirlar[t.satirlar.length - 1].tarih;
    const sonra = await api.cariEkstresi('f-merkez', 'c1', { baslangic: son });
    expect(sonra.devir + sonra.satirlar.reduce((x, h) => x + h.borc - h.alacak, 0)).toBeCloseTo(t.sonBakiye);
    expect((await api.cariHareketleri('f-merkez', { cariId: 'c1' })).every((h) => h.cariUnvan.startsWith('Anadolu'))).toBe(true);
  });
  it('uyarılar eksik tanımları bulur, düzeltilince düşer', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const hepsi = () => true;
    const once = await uyariVerisiTopla(api, 'f-merkez', hepsi);
    expect(once.length).toBeGreaterThan(0);
    expect(once.every((u) => u.sonuc && u.cozum && u.rota)).toBe(true);
    const sira = { kritik: 0, uyari: 1, bilgi: 2 };
    expect(once.map((u) => sira[u.seviye])).toEqual([...once.map((u) => sira[u.seviye])].sort());
    // Yetkisi olmayan alanlar sessizce atlanır, hata atılmaz.
    expect(Array.isArray(await uyariVerisiTopla(api, 'f-merkez', () => false))).toBe(true);
  });
  it('şirket bilgileri kaydedilir; adres parçalardan oluşur, hatalı künye reddedilir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const s = await api.sirketBilgileri('f-merkez');
    expect(s.tur).toBe('merkez');
    const { tur: _t, adres: _a, ...g } = s;
    const y = await api.sirketBilgileriKaydet('f-merkez', { ...g, telefon: '0216 555 00 00', kunye: { ...g.kunye, mahalle: 'Atatürk Mah.', sskNo: '123' } });
    expect(y.adres).toBe('Atatürk Mah. Örnek Cad. No:1 34750');
    expect(y.kunye.sskNo).toBe('123');
    expect((await api.faturaAyarlari('f-merkez')).firma.adres).toBe('Atatürk Mah. Örnek Cad. No:1 34750');
    expect((await api.belgeAyarlari('f-merkez')).telefon).toBe('0216 555 00 00');
    await expect(api.sirketBilgileriKaydet('f-merkez', { ...g, kunye: { mersisNo: '1' } })).rejects.toMatchObject({ durum: 400 });
  });
  it('devreye alma adımları örnek veriden denetlenir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const a = await devreyeAlmaVerisi(api, 'f-merkez', () => true);
    const d = (k: string) => a.find((x) => x.kod === k)!.durum;
    expect(d('sirket-kimlik')).toBe('tamam');
    expect(d('depo')).toBe('tamam');
    expect(d('hesap-plani')).toBe('tamam');
    expect(d('acilis-stok')).toBe('kismi');
    expect(a.find((x) => x.kod === 'acilis-stok')!.detay).toMatch(/^11 stoklu üründen 2 tanesinin stoğu sıfır$/);
  });
  it('evraklar arka planda muhasebeleşir, mizan denk kalır', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const once = await api.muhasebeFisleri('f-merkez');
    expect(once.length).toBeGreaterThan(0);
    const e = await api.finansEvrakEkle('f-merkez', { tur: 'kasa_tahsilat', satirlar: [{ hesapId: 'fh-kasa', borc: 700, alacak: 0 }, { cariId: 'c3', borc: 0, alacak: 700 }] });
    const k = await api.muhasebeKaynak('f-merkez', 'finans', e.id);
    expect(k.fisNo).toMatch(/^TF-\d{4}-\d{5}$/);
    const fis = await api.muhasebeFisi('f-merkez', k.fisId!);
    expect(fis.satirlar.find((s) => s.hesapKodu === '100.01')?.borc).toBe(700);
    const c3 = await api.cari('f-merkez', 'c3');
    expect(c3.muhasebeKodu).toMatch(/^120\./);
    const mizan = await api.mizan('f-merkez', { seviye: 1 });
    const b = mizan.reduce((t, x) => t + x.borc, 0); const a = mizan.reduce((t, x) => t + x.alacak, 0);
    expect(Math.abs(Math.round((b - a) * 100))).toBe(0);
    await api.muhasebeFisSil('f-merkez', fis.id);
    expect((await api.muhasebeBekleyenler('f-merkez')).some((x) => x.kaynakId === e.id)).toBe(true);
    const r = await api.muhasebelestir('f-merkez', [{ tur: 'finans', id: e.id }]);
    expect(r.olusan).toBe(1);
  });
  it('cari kartı ek bilgileri kaydedilir, satış pasif cariye sipariş açılmaz', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const c = await api.cari('f-merkez', 'c4');
    const g = { kod: c.kod, tur: c.tur, unvan: c.unvan, vergiNo: c.vergiNo ?? undefined, kart: { kisaAd: 'Çankaya', satisDurumuPasif: true, bilinmeyen: 1 } };
    const y = await api.cariGuncelle('f-merkez', 'c4', g);
    expect(y.kart).toEqual({ kisaAd: 'Çankaya', satisDurumuPasif: true });
    await expect(api.cariGuncelle('f-merkez', 'c4', { ...g, kart: { satisIskonto: 300 } })).rejects.toMatchObject({ durum: 400 });
    await expect(api.cariGuncelle('f-merkez', 'c4', { ...g, kod: 'F-001' })).rejects.toMatchObject({ durum: 409 });
    await expect(api.siparisEkle('f-merkez', { tur: 'satis', cariId: 'c4', depoId: 'd-ana', satirlar: [{ urunId: 'u1', miktar: 1, birimFiyat: 10 }] }))
      .rejects.toMatchObject({ kod: 'satis_pasif' });
  });
  it('satış: örnek türler kurulur, iade fişi stoğu geri alır, tevkifat ve rapor tutarlı', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const liste = await api.faturalar('f-merkez', { yon: 'satis' });
    expect(new Set(liste.map((f) => f.evrakTuru))).toEqual(new Set(['toptan', 'hizmet', 'tevkifatli', 'iade']));
    const tev = liste.find((f) => f.evrakTuru === 'tevkifatli')!;
    expect(tev.tip).toBe('TEVKIFAT');
    expect(tev.tevkifatTutari).toBe(900); // 9.000 matrah, 1.800 KDV, 5/10 tevkifat
    expect(tev.genelToplam).toBe(9900);
    expect((await api.faturalar('f-merkez', { yon: 'satis', haric: 'iade' })).some((f) => f.evrakTuru === 'iade')).toBe(false);
    const stok = async () => (await api.stok('f-merkez')).find((s) => s.depoId === 'd-ana' && s.urunId === 'u2')?.miktar ?? 0;
    const once = await stok();
    await expect(api.satisFaturasiKes('f-merkez', { evrakTuru: 'iade', cariId: 'c3', depoId: 'd-ana', satirlar: [{ urunId: 'u2', miktar: 10, birimFiyat: 6, iskontoOrani: 0, kdvOrani: 1 }] }))
      .rejects.toMatchObject({ durum: 400 });
    const iade = await api.satisFaturasiKes('f-merkez', { evrakTuru: 'iade', cariId: 'c3', depoId: 'd-ana', iadeNedeniId: 'sp-n2',
      satirlar: [{ urunId: 'u2', miktar: 10, birimFiyat: 6, iskontoOrani: 0, kdvOrani: 1 }] });
    expect(iade.no).toMatch(/^SIF-\d{4}-00002$/);
    expect(iade.senaryo).toBe('KAGIT');
    expect(await stok()).toBe(once + 10);
    const ihr = await api.satisFaturasiKes('f-merkez', { evrakTuru: 'ihracat', cariId: 'c4', depoId: 'd-ana', satirlar: [{ urunId: 'u2', miktar: 5, birimFiyat: 10, iskontoOrani: 0, kdvOrani: 20 }] });
    expect(ihr.kdvToplam).toBe(0);
    expect(ihr.tip).toBe('ISTISNA');
    await expect(api.satisFaturasiKes('f-merkez', { evrakTuru: 'alis_fiyat_farki', cariId: 'c4', satirlar: [{ urunId: 'u2', miktar: 1, birimFiyat: 10, iskontoOrani: 0, kdvOrani: 20 }] }))
      .rejects.toMatchObject({ durum: 400 });
    const rapor = await api.satisRaporu('f-merkez', { grup: 'tur' });
    const ir = rapor.find((r) => r.anahtar === 'Satış İade Faturası')!;
    expect(ir.net).toBeLessThan(0);
    await expect(api.satisTanimKaydet('f-merkez', { tur: 'personel', kod: 'P01', ad: 'Başka' })).rejects.toMatchObject({ durum: 409 });
    const mizan = await api.mizan('f-merkez', { seviye: 1 });
    expect(Math.abs(Math.round((mizan.reduce((t, x) => t + x.borc, 0) - mizan.reduce((t, x) => t + x.alacak, 0)) * 100))).toBe(0);
  });
  it('satınalma: alış türleri, tevkifat ve iade fişi; stok maliyetle girer, rapor alış yönünde', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const liste = await api.faturalar('f-merkez', { yon: 'alis' });
    expect(new Set(liste.map((f) => f.evrakTuru))).toEqual(new Set(['alis', 'alis_hizmet', 'alis_tevkifatli', 'alis_iade']));
    const tev = liste.find((f) => f.evrakTuru === 'alis_tevkifatli')!;
    expect(tev).toMatchObject({ araToplam: 4800, kdvToplam: 480, tevkifatTutari: 240, genelToplam: 5040 });
    const stok = async () => (await api.stok('f-merkez')).find((s) => s.depoId === 'd-ana' && s.urunId === 'u1')?.miktar ?? 0;
    const once = await stok();
    await expect(api.alisFaturasiKaydet('f-merkez', { evrakTuru: 'alis', cariId: 'c1', depoId: 'd-ana', satirlar: [{ urunId: 'u1', miktar: 5, birimFiyat: 20, iskontoOrani: 0, kdvOrani: 1 }] }))
      .rejects.toMatchObject({ durum: 400 });
    await api.alisFaturasiKaydet('f-merkez', { evrakTuru: 'alis', cariId: 'c1', depoId: 'd-ana', belgeNo: 'YENI-1', satirlar: [{ urunId: 'u1', miktar: 5, birimFiyat: 20, iskontoOrani: 0, kdvOrani: 1 }] });
    expect(await stok()).toBe(once + 5);
    await expect(api.alisFaturasiKaydet('f-merkez', { evrakTuru: 'alis', cariId: 'c1', depoId: 'd-ana', belgeNo: 'YENI-1', satirlar: [{ urunId: 'u1', miktar: 1, birimFiyat: 20, iskontoOrani: 0, kdvOrani: 1 }] }))
      .rejects.toMatchObject({ durum: 409 });
    const iade = await api.alisFaturasiKaydet('f-merkez', { evrakTuru: 'alis_iade', cariId: 'c1', depoId: 'd-ana', iadeNedeniId: 'sa-n1', satirlar: [{ urunId: 'u1', miktar: 2, birimFiyat: 20, iskontoOrani: 0, kdvOrani: 1 }] });
    expect(iade.no).toMatch(/^SAIF-\d{4}-00002$/);
    expect(await stok()).toBe(once + 3);
    const rapor = await api.satisRaporu('f-merkez', { grup: 'tur', yon: 'alis' });
    expect(rapor.find((r) => r.anahtar === 'Satınalma İade Faturası')!.net).toBeLessThan(0);
    expect((await api.satisTanimlari('f-merkez', 'tedarikci_turu')).length).toBe(3);
    const mizan = await api.mizan('f-merkez', { seviye: 1 });
    expect(Math.abs(Math.round((mizan.reduce((t, x) => t + x.borc, 0) - mizan.reduce((t, x) => t + x.alacak, 0)) * 100))).toBe(0);
  });

  it('siparişsiz irsaliye: türüne göre stok hareket eder, faturası stoğa ikinci kez dokunmaz', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const ornek = (await api.irsaliyeler('f-merkez')).filter((i) => !i.siparisId);
    expect(ornek.map((i) => i.evrakTuru).sort()).toEqual(['alis_iade', 'satis_iade', 'toptan_alis', 'toptan_satis']);
    const stok = async () => (await api.stok('f-merkez')).find((s) => s.depoId === 'd-ana' && s.urunId === 'u2')?.miktar ?? 0;
    const once = await stok();
    await expect(api.siparissizIrsaliye('f-merkez', { evrakTuru: 'toptan_alis', cariId: 'c2', depoId: 'd-ana', satirlar: [{ urunId: 'u2', miktar: 10, birimFiyat: 6, iskontoOrani: 0, kdvOrani: 1 }] }))
      .rejects.toMatchObject({ durum: 400 });
    const giris = await api.siparissizIrsaliye('f-merkez', { evrakTuru: 'toptan_alis', cariId: 'c2', depoId: 'd-ana', belgeNo: 'T-1',
      satirlar: [{ urunId: 'u2', miktar: 10, birimFiyat: 6, iskontoOrani: 0, kdvOrani: 1 }] });
    expect(giris).toMatchObject({ siparisId: null, evrakTuru: 'toptan_alis', tutar: 60, durum: 'acik' });
    expect(await stok()).toBe(once + 10);
    const fa = await api.irsaliyelerdenFatura('f-merkez', { irsaliyeIdler: [giris.id], belgeNo: 'TF-1' });
    expect(fa).toMatchObject({ evrakTuru: 'alis', genelToplam: 60.6, no: 'TF-1' });
    expect(await stok()).toBe(once + 10);
    expect((await api.irsaliye('f-merkez', giris.id)).durum).toBe('faturalandi');
    // Satış iadesi irsaliyesi faturalanınca SIF- iade fişi olur; normal irsaliyeyle birleşmez.
    const iade = ornek.find((i) => i.evrakTuru === 'satis_iade')!;
    const satis = ornek.find((i) => i.evrakTuru === 'toptan_satis')!;
    await expect(api.irsaliyelerdenFatura('f-merkez', { irsaliyeIdler: [iade.id, satis.id] })).rejects.toMatchObject({ durum: 400 });
    const fis = await api.irsaliyelerdenFatura('f-merkez', { irsaliyeIdler: [iade.id] });
    expect(fis.evrakTuru).toBe('iade');
    expect(fis.no.startsWith('SIF-')).toBe(true);
    const cikis = await api.siparissizIrsaliye('f-merkez', { evrakTuru: 'perakende_satis', cariId: 'c4', depoId: 'd-ana', satirlar: [{ urunId: 'u2', miktar: 3, birimFiyat: 8, iskontoOrani: 0, kdvOrani: 1 }] });
    const ara = await stok();
    await api.irsaliyeIptal('f-merkez', cikis.id);
    expect(await stok()).toBe(ara + 3);
    const mizan = await api.mizan('f-merkez', { seviye: 1 });
    expect(Math.abs(Math.round((mizan.reduce((t, x) => t + x.borc, 0) - mizan.reduce((t, x) => t + x.alacak, 0)) * 100))).toBe(0);
  });

  it('e-İrsaliye: etiketi olan alıcıya kesilen sevkiyatsız irsaliye posta kutusundan gönderilir', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const ir = await api.siparissizIrsaliye('f-merkez', { evrakTuru: 'toptan_satis', cariId: 'c3', depoId: 'd-ana', satirlar: [{ urunId: 'u2', miktar: 2, birimFiyat: 6, iskontoOrani: 0, kdvOrani: 1 }] });
    expect(ir).toMatchObject({ xmlVar: true, eDurum: 'hazir' });
    expect((await api.irsaliyeEGonder('f-merkez', ir.id)).eDurum).toBe('gonderildi');
    await expect(api.irsaliyeEGonder('f-merkez', ir.id)).rejects.toMatchObject({ durum: 409 });
    expect((await api.irsaliyeEDurum('f-merkez', ir.id)).eDurum).toBe('kabul');
  });

  it('maliyet analizi: ayardaki yöntemle SMM ve kâr, reçeteli menü bileşenlerden', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const yil = new Date().toISOString().slice(0, 4);
    const r = await api.maliyetAnalizi('f-merkez', { baslangic: `${Number(yil) - 1}-01-01` });
    expect(r.satirlar.length).toBeGreaterThan(0);
    expect(r.ozet.kar).toBeCloseTo(r.ozet.tutar - r.ozet.smm, 1);
    expect(r.yontemler.map((y) => y.yontem)).toEqual(['hareketliOrtalama', 'fifo', 'donemOrtalama', 'sonAlis', 'standart']);
    const a = await api.maliyetAyari('f-merkez');
    await expect(api.maliyetAyariKaydet('f-merkez', { ...a, giderPayi: 900 })).rejects.toMatchObject({ durum: 400 });
    await api.maliyetAyariKaydet('f-merkez', { ...a, yontem: 'fifo', giderPayi: 10 });
    const f = await api.maliyetAnalizi('f-merkez', { baslangic: `${Number(yil) - 1}-01-01` });
    expect(f.ayar).toMatchObject({ yontem: 'fifo', giderPayi: 10 });
    for (const s of f.satirlar) expect(s.birimMaliyet).toBeCloseTo(s.bazMaliyet * 1.1, 3);
  });
  it('insan kaynakları: bordro hesaplanır, tahakkuk ve ödeme muhasebeleşir, başka programdan bordro aktarılır', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const f = 'f-merkez';
    const ps = await api.personeller(f);
    expect(ps.length).toBeGreaterThanOrEqual(8);
    const donem = '2026-11';
    const eski = (await api.bordrolar(f)).find((b) => b.donem === donem);
    if (eski) { if (eski.durum !== 'taslak') { await api.bordroGeriAl(f, eski.id); const b2 = await api.bordro(f, eski.id); if (b2.durum !== 'taslak') await api.bordroGeriAl(f, eski.id); } await api.bordroSil(f, eski.id); }
    const b = await api.bordroHesapla(f, donem, true);
    expect(b.satirlar.length).toBeGreaterThan(0);
    const s = b.satirlar[0].sonuc;
    expect(Math.abs(Math.round((s.brut - s.sgkIsci - s.issizlikIsci - s.gelirVergisi - s.damgaVergisi - s.net) * 100))).toBe(0);
    const t = await api.bordroTahakkuk(f, b.id, '2026-11-30');
    expect(t.durum).toBe('tahakkuk');
    expect(t.tahakkukFisi?.no).toMatch(/^IKT-2026-\d{5}$/);
    const k = await api.muhasebeKaynak(f, 'ik', t.tahakkukFisi!.id);
    const fis = await api.muhasebeFisi(f, k.fisId!);
    const borc = fis.satirlar.reduce((x, y) => x + y.borc, 0); const alacak = fis.satirlar.reduce((x, y) => x + y.alacak, 0);
    expect(Math.abs(Math.round((borc - alacak) * 100))).toBe(0);
    expect(fis.satirlar.some((r) => r.hesapKodu.startsWith('770'))).toBe(true);
    const o = await api.bordroOde(f, b.id, { tarih: '2026-12-05', hesap: 'banka' });
    expect(o.durum).toBe('odendi');
    expect((await api.ikFisleri(f, 'odeme')).some((x) => x.bordroId === b.id)).toBe(true);
    await expect(api.bordroSil(f, b.id)).rejects.toBeTruthy();

    const p = ps[0];
    const a = await api.bordroAktar(f, { donem: '2026-12', kaynakProgram: 'Logo', personelAc: true, kaydet: true, satirlar: [
      { tckn: p.tckn ?? '', adSoyad: `${p.ad} ${p.soyad}`, gun: 30, brut: 50000, net: 38000 },
      { tckn: '', sicil: 'YENI-1', adSoyad: 'Deniz Yeni', gun: 30, brut: 40000, net: 30500 },
    ] });
    expect(a.gecerli).toBe(2);
    expect(a.yeniPersonel).toBe(1);
    const ab = await api.bordro(f, a.bordroId!);
    expect(ab.kaynak).toBe('aktarim');
    expect(ab.toplam.brut).toBe(90000);
    await expect(api.bordroHesapla(f, '2026-12')).rejects.toBeTruthy();
  });
});
