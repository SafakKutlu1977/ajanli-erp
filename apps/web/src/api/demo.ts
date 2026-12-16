/**
 * Önizleme için tarayıcıda çalışan sahte API. Sunucudaki kuralların aynısını
 * (firma görünürlüğü, ortak ürünler, eksi stok engeli) uygular. Veriler bu
 * tarayıcıda saklanır; başka kimse görmez.
 */
import { ETIKETLER, HAZIR_RAPORLAR, aktarimPlanla, cariSatiriDogrula, raporTanimiDenetle, raporuBellekteCalistir, urunSatiriDogrula, veriSeti, type RaporTanimi } from '@erp/ortak';
import { ApiHatasi, type AjanAdimi, type AjanYaniti, type StokUyarisi, type KayitliRapor, type Api, type Ben, type Cari, type CariHareket, type Depo, type FirmaTuru, type StokHareket, type Sube, type Urun } from './tipler';

interface Firma { id: string; unvan: string; tur: FirmaTuru }
interface Kullanici { id: string; eposta: string; adSoyad: string; firmaId: string; izinler: string[] }
type Hareket = Omit<StokHareket, 'depoAdi' | 'urunAdi' | 'birim'> & { firmaId: string };
interface Durum {
  firmalar: Firma[];
  subeler: (Sube & { firmaId: string })[];
  depolar: (Omit<Depo, 'urunSayisi'> & { firmaId: string })[];
  urunler: (Omit<Urun, 'toplamStok'>)[];
  hareketler: Hareket[];
  cariler: (Omit<Cari, 'bakiye'> & { firmaId: string })[];
  cariHareketler: (CariHareket & { cariId: string; zaman: number })[];
  sayac: number;
  raporlar?: (KayitliRapor & { olusturan: string })[];
}

export const DEMO_PAROLA = 'demo';
const ANAHTAR = 'erp.demo.v1';
const OTURUM = 'erp.demo.oturum';

const KULLANICILAR: Kullanici[] = [
  { id: 'k-merkez', eposta: 'merkez@ornek.test', adSoyad: 'Merkez Yönetici', firmaId: 'f-merkez', izinler: ['*'] },
  { id: 'k-kadikoy', eposta: 'kadikoy@ornek.test', adSoyad: 'Kadıköy Franchise Sahibi', firmaId: 'f-kadikoy',
    izinler: ['firma.oku', 'sube.oku', 'sube.yaz', 'cari.oku', 'cari.yaz', 'stok.oku', 'stok.yaz'] },
];

function gunOnce(n: number): string {
  const d = new Date(); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function baslangic(): Durum {
  const urun = (id: string, kod: string, ad: string, birim: Urun['birim'], kdv: number, kritik: number, skt = true): Durum['urunler'][number] =>
    ({ id, kod, ad, barkod: null, birim, kdvOrani: kdv, kritikStok: kritik, lotTakibi: false, sktTakibi: skt, ortak: true, aktif: true, sahipFirmaId: 'f-merkez' });
  const h = (id: string, firmaId: string, depoId: string, urunId: string, tur: Hareket['tur'], yon: 1 | -1, miktar: number, gun: number, aciklama: string, maliyet: number | null = null): Hareket =>
    ({ id, firmaId, depoId, urunId, tur, yon, miktar, tarih: `${gunOnce(gun)}T09:00:00`, birimMaliyet: maliyet, lotNo: null, skt: null, belgeNo: null, aciklama });
  return {
    firmalar: [
      { id: 'f-merkez', unvan: 'Örnek Burger Gıda A.Ş.', tur: 'merkez' },
      { id: 'f-kadikoy', unvan: 'Kadıköy Burger Ltd. Şti.', tur: 'franchise' },
      { id: 'f-cankaya', unvan: 'Çankaya Burger Ltd. Şti.', tur: 'franchise' },
    ],
    subeler: [
      { id: 's-md', firmaId: 'f-merkez', kod: 'MD', ad: 'Merkez Depo' },
      { id: 's-kdk', firmaId: 'f-kadikoy', kod: 'KDK-01', ad: 'Kadıköy Moda' },
      { id: 's-ank', firmaId: 'f-cankaya', kod: 'ANK-01', ad: 'Çankaya Tunalı' },
    ],
    depolar: [
      { id: 'd-ana', firmaId: 'f-merkez', kod: 'ANA', ad: 'Merkez Ana Depo', aktif: true, subeId: 's-md' },
      { id: 'd-kdk', firmaId: 'f-kadikoy', kod: 'KDK-MUTFAK', ad: 'Kadıköy Moda Mutfak', aktif: true, subeId: 's-kdk' },
      { id: 'd-kdk-s', firmaId: 'f-kadikoy', kod: 'KDK-SOGUK', ad: 'Kadıköy Soğuk Oda', aktif: true, subeId: 's-kdk' },
      { id: 'd-ank', firmaId: 'f-cankaya', kod: 'ANK-MUTFAK', ad: 'Çankaya Mutfak', aktif: true, subeId: 's-ank' },
    ],
    urunler: [
      urun('u1', 'HAM-001', 'Burger köftesi 120 g', 'ADET', 1, 200),
      urun('u2', 'HAM-002', 'Brioche ekmek', 'ADET', 1, 150),
      urun('u3', 'HAM-003', 'Cheddar dilim', 'ADET', 1, 300),
      urun('u4', 'HAM-004', 'Patates (dondurulmuş)', 'KG', 1, 50),
      urun('u5', 'AMB-001', 'Burger kutusu', 'ADET', 20, 500, false),
      { ...urun('u6', 'YRL-001', 'Ev yapımı limonata', 'LT', 10, 10), ortak: false, sahipFirmaId: 'f-kadikoy' },
    ],
    hareketler: [
      h('h1', 'f-merkez', 'd-ana', 'u1', 'acilis', 1, 2400, 14, 'Açılış stoğu', 18.5),
      h('h2', 'f-merkez', 'd-ana', 'u2', 'acilis', 1, 1800, 14, 'Açılış stoğu', 6.2),
      h('h3', 'f-merkez', 'd-ana', 'u3', 'acilis', 1, 3000, 14, 'Açılış stoğu', 2.1),
      h('h4', 'f-merkez', 'd-ana', 'u4', 'acilis', 1, 400, 14, 'Açılış stoğu', 45),
      h('h5', 'f-merkez', 'd-ana', 'u5', 'acilis', 1, 6000, 14, 'Açılış stoğu', 1.35),
      h('h6', 'f-merkez', 'd-ana', 'u1', 'cikis', -1, 960, 3, 'Şube ikmali'),
      h('h7', 'f-kadikoy', 'd-kdk', 'u1', 'acilis', 1, 240, 10, 'Açılış stoğu', 18.5),
      h('h8', 'f-kadikoy', 'd-kdk', 'u2', 'acilis', 1, 260, 10, 'Açılış stoğu', 6.2),
      h('h9', 'f-kadikoy', 'd-kdk', 'u4', 'acilis', 1, 35, 10, 'Açılış stoğu', 45),
      h('h10', 'f-kadikoy', 'd-kdk', 'u2', 'cikis', -1, 140, 1, 'Günlük satış'),
      h('h11', 'f-kadikoy', 'd-kdk', 'u6', 'giris', 1, 24, 2, 'Üretim', 12),
      h('h12', 'f-kadikoy', 'd-kdk', 'u1', 'fire', -1, 6, 1, 'Soğuk zincir kırıldı'),
      h('h13', 'f-cankaya', 'd-ank', 'u1', 'acilis', 1, 180, 9, 'Açılış stoğu', 18.5),
    ],
    cariler: [
      { id: 'c1', firmaId: 'f-merkez', kod: 'T-001', tur: 'tedarikci', unvan: 'Anadolu Et Ürünleri A.Ş.', vergiNo: '4440001112', vergiDairesi: 'Kozyatağı', telefon: '0216 555 01 01', eposta: null, adres: null, riskLimiti: null, aktif: true },
      { id: 'c2', firmaId: 'f-merkez', kod: 'T-002', tur: 'tedarikci', unvan: 'Fırın Usta Unlu Mamuller', vergiNo: '4440002223', vergiDairesi: 'Ümraniye', telefon: '0216 555 02 02', eposta: null, adres: null, riskLimiti: null, aktif: true },
      { id: 'c3', firmaId: 'f-merkez', kod: 'F-001', tur: 'musteri', unvan: 'Kadıköy Burger Ltd. Şti.', vergiNo: '2222222222', vergiDairesi: 'Kadıköy', telefon: null, eposta: null, adres: null, riskLimiti: 250000, aktif: true },
      { id: 'c4', firmaId: 'f-merkez', kod: 'F-002', tur: 'musteri', unvan: 'Çankaya Burger Ltd. Şti.', vergiNo: '3333333333', vergiDairesi: 'Çankaya', telefon: null, eposta: null, adres: null, riskLimiti: 200000, aktif: true },
      { id: 'c5', firmaId: 'f-kadikoy', kod: 'M-001', tur: 'musteri', unvan: 'Moda Ofis Yemek Siparişleri', vergiNo: null, vergiDairesi: null, telefon: '0216 555 11 11', eposta: null, adres: null, riskLimiti: 15000, aktif: true },
      { id: 'c6', firmaId: 'f-kadikoy', kod: 'T-001', tur: 'tedarikci', unvan: 'Örnek Burger Gıda A.Ş.', vergiNo: '1111111111', vergiDairesi: 'Kozyatağı', telefon: null, eposta: null, adres: null, riskLimiti: null, aktif: true },
    ],
    cariHareketler: [
      { id: 'ch1', cariId: 'c1', tarih: gunOnce(12), belgeTuru: 'fatura', belgeNo: 'AET2026000123', aciklama: 'Köfte alımı', borc: 0, alacak: 44400, zaman: 1 },
      { id: 'ch2', cariId: 'c1', tarih: gunOnce(5), belgeTuru: 'odeme', belgeNo: 'HVL-0045', aciklama: 'Havale', borc: 30000, alacak: 0, zaman: 2 },
      { id: 'ch3', cariId: 'c2', tarih: gunOnce(8), belgeTuru: 'fatura', belgeNo: 'FUM2026000077', aciklama: 'Ekmek alımı', borc: 0, alacak: 11160, zaman: 3 },
      { id: 'ch4', cariId: 'c3', tarih: gunOnce(3), belgeTuru: 'fatura', belgeNo: 'MRK2026000045', aciklama: 'Haftalık ikmal', borc: 18250, alacak: 0, zaman: 4 },
      { id: 'ch5', cariId: 'c3', tarih: gunOnce(3), belgeTuru: 'fatura', belgeNo: 'MRK2026000046', aciklama: 'Royalti, kasım', borc: 9600, alacak: 0, zaman: 5 },
      { id: 'ch6', cariId: 'c4', tarih: gunOnce(4), belgeTuru: 'fatura', belgeNo: 'MRK2026000044', aciklama: 'Haftalık ikmal', borc: 12400, alacak: 0, zaman: 6 },
      { id: 'ch7', cariId: 'c4', tarih: gunOnce(1), belgeTuru: 'tahsilat', belgeNo: 'TAH-0012', aciklama: 'Havale', borc: 0, alacak: 12400, zaman: 7 },
      { id: 'ch8', cariId: 'c5', tarih: gunOnce(2), belgeTuru: 'fatura', belgeNo: 'KDK2026000310', aciklama: '40 menü', borc: 9800, alacak: 0, zaman: 8 },
      { id: 'ch9', cariId: 'c6', tarih: gunOnce(3), belgeTuru: 'fatura', belgeNo: 'MRK2026000045', aciklama: 'Haftalık ikmal', borc: 0, alacak: 18250, zaman: 9 },
    ],
    sayac: 100,
  };
}

export function demoApi(): Api & { sifirla(): void } {
  let d: Durum = baslangic();
  try { const k = localStorage.getItem(ANAHTAR); if (k) d = JSON.parse(k); } catch { /* yok say */ }
  let oturum: Kullanici | undefined;
  try { oturum = KULLANICILAR.find((k) => k.id === localStorage.getItem(OTURUM)); } catch { /* yok say */ }

  const kaydet = () => { try { localStorage.setItem(ANAHTAR, JSON.stringify(d)); } catch { /* yok say */ } };
  const yeniId = () => `x${++d.sayac}`;
  const bekle = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120));
  const hata = (durum: number, kod: string, mesaj: string) => new ApiHatasi(durum, kod, mesaj);

  const firmaIdler = () => {
    if (!oturum) throw hata(401, 'yetkisiz', 'Oturum yok.');
    const f = d.firmalar.find((x) => x.id === oturum!.firmaId)!;
    return f.tur === 'merkez' ? d.firmalar.map((x) => x.id) : [f.id];
  };
  const izin = (firmaId: string, i: string) => {
    if (!firmaIdler().includes(firmaId)) throw hata(404, 'bulunamadi', 'Firma bulunamadı.');
    if (!oturum!.izinler.includes('*') && !oturum!.izinler.includes(i)) throw hata(403, 'yasak', 'Bu işlem için yetkiniz yok.');
  };
  const merkezMi = () => d.firmalar.find((f) => f.id === oturum?.firmaId)?.tur === 'merkez';
  const bakiye = (depoId: string, urunId: string) =>
    d.hareketler.filter((h) => h.depoId === depoId && h.urunId === urunId).reduce((t, h) => t + h.yon * h.miktar, 0);
  const cariBakiye = (cariId: string) =>
    d.cariHareketler.filter((h) => h.cariId === cariId).reduce((t, h) => t + h.borc - h.alacak, 0);
  const gorunurUrun = (firmaId: string, urunId: string) => {
    const u = d.urunler.find((x) => x.id === urunId && (x.ortak || x.sahipFirmaId === firmaId));
    if (!u) throw hata(404, 'bulunamadi', 'Ürün bulunamadı.');
    return u;
  };
  const firmaDeposu = (firmaId: string, depoId: string) => {
    const x = d.depolar.find((y) => y.id === depoId && y.firmaId === firmaId);
    if (!x) throw hata(404, 'bulunamadi', 'Depo bulunamadı.');
    return x;
  };
  const hareketYaz = (firmaId: string, h: Omit<Hareket, 'id' | 'firmaId' | 'tarih'>) => {
    const once = bakiye(h.depoId, h.urunId);
    const u = d.urunler.find((x) => x.id === h.urunId)!;
    if (h.yon === -1 && once < h.miktar) {
      throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${u.ad} için depoda ${once} var, ${h.miktar} çıkılmak isteniyor.`);
    }
    const n = new Date();
    const tarih = `${gunOnce(0)}T${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
    d.hareketler.push({ ...h, id: yeniId(), firmaId, tarih });
    return once + h.yon * h.miktar;
  };
  /** Rapor motoru için veri setinin düz kayıtları; yalnızca kullanıcının görebildiği firmalar. */
  const raporKayitlari = (t: RaporTanimi): Record<string, unknown>[] => {
    const vs = veriSeti(t.veriSeti)!;
    const izinli = firmaIdler().filter((f) => oturum!.izinler.includes('*') || oturum!.izinler.includes(vs.izin));
    const kapsam = t.firmaIdler?.length ? t.firmaIdler.filter((f) => izinli.includes(f)) : izinli;
    if (!kapsam.length) throw hata(403, 'yasak', 'Bu işlem için yetkiniz yok.');
    const unvan = (id: string) => d.firmalar.find((f) => f.id === id)!.unvan;
    const urun = (id: string) => d.urunler.find((u) => u.id === id)!;
    const depo = (id: string) => d.depolar.find((x) => x.id === id)!;
    if (t.veriSeti === 'stok_hareketleri') {
      return d.hareketler.filter((h) => kapsam.includes(h.firmaId)).map((h) => {
        const u = urun(h.urunId);
        return { firma: unvan(h.firmaId), depo: depo(h.depoId).ad, urun: u.ad, urunKodu: u.kod, tur: ETIKETLER.tur[h.tur],
          yon: h.yon === 1 ? 'Giriş' : 'Çıkış', birim: u.birim, gun: h.tarih.slice(0, 10), ay: h.tarih.slice(0, 7),
          netMiktar: h.yon * h.miktar, giris: h.yon === 1 ? h.miktar : 0, cikis: h.yon === -1 ? h.miktar : 0,
          fire: h.tur === 'fire' ? h.miktar : 0, girisTutari: h.yon === 1 ? h.miktar * (h.birimMaliyet ?? 0) : 0 };
      });
    }
    if (t.veriSeti === 'anlik_stok') {
      return d.depolar.filter((x) => kapsam.includes(x.firmaId)).flatMap((x) => d.urunler.map((u) => {
        const miktar = bakiye(x.id, u.id);
        return miktar === 0 ? null : { firma: unvan(x.firmaId), depo: x.ad, urun: u.ad, urunKodu: u.kod, birim: u.birim,
          durum: u.kritikStok > 0 && miktar <= u.kritikStok ? 'Kritik' : 'Normal', miktar };
      }).filter((k) => k !== null));
    }
    return d.cariHareketler.flatMap((h) => {
      const c = d.cariler.find((x) => x.id === h.cariId)!;
      if (!kapsam.includes(c.firmaId)) return [];
      return [{ firma: unvan(c.firmaId), cari: c.unvan, cariKodu: c.kod, cariTuru: ETIKETLER.cariTuru[c.tur],
        belgeTuru: ETIKETLER.belgeTuru[h.belgeTuru], gun: h.tarih, ay: h.tarih.slice(0, 7), borc: h.borc, alacak: h.alacak, bakiye: h.borc - h.alacak }];
    });
  };
  const cariGorunum = (c: Durum['cariler'][number]): Cari => {
    const { firmaId: _f, ...r } = c;
    return { ...r, bakiye: cariBakiye(c.id) };
  };

  return {
    async giris(eposta, parola) {
      const k = KULLANICILAR.find((x) => x.eposta === eposta.trim().toLowerCase());
      if (!k || parola !== DEMO_PAROLA) throw hata(401, 'giris_hatali', 'E-posta veya parola hatalı.');
      oturum = k;
      try { localStorage.setItem(OTURUM, k.id); } catch { /* yok say */ }
      await bekle(null);
    },
    cikis() { oturum = undefined; try { localStorage.removeItem(OTURUM); } catch { /* yok say */ } },
    oturumVar: () => !!oturum,
    sifirla() { d = baslangic(); kaydet(); },
    async ben(): Promise<Ben> {
      const ids = firmaIdler();
      return bekle({
        kullaniciId: oturum!.id, adSoyad: oturum!.adSoyad, eposta: oturum!.eposta, merkezYetkili: merkezMi(),
        firmalar: d.firmalar.filter((f) => ids.includes(f.id)).map((f) => ({ ...f, izinler: oturum!.izinler })),
      });
    },
    async cariler(firmaId, ara) {
      izin(firmaId, 'cari.oku');
      const a = ara?.toLocaleLowerCase('tr');
      return bekle(d.cariler
        .filter((c) => c.firmaId === firmaId && (!a || c.unvan.toLocaleLowerCase('tr').includes(a) || c.kod.toLocaleLowerCase('tr').includes(a) || c.vergiNo === ara))
        .sort((x, y) => x.kod.localeCompare(y.kod)).map(cariGorunum));
    },
    async cari(firmaId, cariId) {
      izin(firmaId, 'cari.oku');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      const sirali = d.cariHareketler.filter((h) => h.cariId === cariId)
        .sort((x, y) => x.tarih.localeCompare(y.tarih) || x.zaman - y.zaman);
      let t = 0;
      const hareketler = sirali.map(({ cariId: _c, zaman: _z, ...h }) => ({ ...h, bakiye: (t += h.borc - h.alacak) })).reverse();
      return bekle({ ...cariGorunum(c), hareketler });
    },
    async cariEkle(firmaId, g) {
      izin(firmaId, 'cari.yaz');
      if (d.cariler.some((c) => c.firmaId === firmaId && c.kod === g.kod)) throw hata(409, 'cakisma', 'Bu kayıt zaten var.');
      if (g.vergiNo && !/^[0-9]{10,11}$/.test(g.vergiNo)) throw hata(400, 'gecersiz_girdi', 'Vergi no 10, TC kimlik no 11 haneli olmalı.');
      const c = { id: yeniId(), firmaId, kod: g.kod, tur: g.tur, unvan: g.unvan, vergiNo: g.vergiNo || null, vergiDairesi: g.vergiDairesi || null,
        telefon: g.telefon || null, eposta: g.eposta || null, adres: g.adres || null, riskLimiti: g.riskLimiti ?? null, aktif: true };
      d.cariler.push(c); kaydet();
      return bekle(cariGorunum(c));
    },
    async cariHareketEkle(firmaId, cariId, g) {
      izin(firmaId, 'cari.yaz');
      if (!d.cariler.some((x) => x.id === cariId && x.firmaId === firmaId)) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      if ((g.borc > 0) === (g.alacak > 0)) throw hata(400, 'gecersiz_girdi', 'Borç veya alacaktan yalnızca biri girilmeli.');
      const h = { id: yeniId(), cariId, tarih: g.tarih || gunOnce(0), belgeTuru: g.belgeTuru, belgeNo: g.belgeNo || null,
        aciklama: g.aciklama || null, borc: g.borc, alacak: g.alacak, zaman: Date.now() };
      d.cariHareketler.push(h); kaydet();
      const { cariId: _c, zaman: _z, ...r } = h;
      return bekle(r);
    },
    async urunler(firmaId) {
      izin(firmaId, 'stok.oku');
      return bekle(d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId)
        .sort((x, y) => x.kod.localeCompare(y.kod))
        .map((u) => ({ ...u, toplamStok: d.hareketler.filter((h) => h.urunId === u.id && h.firmaId === firmaId).reduce((t, h) => t + h.yon * h.miktar, 0) })));
    },
    async urunEkle(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      if (g.ortak && (!merkezMi() || d.firmalar.find((f) => f.id === firmaId)?.tur !== 'merkez')) {
        throw hata(403, 'yasak', 'Ortak ürünü yalnızca merkez, merkez firmasında tanımlar.');
      }
      if (d.urunler.some((u) => u.sahipFirmaId === firmaId && u.kod === g.kod)) throw hata(409, 'cakisma', 'Bu kayıt zaten var.');
      const u = { ...g, id: yeniId(), barkod: g.barkod || null, aktif: true, sahipFirmaId: firmaId };
      d.urunler.push(u); kaydet();
      return bekle({ ...u, toplamStok: 0 });
    },
    async depolar(firmaId) {
      izin(firmaId, 'stok.oku');
      return bekle(d.depolar.filter((x) => x.firmaId === firmaId).sort((x, y) => x.kod.localeCompare(y.kod)).map(({ firmaId: _f, ...x }) => ({
        ...x, subeAdi: d.subeler.find((s) => s.id === x.subeId)?.ad ?? null,
        urunSayisi: d.urunler.filter((u) => bakiye(x.id, u.id) > 0).length,
      })));
    },
    async depoEkle(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      if (d.depolar.some((x) => x.firmaId === firmaId && x.kod === g.kod)) throw hata(409, 'cakisma', 'Bu kayıt zaten var.');
      const x = { id: yeniId(), firmaId, kod: g.kod, ad: g.ad, aktif: true, subeId: g.subeId || null };
      d.depolar.push(x); kaydet();
      return bekle({ ...x, urunSayisi: 0 });
    },
    async subeler(firmaId) {
      izin(firmaId, 'sube.oku');
      return bekle(d.subeler.filter((s) => s.firmaId === firmaId).map(({ firmaId: _f, ...s }) => s));
    },
    async stok(firmaId, depoId) {
      izin(firmaId, 'stok.oku');
      const sonuc = d.depolar.filter((x) => x.firmaId === firmaId && (!depoId || x.id === depoId)).flatMap((x) =>
        d.urunler.filter((u) => d.hareketler.some((h) => h.depoId === x.id && h.urunId === u.id)).map((u) => {
          const miktar = bakiye(x.id, u.id);
          return { depoId: x.id, depoAdi: x.ad, urunId: u.id, urunKodu: u.kod, urunAdi: u.ad, birim: u.birim,
            miktar, kritikStok: u.kritikStok, kritik: u.kritikStok > 0 && miktar <= u.kritikStok };
        }));
      return bekle(sonuc);
    },
    async stokHareketleri(firmaId, f) {
      izin(firmaId, 'stok.oku');
      return bekle(d.hareketler
        .filter((h) => h.firmaId === firmaId && (!f?.depoId || h.depoId === f.depoId) && (!f?.urunId || h.urunId === f.urunId))
        .sort((x, y) => y.tarih.localeCompare(x.tarih)).slice(0, 200)
        .map(({ firmaId: _f, ...h }) => {
          const u = d.urunler.find((x) => x.id === h.urunId)!;
          return { ...h, depoAdi: d.depolar.find((x) => x.id === h.depoId)!.ad, urunAdi: u.ad, birim: u.birim };
        }));
    },
    async stokHareketEkle(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      firmaDeposu(firmaId, g.depoId); gorunurUrun(firmaId, g.urunId);
      if (!(g.miktar > 0)) throw hata(400, 'gecersiz_girdi', 'Miktar sıfırdan büyük olmalı.');
      const yon = ['acilis', 'giris', 'sayim_fazlasi'].includes(g.tur) ? 1 : -1;
      const sonra = hareketYaz(firmaId, { depoId: g.depoId, urunId: g.urunId, tur: g.tur, yon, miktar: g.miktar,
        birimMaliyet: g.birimMaliyet ?? null, lotNo: g.lotNo || null, skt: g.skt || null, belgeNo: g.belgeNo || null, aciklama: g.aciklama || null });
      kaydet();
      return bekle({ bakiye: sonra });
    },
    async transfer(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      firmaDeposu(firmaId, g.kaynakDepoId); firmaDeposu(firmaId, g.hedefDepoId); gorunurUrun(firmaId, g.urunId);
      if (g.kaynakDepoId === g.hedefDepoId) throw hata(400, 'gecersiz_girdi', 'Kaynak ve hedef depo aynı olamaz.');
      const ortak = { urunId: g.urunId, tur: 'transfer' as const, miktar: g.miktar, birimMaliyet: null, lotNo: null, skt: null, belgeNo: null, aciklama: g.aciklama || null };
      hareketYaz(firmaId, { ...ortak, depoId: g.kaynakDepoId, yon: -1 });
      hareketYaz(firmaId, { ...ortak, depoId: g.hedefDepoId, yon: 1 });
      kaydet();
      return bekle({});
    },
    async raporCalistir(t) {
      const h = raporTanimiDenetle(t);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      return bekle(raporuBellekteCalistir(t, raporKayitlari(t)));
    },
    async alanDegerleri(t, alan) {
      const kayitlar = raporKayitlari(t);
      return bekle([...new Set(kayitlar.map((k) => k[alan]).filter((v) => v != null).map(String))].sort((a, b) => a.localeCompare(b, 'tr')).slice(0, 200));
    },
    async raporlar() {
      firmaIdler();
      return bekle((d.raporlar ?? []).filter((r) => r.olusturan === oturum!.id || r.paylasim === 'ag')
        .map(({ olusturan, ...r }) => ({ ...r, benim: olusturan === oturum!.id })).sort((a, b) => a.ad.localeCompare(b.ad, 'tr')));
    },
    async raporKaydet(g) {
      firmaIdler();
      if (g.paylasim === 'ag' && !merkezMi()) throw hata(403, 'yasak', 'Ağ geneline yalnızca merkez paylaşabilir.');
      const { firmaIdler: _f, ...tanim } = g.tanim;
      const r = { id: yeniId(), ad: g.ad, tanim: tanim as RaporTanimi, paylasim: g.paylasim, benim: true, olusturan: oturum!.id, olusturanAdi: oturum!.adSoyad };
      d.raporlar = [...(d.raporlar ?? []), r]; kaydet();
      const { olusturan: _o, ...don } = r;
      return bekle(don);
    },
    async raporSil(id) {
      const r = d.raporlar?.find((x) => x.id === id && x.olusturan === oturum?.id);
      if (!r) throw hata(404, 'bulunamadi', 'Rapor bulunamadı.');
      d.raporlar = d.raporlar!.filter((x) => x !== r); kaydet();
      await bekle(null);
    },
    /**
     * Önizlemede model çağrılmaz: istek anahtar kelimelerle hazır raporlardan
     * birine ya da kritik stok listesine eşlenir ve yanıt bunu açıkça söyler.
     */
    async ajanSor(mesaj) {
      firmaIdler();
      const m = mesaj.toLocaleLowerCase('tr');
      const var_ = (...k: string[]) => k.some((x) => m.includes(x));
      const hazir = (ad: string) => HAZIR_RAPORLAR.find((h) => h.ad === ad)!;
      const adimlar: AjanAdimi[] = [];
      let yanit: string;
      let raporOnerisi: AjanYaniti['raporOnerisi'];
      let stokUyarilari: StokUyarisi[] | undefined;
      if (var_('kritik', 'azal', 'bit', 'sipariş', 'eksik')) {
        stokUyarilari = raporKayitlari({ veriSeti: 'anlik_stok', satirlar: [], sutunlar: [], degerler: ['miktar'], filtreler: [], gorunum: 'tablo' })
          .filter((k) => k.durum === 'Kritik')
          .map((k) => ({ firma: k.firma, depo: k.depo, urunKodu: k.urunKodu, urun: k.urun, birim: k.birim, miktar: k.miktar,
            kritikStok: d.urunler.find((u) => u.kod === k.urunKodu)!.kritikStok }) as StokUyarisi);
        adimlar.push({ ajan: 'stok', tur: 'arac', ad: 'kritik_stoklar', ozet: `${stokUyarilari.length} kalem` });
        yanit = stokUyarilari.length
          ? `Kritik seviyede ${stokUyarilari.length} kalem var:\n${stokUyarilari.map((u) => `• ${u.urun} (${u.depo}): ${u.miktar} ${u.birim}, kritik seviye ${u.kritikStok}`).join('\n')}`
          : 'Kritik seviyede ürün yok.';
      } else {
        const sec = var_('fire', 'zayi') ? 'Ürün bazında fire'
          : var_('cari', 'bakiye', 'borç', 'alacak', 'müşteri', 'tedarikçi') ? 'Cari bakiyeleri'
          : var_('günlük', 'tüketim', 'çıkış', 'trend') ? 'Günlük stok çıkışı'
          : var_('firma', 'şube', 'franchise', 'karşılaştır') && merkezMi() ? 'Firmalara göre stok (merkez)'
          : var_('stok', 'depo', 'ürün', 'rapor') ? 'Depo bazında anlık stok' : undefined;
        if (sec) {
          const h = hazir(sec);
          raporOnerisi = { baslik: h.ad, aciklama: 'Önizlemede hazır şablonlardan seçildi.', tanim: h.tanim };
          adimlar.push({ ajan: 'raporlama', tur: 'arac', ad: 'rapor_onerisi_sun', ozet: h.ad });
          yanit = `"${h.ad}" raporunu hazırladım. Tasarımcıda açıp alanları sürükleyerek değiştirebilirsiniz.`;
        } else {
          yanit = 'Size raporlar hazırlayabilir, kritik stokları ve sipariş ihtiyacını söyleyebilirim. Örneğin "ürün bazında fire raporu" ya da "hangi ürünler kritik seviyede?" diye sorun.';
        }
      }
      adimlar.push({ ajan: 'orkestrator', tur: 'yanit', ozet: yanit.slice(0, 200) });
      await new Promise((r) => setTimeout(r, 500));
      return bekle({ calismaId: yeniId(), yanit, raporOnerisi, stokUyarilari, adimlar, kullanim: { giris: 0, cikis: 0 }, onizleme: true });
    },
    async aktar(firmaId, tur, g) {
      izin(firmaId, tur === 'cari' ? 'cari.yaz' : 'stok.yaz');
      if (g.satirlar.length > 5000) throw hata(400, 'gecersiz_girdi', 'Tek seferde en fazla 5000 satır aktarılabilir.');
      if (tur === 'cari') {
        const mevcut = new Set(d.cariler.filter((c) => c.firmaId === firmaId).map((c) => c.kod.toLocaleUpperCase('tr')));
        const { gecerli, sonuc } = aktarimPlanla(g.satirlar, cariSatiriDogrula, mevcut);
        if (!g.kaydet || !gecerli.length) return bekle({ ...sonuc, kaydedildi: false });
        for (const { veri: v } of gecerli) {
          const id = yeniId();
          d.cariler.push({ id, firmaId, kod: v.kod, tur: v.tur, unvan: v.unvan, vergiNo: v.vergiNo ?? null, vergiDairesi: v.vergiDairesi ?? null,
            telefon: v.telefon ?? null, eposta: v.eposta ?? null, adres: v.adres ?? null, riskLimiti: v.riskLimiti ?? null, aktif: true });
          if (v.bakiye) d.cariHareketler.push({ id: yeniId(), cariId: id, tarih: gunOnce(0), belgeTuru: 'acilis', belgeNo: null,
            aciklama: 'Aktarım açılış bakiyesi', borc: Math.max(v.bakiye, 0), alacak: Math.max(-v.bakiye, 0), zaman: Date.now() });
        }
        kaydet();
        return bekle({ ...sonuc, kaydedildi: true });
      }
      const mevcut = new Set(d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId).map((u) => u.kod.toLocaleUpperCase('tr')));
      const { gecerli, sonuc } = aktarimPlanla(g.satirlar, urunSatiriDogrula, mevcut);
      if (!g.kaydet || !gecerli.length) return bekle({ ...sonuc, kaydedildi: false });
      if (gecerli.some((x) => x.veri.miktar)) {
        if (!g.depoId) throw hata(400, 'gecersiz_girdi', 'Açılış stoğu için bir depo seçilmeli.');
        firmaDeposu(firmaId, g.depoId);
      }
      for (const { veri: v } of gecerli) {
        const id = yeniId();
        d.urunler.push({ id, kod: v.kod, ad: v.ad, barkod: v.barkod ?? null, birim: v.birim, kdvOrani: v.kdvOrani, kritikStok: v.kritikStok,
          lotTakibi: false, sktTakibi: false, ortak: false, aktif: true, sahipFirmaId: firmaId });
        if (v.miktar) hareketYaz(firmaId, { depoId: g.depoId!, urunId: id, tur: 'acilis', yon: 1, miktar: v.miktar,
          birimMaliyet: v.birimMaliyet ?? null, lotNo: null, skt: null, belgeNo: null, aciklama: 'Aktarım açılış stoğu' });
      }
      kaydet();
      return bekle({ ...sonuc, kaydedildi: true });
    },
  };
}
