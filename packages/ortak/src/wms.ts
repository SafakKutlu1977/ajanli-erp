/**
 * Depo yönetimi (WMS) iş kuralları: lokasyon (adres) kodları, GS1-128 barkod çözümü,
 * yerleştirme önerisi, FEFO toplama tahsisi, yürüme sırası, sayım farkları ve ikmal önerisi.
 * Sunucu ve tarayıcı önizlemesi aynı fonksiyonları kullanır.
 */

export type LokasyonTipi = 'raf' | 'zemin' | 'kabul' | 'sevk' | 'karantina' | 'iade';
export const LOKASYON_TIPLERI: Record<LokasyonTipi, string> = {
  raf: 'Raf gözü', zemin: 'Zemin / blok istif', kabul: 'Mal kabul alanı', sevk: 'Sevk (hazırlık) alanı', karantina: 'Karantina', iade: 'İade alanı',
};
/** Stok tutulan ve toplama yapılabilen lokasyon tipleri. */
export const DEPOLAMA_TIPLERI: LokasyonTipi[] = ['raf', 'zemin'];

export type WmsGorevTuru = 'yerlestirme' | 'toplama' | 'sayim' | 'transfer';
export const WMS_GOREV_TURLERI: Record<WmsGorevTuru, { ad: string; onEk: string }> = {
  yerlestirme: { ad: 'Yerleştirme', onEk: 'YRL' },
  toplama: { ad: 'Toplama', onEk: 'TPL' },
  sayim: { ad: 'Lokasyon sayımı', onEk: 'SYM' },
  transfer: { ad: 'Adres değiştirme / ikmal', onEk: 'ADR' },
};
export type WmsGorevDurumu = 'acik' | 'devam' | 'tamamlandi' | 'iptal';
export const WMS_GOREV_DURUMLARI: Record<WmsGorevDurumu, string> = {
  acik: 'Açık', devam: 'Devam ediyor', tamamlandi: 'Tamamlandı', iptal: 'İptal',
};
export type WmsHareketTuru = 'kabul' | 'yerlestirme' | 'toplama' | 'transfer' | 'sayim' | 'sevk' | 'iade' | 'duzeltme';
export const WMS_HAREKET_TURLERI: Record<WmsHareketTuru, string> = {
  kabul: 'Mal kabul', yerlestirme: 'Yerleştirme', toplama: 'Toplama', transfer: 'Adres değişikliği', sayim: 'Sayım farkı',
  sevk: 'Sevk çıkışı', iade: 'Sevk iptali iadesi', duzeltme: 'Düzeltme',
};

export const wmsGorevNo = (tur: WmsGorevTuru, yil: number, sira: number) => `${WMS_GOREV_TURLERI[tur].onEk}-${yil}-${String(sira).padStart(5, '0')}`;

const yuvarla3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

// ------------------------------------------------------------------ Lokasyon kodları

export interface LokasyonAdresi { bolge: string; koridor?: string | null; raf?: string | null; seviye?: string | null; goz?: string | null }

/** Bölge-koridor-raf-seviye-göz parçalarından adres kodu: "A-01-03-2". Boş parçalar atlanır. */
export function lokasyonKodu(a: LokasyonAdresi): string {
  return [a.bolge, a.koridor, a.raf, a.seviye, a.goz].map((x) => (x ?? '').toString().trim().toLocaleUpperCase('tr')).filter(Boolean).join('-');
}

/** Lokasyon kodu: harf, rakam ve tire; 1-30 karakter. */
export const lokasyonKoduGecerli = (kod: string) => /^[A-Z0-9ÇĞİÖŞÜ]+(-[A-Z0-9ÇĞİÖŞÜ]+)*$/.test(kod) && kod.length <= 30;

export interface TopluLokasyonGirdisi {
  bolge: string;
  koridor: [number, number];
  raf: [number, number];
  seviye?: [number, number];
  goz?: [number, number];
  /** Sayıların kaç haneye tamamlanacağı (01, 02…). */
  hane?: number;
}

/** Aralıklardan toplu lokasyon adresi üretir (en fazla 2.000). */
export function topluLokasyonlar(g: TopluLokasyonGirdisi): LokasyonAdresi[] {
  const hane = g.hane ?? 2;
  const p = (n: number) => String(n).padStart(hane, '0');
  const aralik = (a?: [number, number]) => {
    if (!a) return [undefined];
    const [b, s] = a;
    if (!Number.isInteger(b) || !Number.isInteger(s) || b < 0 || s < b) throw new Error('Aralık geçersiz: başlangıç bitişten büyük olamaz.');
    return Array.from({ length: s - b + 1 }, (_, i) => p(b + i));
  };
  const sonuc: LokasyonAdresi[] = [];
  for (const k of aralik(g.koridor)) for (const r of aralik(g.raf)) for (const s of aralik(g.seviye)) for (const gz of aralik(g.goz)) {
    sonuc.push({ bolge: g.bolge.trim().toLocaleUpperCase('tr'), koridor: k ?? null, raf: r ?? null, seviye: s ?? null, goz: gz ?? null });
    if (sonuc.length > 2000) throw new Error('Tek seferde en fazla 2.000 lokasyon açılabilir.');
  }
  return sonuc;
}

/**
 * Yürüme sırası (S tipi / yılan rota): bölge, sonra koridor artan; tek numaralı koridorda raflar
 * artan, çift numaralıda azalan sırayla gezilir. Elle verilen toplama sırası her şeyden önce gelir.
 */
export function yurumeAnahtari(l: { kod: string; bolge?: string | null; koridor?: string | null; raf?: string | null; seviye?: string | null; toplamaSirasi?: number | null }): (string | number)[] {
  const parca = l.kod.split('-');
  const bolge = l.bolge ?? parca[0] ?? '';
  const koridor = Number(l.koridor ?? parca[1] ?? 0) || 0;
  const raf = Number(l.raf ?? parca[2] ?? 0) || 0;
  const seviye = Number(l.seviye ?? parca[3] ?? 0) || 0;
  return [l.toplamaSirasi ?? Number.MAX_SAFE_INTEGER, bolge, koridor, koridor % 2 === 1 ? raf : -raf, seviye, l.kod];
}

export function yurumeSirasiKarsilastir(a: Parameters<typeof yurumeAnahtari>[0], b: Parameters<typeof yurumeAnahtari>[0]): number {
  const x = yurumeAnahtari(a); const y = yurumeAnahtari(b);
  for (let i = 0; i < x.length; i++) {
    if (x[i] === y[i]) continue;
    if (typeof x[i] === 'number' && typeof y[i] === 'number') return (x[i] as number) - (y[i] as number);
    return String(x[i]).localeCompare(String(y[i]), 'tr', { numeric: true });
  }
  return 0;
}

// ------------------------------------------------------------------ GS1-128 / barkod

export interface Gs1Sonucu {
  /** (01) ya da (02) GTIN-14; baştaki sıfırlar atılmış hali `barkod`. */
  gtin?: string; barkod?: string; lot?: string; skt?: string; seri?: string; miktar?: number; netKg?: number; sscc?: string;
}

const GS = '\u001d';
/** Sabit uzunluklu uygulama tanımlayıcıları (AI) ve veri uzunlukları. */
const SABIT: Record<string, number> = { '00': 18, '01': 14, '02': 14, '11': 6, '13': 6, '15': 6, '17': 6 };
const DEGISKEN = new Set(['10', '21', '30', '37']);

/** YYMMDD → YYYY-AA-GG. GG = 00 ayın son günü demektir (GS1 kuralı). */
function gs1Tarih(s: string): string | undefined {
  if (!/^\d{6}$/.test(s)) return undefined;
  const yy = Number(s.slice(0, 2)); const aa = Number(s.slice(2, 4)); let gg = Number(s.slice(4, 6));
  if (aa < 1 || aa > 12) return undefined;
  const yil = 2000 + yy;
  if (gg === 0) gg = new Date(Date.UTC(yil, aa, 0)).getUTCDate();
  return `${yil}-${String(aa).padStart(2, '0')}-${String(gg).padStart(2, '0')}`;
}

/**
 * GS1-128 / GS1 DataMatrix içeriğini çözer: "(01)08690000000012(17)271231(10)LOT1" ya da
 * ayraçsız, değişken alanların GS (0x1D) karakteriyle bittiği ham hali. Tanınmazsa undefined.
 */
export function gs1Coz(ham: string): Gs1Sonucu | undefined {
  let s = ham.trim().replace(/^\][A-Za-z]\d/, '');
  const r: Gs1Sonucu = {};
  if (s.startsWith('(')) {
    const re = /\((\d{2,4})\)([^(]*)/g;
    let m: RegExpExecArray | null; let bulundu = false;
    while ((m = re.exec(s))) { bulundu = true; if (!alanYaz(r, m[1], m[2])) return undefined; }
    return bulundu ? r : undefined;
  }
  if (!/^(00|01|02)\d/.test(s)) return undefined;
  while (s.length) {
    const ai2 = s.slice(0, 2);
    let ai = ai2; let veri: string;
    if (SABIT[ai2]) {
      veri = s.slice(2, 2 + SABIT[ai2]);
      if (veri.length !== SABIT[ai2]) return undefined;
      s = s.slice(2 + SABIT[ai2]);
    } else if (DEGISKEN.has(ai2)) {
      const son = s.indexOf(GS);
      veri = son < 0 ? s.slice(2) : s.slice(2, son);
      s = son < 0 ? '' : s.slice(son + 1);
    } else if (/^3[1-6]\d\d/.test(s.slice(0, 4))) {
      ai = s.slice(0, 4); veri = s.slice(4, 10); s = s.slice(10);
    } else return undefined;
    if (s.startsWith(GS)) s = s.slice(1);
    if (!alanYaz(r, ai, veri)) return undefined;
  }
  return r;
}

function alanYaz(r: Gs1Sonucu, ai: string, v: string): boolean {
  v = v.replace(new RegExp(GS, 'g'), '');
  switch (ai) {
    case '00': r.sscc = v; return /^\d{18}$/.test(v);
    case '01': case '02':
      if (!/^\d{14}$/.test(v)) return false;
      // GTIN-14 içindeki EAN-8 altı sıfırla, EAN-13 tek sıfırla tamamlanmıştır.
      r.gtin = v; r.barkod = v.startsWith('000000') ? v.slice(6) : v.startsWith('0') ? v.slice(1) : v;
      return true;
    case '10': r.lot = v; return v.length > 0 && v.length <= 20;
    case '21': r.seri = v; return v.length > 0 && v.length <= 20;
    case '17': case '15': { const t = gs1Tarih(v); if (!t) return false; if (ai === '17' || !r.skt) r.skt = t; return true; }
    case '11': case '13': return !!gs1Tarih(v);
    case '30': case '37': { const n = Number(v); if (!Number.isFinite(n) || !/^\d{1,8}$/.test(v)) return false; r.miktar = n; return true; }
    default:
      if (/^310\d$/.test(ai) && /^\d{6}$/.test(v)) { r.netKg = Number(v) / 10 ** Number(ai[3]); return true; }
      return true;
  }
}

// ------------------------------------------------------------------ Yerleştirme önerisi

export interface YerlestirmeLokasyonu {
  id: string; kod: string; tip: LokasyonTipi; aktif: boolean;
  bolge?: string | null; koridor?: string | null; raf?: string | null; seviye?: string | null; toplamaSirasi?: number | null;
  /** Gözün alabileceği en fazla miktar (birim karışık olabileceği için ürün birimiyle). Boşsa sınırsız. */
  kapasite?: number | null;
  karisikUrun: boolean;
  /** Gözdeki mevcut stok. */
  icerik: { urunId: string; lotNo?: string | null; miktar: number }[];
  /** Bu göze sabitlenmiş ürün (toplama gözü). */
  sabitUrunId?: string | null;
  /** Bu lokasyona açık görevlerle gelecek miktar (çift tahsisi önlemek için). */
  gelecek?: number;
}

export interface YerlestirmeOnerisi { lokasyonId: string; kod: string; miktar: number; neden: string }

const doluluk = (l: YerlestirmeLokasyonu) => yuvarla3(l.icerik.reduce((t, x) => t + x.miktar, 0) + (l.gelecek ?? 0));
const bosAlan = (l: YerlestirmeLokasyonu) => (l.kapasite == null ? Number.POSITIVE_INFINITY : yuvarla3(l.kapasite - doluluk(l)));
const urunUygun = (l: YerlestirmeLokasyonu, urunId: string) =>
  (!l.sabitUrunId || l.sabitUrunId === urunId) && (l.karisikUrun || l.icerik.every((x) => x.urunId === urunId || x.miktar <= 0));

/**
 * Bir ürünün gelen miktarı için yerleştirme önerisi. Öncelik: 1) ürüne sabitlenmiş göz,
 * 2) aynı ürünün (tercihen aynı lotun) bulunduğu gözler, 3) aynı bölgedeki boş gözler,
 * 4) diğer boş gözler, 5) karışık ürün kabul eden gözler. Kapasite aşılırsa miktar bölünür;
 * yerleşemeyen kalan `kalan` olarak döner.
 */
export function yerlestirmeOner(urunId: string, miktar: number, lokasyonlar: YerlestirmeLokasyonu[], lotNo?: string | null): { oneriler: YerlestirmeOnerisi[]; kalan: number } {
  const adaylar = lokasyonlar.filter((l) => l.aktif && DEPOLAMA_TIPLERI.includes(l.tip) && urunUygun(l, urunId)).map((l) => ({ ...l, icerik: [...l.icerik] }));
  const urunVar = (l: YerlestirmeLokasyonu) => l.icerik.some((x) => x.urunId === urunId && x.miktar > 0);
  const lotVar = (l: YerlestirmeLokasyonu) => !!lotNo && l.icerik.some((x) => x.urunId === urunId && (x.lotNo ?? '') === lotNo && x.miktar > 0);
  const bos = (l: YerlestirmeLokasyonu) => doluluk(l) <= 0;
  const bolgeler = new Set(adaylar.filter(urunVar).map((l) => l.bolge ?? l.kod.split('-')[0]));
  const derece = (l: YerlestirmeLokasyonu): [number, string] => {
    if (l.sabitUrunId === urunId) return [0, 'Ürüne ayrılmış toplama gözü'];
    if (lotVar(l)) return [1, 'Aynı lot bu gözde'];
    if (urunVar(l)) return [2, 'Aynı ürün bu gözde'];
    if (bos(l) && bolgeler.has(l.bolge ?? l.kod.split('-')[0])) return [3, 'Ürünün bölgesinde boş göz'];
    if (bos(l)) return [4, 'Boş göz'];
    return [5, 'Karışık ürün kabul eden göz'];
  };
  const sirali = adaylar.map((l) => ({ l, d: derece(l) })).sort((a, b) => a.d[0] - b.d[0] || yurumeSirasiKarsilastir(a.l, b.l));
  let kalan = yuvarla3(miktar);
  const oneriler: YerlestirmeOnerisi[] = [];
  for (const { l, d } of sirali) {
    if (kalan <= 0) break;
    const alan = bosAlan(l);
    if (alan <= 0) continue;
    const m = yuvarla3(Math.min(kalan, alan));
    oneriler.push({ lokasyonId: l.id, kod: l.kod, miktar: m, neden: d[1] });
    kalan = yuvarla3(kalan - m);
  }
  return { oneriler, kalan };
}

/** Elle seçilen göze yerleştirme kontrolü; uygun değilse nedeni döner. */
export function yerlestirmeEngeli(l: YerlestirmeLokasyonu, urunId: string, miktar: number): string | undefined {
  if (!l.aktif) return `${l.kod} lokasyonu pasif.`;
  if (l.sabitUrunId && l.sabitUrunId !== urunId) return `${l.kod} gözü başka bir ürüne ayrılmış.`;
  if (!l.karisikUrun && l.icerik.some((x) => x.urunId !== urunId && x.miktar > 0)) return `${l.kod} gözünde başka ürün var ve karışık ürün kabul etmiyor.`;
  const alan = bosAlan(l);
  if (miktar > alan + 1e-9) return `${l.kod} gözünün kapasitesi yetmiyor (boş alan ${Math.max(0, alan)}).`;
  return undefined;
}

// ------------------------------------------------------------------ Toplama tahsisi (FEFO)

export interface TahsisStogu {
  lokasyonId: string; kod: string; tip: LokasyonTipi;
  bolge?: string | null; koridor?: string | null; raf?: string | null; seviye?: string | null; toplamaSirasi?: number | null;
  lotNo: string | null; skt: string | null; seriNo: string | null; miktar: number;
  /** Açık başka toplama görevlerinde ayrılmış miktar. */
  ayrilan?: number;
}
export interface TahsisSatiri { lokasyonId: string; kod: string; lotNo: string | null; skt: string | null; seriNo: string | null; miktar: number }

/**
 * Toplama için stok tahsisi: son kullanma tarihi en yakın olan önce (FEFO), SKT yoksa
 * en az miktarlı göz önce boşaltılır (göz boşaltma), eşitlikte yürüme sırası. Süresi geçmiş
 * lotlar (bugun verilirse) ve karantina/kabul/sevk alanları tahsis edilmez.
 */
export function toplamaTahsisi(miktar: number, stok: TahsisStogu[], bugun?: string): { satirlar: TahsisSatiri[]; eksik: number } {
  const uygun = stok.filter((s) => DEPOLAMA_TIPLERI.includes(s.tip) && s.miktar - (s.ayrilan ?? 0) > 1e-9 && (!bugun || !s.skt || s.skt >= bugun));
  uygun.sort((a, b) => (a.skt ?? '9999-12-31').localeCompare(b.skt ?? '9999-12-31')
    || (a.miktar - (a.ayrilan ?? 0)) - (b.miktar - (b.ayrilan ?? 0)) || yurumeSirasiKarsilastir(a, b));
  let kalan = yuvarla3(miktar);
  const satirlar: TahsisSatiri[] = [];
  for (const s of uygun) {
    if (kalan <= 0) break;
    const m = yuvarla3(Math.min(kalan, s.miktar - (s.ayrilan ?? 0)));
    if (m <= 0) continue;
    satirlar.push({ lokasyonId: s.lokasyonId, kod: s.kod, lotNo: s.lotNo, skt: s.skt, seriNo: s.seriNo, miktar: m });
    kalan = yuvarla3(kalan - m);
  }
  return { satirlar, eksik: kalan };
}

/** Görev satırlarını yürüme sırasına dizer (lokasyonsuz satırlar sona). */
export function yurumeSirasinaDiz<T extends { kod?: string | null; toplamaSirasi?: number | null }>(satirlar: T[]): T[] {
  return [...satirlar].sort((a, b) => (a.kod ? 0 : 1) - (b.kod ? 0 : 1) || (a.kod && b.kod ? yurumeSirasiKarsilastir({ ...a, kod: a.kod }, { ...b, kod: b.kod }) : 0));
}

// ------------------------------------------------------------------ Sayım

export interface SayimSatiri { urunId: string; lotNo: string | null; sistem: number; sayilan: number | null }
export interface SayimFarki { urunId: string; lotNo: string | null; fark: number }

/** Sayılmış satırların farkları (sayılmayan satır fark üretmez). Aynı ürün/lot birleştirilir. */
export function sayimFarklari(satirlar: SayimSatiri[]): SayimFarki[] {
  const m = new Map<string, SayimFarki>();
  for (const s of satirlar) {
    if (s.sayilan == null) continue;
    const fark = yuvarla3(s.sayilan - s.sistem);
    const k = `${s.urunId}|${s.lotNo ?? ''}`;
    const x = m.get(k) ?? { urunId: s.urunId, lotNo: s.lotNo, fark: 0 };
    x.fark = yuvarla3(x.fark + fark);
    m.set(k, x);
  }
  return [...m.values()].filter((x) => Math.abs(x.fark) > 1e-9);
}

/** Sayım doğruluğu: farksız sayılan satırların oranı (yüzde). */
export function sayimDogrulugu(satirlar: SayimSatiri[]): number {
  const sayilan = satirlar.filter((s) => s.sayilan != null);
  if (!sayilan.length) return 100;
  return Math.round((sayilan.filter((s) => Math.abs((s.sayilan ?? 0) - s.sistem) < 1e-9).length / sayilan.length) * 1000) / 10;
}

// ------------------------------------------------------------------ İkmal

export interface IkmalGozu { lokasyonId: string; kod: string; urunId: string; asgari: number; azami: number; mevcut: number; gelecek?: number }
export interface IkmalOnerisi { hedefLokasyonId: string; hedefKod: string; urunId: string; miktar: number; kaynaklar: TahsisSatiri[]; eksik: number }

/**
 * Sabit toplama gözü asgari seviyenin altına düşünce azamiye tamamlamak için rezerv gözlerden
 * (FEFO) taşınacak miktar. Kaynak listesine toplama gözünün kendisi dahil edilmez.
 */
export function ikmalOnerileri(gozler: IkmalGozu[], stok: (TahsisStogu & { urunId: string })[], bugun?: string): IkmalOnerisi[] {
  const r: IkmalOnerisi[] = [];
  for (const g of gozler) {
    const mevcut = yuvarla3(g.mevcut + (g.gelecek ?? 0));
    if (mevcut >= g.asgari || g.azami <= mevcut) continue;
    const ihtiyac = yuvarla3(g.azami - mevcut);
    const kaynak = stok.filter((s) => s.urunId === g.urunId && s.lokasyonId !== g.lokasyonId && !gozler.some((x) => x.lokasyonId === s.lokasyonId && x.urunId === g.urunId));
    const t = toplamaTahsisi(ihtiyac, kaynak, bugun);
    if (!t.satirlar.length) continue;
    r.push({ hedefLokasyonId: g.lokasyonId, hedefKod: g.kod, urunId: g.urunId, miktar: yuvarla3(ihtiyac - t.eksik), kaynaklar: t.satirlar, eksik: t.eksik });
  }
  return r;
}

// ------------------------------------------------------------------ Takip denetimi

export interface TakipBilgisi { lotTakibi: boolean; sktTakibi: boolean; seriTakibi: boolean; ad: string }

/** Mal kabul / yerleştirme satırında lot, SKT ve seri numarası zorunluluğu. */
export function takipHatasi(u: TakipBilgisi, s: { lotNo?: string | null; skt?: string | null; seriNo?: string | null; miktar: number }): string | undefined {
  if (u.lotTakibi && !s.lotNo?.trim()) return `${u.ad} lot takipli: lot numarası girin.`;
  if (u.sktTakibi && !s.skt) return `${u.ad} son kullanma tarihi takipli: SKT girin.`;
  if (s.skt && !/^\d{4}-\d{2}-\d{2}$/.test(s.skt)) return `${u.ad}: SKT geçersiz.`;
  if (u.seriTakibi) {
    if (!s.seriNo?.trim()) return `${u.ad} seri numaralı: her birim için seri numarası okutun.`;
    if (Math.abs(s.miktar - 1) > 1e-9) return `${u.ad} seri numaralı: her seri numarası 1 birimdir.`;
  }
  return undefined;
}

/** Aynı istekte tekrarlanan seri numaraları. */
export function tekrarlananSeriler(satirlar: { urunId: string; seriNo?: string | null }[]): string[] {
  const g = new Set<string>(); const t = new Set<string>();
  for (const s of satirlar) {
    if (!s.seriNo) continue;
    const k = `${s.urunId}|${s.seriNo}`;
    if (g.has(k)) t.add(s.seriNo); else g.add(k);
  }
  return [...t];
}

// ------------------------------------------------------------------ Doluluk

/** Depo doluluk özeti: kapasitesi tanımlı gözlerde doluluk yüzdesi, boş ve dolu göz sayısı. */
export function dolulukOzeti(l: { tip: LokasyonTipi; aktif: boolean; kapasite?: number | null; miktar: number }[]) {
  const dep = l.filter((x) => x.aktif && DEPOLAMA_TIPLERI.includes(x.tip));
  const kap = dep.filter((x) => x.kapasite != null && x.kapasite > 0);
  const toplamKap = kap.reduce((t, x) => t + (x.kapasite ?? 0), 0);
  const dolu = kap.reduce((t, x) => t + Math.min(Math.max(x.miktar, 0), x.kapasite ?? 0), 0);
  return {
    gozSayisi: dep.length,
    bosGoz: dep.filter((x) => x.miktar <= 1e-9).length,
    doluGoz: dep.filter((x) => x.miktar > 1e-9).length,
    dolulukYuzde: toplamKap ? Math.round((dolu / toplamKap) * 1000) / 10 : null,
  };
}
