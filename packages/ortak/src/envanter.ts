/**
 * Stok envanter raporu: bir tarihteki stok miktarı ve değeri.
 * Sunucu miktar ve maliyet toplamlarını SQL ile çıkarır, önizleme (demo) bellekte; satırlar,
 * süzgeçler, maliyet seçimi ve toplamlar her ikisinde de bu dosyadaki kurallarla hesaplanır.
 *
 * Ortalama maliyet: seçilen dönemdeki alış hareketlerinin (açılış, giriş, mal kabulü) ağırlıklı ortalaması.
 * Son alış: envanter tarihine kadarki son maliyetli alış hareketinin birim maliyeti.
 * Maliyet şirket geneli hesaplanır; depo süzgeci yalnızca miktarı etkiler.
 */

export type MaliyetYontemi = 'ortalama' | 'sonAlis' | 'ikisi';
export type OrtalamaDonemi = '3a' | '6a' | '1y' | 'tum';
export type BakiyeDurumu = 'tumu' | 'sifirOlmayan' | 'pozitif' | 'negatif' | 'sifir';
export type Aktiflik = 'aktif' | 'pasif' | 'tumu';
export type EnvanterSiralamasi = 'kod' | 'ad' | 'miktar' | 'tutar';

/** Maliyetinden alış ortalaması hesaplanan hareket türleri. */
/** Maliyeti alış (giriş) maliyeti sayılan hareketler; üretim girişi üretim maliyetiyle girer. */
export const ALIS_HAREKETLERI = ['acilis', 'giris', 'kabul', 'uretim_giris'] as const;

export interface EnvanterSecenekleri {
  tarih: string;
  depoGruplu?: boolean;
  maliyet?: MaliyetYontemi;
  ortalamaDonemi?: OrtalamaDonemi;
  /** Dönemde maliyetli alış yoksa ortalama yerine son alış kullanılsın mı. */
  ortalamaYoksaSonAlis?: boolean;
  bakiye?: BakiyeDurumu;
  aktiflik?: Aktiflik;
  kodBas?: string;
  kodBit?: string;
  hesapTuru?: string;
  kategori?: string;
  marka?: string;
  ara?: string;
  siralama?: EnvanterSiralamasi;
}

export interface EnvanterUrunu {
  id: string; kod: string; ad: string; birim: string; aktif: boolean;
  hesapTuru?: string | null; kategori?: string | null; marka?: string | null;
  /** Fiyat grubu seçildiyse o gruba göre satış fiyatı. */
  satisFiyati?: number | null;
}
export interface EnvanterMiktari { urunId: string; depoId: string | null; miktar: number }
export interface EnvanterMaliyeti { urunId: string; girisMiktar: number; girisTutar: number; sonAlis: number | null }

export interface EnvanterSatiri {
  sira: number; urunId: string; kod: string; ad: string; birim: string;
  hesapTuru: string | null; kategori: string | null; marka: string | null;
  depoId: string | null; depoAdi: string | null;
  miktar: number;
  ortalama: number | null; ortalamaTutar: number | null;
  /** Ortalama dönemde alış olmadığı için son alıştan alındıysa true. */
  ortalamaSonAlistan: boolean;
  sonAlis: number | null; sonAlisTutar: number | null;
  /** Son alışın ortalamaya göre farkı, yüzde. */
  degisim: number | null;
  satisFiyati: number | null; satisTutari: number | null;
}
export interface EnvanterToplami { kalem: number; ortalamaTutar: number; sonAlisTutar: number; satisTutari: number; eksiKalem: number }

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Ortalama maliyet döneminin ilk günü (dahil); 'tum' için null. */
export function ortalamaBaslangici(tarih: string, donem: OrtalamaDonemi = '1y'): string | null {
  if (donem === 'tum') return null;
  const [y, a, g] = tarih.split('-').map(Number);
  const ay = donem === '3a' ? 3 : donem === '6a' ? 6 : 12;
  const d = new Date(Date.UTC(y, a - 1 - ay, g + 1));
  return d.toISOString().slice(0, 10);
}

const buyuk = (s: string) => s.toLocaleUpperCase('tr');

/** Kart süzgeçleri (kod aralığı, tür, kategori, marka, aktiflik, arama). */
export function envanterUrunSuz(u: EnvanterUrunu, s: EnvanterSecenekleri): boolean {
  const aktiflik = s.aktiflik ?? 'aktif';
  if (aktiflik === 'aktif' && !u.aktif) return false;
  if (aktiflik === 'pasif' && u.aktif) return false;
  if (s.kodBas && buyuk(u.kod) < buyuk(s.kodBas)) return false;
  if (s.kodBit && buyuk(u.kod) > buyuk(s.kodBit) && !buyuk(u.kod).startsWith(buyuk(s.kodBit))) return false;
  if (s.hesapTuru && u.hesapTuru !== s.hesapTuru) return false;
  if (s.kategori && (u.kategori ?? '') !== s.kategori) return false;
  if (s.marka && (u.marka ?? '') !== s.marka) return false;
  if (s.ara) {
    const a = buyuk(s.ara.trim());
    if (a && !buyuk(`${u.kod} ${u.ad}`).includes(a)) return false;
  }
  return true;
}

function bakiyeUyar(m: number, b: BakiyeDurumu = 'tumu') {
  if (b === 'pozitif') return m > 0;
  if (b === 'negatif') return m < 0;
  if (b === 'sifir') return m === 0;
  if (b === 'sifirOlmayan') return m !== 0;
  return true;
}

export function envanterHesapla(girdi: {
  urunler: EnvanterUrunu[];
  miktarlar: EnvanterMiktari[];
  maliyetler: EnvanterMaliyeti[];
  depoAdlari?: Record<string, string>;
  secenekler: EnvanterSecenekleri;
}): { satirlar: EnvanterSatiri[]; toplam: EnvanterToplami } {
  const s = girdi.secenekler;
  const maliyet = new Map(girdi.maliyetler.map((m) => [m.urunId, m]));
  const miktarlar = new Map<string, EnvanterMiktari[]>();
  for (const m of girdi.miktarlar) {
    const l = miktarlar.get(m.urunId) ?? [];
    l.push(m); miktarlar.set(m.urunId, l);
  }
  const satirlar: EnvanterSatiri[] = [];
  for (const u of girdi.urunler) {
    if (!envanterUrunSuz(u, s)) continue;
    let gruplar = miktarlar.get(u.id) ?? [];
    if (!s.depoGruplu) gruplar = [{ urunId: u.id, depoId: null, miktar: gruplar.reduce((t, g) => t + g.miktar, 0) }];
    else if (gruplar.length === 0) gruplar = [{ urunId: u.id, depoId: null, miktar: 0 }];
    const ml = maliyet.get(u.id);
    const gercekOrt = ml && ml.girisMiktar > 0 ? r4(ml.girisTutar / ml.girisMiktar) : null;
    const sonAlis = ml?.sonAlis ?? null;
    const ortalamaSonAlistan = gercekOrt === null && sonAlis !== null && (s.ortalamaYoksaSonAlis ?? true);
    const ortalama = gercekOrt ?? (ortalamaSonAlistan ? sonAlis : null);
    const degisim = ortalama && sonAlis !== null && !ortalamaSonAlistan ? r2(((sonAlis - ortalama) / ortalama) * 100) : null;
    for (const g of gruplar) {
      const m = r3(g.miktar);
      if (!bakiyeUyar(m, s.bakiye)) continue;
      satirlar.push({
        sira: 0, urunId: u.id, kod: u.kod, ad: u.ad, birim: u.birim,
        hesapTuru: u.hesapTuru ?? null, kategori: u.kategori ?? null, marka: u.marka ?? null,
        depoId: g.depoId, depoAdi: g.depoId ? girdi.depoAdlari?.[g.depoId] ?? null : null,
        miktar: m,
        ortalama, ortalamaTutar: ortalama === null ? null : r2(m * ortalama), ortalamaSonAlistan,
        sonAlis, sonAlisTutar: sonAlis === null ? null : r2(m * sonAlis),
        degisim,
        satisFiyati: u.satisFiyati ?? null, satisTutari: u.satisFiyati == null ? null : r2(m * u.satisFiyati),
      });
    }
  }
  const tutar = (x: EnvanterSatiri) => (s.maliyet === 'sonAlis' ? x.sonAlisTutar : x.ortalamaTutar) ?? 0;
  const tr = (a: string, b: string) => a.localeCompare(b, 'tr', { numeric: true });
  const sirala = s.siralama ?? 'kod';
  satirlar.sort((a, b) => (sirala === 'ad' ? tr(a.ad, b.ad)
    : sirala === 'miktar' ? b.miktar - a.miktar
      : sirala === 'tutar' ? tutar(b) - tutar(a) : tr(a.kod, b.kod)) || tr(a.kod, b.kod) || tr(a.depoAdi ?? '', b.depoAdi ?? ''));
  satirlar.forEach((x, i) => { x.sira = i + 1; });
  const toplam: EnvanterToplami = { kalem: satirlar.length, ortalamaTutar: 0, sonAlisTutar: 0, satisTutari: 0, eksiKalem: 0 };
  for (const x of satirlar) {
    toplam.ortalamaTutar += x.ortalamaTutar ?? 0;
    toplam.sonAlisTutar += x.sonAlisTutar ?? 0;
    toplam.satisTutari += x.satisTutari ?? 0;
    if (x.miktar < 0) toplam.eksiKalem++;
  }
  toplam.ortalamaTutar = r2(toplam.ortalamaTutar); toplam.sonAlisTutar = r2(toplam.sonAlisTutar); toplam.satisTutari = r2(toplam.satisTutari);
  return { satirlar, toplam };
}
