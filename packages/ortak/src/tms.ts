/**
 * Taşıma yönetimi (TMS) iş kuralları: sefer ve durak durumları, mesafe ve rota optimizasyonu,
 * tahmini varış saatleri, yükleme planı ve kapasite denetimi, navlun tarifesi, sefer maliyeti
 * ve maliyetin sevkiyatlara dağıtımı, araç/şoför belge süresi uyarıları.
 */

export type SeferDurumu = 'planlandi' | 'yukleniyor' | 'yolda' | 'tamamlandi' | 'iptal';
export const SEFER_DURUMLARI: Record<SeferDurumu, string> = {
  planlandi: 'Planlandı', yukleniyor: 'Yükleniyor', yolda: 'Yolda', tamamlandi: 'Tamamlandı', iptal: 'İptal',
};
export type DurakDurumu = 'bekliyor' | 'vardi' | 'teslim_edildi' | 'teslim_edilemedi';
export const DURAK_DURUMLARI: Record<DurakDurumu, string> = {
  bekliyor: 'Bekliyor', vardi: 'Adreste', teslim_edildi: 'Teslim edildi', teslim_edilemedi: 'Teslim edilemedi',
};
export const TESLIM_EDILEMEDI_NEDENLERI = [
  'Alıcı adreste yok', 'Adres bulunamadı', 'Alıcı teslim almayı reddetti', 'İşyeri kapalı', 'Hasarlı ürün', 'Eksik ürün', 'Zaman yetmedi', 'Diğer',
] as const;
export type AracSahiplik = 'oz' | 'kiralik' | 'taseron';
export const ARAC_SAHIPLIK: Record<AracSahiplik, string> = { oz: 'Öz mal', kiralik: 'Kiralık', taseron: 'Taşeron (nakliyeci)' };
export const ARAC_TIPLERI = ['Panelvan', 'Kamyonet', 'Kamyon', 'Tır', 'Frigorifik kamyon', 'Frigorifik kamyonet', 'Motosiklet', 'Otomobil'] as const;
export const EHLIYET_SINIFLARI = ['B', 'BE', 'C1', 'C1E', 'C', 'CE', 'D1', 'D', 'A2', 'A'] as const;
export type SeferOlayTuru = 'cikis' | 'konum' | 'varis' | 'teslim' | 'teslim_edilemedi' | 'not' | 'ariza' | 'donus';
export const SEFER_OLAY_TURLERI: Record<SeferOlayTuru, string> = {
  cikis: 'Depodan çıkış', konum: 'Konum bildirimi', varis: 'Adrese varış', teslim: 'Teslim', teslim_edilemedi: 'Teslim edilemedi',
  not: 'Not', ariza: 'Arıza / gecikme', donus: 'Depoya dönüş',
};
export type MasrafTuru = 'yakit' | 'otoyol' | 'kopru' | 'otopark' | 'konaklama' | 'harcirah' | 'bakim' | 'navlun' | 'diger';
export const MASRAF_TURLERI: Record<MasrafTuru, string> = {
  yakit: 'Yakıt', otoyol: 'Otoyol (HGS/OGS)', kopru: 'Köprü', otopark: 'Otopark', konaklama: 'Konaklama', harcirah: 'Harcırah',
  bakim: 'Bakım / onarım', navlun: 'Taşeron navlunu', diger: 'Diğer',
};
export type DagitimYontemi = 'agirlik' | 'desi' | 'esit' | 'mesafe';
export const DAGITIM_YONTEMLERI: Record<DagitimYontemi, string> = {
  agirlik: 'Ağırlığa göre', desi: 'Desiye göre', esit: 'Durak başına eşit', mesafe: 'Durak mesafesine göre',
};

export const seferNo = (yil: number, sira: number) => `SFR-${yil}-${String(sira).padStart(5, '0')}`;

const yuvarla2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const yuvarla1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;

// ------------------------------------------------------------------ Konum ve mesafe

export interface Konum { enlem: number; boylam: number }

/** İl merkezlerinin yaklaşık koordinatları; adresin kendi koordinatı yoksa mesafe tahmini için. */
export const IL_MERKEZLERI: Record<string, Konum> = Object.fromEntries(([
  ['Adana', 37.00, 35.32], ['Adıyaman', 37.76, 38.28], ['Afyonkarahisar', 38.76, 30.54], ['Ağrı', 39.72, 43.05], ['Amasya', 40.65, 35.83],
  ['Ankara', 39.93, 32.86], ['Antalya', 36.89, 30.71], ['Artvin', 41.18, 41.82], ['Aydın', 37.85, 27.85], ['Balıkesir', 39.65, 27.88],
  ['Bilecik', 40.14, 29.98], ['Bingöl', 38.88, 40.50], ['Bitlis', 38.40, 42.11], ['Bolu', 40.74, 31.61], ['Burdur', 37.72, 30.29],
  ['Bursa', 40.19, 29.06], ['Çanakkale', 40.15, 26.41], ['Çankırı', 40.60, 33.62], ['Çorum', 40.55, 34.95], ['Denizli', 37.78, 29.09],
  ['Diyarbakır', 37.91, 40.24], ['Edirne', 41.68, 26.56], ['Elazığ', 38.67, 39.22], ['Erzincan', 39.75, 39.49], ['Erzurum', 39.90, 41.27],
  ['Eskişehir', 39.78, 30.52], ['Gaziantep', 37.07, 37.38], ['Giresun', 40.91, 38.39], ['Gümüşhane', 40.46, 39.48], ['Hakkari', 37.58, 43.74],
  ['Hatay', 36.20, 36.16], ['Isparta', 37.76, 30.55], ['Mersin', 36.81, 34.64], ['İstanbul', 41.01, 28.98], ['İzmir', 38.42, 27.14],
  ['Kars', 40.60, 43.10], ['Kastamonu', 41.38, 33.78], ['Kayseri', 38.73, 35.49], ['Kırklareli', 41.73, 27.22], ['Kırşehir', 39.15, 34.16],
  ['Kocaeli', 40.77, 29.92], ['Konya', 37.87, 32.48], ['Kütahya', 39.42, 29.98], ['Malatya', 38.35, 38.31], ['Manisa', 38.61, 27.43],
  ['Kahramanmaraş', 37.58, 36.94], ['Mardin', 37.31, 40.74], ['Muğla', 37.22, 28.36], ['Muş', 38.75, 41.51], ['Nevşehir', 38.62, 34.71],
  ['Niğde', 37.97, 34.68], ['Ordu', 40.98, 37.88], ['Rize', 41.02, 40.52], ['Sakarya', 40.78, 30.40], ['Samsun', 41.29, 36.33],
  ['Siirt', 37.93, 41.94], ['Sinop', 42.03, 35.15], ['Sivas', 39.75, 37.02], ['Tekirdağ', 40.98, 27.51], ['Tokat', 40.31, 36.55],
  ['Trabzon', 41.00, 39.72], ['Tunceli', 39.11, 39.55], ['Şanlıurfa', 37.16, 38.79], ['Uşak', 38.68, 29.41], ['Van', 38.49, 43.38],
  ['Yozgat', 39.82, 34.81], ['Zonguldak', 41.45, 31.79], ['Aksaray', 38.37, 34.03], ['Bayburt', 40.26, 40.23], ['Karaman', 37.18, 33.22],
  ['Kırıkkale', 39.85, 33.51], ['Batman', 37.88, 41.13], ['Şırnak', 37.52, 42.46], ['Bartın', 41.63, 32.34], ['Ardahan', 41.11, 42.70],
  ['Iğdır', 39.92, 44.04], ['Yalova', 40.65, 29.27], ['Karabük', 41.20, 32.62], ['Kilis', 36.72, 37.12], ['Osmaniye', 37.07, 36.25],
  ['Düzce', 40.84, 31.16],
] as [string, number, number][]).map(([ad, enlem, boylam]) => [ad, { enlem, boylam }]));

const ilAnahtari = (s: string) => s.trim().toLocaleLowerCase('tr').replace(/[^a-zçğıöşü]/g, '');
const IL_DIZINI = new Map(Object.entries(IL_MERKEZLERI).map(([ad, k]) => [ilAnahtari(ad), k]));
IL_DIZINI.set(ilAnahtari('Afyon'), IL_MERKEZLERI.Afyonkarahisar);
IL_DIZINI.set(ilAnahtari('İçel'), IL_MERKEZLERI.Mersin);
IL_DIZINI.set(ilAnahtari('Antakya'), IL_MERKEZLERI.Hatay);
IL_DIZINI.set(ilAnahtari('İzmit'), IL_MERKEZLERI.Kocaeli);
IL_DIZINI.set(ilAnahtari('Adapazarı'), IL_MERKEZLERI.Sakarya);
IL_DIZINI.set(ilAnahtari('Maraş'), IL_MERKEZLERI.Kahramanmaraş);
IL_DIZINI.set(ilAnahtari('Urfa'), IL_MERKEZLERI.Şanlıurfa);

export const koordinatGecerli = (enlem: unknown, boylam: unknown) =>
  typeof enlem === 'number' && typeof boylam === 'number' && Number.isFinite(enlem) && Number.isFinite(boylam)
  && Math.abs(enlem) <= 90 && Math.abs(boylam) <= 180 && !(enlem === 0 && boylam === 0);

/** Noktanın konumu: kendi koordinatı, yoksa ilinin merkezi. `yaklasik` il merkezinden geldiğini söyler. */
export function konumBul(n: { enlem?: number | null; boylam?: number | null; il?: string | null }): (Konum & { yaklasik: boolean }) | undefined {
  if (koordinatGecerli(n.enlem, n.boylam)) return { enlem: n.enlem!, boylam: n.boylam!, yaklasik: false };
  const k = n.il ? IL_DIZINI.get(ilAnahtari(n.il)) : undefined;
  return k ? { ...k, yaklasik: true } : undefined;
}

/** Kuş uçuşu mesafe (km), haversine. */
export function kusUcusuKm(a: Konum, b: Konum): number {
  const R = 6371.0088;
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(b.enlem - a.enlem); const dLon = r(b.boylam - a.boylam);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.enlem)) * Math.cos(r(b.enlem)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface RotaAyari {
  /** Kuş uçuşunu karayoluna çeviren katsayı (Türkiye ortalaması ~1,3). */
  yolKatsayisi: number;
  ortalamaHizKmh: number;
  /** Her durakta boşaltma/teslim süresi. */
  durakSuresiDk: number;
  /** Aynı ilde il merkezine düşen iki yaklaşık nokta arası varsayılan mesafe. */
  ilIciKm: number;
}
export const VARSAYILAN_ROTA_AYARI: RotaAyari = { yolKatsayisi: 1.3, ortalamaHizKmh: 50, durakSuresiDk: 15, ilIciKm: 12 };

/** İki nokta arası tahmini karayolu mesafesi. */
export function yolKm(a: Konum & { yaklasik?: boolean }, b: Konum & { yaklasik?: boolean }, ayar: RotaAyari = VARSAYILAN_ROTA_AYARI): number {
  const k = kusUcusuKm(a, b) * ayar.yolKatsayisi;
  // İl merkezine yuvarlanan iki nokta aynı yere düşer; il içi mesafe kadar varsayılır.
  if ((a.yaklasik || b.yaklasik) && k < ayar.ilIciKm) return ayar.ilIciKm;
  return k;
}

export interface RotaNoktasi { id: string; enlem?: number | null; boylam?: number | null; il?: string | null }

/**
 * Rota optimizasyonu (gezgin satıcı yaklaşımı): en yakın komşu ile başlangıç rotası, ardından
 * 2-opt iyileştirmesi. Depodan çıkar; `donus` açıksa depoya döner. Konumu bulunamayan duraklar
 * sona, verildikleri sırayla eklenir.
 */
export function rotaOptimize(depo: RotaNoktasi, duraklar: RotaNoktasi[], s: { donus?: boolean; ayar?: RotaAyari } = {}): { sira: string[]; konumsuz: string[] } {
  const ayar = s.ayar ?? VARSAYILAN_ROTA_AYARI;
  const d0 = konumBul(depo);
  const konumlu = duraklar.map((d) => ({ id: d.id, k: konumBul(d) })).filter((x): x is { id: string; k: Konum & { yaklasik: boolean } } => !!x.k);
  const konumsuz = duraklar.filter((d) => !konumlu.some((x) => x.id === d.id)).map((d) => d.id);
  if (!d0 || konumlu.length < 2) return { sira: [...konumlu.map((x) => x.id), ...konumsuz], konumsuz };
  const noktalar = [d0, ...konumlu.map((x) => x.k)];
  const n = noktalar.length;
  const m: number[][] = noktalar.map((a) => noktalar.map((b) => (a === b ? 0 : yolKm(a, b, ayar))));
  // En yakın komşu
  const yol = [0]; const ziyaret = new Set([0]);
  while (yol.length < n) {
    const son = yol[yol.length - 1];
    let en = -1;
    for (let j = 1; j < n; j++) if (!ziyaret.has(j) && (en < 0 || m[son][j] < m[son][en])) en = j;
    yol.push(en); ziyaret.add(en);
  }
  const uzunluk = (p: number[]) => p.reduce((t, x, i) => t + (i ? m[p[i - 1]][x] : 0), 0) + (s.donus ? m[p[p.length - 1]][0] : 0);
  // 2-opt
  let iyi = true; let tur = 0;
  while (iyi && tur++ < 200) {
    iyi = false;
    for (let i = 1; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const yeni = [...yol.slice(0, i), ...yol.slice(i, k + 1).reverse(), ...yol.slice(k + 1)];
        if (uzunluk(yeni) + 1e-9 < uzunluk(yol)) { yol.splice(0, n, ...yeni); iyi = true; }
      }
    }
  }
  return { sira: [...yol.slice(1).map((i) => konumlu[i - 1].id), ...konumsuz], konumsuz };
}

export interface RotaBacagi { id: string; mesafeKm: number | null; varisDk: number | null; yaklasik: boolean }

/**
 * Verilen sıradaki duraklar için bacak mesafeleri, depodan çıkıştan itibaren tahmini varış dakikası,
 * toplam km ve süre. Durak süresi her duraktan sonra eklenir.
 */
export function rotaOzeti(depo: RotaNoktasi, duraklar: RotaNoktasi[], s: { donus?: boolean; ayar?: RotaAyari } = {}) {
  const ayar = s.ayar ?? VARSAYILAN_ROTA_AYARI;
  let onceki = konumBul(depo);
  const ilk = onceki;
  let km = 0; let dk = 0; let eksik = 0;
  const bacaklar: RotaBacagi[] = duraklar.map((d) => {
    const k = konumBul(d);
    if (!k || !onceki) { eksik++; if (k) onceki = k; return { id: d.id, mesafeKm: null, varisDk: null, yaklasik: true }; }
    const b = yolKm(onceki, k, ayar);
    km += b; dk += (b / ayar.ortalamaHizKmh) * 60;
    const varis = Math.round(dk);
    dk += ayar.durakSuresiDk;
    const yaklasik = k.yaklasik || onceki.yaklasik;
    onceki = k;
    return { id: d.id, mesafeKm: yuvarla1(b), varisDk: varis, yaklasik };
  });
  let donusKm = 0;
  if (s.donus && onceki && ilk && duraklar.length) { donusKm = yolKm(onceki, ilk, ayar); km += donusKm; dk += (donusKm / ayar.ortalamaHizKmh) * 60; }
  return { bacaklar, toplamKm: yuvarla1(km), donusKm: yuvarla1(donusKm), toplamDk: Math.round(dk), konumsuzDurak: eksik };
}

/** Dakika → "2 sa 15 dk". */
export function sureYaz(dk: number | null | undefined): string {
  if (dk == null) return '';
  const s = Math.floor(dk / 60); const d = Math.round(dk % 60);
  return s ? `${s} sa${d ? ` ${d} dk` : ''}` : `${d} dk`;
}

// ------------------------------------------------------------------ Yük ve kapasite

/** Stok kartındaki kargo ölçülerinden birim ağırlık (kg), hacim (m³) ve desi. */
export function birimOlcu(e: { agirlikKg?: number | null; enCm?: number | null; boyCm?: number | null; yukseklikCm?: number | null } | null | undefined) {
  const kg = Number(e?.agirlikKg) || 0;
  const en = Number(e?.enCm) || 0; const boy = Number(e?.boyCm) || 0; const yuk = Number(e?.yukseklikCm) || 0;
  const hacimCm3 = en * boy * yuk;
  return { kg, m3: hacimCm3 / 1_000_000, desi: hacimCm3 / 3000, olcuVar: kg > 0 || hacimCm3 > 0 };
}

export interface YukDuragi { id: string; kg: number; m3: number; desi: number; palet?: number }
export interface AracKapasitesi { kapasiteKg?: number | null; kapasiteM3?: number | null; kapasitePalet?: number | null }

/**
 * Yükleme planı: toplam yük, kapasite kullanım oranları ve aşımlar. Yükleme sırası teslim
 * sırasının tersidir (ilk teslim edilecek yük kapıya en yakın, en son yüklenir).
 */
export function yuklemePlani(duraklar: YukDuragi[], a: AracKapasitesi) {
  const kg = yuvarla2(duraklar.reduce((t, d) => t + d.kg, 0));
  const m3 = Math.round(duraklar.reduce((t, d) => t + d.m3, 0) * 1000) / 1000;
  const desi = yuvarla1(duraklar.reduce((t, d) => t + d.desi, 0));
  const palet = duraklar.reduce((t, d) => t + (d.palet ?? 0), 0);
  const oran = (x: number, k?: number | null) => (k && k > 0 ? yuvarla1((x / k) * 100) : null);
  const asimlar: string[] = [];
  if (a.kapasiteKg && kg > a.kapasiteKg + 1e-9) asimlar.push(`Ağırlık ${kg} kg, araç kapasitesi ${a.kapasiteKg} kg.`);
  if (a.kapasiteM3 && m3 > a.kapasiteM3 + 1e-9) asimlar.push(`Hacim ${m3} m³, araç kapasitesi ${a.kapasiteM3} m³.`);
  if (a.kapasitePalet && palet > a.kapasitePalet) asimlar.push(`${palet} palet, araç kapasitesi ${a.kapasitePalet} palet.`);
  return {
    kg, m3, desi, palet, kgOran: oran(kg, a.kapasiteKg), m3Oran: oran(m3, a.kapasiteM3), paletOran: oran(palet, a.kapasitePalet),
    asimlar, yuklemeSirasi: [...duraklar].reverse().map((d) => d.id),
  };
}

// ------------------------------------------------------------------ Navlun ve maliyet

export interface NavlunTarifesi {
  sabitUcret: number; kmUcreti: number; kgUcreti: number; desiUcreti: number; durakUcreti: number; asgariUcret: number;
}
export interface NavlunGirdisi { km: number; kg: number; desi: number; durak: number }

/** Taşeron/navlun tarifesiyle sefer bedeli: sabit + km + kg + desi + durak, en az asgari ücret. */
export function navlunHesapla(t: NavlunTarifesi, g: NavlunGirdisi) {
  const kalemler = {
    sabit: yuvarla2(t.sabitUcret), km: yuvarla2(t.kmUcreti * g.km), kg: yuvarla2(t.kgUcreti * g.kg),
    desi: yuvarla2(t.desiUcreti * g.desi), durak: yuvarla2(t.durakUcreti * g.durak),
  };
  const ara = yuvarla2(Object.values(kalemler).reduce((a, b) => a + b, 0));
  return { kalemler, araToplam: ara, asgariUygulandi: ara < t.asgariUcret, tutar: yuvarla2(Math.max(ara, t.asgariUcret)) };
}

export interface SeferMaliyetGirdisi {
  km: number;
  /** l/100 km; yakıt masrafı girilmemişse tahmin için. */
  yakitTuketimi?: number | null;
  yakitFiyati?: number | null;
  masraflar: { tur: MasrafTuru; tutar: number; litre?: number | null }[];
  /** Taşeron navlunu (tarife ile hesaplanan). Masraflarda 'navlun' girilmişse o kullanılır. */
  navlun?: number | null;
}

/**
 * Sefer maliyeti. Yakıt masrafı girilmişse gerçek tutar, girilmemişse km × tüketim × fiyat tahmini kullanılır.
 * Taşeron navlunu masraflarda yoksa tarifeden gelen tutar eklenir.
 */
export function seferMaliyeti(g: SeferMaliyetGirdisi) {
  const tur: Record<MasrafTuru, number> = { yakit: 0, otoyol: 0, kopru: 0, otopark: 0, konaklama: 0, harcirah: 0, bakim: 0, navlun: 0, diger: 0 };
  for (const m of g.masraflar) tur[m.tur] = yuvarla2(tur[m.tur] + m.tutar);
  const yakitGercek = g.masraflar.some((m) => m.tur === 'yakit');
  let yakitTahmini = false;
  if (!yakitGercek && g.yakitTuketimi && g.yakitFiyati && g.km > 0) {
    tur.yakit = yuvarla2((g.km * g.yakitTuketimi / 100) * g.yakitFiyati);
    yakitTahmini = true;
  }
  if (!g.masraflar.some((m) => m.tur === 'navlun') && g.navlun) tur.navlun = yuvarla2(g.navlun);
  const toplam = yuvarla2(Object.values(tur).reduce((a, b) => a + b, 0));
  const litre = g.masraflar.filter((m) => m.tur === 'yakit').reduce((t, m) => t + (m.litre ?? 0), 0);
  return {
    kalemler: tur, toplam, yakitTahmini,
    kmBasina: g.km > 0 ? yuvarla2(toplam / g.km) : null,
    gercekTuketim: litre > 0 && g.km > 0 ? yuvarla1((litre / g.km) * 100) : null,
  };
}

/** Toplam maliyeti duraklara dağıtır; kuruş farkı en büyük paya eklenir. Ölçü yoksa eşit dağıtılır. */
export function maliyetDagit(toplam: number, duraklar: { id: string; kg: number; desi: number; mesafeKm?: number | null }[], yontem: DagitimYontemi): Record<string, number> {
  if (!duraklar.length) return {};
  const agirlik = (d: typeof duraklar[number]) => yontem === 'agirlik' ? d.kg : yontem === 'desi' ? d.desi : yontem === 'mesafe' ? (d.mesafeKm ?? 0) : 1;
  let pay = duraklar.map(agirlik);
  if (pay.reduce((a, b) => a + b, 0) <= 0) pay = duraklar.map(() => 1);
  const t = pay.reduce((a, b) => a + b, 0);
  const kurus = Math.round(toplam * 100);
  const dagitilan = pay.map((p) => Math.floor((kurus * p) / t));
  let fark = kurus - dagitilan.reduce((a, b) => a + b, 0);
  const sira = pay.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p);
  for (let j = 0; fark > 0; j = (j + 1) % sira.length, fark--) dagitilan[sira[j].i]++;
  return Object.fromEntries(duraklar.map((d, i) => [d.id, dagitilan[i] / 100]));
}

// ------------------------------------------------------------------ Belge süreleri

export interface BelgeUyarisi { kaynak: string; belge: string; bitis: string; kalanGun: number; durum: 'gecti' | 'yaklasiyor' }

const gunFarki = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Muayene, sigorta, kasko, ehliyet, SRC, psikoteknik gibi tarihlerin geçen ya da `gun` içinde dolanları. */
export function belgeUyarilari(kaynak: string, belgeler: Record<string, string | null | undefined>, bugun: string, gun = 30): BelgeUyarisi[] {
  const r: BelgeUyarisi[] = [];
  for (const [belge, bitis] of Object.entries(belgeler)) {
    if (!bitis) continue;
    const kalan = gunFarki(bugun, bitis);
    if (kalan < 0) r.push({ kaynak, belge, bitis, kalanGun: kalan, durum: 'gecti' });
    else if (kalan <= gun) r.push({ kaynak, belge, bitis, kalanGun: kalan, durum: 'yaklasiyor' });
  }
  return r;
}

/** Ehliyet sınıfı araç tipine yetiyor mu? (Basitleştirilmiş: kamyon C, tır CE, diğerleri B.) */
export function ehliyetYeterli(sinif: string | null | undefined, aracTipi: string | null | undefined, kapasiteKg?: number | null): boolean {
  if (!sinif) return false;
  const gerekli = aracTipi === 'Tır' ? 'CE' : aracTipi === 'Motosiklet' ? 'A2'
    : aracTipi && /kamyon$/i.test(aracTipi) && !/kamyonet/i.test(aracTipi) ? 'C'
    : (kapasiteKg ?? 0) > 3500 ? 'C1' : 'B';
  const kapsar: Record<string, string[]> = {
    B: ['B', 'BE', 'C1', 'C1E', 'C', 'CE', 'D1', 'D'], C1: ['C1', 'C1E', 'C', 'CE'], C: ['C', 'CE'], CE: ['CE'], A2: ['A2', 'A'],
  };
  return (kapsar[gerekli] ?? [gerekli]).includes(sinif);
}

/** Teslimatta zaman sapması: planlanan varış ile gerçekleşen arasındaki dakika (+ geç). */
export const zamanSapmasiDk = (plan: string | null | undefined, gercek: string | null | undefined) =>
  plan && gercek ? Math.round((Date.parse(gercek) - Date.parse(plan)) / 60000) : null;

/** Zamanında teslim oranı (sapma `tolerans` dakikadan az olanlar). */
export function zamanindaTeslimOrani(sapmalar: (number | null)[], tolerans = 30): number | null {
  const v = sapmalar.filter((x): x is number => x != null);
  return v.length ? yuvarla1((v.filter((x) => x <= tolerans).length / v.length) * 100) : null;
}
