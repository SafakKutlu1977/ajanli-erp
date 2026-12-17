/**
 * Yönetim özeti (borç alacak toplu listesi ve yönetici göstergeleri).
 * Sunucu ve önizleme ham kayıtları verir; gruplama, yaşlandırma ve dönem karşılaştırmaları burada hesaplanır.
 *
 * İşaret kuralı: cari bakiye = borç - alacak. Artı bakiye cari bize borçlu (alacağımız), eksi bakiye biz borçluyuz.
 */

export type CariTuru = 'musteri' | 'tedarikci' | 'her_ikisi';

export interface YonetimCarisi { id: string; kod: string; unvan: string; tur: CariTuru; riskLimiti: number | null; borc: number; alacak: number }
export interface YonetimCariHareketi { cariId: string; tarih: string; belgeTuru: string; borc: number; alacak: number }
export interface YonetimFaturasi { yon: 'satis' | 'alis'; tip: 'SATIS' | 'IADE'; tarih: string; araToplam: number; durum: string }
export interface YonetimSiparisSatiri { siparisId: string; tur: 'satis' | 'satinalma'; durum: string; teslimTarihi: string | null; tutar: number; miktar: number; teslimMiktar: number }
export interface YonetimStoku { deger: number; kalem: number; kritik: number; eksi: number }

export interface YonetimGirdisi {
  bugun: string;
  cariler: YonetimCarisi[];
  cariHareketler: YonetimCariHareketi[];
  faturalar: YonetimFaturasi[];
  siparisSatirlari: YonetimSiparisSatiri[];
  sevkiyatDurumlari: string[];
  stok?: YonetimStoku | null;
}

export interface YonetimCariSatiri { id: string; kod: string; unvan: string; tutar: number; riskLimiti: number | null; riskAsimi: number | null; enEskiGun: number | null }
export interface YonetimGrubu { toplam: number; adet: number; satirlar: YonetimCariSatiri[] }
export interface DonemToplami { satis: number; alis: number; tahsilat: number; odeme: number }
/** Yaşlandırma kovaları: 0-30, 31-60, 61-90, 90+ gün. */
export type Yaslandirma = [number, number, number, number];

export interface YonetimOzeti {
  bugun: string;
  alacaklar: { musteriler: YonetimGrubu; tedarikciAvanslari: YonetimGrubu; toplam: number };
  borclar: { tedarikciler: YonetimGrubu; musteriAvanslari: YonetimGrubu; toplam: number };
  /** Alacaklar - borçlar. */
  fark: number;
  stok: YonetimStoku | null;
  /** Fark + stok değeri. */
  netDurum: number;
  yaslandirma: { alacak: Yaslandirma; borc: Yaslandirma };
  donem: { buAy: DonemToplami; gecenAy: DonemToplami; buYil: DonemToplami };
  siparisler: { satis: { adet: number; tutar: number; geciken: number }; satinalma: { adet: number; tutar: number; geciken: number } };
  sevkiyat: { bekleyen: number; yolda: number };
  efatura: { hatali: number; bekleyen: number };
  riskAsanlar: YonetimCariSatiri[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const gunFarki = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * İlk giren ilk kapanır varsayımıyla açık bakiyenin yaşı: bakiye en yeni borçlandırıcı kayıtlardan
 * geriye doğru karşılanır; karşılanan her parça kendi tarihinin kovasına düşer.
 */
export function yaslandir(bakiye: number, kayitlar: { tarih: string; tutar: number }[], bugun: string): { kovalar: Yaslandirma; enEskiGun: number | null } {
  const kovalar: Yaslandirma = [0, 0, 0, 0];
  let kalan = Math.abs(bakiye);
  let enEski: number | null = null;
  const sirali = [...kayitlar].sort((a, b) => b.tarih.localeCompare(a.tarih));
  for (const k of sirali) {
    if (kalan <= 0.004) break;
    const parca = Math.min(kalan, k.tutar);
    const gun = Math.max(0, gunFarki(k.tarih, bugun));
    kovalar[gun <= 30 ? 0 : gun <= 60 ? 1 : gun <= 90 ? 2 : 3] += parca;
    enEski = gun;
    kalan -= parca;
  }
  if (kalan > 0.004) kovalar[3] += kalan; // kaydı bulunamayan bakiye en eski kovaya
  return { kovalar: kovalar.map(r2) as Yaslandirma, enEskiGun: enEski };
}

function bosGrup(): YonetimGrubu { return { toplam: 0, adet: 0, satirlar: [] }; }
function grubaEkle(g: YonetimGrubu, s: YonetimCariSatiri) { g.satirlar.push(s); g.toplam = r2(g.toplam + s.tutar); g.adet++; }

export function yonetimOzeti(g: YonetimGirdisi): YonetimOzeti {
  const hareketler = new Map<string, YonetimCariHareketi[]>();
  for (const h of g.cariHareketler) {
    const l = hareketler.get(h.cariId) ?? [];
    l.push(h); hareketler.set(h.cariId, l);
  }
  const alacaklar = { musteriler: bosGrup(), tedarikciAvanslari: bosGrup(), toplam: 0 };
  const borclar = { tedarikciler: bosGrup(), musteriAvanslari: bosGrup(), toplam: 0 };
  const yasA: Yaslandirma = [0, 0, 0, 0]; const yasB: Yaslandirma = [0, 0, 0, 0];
  const riskAsanlar: YonetimCariSatiri[] = [];
  for (const c of g.cariler) {
    const bakiye = r2(c.borc - c.alacak);
    if (Math.abs(bakiye) < 0.005) continue;
    const hs = hareketler.get(c.id) ?? [];
    const { kovalar, enEskiGun } = bakiye > 0
      ? yaslandir(bakiye, hs.filter((h) => h.borc > 0).map((h) => ({ tarih: h.tarih, tutar: h.borc })), g.bugun)
      : yaslandir(bakiye, hs.filter((h) => h.alacak > 0).map((h) => ({ tarih: h.tarih, tutar: h.alacak })), g.bugun);
    const riskAsimi = bakiye > 0 && c.riskLimiti != null && c.riskLimiti > 0 && bakiye > c.riskLimiti ? r2(bakiye - c.riskLimiti) : null;
    const satir: YonetimCariSatiri = { id: c.id, kod: c.kod, unvan: c.unvan, tutar: Math.abs(bakiye), riskLimiti: c.riskLimiti, riskAsimi, enEskiGun };
    if (bakiye > 0) {
      grubaEkle(c.tur === 'tedarikci' ? alacaklar.tedarikciAvanslari : alacaklar.musteriler, satir);
      kovalar.forEach((v, i) => { yasA[i] += v; });
      if (riskAsimi) riskAsanlar.push(satir);
    } else {
      grubaEkle(c.tur === 'musteri' ? borclar.musteriAvanslari : borclar.tedarikciler, satir);
      kovalar.forEach((v, i) => { yasB[i] += v; });
    }
  }
  for (const grup of [alacaklar.musteriler, alacaklar.tedarikciAvanslari, borclar.tedarikciler, borclar.musteriAvanslari]) {
    grup.satirlar.sort((a, b) => b.tutar - a.tutar);
  }
  alacaklar.toplam = r2(alacaklar.musteriler.toplam + alacaklar.tedarikciAvanslari.toplam);
  borclar.toplam = r2(borclar.tedarikciler.toplam + borclar.musteriAvanslari.toplam);
  const fark = r2(alacaklar.toplam - borclar.toplam);

  // Dönemler
  const [y, a] = g.bugun.split('-').map(Number);
  const ay = (yil: number, ayNo: number) => `${yil}-${String(ayNo).padStart(2, '0')}`;
  const buAy = ay(y, a); const gecenAy = a === 1 ? ay(y - 1, 12) : ay(y, a - 1); const buYil = String(y);
  const bos = (): DonemToplami => ({ satis: 0, alis: 0, tahsilat: 0, odeme: 0 });
  const donem = { buAy: bos(), gecenAy: bos(), buYil: bos() };
  const ekle = (tarih: string, alan: keyof DonemToplami, tutar: number) => {
    if (tarih.startsWith(buAy)) donem.buAy[alan] += tutar;
    if (tarih.startsWith(gecenAy)) donem.gecenAy[alan] += tutar;
    if (tarih.startsWith(buYil)) donem.buYil[alan] += tutar;
  };
  for (const f of g.faturalar) {
    if (f.durum === 'iptal') continue;
    const isaret = f.tip === 'IADE' ? -1 : 1;
    ekle(f.tarih, f.yon === 'satis' ? 'satis' : 'alis', isaret * f.araToplam);
  }
  for (const h of g.cariHareketler) {
    if (h.belgeTuru === 'tahsilat') ekle(h.tarih, 'tahsilat', h.alacak);
    if (h.belgeTuru === 'odeme') ekle(h.tarih, 'odeme', h.borc);
  }
  for (const d of Object.values(donem)) for (const k of Object.keys(d) as (keyof DonemToplami)[]) d[k] = r2(d[k]);

  // Açık siparişler (KDV hariç kalan tutar)
  const sip = { satis: { adet: 0, tutar: 0, geciken: 0 }, satinalma: { adet: 0, tutar: 0, geciken: 0 } };
  const sayilan = new Set<string>(); const geciken = new Set<string>();
  for (const s of g.siparisSatirlari) {
    if (s.durum !== 'onaylandi' && s.durum !== 'kismi') continue;
    const kalan = s.miktar - s.teslimMiktar;
    if (kalan <= 0) continue;
    const hedef = sip[s.tur];
    hedef.tutar += s.miktar > 0 ? s.tutar * (kalan / s.miktar) : 0;
    if (!sayilan.has(s.siparisId)) { sayilan.add(s.siparisId); hedef.adet++; }
    if (s.teslimTarihi && s.teslimTarihi < g.bugun && !geciken.has(s.siparisId)) { geciken.add(s.siparisId); hedef.geciken++; }
  }
  sip.satis.tutar = r2(sip.satis.tutar); sip.satinalma.tutar = r2(sip.satinalma.tutar);

  const stok = g.stok ?? null;
  return {
    bugun: g.bugun, alacaklar, borclar, fark, stok, netDurum: r2(fark + (stok?.deger ?? 0)),
    yaslandirma: { alacak: yasA.map(r2) as Yaslandirma, borc: yasB.map(r2) as Yaslandirma },
    donem, siparisler: sip,
    sevkiyat: { bekleyen: g.sevkiyatDurumlari.filter((d) => d === 'planlandi' || d === 'toplandi').length, yolda: g.sevkiyatDurumlari.filter((d) => d === 'yolda').length },
    efatura: { hatali: g.faturalar.filter((f) => f.durum === 'hata' || f.durum === 'red').length, bekleyen: g.faturalar.filter((f) => f.durum === 'gonderiliyor').length },
    riskAsanlar: riskAsanlar.sort((a, b) => (b.riskAsimi ?? 0) - (a.riskAsimi ?? 0)),
  };
}

/* ------------------------------------------------------------------ Ürün kârlılığı */

export type KarlilikDonemi = 'buAy' | 'gecenAy' | 'son3Ay' | 'buYil';
export interface KarlilikSatisi { urunId: string; /** Ana birime çevrilmiş miktar; iadede eksi. */ miktar: number; /** KDV hariç tutar; iadede eksi. */ tutar: number }
export interface KarlilikUrunu { id: string; kod: string; ad: string; birim: string; kategori?: string | null; birimMaliyet: number | null; stok: number }
export interface KarlilikSatiri {
  urunId: string; kod: string; ad: string; birim: string; kategori: string | null;
  satisMiktari: number; satisTutari: number; ortalamaSatisFiyati: number | null;
  birimMaliyet: number | null; maliyetTutari: number | null;
  kar: number | null; /** Kâr / satış, yüzde. */ marj: number | null; /** Kâr / maliyet, yüzde. */ karOrani: number | null;
  stok: number; /** Satış hızına göre stoğun kaç gün yeteceği. */ stokGunu: number | null;
}
export interface UrunKarliligi {
  donem: KarlilikDonemi; baslangic: string; bitis: string;
  satirlar: KarlilikSatiri[];
  toplam: { satisTutari: number; maliyetTutari: number; kar: number; marj: number | null; karOrani: number | null; maliyetsizKalem: number; zararKalem: number };
}

/** Dönemin ilk ve son günü (son gün bugünü geçmez). */
export function karlilikAraligi(bugun: string, donem: KarlilikDonemi): { baslangic: string; bitis: string } {
  const [y, a] = bugun.split('-').map(Number);
  const iso = (yil: number, ay: number, gun: number) => new Date(Date.UTC(yil, ay - 1, gun)).toISOString().slice(0, 10);
  if (donem === 'gecenAy') return { baslangic: iso(y, a - 1, 1), bitis: iso(y, a, 0) };
  if (donem === 'son3Ay') return { baslangic: iso(y, a - 2, 1), bitis: bugun };
  if (donem === 'buYil') return { baslangic: `${y}-01-01`, bitis: bugun };
  return { baslangic: iso(y, a, 1), bitis: bugun };
}

export function urunKarliligi(g: { bugun: string; donem: KarlilikDonemi; satislar: KarlilikSatisi[]; urunler: KarlilikUrunu[] }): UrunKarliligi {
  const { baslangic, bitis } = karlilikAraligi(g.bugun, g.donem);
  const gunSayisi = Math.max(1, gunFarki(baslangic, bitis) + 1);
  const top = new Map<string, { miktar: number; tutar: number }>();
  for (const s of g.satislar) {
    const t = top.get(s.urunId) ?? { miktar: 0, tutar: 0 };
    t.miktar += s.miktar; t.tutar += s.tutar; top.set(s.urunId, t);
  }
  const yuzde = (pay: number, payda: number) => (payda > 0 ? r2((pay / payda) * 100) : null);
  const satirlar: KarlilikSatiri[] = [];
  for (const u of g.urunler) {
    const t = top.get(u.id);
    if (!t || (Math.abs(t.miktar) < 1e-9 && Math.abs(t.tutar) < 0.005)) continue;
    const miktar = Math.round(t.miktar * 1000) / 1000; const tutar = r2(t.tutar);
    const maliyetTutari = u.birimMaliyet === null ? null : r2(miktar * u.birimMaliyet);
    const kar = maliyetTutari === null ? null : r2(tutar - maliyetTutari);
    const gunluk = miktar / gunSayisi;
    satirlar.push({
      urunId: u.id, kod: u.kod, ad: u.ad, birim: u.birim, kategori: u.kategori ?? null,
      satisMiktari: miktar, satisTutari: tutar, ortalamaSatisFiyati: miktar > 0 ? Math.round((tutar / miktar) * 10000) / 10000 : null,
      birimMaliyet: u.birimMaliyet, maliyetTutari, kar,
      marj: kar === null ? null : yuzde(kar, tutar), karOrani: kar === null || maliyetTutari === null ? null : yuzde(kar, maliyetTutari),
      stok: u.stok, stokGunu: gunluk > 0 ? Math.floor(Math.max(0, u.stok) / gunluk) : null,
    });
  }
  satirlar.sort((a, b) => (b.kar ?? -Infinity) - (a.kar ?? -Infinity) || b.satisTutari - a.satisTutari);
  const satisTutari = r2(satirlar.reduce((s, x) => s + x.satisTutari, 0));
  const maliyetli = satirlar.filter((x) => x.kar !== null);
  const maliyetTutari = r2(maliyetli.reduce((s, x) => s + (x.maliyetTutari ?? 0), 0));
  const kar = r2(maliyetli.reduce((s, x) => s + (x.kar ?? 0), 0));
  const maliyetliSatis = maliyetli.reduce((s, x) => s + x.satisTutari, 0);
  return {
    donem: g.donem, baslangic, bitis, satirlar,
    toplam: { satisTutari, maliyetTutari, kar, marj: yuzde(kar, maliyetliSatis), karOrani: yuzde(kar, maliyetTutari),
      maliyetsizKalem: satirlar.length - maliyetli.length, zararKalem: satirlar.filter((x) => (x.kar ?? 0) < 0).length },
  };
}
