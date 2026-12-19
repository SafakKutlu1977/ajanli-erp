/**
 * Üretim iş kuralları: üretim reçetesi (ürün ağacı) doğrulaması ve ihtiyaç hesabı, reçeteyle
 * üretilebilir miktar, üretim maliyeti, lot/seri numarası ve GS1 standartlarına uygun etiket içeriği
 * (GS1 DataMatrix, GS1 QR, GS1 Digital Link ve taşıyıcı için SSCC / GS1-128).
 *
 * Sunucu ve tarayıcıdaki önizleme aynı kuralları buradan kullanır.
 */
import { eanGecerli, eanKontrolHanesi } from './barkod.js';

// ------------------------------------------------------------------ Durumlar ve numaralar

export const URETIM_DURUMLARI = ['planlandi', 'uretimde', 'tamamlandi', 'iptal'] as const;
export type UretimDurumu = typeof URETIM_DURUMLARI[number];
export const URETIM_DURUM_ADLARI: Record<UretimDurumu, string> = {
  planlandi: 'Planlandı', uretimde: 'Üretimde', tamamlandi: 'Tamamlandı', iptal: 'İptal',
};

/** Üretim fişi numarası: URT-2026-00001. */
export const uretimFisNo = (yil: number | string, sira: number) => `URT-${yil}-${String(sira).padStart(5, '0')}`;

/** Sıradaki reçete kodu: mevcut "RCT.0007" gibi kodların en büyüğünün bir fazlası. */
export function receteKoduOner(mevcut: string[]): string {
  const n = Math.max(0, ...mevcut.map((k) => /^RCT\.(\d+)$/.exec(k)?.[1]).filter(Boolean).map(Number));
  return `RCT.${String(n + 1).padStart(4, '0')}`;
}

const y3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const y4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const y2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ------------------------------------------------------------------ Reçete

export interface ReceteSatiri {
  urunId: string;
  /** Reçete miktarı kadar mamul için gereken miktar (ürünün ana biriminde). */
  miktar: number;
  /** İzin verilen sapma, yüzde (0-100). */
  tolerans?: number;
  /** Sabit tüketim: üretim miktarından bağımsız, her üretimde aynı miktar harcanır (ör. kalıp yağı). */
  sabit?: boolean;
}

export interface ReceteTanimi { urunId: string; miktar: number; satirlar: ReceteSatiri[] }

/**
 * Reçete doğrulaması. `digerReceteler`: mamul → bileşenleri (diğer aktif reçetelerden); bileşen
 * zincirinde mamulün kendisi çıkarsa döngü vardır (A, B'den; B, A'dan üretilemez).
 */
export function receteHatasi(r: ReceteTanimi, digerReceteler: Map<string, string[]> = new Map()): string | null {
  if (!(r.miktar > 0)) return 'Reçete miktarı sıfırdan büyük olmalı.';
  if (!r.satirlar.length) return 'Reçetede en az bir malzeme olmalı.';
  const gorulen = new Set<string>();
  for (const s of r.satirlar) {
    if (!(s.miktar > 0)) return 'Malzeme miktarları sıfırdan büyük olmalı.';
    if (s.tolerans != null && !(s.tolerans >= 0 && s.tolerans <= 100)) return 'Tolerans %0 ile %100 arasında olmalı.';
    if (s.urunId === r.urunId) return 'Mamul kendi reçetesinde malzeme olamaz.';
    if (gorulen.has(s.urunId)) return 'Aynı malzeme reçetede iki kez yer alamaz; miktarı tek satırda toplayın.';
    gorulen.add(s.urunId);
  }
  // Döngü: bileşenlerin reçetelerinden mamule ulaşılabiliyor mu?
  const ziyaret = new Set<string>();
  const yigin = [...gorulen];
  while (yigin.length) {
    const u = yigin.pop()!;
    if (u === r.urunId) return 'Reçetede döngü var: malzemelerden biri bu mamulden üretiliyor.';
    if (ziyaret.has(u)) continue;
    ziyaret.add(u);
    yigin.push(...(digerReceteler.get(u) ?? []));
  }
  return null;
}

export interface IhtiyacSatiri { urunId: string; miktar: number; alt: number; ust: number; sabit: boolean }

/** Reçeteden üretim miktarı için malzeme ihtiyacı ve tolerans aralığı. */
export function receteIhtiyaci(r: Pick<ReceteTanimi, 'miktar' | 'satirlar'>, uretimMiktari: number): IhtiyacSatiri[] {
  const oran = uretimMiktari / r.miktar;
  return r.satirlar.map((s) => {
    const m = y4(s.sabit ? s.miktar : s.miktar * oran);
    const t = (s.tolerans ?? 0) / 100;
    return { urunId: s.urunId, miktar: m, alt: y4(m * (1 - t)), ust: y4(m * (1 + t)), sabit: !!s.sabit };
  });
}

/** Eldeki stokla en fazla kaç birim mamul üretilebilir (3 hane, aşağı yuvarlanır). */
export function uretilebilirMiktar(r: Pick<ReceteTanimi, 'miktar' | 'satirlar'>, stok: Map<string, number>): number {
  let enAz = Number.POSITIVE_INFINITY;
  for (const s of r.satirlar) {
    const eldeki = Math.max(0, stok.get(s.urunId) ?? 0);
    if (s.sabit) { if (eldeki + 1e-9 < s.miktar) return 0; continue; }
    enAz = Math.min(enAz, (eldeki * r.miktar) / s.miktar);
  }
  if (!Number.isFinite(enAz)) return 0;
  return Math.floor(enAz * 1000 + 1e-6) / 1000;
}

export type ToleransDurumu = 'uygun' | 'eksik' | 'fazla';
/** Gerçekleşen tüketim tolerans aralığında mı? */
export function toleransDurumu(planlanan: number, gercek: number, tolerans = 0): ToleransDurumu {
  const t = Math.max(0, tolerans) / 100;
  if (gercek < y4(planlanan * (1 - t)) - 1e-9) return 'eksik';
  if (gercek > y4(planlanan * (1 + t)) + 1e-9) return 'fazla';
  return 'uygun';
}

// ------------------------------------------------------------------ Maliyet

export interface UretimMaliyetGirdisi {
  satirlar: { miktar: number; birimMaliyet: number }[];
  uretilen: number;
  /** Mamulün birimi başına işletme (işçilik, enerji) gideri. */
  birimIsletmeGideri?: number;
  /** Fişe toplu eklenen giderler. */
  ekGider?: number;
}
export interface UretimMaliyeti { malzeme: number; gider: number; toplam: number; birimMaliyet: number }

export function uretimMaliyeti(g: UretimMaliyetGirdisi): UretimMaliyeti {
  const malzeme = y2(g.satirlar.reduce((t, s) => t + s.miktar * s.birimMaliyet, 0));
  const gider = y2((g.birimIsletmeGideri ?? 0) * g.uretilen + (g.ekGider ?? 0));
  const toplam = y2(malzeme + gider);
  return { malzeme, gider, toplam, birimMaliyet: g.uretilen > 0 ? y4(toplam / g.uretilen) : 0 };
}

/**
 * Bileşenin birim maliyeti: alış/giriş hareketlerinin ağırlıklı ortalaması; hiç yoksa kartın alış
 * fiyatı; o da yoksa 0.
 */
export function ortalamaBirimMaliyet(girisler: { miktar: number; birimMaliyet: number | null }[], kartFiyati?: number | null): number {
  const g = girisler.filter((x) => x.birimMaliyet != null && x.miktar > 0);
  const m = g.reduce((t, x) => t + x.miktar, 0);
  if (m > 0) return y4(g.reduce((t, x) => t + x.miktar * (x.birimMaliyet as number), 0) / m);
  return y4(kartFiyati ?? 0);
}

// ------------------------------------------------------------------ Lot ve seri

/** Lot (parti) numarası: üretim tarihi + fiş sırası, ör. 2612180042 (GS1 AI 10 için uygun). */
export function lotNoUret(tarih: string, sira: number): string {
  const [y, a, g] = tarih.slice(0, 10).split('-');
  return `${y.slice(2)}${a}${g}${String(sira).padStart(4, '0')}`;
}

/** Üretim kaydının seri numarası: lot + sıra, ör. 2612180042-001 (AI 21, en fazla 20 karakter). */
export const seriNoUret = (lot: string, n: number) => `${lot}-${String(n).padStart(3, '0')}`;

/** Üretim tarihine raf ömrü (gün) eklenerek son kullanma tarihi. */
export function sktHesapla(uretimTarihi: string, rafOmruGun: number | null | undefined): string | null {
  if (!rafOmruGun || rafOmruGun <= 0) return null;
  const d = new Date(`${uretimTarihi.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + rafOmruGun);
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ GS1

/** GS1 "karakter seti 82": AI 10 ve 21 gibi alfasayısal alanlarda izin verilen karakterler. */
export const GS1_KARAKTER_SETI = /^[!"%&'()*+,\-./0-9:;<=>?A-Z_a-z]*$/;

/** EAN-8 / UPC-A / EAN-13 / GTIN-14 → 14 haneli GTIN. Geçersizse undefined. */
export function gtin14(barkod: string | null | undefined): string | undefined {
  const b = (barkod ?? '').trim();
  if (!/^\d{8}$|^\d{12,14}$/.test(b) || !eanGecerli(b)) return undefined;
  return b.padStart(14, '0');
}

/** YYYY-AA-GG → YYMMDD. */
export function gs1Tarih(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) throw new Error('Tarih YYYY-AA-GG biçiminde olmalı');
  return iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10);
}

/** Net ağırlık (kg) için AI 310n: gram hassasiyeti (3103); 6 haneye sığmazsa daha az ondalık. */
export function agirlikAi(kg: number): { ai: string; deger: string } {
  if (!(kg > 0) || kg >= 1_000_000) throw new Error('Net ağırlık 0 ile 999.999 kg arasında olmalı');
  for (let n = 3; n >= 0; n--) {
    const v = Math.round(kg * 10 ** n);
    if (v < 1_000_000) return { ai: `310${n}`, deger: String(v).padStart(6, '0') };
  }
  /* c8 ignore next */
  throw new Error('Net ağırlık kodlanamadı');
}

/** Ağırlık birimi mi? (kg cinsinden çarpan) */
export function kgCarpani(birim: string | null | undefined): number | undefined {
  const b = (birim ?? '').toLocaleUpperCase('tr').replace(/\s/g, '');
  if (b === 'KG' || b === 'KGM' || b === 'KİLOGRAM' || b === 'KILOGRAM') return 1;
  if (b === 'GR' || b === 'G' || b === 'GRM' || b === 'GRAM') return 0.001;
  if (b === 'TON' || b === 'TNE') return 1000;
  return undefined;
}

/** SSCC (AI 00): uzantı hanesi + GS1 firma ön eki + seri + kontrol hanesi = 18 hane. */
export function ssccOlustur(firmaOneki: string, sira: number, uzanti = 0): string {
  if (!/^\d{6,12}$/.test(firmaOneki)) throw new Error('GS1 firma ön eki 6-12 haneli olmalı');
  if (!Number.isInteger(uzanti) || uzanti < 0 || uzanti > 9) throw new Error('Uzantı hanesi 0-9 olmalı');
  const seriHane = 16 - firmaOneki.length;
  if (!Number.isInteger(sira) || sira < 0 || String(sira).length > seriHane) throw new Error(`Seri numarası ${seriHane} haneyi aşamaz`);
  const govde = `${uzanti}${firmaOneki}${String(sira).padStart(seriHane, '0')}`;
  return govde + eanKontrolHanesi(govde);
}

export interface EtiketGirdisi {
  /** Ticari ürün (AI 01). */
  gtin?: string;
  /** Taşıyıcı içindeki ürünün GTIN'i (AI 02), SSCC ile birlikte. */
  icerikGtin?: string;
  sscc?: string;
  uretimTarihi?: string | null;
  skt?: string | null;
  lotNo?: string | null;
  seriNo?: string | null;
  /** Net ağırlık, kg (AI 310n). */
  netKg?: number | null;
  /** Lojistik brüt ağırlık, kg (AI 330n): taşıyıcı darası dahil. */
  brutKg?: number | null;
  /** Değişken adetli üründe adet (AI 30). */
  adet?: number | null;
  /** Taşıyıcıdaki ticari ürün adedi (AI 37). */
  icerikAdet?: number | null;
}

export interface Gs1Alan { ai: string; ad: string; deger: string }
export interface Gs1Icerik {
  alanlar: Gs1Alan[];
  /** Okunabilir biçim: (01)08690000000012(17)270118(10)2612180042 */
  metin: string;
  /** Ham veri: değişken uzunluklu alanlar GS (0x1D) ile biter; okuyucudan gelen biçim. */
  ham: string;
  hatalar: string[];
}

const GS = '\u001d';
/** Uzunluğu önceden tanımlı AI'lar (GS ayıracı gerekmez). */
const SABIT_UZUNLUK = (ai: string) => ['00', '01', '02', '11', '13', '15', '17'].includes(ai) || /^3[1-6]\d\d$/.test(ai);
export const GS1_AI_ADLARI: Record<string, string> = {
  '00': 'SSCC', '01': 'GTIN', '02': 'İçerik GTIN', '10': 'Lot / parti', '11': 'Üretim tarihi', '17': 'Son kullanma', '21': 'Seri no',
  '30': 'Adet', '37': 'İçerik adedi',
};
export const gs1AiAdi = (ai: string) => GS1_AI_ADLARI[ai] ?? (/^310\d$/.test(ai) ? 'Net ağırlık (kg)' : /^330\d$/.test(ai) ? 'Brüt ağırlık (kg)' : `AI ${ai}`);

/**
 * GS1 uygulama tanımlayıcılarıyla etiket içeriği. Sıra GS1 genel kurallarındaki önerilere uyar:
 * önce sabit uzunluklu alanlar, en sonda değişken uzunluklu lot (10) ve seri (21).
 */
export function gs1EtiketIcerigi(g: EtiketGirdisi): Gs1Icerik {
  const hatalar: string[] = [];
  const alanlar: Gs1Alan[] = [];
  const ekle = (ai: string, deger: string) => alanlar.push({ ai, ad: gs1AiAdi(ai), deger });
  if (g.sscc) {
    if (!/^\d{18}$/.test(g.sscc) || eanKontrolHanesi(g.sscc.slice(0, 17)) !== Number(g.sscc[17])) hatalar.push('SSCC 18 hane olmalı ve kontrol hanesi doğru olmalı.');
    else ekle('00', g.sscc);
  }
  if (g.gtin && g.icerikGtin) hatalar.push('GTIN (01) ile içerik GTIN (02) birlikte kullanılamaz.');
  for (const [ai, v] of [['01', g.gtin], ['02', g.icerikGtin]] as const) {
    if (!v) continue;
    const t = gtin14(v);
    if (!t) hatalar.push(`${gs1AiAdi(ai)} geçersiz: ${v} (kontrol hanesini denetleyin).`);
    else ekle(ai, t);
  }
  if (!g.sscc && !g.gtin && !g.icerikGtin) hatalar.push('Etikette GTIN ya da SSCC olmalı.');
  for (const [ai, v] of [['11', g.uretimTarihi], ['17', g.skt]] as const) {
    if (!v) continue;
    try { ekle(ai, gs1Tarih(v)); } catch { hatalar.push(`${gs1AiAdi(ai)} geçersiz.`); }
  }
  if (g.uretimTarihi && g.skt && g.skt < g.uretimTarihi) hatalar.push('Son kullanma tarihi üretim tarihinden önce olamaz.');
  if (g.netKg != null && g.netKg > 0) {
    try { const a = agirlikAi(g.netKg); ekle(a.ai, a.deger); } catch (e) { hatalar.push((e as Error).message); }
  }
  if (g.brutKg != null && g.brutKg > 0) {
    try { const a = agirlikAi(g.brutKg); ekle(`330${a.ai[3]}`, a.deger); } catch (e) { hatalar.push((e as Error).message); }
  }
  for (const [ai, v] of [['30', g.adet], ['37', g.icerikAdet]] as const) {
    if (v == null) continue;
    if (!Number.isInteger(v) || v <= 0 || v > 99_999_999) hatalar.push(`${gs1AiAdi(ai)} 1 ile 99.999.999 arasında tam sayı olmalı.`);
    else ekle(ai, String(v));
  }
  for (const [ai, v] of [['10', g.lotNo], ['21', g.seriNo]] as const) {
    if (!v) continue;
    if (v.length > 20 || !GS1_KARAKTER_SETI.test(v)) hatalar.push(`${gs1AiAdi(ai)} en fazla 20 karakter olmalı ve yalnızca GS1 karakterleri (harf, rakam, - . / gibi) içermeli: ${v}`);
    else ekle(ai, v);
  }
  const metin = alanlar.map((a) => `(${a.ai})${a.deger}`).join('');
  const ham = alanlar.map((a, i) => a.ai + a.deger + (!SABIT_UZUNLUK(a.ai) && i < alanlar.length - 1 ? GS : '')).join('');
  return { alanlar, metin, ham, hatalar };
}

/**
 * GS1 Digital Link URI (QR kod için): https://id.gs1.org/01/{gtin}/10/{lot}/21/{seri}?11=...&17=...
 * Birincil anahtar ve niteleyiciler yolda, diğer alanlar sorgu dizesinde yer alır.
 */
export function dijitalLink(g: EtiketGirdisi, alanAdi = 'https://id.gs1.org'): string {
  const ic = gs1EtiketIcerigi(g);
  if (ic.hatalar.length) throw new Error(ic.hatalar[0]);
  const al = (ai: string) => ic.alanlar.find((a) => a.ai === ai)?.deger;
  const kok = alanAdi.replace(/\/+$/, '');
  const yol = al('00') ? `/00/${al('00')}` : `/01/${al('01') ?? al('02')}${al('10') ? `/10/${encodeURIComponent(al('10')!)}` : ''}${al('21') ? `/21/${encodeURIComponent(al('21')!)}` : ''}`;
  const yoldaki = new Set(al('00') ? ['00'] : ['01', '02', '10', '21']);
  const sorgu = ic.alanlar.filter((a) => !yoldaki.has(a.ai)).map((a) => `${a.ai}=${encodeURIComponent(a.deger)}`).join('&');
  return `${kok}${yol}${sorgu ? `?${sorgu}` : ''}`;
}

/** GTIN'i olmayan ya da satılamaz işaretli ara mamul için iç karekod metni (GS1 dışı). */
export function icKarekodMetni(g: { urunKodu: string; lotNo?: string | null; skt?: string | null; seriNo?: string | null; miktar?: number | null; birim?: string | null; satilamaz?: boolean }): string {
  const p = [`URUN=${g.urunKodu}`];
  if (g.lotNo) p.push(`LOT=${g.lotNo}`);
  if (g.skt) p.push(`SKT=${g.skt}`);
  if (g.seriNo) p.push(`SERI=${g.seriNo}`);
  if (g.miktar != null) p.push(`MIKTAR=${y3(g.miktar)}${g.birim ? ` ${g.birim}` : ''}`);
  if (g.satilamaz) p.push('SATILAMAZ');
  return `DAWN:${p.join(';')}`;
}

// ------------------------------------------------------------------ Etiket ayarları

export const KAREKOD_TIPLERI = ['gs1datamatrix', 'gs1qrcode', 'dijitalLink'] as const;
export type KarekodTipi = typeof KAREKOD_TIPLERI[number];
export const KAREKOD_TIP_ADLARI: Record<KarekodTipi, string> = {
  gs1datamatrix: 'GS1 DataMatrix (karekod)', gs1qrcode: 'GS1 QR kod', dijitalLink: 'GS1 Digital Link (QR)',
};
export const ETIKET_BOYUTLARI = ['100x150', '100x100', '100x70', '80x50', '60x40'] as const;
export type EtiketBoyutu = typeof ETIKET_BOYUTLARI[number];

export interface UretimAyari {
  /** GS1 Türkiye'den alınan firma ön eki (SSCC için). */
  gs1FirmaOneki: string | null;
  ssccUzanti: number;
  karekodTipi: KarekodTipi;
  dijitalLinkAlanAdi: string;
  etiketBoyutu: EtiketBoyutu;
  /** Etikette firma unvanı ve adresi basılsın. */
  firmaBilgisi: boolean;
  /** Üretim tamamlanırken toleransı aşan tüketim engellensin (kapalıysa uyarı verilir). */
  toleransEngelle: boolean;
}
export const VARSAYILAN_URETIM_AYARI: UretimAyari = {
  gs1FirmaOneki: null, ssccUzanti: 0, karekodTipi: 'gs1datamatrix', dijitalLinkAlanAdi: 'https://id.gs1.org',
  etiketBoyutu: '100x70', firmaBilgisi: true, toleransEngelle: false,
};

export function uretimAyariHatasi(a: UretimAyari): string | null {
  if (a.gs1FirmaOneki && !/^\d{6,12}$/.test(a.gs1FirmaOneki)) return 'GS1 firma ön eki 6-12 haneli rakam olmalı.';
  if (!Number.isInteger(a.ssccUzanti) || a.ssccUzanti < 0 || a.ssccUzanti > 9) return 'SSCC uzantı hanesi 0-9 olmalı.';
  if (!KAREKOD_TIPLERI.includes(a.karekodTipi)) return 'Geçersiz karekod tipi.';
  if (!ETIKET_BOYUTLARI.includes(a.etiketBoyutu)) return 'Geçersiz etiket boyutu.';
  if (a.karekodTipi === 'dijitalLink' && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-./]*)?$/i.test(a.dijitalLinkAlanAdi)) return 'Digital Link alan adı https:// ile başlayan geçerli bir adres olmalı.';
  return null;
}

export interface UretimEtiketi {
  /** Karekoda yazılacak içerik ve sembol. */
  sembol: 'gs1datamatrix' | 'gs1qrcode' | 'qrcode';
  icerik: string;
  alanlar: Gs1Alan[];
  gs1: boolean;
  uyarilar: string[];
}

/**
 * Üretim kaydı etiketi: ürünün geçerli GTIN'i varsa ve satılabilir ise GS1 karekod, değilse iç
 * karekod (GS1 dışı) üretilir. KG birimli üründe miktar net ağırlık (310n) olarak yazılır.
 */
export function uretimEtiketi(g: {
  barkod?: string | null; urunKodu: string; birim: string; miktar: number; lotNo?: string | null; seriNo?: string | null;
  uretimTarihi?: string | null; skt?: string | null; satilamaz?: boolean; ayar: Pick<UretimAyari, 'karekodTipi' | 'dijitalLinkAlanAdi'>;
}): UretimEtiketi {
  const uyarilar: string[] = [];
  const gtin = gtin14(g.barkod);
  if (!g.satilamaz && !gtin) uyarilar.push(g.barkod ? `Ürün barkodu (${g.barkod}) geçerli bir GTIN değil; iç karekod basıldı.` : 'Üründe GTIN (barkod) yok; iç karekod basıldı.');
  if (g.satilamaz || !gtin) {
    return { sembol: 'qrcode', icerik: icKarekodMetni({ ...g, satilamaz: g.satilamaz }), alanlar: [], gs1: false, uyarilar };
  }
  const carpan = kgCarpani(g.birim);
  const girdi: EtiketGirdisi = { gtin, uretimTarihi: g.uretimTarihi, skt: g.skt, lotNo: g.lotNo, seriNo: g.seriNo };
  if (carpan) girdi.netKg = y3(g.miktar * carpan);
  else if (g.miktar !== 1 && Number.isInteger(g.miktar)) girdi.adet = g.miktar;
  const ic = gs1EtiketIcerigi(girdi);
  if (ic.hatalar.length) {
    return { sembol: 'qrcode', icerik: icKarekodMetni(g), alanlar: [], gs1: false, uyarilar: [...uyarilar, ...ic.hatalar] };
  }
  if (g.ayar.karekodTipi === 'dijitalLink') {
    return { sembol: 'qrcode', icerik: dijitalLink(girdi, g.ayar.dijitalLinkAlanAdi), alanlar: ic.alanlar, gs1: true, uyarilar };
  }
  return { sembol: g.ayar.karekodTipi, icerik: ic.metin, alanlar: ic.alanlar, gs1: true, uyarilar };
}

/** Taşıyıcı (palet/koli) lojistik etiketi: SSCC + içerik GTIN + adet/ağırlık + lot + SKT. GS1-128 ile basılır. */
export function tasiyiciEtiketi(g: {
  sscc: string; barkod?: string | null; birim: string; toplamMiktar: number; kayitSayisi: number; lotNo?: string | null; skt?: string | null; uretimTarihi?: string | null;
  /** Taşıyıcının kendi darası ve kayıtların darası (kg); ağırlık birimli üründe brüt ağırlık (330n) basılır. */
  daraKg?: number | null;
}): Gs1Icerik {
  const gtin = gtin14(g.barkod);
  const carpan = kgCarpani(g.birim);
  return gs1EtiketIcerigi({
    sscc: g.sscc, icerikGtin: gtin, uretimTarihi: g.uretimTarihi, skt: g.skt, lotNo: g.lotNo,
    netKg: carpan ? y3(g.toplamMiktar * carpan) : undefined, icerikAdet: gtin ? g.kayitSayisi : undefined,
    brutKg: carpan && g.daraKg ? y3(g.toplamMiktar * carpan + g.daraKg) : undefined,
  });
}

// ------------------------------------------------------------------ Taşıyıcı tanımları

export const TASIYICI_TIPLERI = ['palet', 'kasa', 'koli', 'sepet', 'diger'] as const;
export type TasiyiciTipi = typeof TASIYICI_TIPLERI[number];
export const TASIYICI_TIP_ADLARI: Record<TasiyiciTipi, string> = { palet: 'Palet', kasa: 'Kasa', koli: 'Koli', sepet: 'Sepet', diger: 'Diğer' };

/** Palet, kasa, koli gibi üretim kayıtlarının konduğu taşıyıcı türü. */
export interface TasiyiciTanimi {
  id: string; kod: string; ad: string; tip: TasiyiciTipi;
  /** Boş taşıyıcının ağırlığı (kg). */
  dara: number;
  /** En fazla kaç üretim kaydı (etiketli birim) alır. Boşsa sınırsız. */
  kapasiteAdet: number | null;
  /** En fazla net ağırlık (kg). Boşsa sınırsız. */
  kapasiteKg: number | null;
  aktif: boolean; aciklama: string | null;
}

export function tasiyiciTanimHatasi(t: Pick<TasiyiciTanimi, 'kod' | 'ad' | 'tip' | 'dara' | 'kapasiteAdet' | 'kapasiteKg'>): string | null {
  if (!t.kod?.trim() || t.kod.trim().length > 30) return 'Taşıyıcı kodu 1-30 karakter olmalı.';
  if (!t.ad || t.ad.trim().length < 2) return 'Taşıyıcı adı en az 2 karakter olmalı.';
  if (!TASIYICI_TIPLERI.includes(t.tip)) return 'Geçersiz taşıyıcı tipi.';
  if (!(t.dara >= 0) || t.dara > 10_000) return 'Dara 0 ile 10.000 kg arasında olmalı.';
  if (t.kapasiteAdet != null && (!Number.isInteger(t.kapasiteAdet) || t.kapasiteAdet < 1)) return 'Adet kapasitesi 1 ya da daha büyük tam sayı olmalı.';
  if (t.kapasiteKg != null && !(t.kapasiteKg > 0)) return 'Kg kapasitesi sıfırdan büyük olmalı.';
  return null;
}

/**
 * Taşıyıcıya bir kayıt daha sığar mı? Sığmazsa nedeni döner. `kg`, kaydın kilogram cinsinden net
 * ağırlığıdır (ağırlık birimi olmayan üründe undefined: kg kapasitesi denetlenmez).
 */
export function tasiyiciSigmaHatasi(
  t: { kapasiteAdet: number | null; kapasiteKg: number | null },
  mevcut: { adet: number; kg: number },
  ek: { adet: number; kg?: number },
): string | null {
  if (t.kapasiteAdet != null && mevcut.adet + ek.adet > t.kapasiteAdet) return `Taşıyıcı dolu: en fazla ${t.kapasiteAdet} kayıt alır (${mevcut.adet} var).`;
  if (t.kapasiteKg != null && ek.kg != null && y3(mevcut.kg + ek.kg) > t.kapasiteKg + 1e-9) return `Taşıyıcı kapasitesi aşılıyor: en fazla ${t.kapasiteKg} kg (${y3(mevcut.kg)} kg var).`;
  return null;
}

/** Taşıyıcı kapasitesine ulaştı mı (kapatılmalı mı)? */
export function tasiyiciDoldu(t: { kapasiteAdet: number | null; kapasiteKg: number | null }, mevcut: { adet: number; kg: number }): boolean {
  return (t.kapasiteAdet != null && mevcut.adet >= t.kapasiteAdet) || (t.kapasiteKg != null && mevcut.kg >= t.kapasiteKg - 1e-9);
}
