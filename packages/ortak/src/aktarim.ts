/**
 * Başka programlardan (Excel, Logo, Mikro, Netsis…) veri aktarımı için ortak
 * kurallar. Hem API hem tarayıcıdaki önizleme aynı doğrulamayı kullanır.
 */

export type AktarimTuru = 'cari' | 'urun' | 'hesap';
export type HamSatir = Record<string, unknown>;

export interface HedefAlan {
  ad: string;
  baslik: string;
  zorunlu?: boolean;
  /** Kaynak dosyadaki sütun başlıkları için olası adlar (küçük harf, Türkçe karakter sadeleştirilmiş). */
  esanlamlar: string[];
}

export const HEDEF_ALANLAR: Record<AktarimTuru, HedefAlan[]> = {
  cari: [
    { ad: 'kod', baslik: 'Cari kodu', zorunlu: true, esanlamlar: ['kod', 'cari kodu', 'cari kod', 'hesap kodu', 'musteri kodu', 'carikod', 'code'] },
    { ad: 'unvan', baslik: 'Unvan', zorunlu: true, esanlamlar: ['unvan', 'unvani', 'cari adi', 'cari unvani', 'firma adi', 'ad', 'adi', 'musteri adi', 'name', 'cari adi/unvani'] },
    { ad: 'tur', baslik: 'Tür (müşteri/tedarikçi)', esanlamlar: ['tur', 'tip', 'cari turu', 'cari tipi', 'hesap turu', 'type'] },
    { ad: 'vergiNo', baslik: 'Vergi / TC kimlik no', esanlamlar: ['vergi no', 'vergi numarasi', 'vkn', 'tckn', 'tc kimlik no', 'vergi no/tckn', 'vergi kimlik no'] },
    { ad: 'vergiDairesi', baslik: 'Vergi dairesi', esanlamlar: ['vergi dairesi', 'vd', 'vergi d.'] },
    { ad: 'telefon', baslik: 'Telefon', esanlamlar: ['telefon', 'tel', 'telefon 1', 'gsm', 'cep', 'phone'] },
    { ad: 'eposta', baslik: 'E-posta', esanlamlar: ['eposta', 'e-posta', 'email', 'e-mail', 'mail'] },
    { ad: 'adres', baslik: 'Adres', esanlamlar: ['adres', 'adres 1', 'address'] },
    { ad: 'riskLimiti', baslik: 'Risk limiti', esanlamlar: ['risk limiti', 'risk', 'kredi limiti', 'limit'] },
    { ad: 'bakiye', baslik: 'Açılış bakiyesi (+ borçlu, − alacaklı)', esanlamlar: ['bakiye', 'acilis bakiyesi', 'devir bakiye', 'devir', 'bakiye tl'] },
  ],
  urun: [
    { ad: 'kod', baslik: 'Stok kodu', zorunlu: true, esanlamlar: ['kod', 'stok kodu', 'stok kod', 'urun kodu', 'malzeme kodu', 'sku', 'code'] },
    { ad: 'ad', baslik: 'Ürün adı', zorunlu: true, esanlamlar: ['ad', 'adi', 'stok adi', 'urun adi', 'malzeme adi', 'aciklama', 'name', 'stok ismi'] },
    { ad: 'barkod', baslik: 'Barkod', esanlamlar: ['barkod', 'barcode', 'ean', 'barkod 1'] },
    { ad: 'birim', baslik: 'Birim', esanlamlar: ['birim', 'olcu birimi', 'ana birim', 'birim 1', 'unit'] },
    { ad: 'kdvOrani', baslik: 'KDV oranı', esanlamlar: ['kdv', 'kdv orani', 'kdv %', 'vergi orani', 'satis kdv'] },
    { ad: 'kritikStok', baslik: 'Kritik stok', esanlamlar: ['kritik stok', 'minimum stok', 'min stok', 'asgari stok', 'emniyet stogu'] },
    { ad: 'miktar', baslik: 'Açılış stoğu', esanlamlar: ['miktar', 'stok', 'stok miktari', 'mevcut', 'kalan', 'acilis stogu', 'bakiye'] },
    { ad: 'birimMaliyet', baslik: 'Birim maliyet', esanlamlar: ['maliyet', 'birim maliyet', 'alis fiyati', 'birim fiyat', 'fiyat'] },
  ],
  hesap: [
    { ad: 'kod', baslik: 'Hesap kodu', zorunlu: true, esanlamlar: ['kod', 'kodu', 'hesap kodu', 'hesap kod', 'muhasebe kodu', 'account code', 'code'] },
    { ad: 'ad', baslik: 'Hesap adı', zorunlu: true, esanlamlar: ['ad', 'adi', 'hesap adi', 'aciklama 1', 'account name', 'name', 'unvan'] },
    { ad: 'bakiyeTuru', baslik: 'Bakiye türü (borçlu/alacaklı/serbest)', esanlamlar: ['bakiye turu', 'calisma sekli', 'hesap turu', 'tur', 'tip'] },
    { ad: 'aktif', baslik: 'Aktif', esanlamlar: ['aktif', 'durum', 'kullanimda'] },
    { ad: 'aciklama', baslik: 'Açıklama', esanlamlar: ['aciklama', 'not', 'notlar'] },
  ],
};

export const BIRIMLER = ['ADET', 'KG', 'GR', 'LT', 'ML', 'PAKET', 'KOLI', 'PORSIYON'] as const;
export type Birim = (typeof BIRIMLER)[number];

const BIRIM_ESANLAM: Record<string, Birim> = {
  adet: 'ADET', ad: 'ADET', 'ad.': 'ADET', pcs: 'ADET', piece: 'ADET', ea: 'ADET',
  kg: 'KG', kilo: 'KG', kilogram: 'KG', gr: 'GR', g: 'GR', gram: 'GR',
  lt: 'LT', l: 'LT', litre: 'LT', ml: 'ML', mililitre: 'ML',
  paket: 'PAKET', pk: 'PAKET', koli: 'KOLI', kl: 'KOLI', porsiyon: 'PORSIYON', prs: 'PORSIYON',
};

/** Karşılaştırma için: küçük harf, Türkçe karakterler sade, boşluklar tek. */
export function sadelestir(s: string): string {
  return s.toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Kaynak sütun başlıklarını hedef alanlara otomatik eşler. Döner: hedef alan → kaynak sütun. */
export function otomatikEsle(tur: AktarimTuru, sutunlar: string[]): Record<string, string> {
  const sonuc: Record<string, string> = {};
  const kullanilan = new Set<string>();
  for (const alan of HEDEF_ALANLAR[tur]) {
    const bulunan = sutunlar.find((s) => !kullanilan.has(s) && alan.esanlamlar.includes(sadelestir(s)))
      ?? sutunlar.find((s) => !kullanilan.has(s) && alan.esanlamlar.some((e) => e.length > 3 && sadelestir(s).includes(e)));
    if (bulunan) { sonuc[alan.ad] = bulunan; kullanilan.add(bulunan); }
  }
  return sonuc;
}

/** "1.234,56", "1234.56", "1,234.56", 1234.56 → 1234.56. Boş → undefined, okunamazsa NaN. */
export function sayiOku(v: unknown): number | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'number') return v;
  let s = String(v).trim().replace(/\s|TL|₺/gi, '');
  if (s === '' || s === '-') return undefined;
  const virgul = s.lastIndexOf(','), nokta = s.lastIndexOf('.');
  if (virgul > -1 && nokta > -1) {
    s = virgul > nokta ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (virgul > -1) {
    s = s.replace(',', '.');
  } else if (nokta > -1 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const yazi = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

export interface CariSatiri {
  kod: string; unvan: string; tur: 'musteri' | 'tedarikci' | 'her_ikisi';
  vergiNo?: string; vergiDairesi?: string; telefon?: string; eposta?: string; adres?: string;
  riskLimiti?: number; bakiye?: number;
}
export interface UrunSatiri {
  kod: string; ad: string; barkod?: string; birim: Birim; kdvOrani: 0 | 1 | 10 | 20;
  kritikStok: number; miktar?: number; birimMaliyet?: number;
}
export type Dogrulama<T> = { veri: T; hatalar: [] } | { veri?: undefined; hatalar: string[] };

function turOku(v: unknown): CariSatiri['tur'] | undefined {
  const s = sadelestir(yazi(v));
  if (!s) return 'musteri';
  if (['musteri', 'alici', 'm', 'satis', 'customer'].includes(s)) return 'musteri';
  if (['tedarikci', 'satici', 't', 'alis', 'supplier', 'saglayici'].includes(s)) return 'tedarikci';
  if (['her ikisi', 'alici satici', 'alici-satici', 'ikisi', 'a/s'].includes(s)) return 'her_ikisi';
  return undefined;
}

/** Eşlenmiş bir satırı (hedef alan adı → değer) doğrular ve temizler. */
export function cariSatiriDogrula(h: HamSatir): Dogrulama<CariSatiri> {
  const hatalar: string[] = [];
  const kod = yazi(h.kod), unvan = yazi(h.unvan);
  if (!kod) hatalar.push('Cari kodu boş');
  else if (kod.length > 30) hatalar.push('Cari kodu 30 karakterden uzun');
  if (unvan.length < 2) hatalar.push('Unvan boş veya çok kısa');
  const tur = turOku(h.tur);
  if (!tur) hatalar.push(`Tür anlaşılamadı: "${yazi(h.tur)}"`);
  const vergiNo = yazi(h.vergiNo).replace(/\s/g, '');
  if (vergiNo && !/^[0-9]{10,11}$/.test(vergiNo)) hatalar.push(`Vergi no geçersiz: "${vergiNo}"`);
  const eposta = yazi(h.eposta);
  if (eposta && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(eposta)) hatalar.push(`E-posta geçersiz: "${eposta}"`);
  const riskLimiti = sayiOku(h.riskLimiti), bakiye = sayiOku(h.bakiye);
  if (Number.isNaN(riskLimiti) || (riskLimiti ?? 0) < 0) hatalar.push('Risk limiti sayı değil');
  if (Number.isNaN(bakiye)) hatalar.push('Bakiye sayı değil');
  if (hatalar.length) return { hatalar };
  return { hatalar: [], veri: {
    kod, unvan, tur: tur!, vergiNo: vergiNo || undefined, vergiDairesi: yazi(h.vergiDairesi) || undefined,
    telefon: yazi(h.telefon) || undefined, eposta: eposta || undefined, adres: yazi(h.adres) || undefined,
    riskLimiti, bakiye: bakiye ? Math.round(bakiye * 100) / 100 : undefined,
  } };
}

export function urunSatiriDogrula(h: HamSatir): Dogrulama<UrunSatiri> {
  const hatalar: string[] = [];
  const kod = yazi(h.kod), ad = yazi(h.ad);
  if (!kod) hatalar.push('Stok kodu boş');
  else if (kod.length > 30) hatalar.push('Stok kodu 30 karakterden uzun');
  if (ad.length < 2) hatalar.push('Ürün adı boş veya çok kısa');
  const birimHam = sadelestir(yazi(h.birim));
  const birim = birimHam ? (BIRIM_ESANLAM[birimHam] ?? (BIRIMLER as readonly string[]).find((b) => b.toLowerCase() === birimHam)) : 'ADET';
  if (!birim) hatalar.push(`Birim tanınmadı: "${yazi(h.birim)}"`);
  const kdvHam = sayiOku(yazi(h.kdvOrani).replace('%', ''));
  const kdv = kdvHam === undefined ? 20 : kdvHam > 0 && kdvHam < 1 ? Math.round(kdvHam * 100) : kdvHam;
  if (![0, 1, 10, 20].includes(kdv as number)) hatalar.push(`KDV oranı 0, 1, 10 veya 20 olmalı: "${yazi(h.kdvOrani)}"`);
  const kritik = sayiOku(h.kritikStok) ?? 0, miktar = sayiOku(h.miktar), maliyet = sayiOku(h.birimMaliyet);
  if (Number.isNaN(kritik) || kritik < 0) hatalar.push('Kritik stok sayı değil');
  if (Number.isNaN(miktar) || (miktar ?? 0) < 0) hatalar.push('Açılış stoğu sıfır veya pozitif bir sayı olmalı');
  if (Number.isNaN(maliyet) || (maliyet ?? 0) < 0) hatalar.push('Birim maliyet sayı değil');
  if (hatalar.length) return { hatalar };
  return { hatalar: [], veri: {
    kod, ad, barkod: yazi(h.barkod) || undefined, birim: birim as Birim, kdvOrani: kdv as UrunSatiri['kdvOrani'],
    kritikStok: kritik, miktar: miktar || undefined, birimMaliyet: maliyet,
  } };
}

export interface AktarimSonucu {
  toplam: number;
  eklenecek: number;
  atlanacak: number;
  hatali: number;
  /** satir: kaynak dosyadaki 1 tabanlı veri satırı (başlık hariç). */
  hatalar: { satir: number; mesajlar: string[] }[];
  atlananlar: { satir: number; kod: string }[];
  kaydedildi: boolean;
}

/**
 * Satırları doğrular, dosya içi tekrar eden kodları ve sistemde zaten olan
 * kodları ayıklar. Kaydetme işini çağıran yapar.
 */
export function aktarimPlanla<T extends { kod: string }>(
  satirlar: HamSatir[], dogrula: (h: HamSatir) => Dogrulama<T>, mevcutKodlar: Set<string>,
): { gecerli: { satir: number; veri: T }[]; sonuc: Omit<AktarimSonucu, 'kaydedildi'> } {
  const gecerli: { satir: number; veri: T }[] = [];
  const hatalar: AktarimSonucu['hatalar'] = [];
  const atlananlar: AktarimSonucu['atlananlar'] = [];
  const dosyada = new Map<string, number>();
  satirlar.forEach((h, i) => {
    const satir = i + 1;
    if (Object.values(h).every((v) => yazi(v) === '')) return; // boş satır
    const d = dogrula(h);
    if (!d.veri) { hatalar.push({ satir, mesajlar: d.hatalar }); return; }
    const k = d.veri.kod.toLocaleUpperCase('tr');
    if (dosyada.has(k)) { hatalar.push({ satir, mesajlar: [`Kod dosyada tekrar ediyor (${dosyada.get(k)}. satır ile aynı)`] }); return; }
    dosyada.set(k, satir);
    if (mevcutKodlar.has(k)) { atlananlar.push({ satir, kod: d.veri.kod }); return; }
    gecerli.push({ satir, veri: d.veri });
  });
  const toplam = gecerli.length + hatalar.length + atlananlar.length;
  return { gecerli, sonuc: { toplam, eklenecek: gecerli.length, atlanacak: atlananlar.length, hatali: hatalar.length, hatalar, atlananlar } };
}
