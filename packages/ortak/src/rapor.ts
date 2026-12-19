/**
 * Rapor tasarımcısının anlamsal katmanı: veri setleri, boyutlar ve ölçüler
 * burada bir kez tanımlanır. Kullanıcı yalnızca bu listeden seçer; serbest
 * SQL yoktur. API bu tanımları SQL'e çevirir, önizleme ise aynı tanımları
 * bellekteki verilere uygular.
 */

export type VeriSetiAdi = 'stok_hareketleri' | 'anlik_stok' | 'cari_hareketleri' | 'siparisler' | 'faturalar' | 'sevkiyatlar';
export type Toplama = 'toplam' | 'say';

export interface Boyut { ad: string; baslik: string; tarih?: boolean }
export interface Olcu { ad: string; baslik: string; toplama: Toplama; /** Kaynak alan; 'say' için gerekmez. */ alan?: string; para?: boolean }
export interface VeriSeti { ad: VeriSetiAdi; baslik: string; aciklama: string; izin: string; boyutlar: Boyut[]; olculer: Olcu[] }

export const VERI_SETLERI: VeriSeti[] = [
  {
    ad: 'stok_hareketleri', baslik: 'Stok hareketleri', izin: 'stok.oku',
    aciklama: 'Giriş, çıkış, fire, sayım ve transfer kayıtları',
    boyutlar: [
      { ad: 'firma', baslik: 'Firma' }, { ad: 'depo', baslik: 'Depo' }, { ad: 'urun', baslik: 'Ürün' },
      { ad: 'urunKodu', baslik: 'Ürün kodu' }, { ad: 'tur', baslik: 'Hareket türü' }, { ad: 'yon', baslik: 'Yön' },
      { ad: 'birim', baslik: 'Birim' }, { ad: 'gun', baslik: 'Gün', tarih: true }, { ad: 'ay', baslik: 'Ay', tarih: true },
    ],
    olculer: [
      { ad: 'netMiktar', baslik: 'Net miktar', toplama: 'toplam', alan: 'netMiktar' },
      { ad: 'giris', baslik: 'Giriş miktarı', toplama: 'toplam', alan: 'giris' },
      { ad: 'cikis', baslik: 'Çıkış miktarı', toplama: 'toplam', alan: 'cikis' },
      { ad: 'fire', baslik: 'Fire miktarı', toplama: 'toplam', alan: 'fire' },
      { ad: 'girisTutari', baslik: 'Giriş tutarı', toplama: 'toplam', alan: 'girisTutari', para: true },
      { ad: 'hareketSayisi', baslik: 'Hareket sayısı', toplama: 'say' },
    ],
  },
  {
    ad: 'anlik_stok', baslik: 'Anlık stok', izin: 'stok.oku',
    aciklama: 'Depo ve ürün bazında şu anki miktarlar',
    boyutlar: [
      { ad: 'firma', baslik: 'Firma' }, { ad: 'depo', baslik: 'Depo' }, { ad: 'urun', baslik: 'Ürün' },
      { ad: 'urunKodu', baslik: 'Ürün kodu' }, { ad: 'birim', baslik: 'Birim' }, { ad: 'durum', baslik: 'Stok durumu' },
      { ad: 'marka', baslik: 'Marka' }, { ad: 'kategori', baslik: 'Kategori' }, { ad: 'hesapTuru', baslik: 'Hesap türü' },
    ],
    olculer: [
      { ad: 'miktar', baslik: 'Miktar', toplama: 'toplam', alan: 'miktar' },
      { ad: 'kalemSayisi', baslik: 'Kalem sayısı', toplama: 'say' },
    ],
  },
  {
    ad: 'cari_hareketleri', baslik: 'Cari hareketler', izin: 'cari.oku',
    aciklama: 'Fatura, tahsilat, ödeme ve açılış kayıtları',
    boyutlar: [
      { ad: 'firma', baslik: 'Firma' }, { ad: 'cari', baslik: 'Cari' }, { ad: 'cariKodu', baslik: 'Cari kodu' },
      { ad: 'cariTuru', baslik: 'Cari türü' }, { ad: 'belgeTuru', baslik: 'Belge türü' },
      { ad: 'gun', baslik: 'Gün', tarih: true }, { ad: 'ay', baslik: 'Ay', tarih: true },
    ],
    olculer: [
      { ad: 'borc', baslik: 'Borç', toplama: 'toplam', alan: 'borc', para: true },
      { ad: 'alacak', baslik: 'Alacak', toplama: 'toplam', alan: 'alacak', para: true },
      { ad: 'bakiye', baslik: 'Bakiye (borç − alacak)', toplama: 'toplam', alan: 'bakiye', para: true },
      { ad: 'hareketSayisi', baslik: 'Hareket sayısı', toplama: 'say' },
    ],
  },
  {
    ad: 'siparisler', baslik: 'Siparişler', izin: 'siparis.oku',
    aciklama: 'Satış ve satınalma siparişlerinin satırları',
    boyutlar: [
      { ad: 'firma', baslik: 'Firma' }, { ad: 'siparisTuru', baslik: 'Sipariş türü' }, { ad: 'siparisNo', baslik: 'Sipariş no' },
      { ad: 'cari', baslik: 'Cari' }, { ad: 'urun', baslik: 'Ürün' }, { ad: 'urunKodu', baslik: 'Ürün kodu' },
      { ad: 'durum', baslik: 'Durum' }, { ad: 'gun', baslik: 'Gün', tarih: true }, { ad: 'ay', baslik: 'Ay', tarih: true },
    ],
    olculer: [
      { ad: 'tutar', baslik: 'Tutar (KDV hariç)', toplama: 'toplam', alan: 'tutar', para: true },
      { ad: 'kdvliTutar', baslik: 'KDV dahil tutar', toplama: 'toplam', alan: 'kdvliTutar', para: true },
      { ad: 'miktar', baslik: 'Sipariş miktarı', toplama: 'toplam', alan: 'miktar' },
      { ad: 'teslimMiktar', baslik: 'Teslim edilen', toplama: 'toplam', alan: 'teslimMiktar' },
      { ad: 'kalanMiktar', baslik: 'Kalan miktar', toplama: 'toplam', alan: 'kalanMiktar' },
      { ad: 'satirSayisi', baslik: 'Satır sayısı', toplama: 'say' },
    ],
  },
  {
    ad: 'faturalar', baslik: 'Faturalar', izin: 'fatura.oku',
    aciklama: 'Satış ve alış faturalarının satırları (iptaller hariç)',
    boyutlar: [
      { ad: 'firma', baslik: 'Firma' }, { ad: 'faturaYonu', baslik: 'Fatura yönü' }, { ad: 'belgeTuru', baslik: 'Belge türü' },
      { ad: 'faturaNo', baslik: 'Fatura no' }, { ad: 'cari', baslik: 'Cari' }, { ad: 'urun', baslik: 'Ürün' },
      { ad: 'urunKodu', baslik: 'Ürün kodu' }, { ad: 'gun', baslik: 'Gün', tarih: true }, { ad: 'ay', baslik: 'Ay', tarih: true },
    ],
    olculer: [
      { ad: 'tutar', baslik: 'Matrah', toplama: 'toplam', alan: 'tutar', para: true },
      { ad: 'kdv', baslik: 'KDV', toplama: 'toplam', alan: 'kdv', para: true },
      { ad: 'kdvliTutar', baslik: 'KDV dahil tutar', toplama: 'toplam', alan: 'kdvliTutar', para: true },
      { ad: 'miktar', baslik: 'Miktar', toplama: 'toplam', alan: 'miktar' },
      { ad: 'satirSayisi', baslik: 'Satır sayısı', toplama: 'say' },
    ],
  },
  {
    ad: 'sevkiyatlar', baslik: 'Sevkiyatlar', izin: 'siparis.oku',
    aciklama: 'Depodan çıkan sevkiyatların ve irsaliyelerin satırları',
    boyutlar: [
      { ad: 'firma', baslik: 'Firma' }, { ad: 'sevkiyatNo', baslik: 'Sevkiyat no' }, { ad: 'irsaliyeNo', baslik: 'İrsaliye no' },
      { ad: 'siparisNo', baslik: 'Sipariş no' }, { ad: 'cari', baslik: 'Cari' }, { ad: 'depo', baslik: 'Depo' },
      { ad: 'urun', baslik: 'Ürün' }, { ad: 'urunKodu', baslik: 'Ürün kodu' }, { ad: 'durum', baslik: 'Durum' },
      { ad: 'plaka', baslik: 'Plaka' }, { ad: 'sofor', baslik: 'Şoför' }, { ad: 'il', baslik: 'İl' },
      { ad: 'gun', baslik: 'Gün', tarih: true }, { ad: 'ay', baslik: 'Ay', tarih: true },
    ],
    olculer: [
      { ad: 'miktar', baslik: 'Planlanan miktar', toplama: 'toplam', alan: 'miktar' },
      { ad: 'toplanan', baslik: 'Toplanan', toplama: 'toplam', alan: 'toplanan' },
      { ad: 'sevkEdilen', baslik: 'Sevk edilen', toplama: 'toplam', alan: 'sevkEdilen' },
      { ad: 'satirSayisi', baslik: 'Satır sayısı', toplama: 'say' },
    ],
  },
];

export const veriSeti = (ad: string) => VERI_SETLERI.find((v) => v.ad === ad);

export type Gorunum = 'tablo' | 'cubuk' | 'cizgi' | 'sayi';

export interface RaporTanimi {
  veriSeti: VeriSetiAdi;
  satirlar: string[];
  sutunlar: string[];
  degerler: string[];
  filtreler: { alan: string; degerler: string[] }[];
  tarihAraligi?: { baslangic?: string; bitis?: string };
  siralama?: { alan: string; yon: 'artan' | 'azalan' };
  gorunum: Gorunum;
  /** Boşsa kullanıcının görebildiği seçili firma. */
  firmaIdler?: string[];
}

export interface RaporSonucu {
  alanlar: { ad: string; baslik: string; olcu: boolean; para?: boolean }[];
  satirlar: Record<string, string | number | null>[];
  kesildi: boolean;
}

export const RAPOR_SATIR_SINIRI = 2000;

/** Tanımı veri setine göre denetler. Hata varsa mesaj döner. */
export function raporTanimiDenetle(t: RaporTanimi): string | undefined {
  const vs = veriSeti(t.veriSeti);
  if (!vs) return 'Bilinmeyen veri seti.';
  const boyutAdlari = new Set(vs.boyutlar.map((b) => b.ad));
  const olcuAdlari = new Set(vs.olculer.map((o) => o.ad));
  for (const b of [...t.satirlar, ...t.sutunlar, ...t.filtreler.map((f) => f.alan)]) {
    if (!boyutAdlari.has(b)) return `"${b}" bu veri setinde bir boyut değil.`;
  }
  for (const o of t.degerler) if (!olcuAdlari.has(o)) return `"${o}" bu veri setinde bir ölçü değil.`;
  if (t.degerler.length === 0) return 'En az bir değer (ölçü) seçin.';
  if (new Set([...t.satirlar, ...t.sutunlar]).size !== t.satirlar.length + t.sutunlar.length) return 'Bir boyut hem satırda hem sütunda olamaz.';
  if (t.siralama && !boyutAdlari.has(t.siralama.alan) && !olcuAdlari.has(t.siralama.alan)) return 'Sıralama alanı geçersiz.';
  return undefined;
}

export function sonucAlanlari(t: RaporTanimi): RaporSonucu['alanlar'] {
  const vs = veriSeti(t.veriSeti)!;
  return [
    ...[...t.satirlar, ...t.sutunlar].map((b) => ({ ad: b, baslik: vs.boyutlar.find((x) => x.ad === b)!.baslik, olcu: false })),
    ...t.degerler.map((o) => { const x = vs.olculer.find((y) => y.ad === o)!; return { ad: o, baslik: x.baslik, olcu: true, para: x.para }; }),
  ];
}

/**
 * Tanımı düz kayıtlar üzerinde çalıştırır (önizleme ve testler için).
 * Kayıtlar her boyut ve ölçü alanını taşımalıdır; tarih için 'gun' (YYYY-MM-DD).
 */
export function raporuBellekteCalistir(t: RaporTanimi, kayitlar: Record<string, unknown>[]): RaporSonucu {
  const hata = raporTanimiDenetle(t);
  if (hata) throw new Error(hata);
  const vs = veriSeti(t.veriSeti)!;
  const boyutlar = [...t.satirlar, ...t.sutunlar];
  const gruplar = new Map<string, Record<string, string | number | null>>();
  for (const k of kayitlar) {
    if (t.filtreler.some((f) => f.degerler.length && !f.degerler.includes(String(k[f.alan] ?? '')))) continue;
    if (t.tarihAraligi?.baslangic && String(k.gun) < t.tarihAraligi.baslangic) continue;
    if (t.tarihAraligi?.bitis && String(k.gun) > t.tarihAraligi.bitis) continue;
    const anahtar = JSON.stringify(boyutlar.map((b) => k[b] ?? null));
    const g: Record<string, string | number | null> = gruplar.get(anahtar)
      ?? Object.fromEntries([...boyutlar.map((b) => [b, (k[b] ?? null) as string | null]), ...t.degerler.map((o) => [o, 0])]);
    gruplar.set(anahtar, g);
    for (const o of t.degerler) {
      const tanim = vs.olculer.find((x) => x.ad === o)!;
      g[o] = (g[o] as number) + (tanim.toplama === 'say' ? 1 : Number(k[tanim.alan!] ?? 0));
    }
  }
  let satirlar = [...gruplar.values()].map((s) => {
    for (const o of t.degerler) s[o] = Math.round((s[o] as number) * 1000) / 1000;
    return s;
  });
  satirlar = siralaRapor(t, satirlar);
  const kesildi = satirlar.length > RAPOR_SATIR_SINIRI;
  return { alanlar: sonucAlanlari(t), satirlar: satirlar.slice(0, RAPOR_SATIR_SINIRI), kesildi };
}

export function siralaRapor(t: RaporTanimi, satirlar: RaporSonucu['satirlar']): RaporSonucu['satirlar'] {
  const s = t.siralama ?? (t.satirlar[0] ? { alan: t.satirlar[0], yon: 'artan' as const } : { alan: t.degerler[0], yon: 'azalan' as const });
  const carpan = s.yon === 'artan' ? 1 : -1;
  const ikincil = [...t.satirlar, ...t.sutunlar];
  const karsilastir = (a: unknown, b: unknown) =>
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a ?? '').localeCompare(String(b ?? ''), 'tr');
  return [...satirlar].sort((a, b) => carpan * karsilastir(a[s.alan], b[s.alan])
    || ikincil.reduce((r, k) => r || karsilastir(a[k], b[k]), 0));
}

export interface Pivot {
  satirBasliklari: string[][];
  sutunBasliklari: string[][];
  /** hucreler[satır][sütun][ölçü] */
  hucreler: (number | null)[][][];
  satirToplamlari: number[][];
  sutunToplamlari: number[][];
  genelToplam: number[];
}

/** Gruplanmış sonucu satır × sütun pivot tablosuna çevirir. */
export function pivotla(t: RaporTanimi, sonuc: RaporSonucu): Pivot {
  const anahtar = (s: Record<string, unknown>, alanlar: string[]) => alanlar.map((a) => String(s[a] ?? '—'));
  const satirMap = new Map<string, string[]>(), sutunMap = new Map<string, string[]>();
  for (const s of sonuc.satirlar) {
    const r = anahtar(s, t.satirlar), c = anahtar(s, t.sutunlar);
    satirMap.set(JSON.stringify(r), r); sutunMap.set(JSON.stringify(c), c);
  }
  const sutunlar = [...sutunMap.values()].sort((a, b) => a.join().localeCompare(b.join(), 'tr'));
  const satirlar = [...satirMap.values()];
  const si = new Map(satirlar.map((r, i) => [JSON.stringify(r), i])), ci = new Map(sutunlar.map((c, i) => [JSON.stringify(c), i]));
  const n = t.degerler.length;
  const hucreler = satirlar.map(() => sutunlar.map(() => Array<number | null>(n).fill(null)));
  const satirToplamlari = satirlar.map(() => Array(n).fill(0)), sutunToplamlari = sutunlar.map(() => Array(n).fill(0));
  const genelToplam = Array(n).fill(0);
  for (const s of sonuc.satirlar) {
    const i = si.get(JSON.stringify(anahtar(s, t.satirlar)))!, j = ci.get(JSON.stringify(anahtar(s, t.sutunlar)))!;
    t.degerler.forEach((o, k) => {
      const v = Number(s[o] ?? 0);
      hucreler[i][j][k] = (hucreler[i][j][k] ?? 0) + v;
      satirToplamlari[i][k] += v; sutunToplamlari[j][k] += v; genelToplam[k] += v;
    });
  }
  return { satirBasliklari: satirlar, sutunBasliklari: sutunlar, hucreler, satirToplamlari, sutunToplamlari, genelToplam };
}

/** Hazır rapor şablonları (kopyalanıp düzenlenebilir). */
export const HAZIR_RAPORLAR: { ad: string; tanim: RaporTanimi }[] = [
  { ad: 'Depo bazında anlık stok', tanim: { veriSeti: 'anlik_stok', satirlar: ['urun'], sutunlar: ['depo'], degerler: ['miktar'], filtreler: [], gorunum: 'tablo' } },
  { ad: 'Kritik seviyedeki ürünler', tanim: { veriSeti: 'anlik_stok', satirlar: ['urun', 'depo'], sutunlar: [], degerler: ['miktar'], filtreler: [{ alan: 'durum', degerler: ['Kritik'] }], gorunum: 'tablo' } },
  { ad: 'Ürün bazında fire', tanim: { veriSeti: 'stok_hareketleri', satirlar: ['urun'], sutunlar: [], degerler: ['fire'], filtreler: [{ alan: 'tur', degerler: ['Fire'] }], siralama: { alan: 'fire', yon: 'azalan' }, gorunum: 'cubuk' } },
  { ad: 'Günlük stok çıkışı', tanim: { veriSeti: 'stok_hareketleri', satirlar: ['gun'], sutunlar: [], degerler: ['cikis'], filtreler: [], gorunum: 'cizgi' } },
  { ad: 'Aylık satış (müşteriye göre)', tanim: { veriSeti: 'siparisler', satirlar: ['cari'], sutunlar: ['ay'], degerler: ['tutar'], filtreler: [{ alan: 'siparisTuru', degerler: ['Satış'] }], gorunum: 'tablo' } },
  { ad: 'Bekleyen sipariş kalemleri', tanim: { veriSeti: 'siparisler', satirlar: ['siparisNo', 'urun'], sutunlar: [], degerler: ['kalanMiktar', 'tutar'], filtreler: [{ alan: 'durum', degerler: ['Onaylandı', 'Kısmi teslim'] }], gorunum: 'tablo' } },
  { ad: 'Araç bazında sevkiyat', tanim: { veriSeti: 'sevkiyatlar', satirlar: ['plaka'], sutunlar: ['durum'], degerler: ['sevkEdilen'], filtreler: [], gorunum: 'tablo' } },
  { ad: 'Aylık KDV özeti', tanim: { veriSeti: 'faturalar', satirlar: ['ay'], sutunlar: ['faturaYonu'], degerler: ['kdv'], filtreler: [], gorunum: 'tablo' } },
  { ad: 'Cari bakiyeleri', tanim: { veriSeti: 'cari_hareketleri', satirlar: ['cari'], sutunlar: [], degerler: ['borc', 'alacak', 'bakiye'], filtreler: [], siralama: { alan: 'bakiye', yon: 'azalan' }, gorunum: 'tablo' } },
  { ad: 'Firmalara göre stok (merkez)', tanim: { veriSeti: 'anlik_stok', satirlar: ['urun'], sutunlar: ['firma'], degerler: ['miktar'], filtreler: [], gorunum: 'tablo' } },
];

/** Görünen değerler: hareket türü ve cari/belge türleri için Türkçe adlar. */
export const ETIKETLER: Record<string, Record<string, string>> = {
  tur: { acilis: 'Açılış', giris: 'Giriş', cikis: 'Çıkış', sayim_fazlasi: 'Sayım fazlası', sayim_eksigi: 'Sayım eksiği', fire: 'Fire', transfer: 'Transfer', sevk: 'Satış sevki', kabul: 'Mal kabul', uretim_giris: 'Üretim girişi', uretim_cikis: 'Üretime çıkış' },
  cariTuru: { musteri: 'Müşteri', tedarikci: 'Tedarikçi', her_ikisi: 'Müşteri ve tedarikçi' },
  belgeTuru: { acilis: 'Açılış', fatura: 'Fatura', tahsilat: 'Tahsilat', odeme: 'Ödeme', iade: 'İade', duzeltme: 'Düzeltme' },
};
