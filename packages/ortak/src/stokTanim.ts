/**
 * Stok modülünün "Tanımlar" listeleri (Desen ERP'deki Stok > Tanımlar şeridi).
 * Hepsi aynı tabloda (erp.stok_tanim) türüne göre tutulur: kod, ad, açıklama ve türe özgü ek alanlar.
 */

export type TanimAlanTipi = 'metin' | 'sayi' | 'yuzde';
export interface TanimAlani { ad: string; etiket: string; tip: TanimAlanTipi; ipucu?: string }
export interface TanimTuruBilgisi {
  ad: string;
  /** Menüde ve başlıkta görünen ad. */
  baslik: string;
  /** Tek kaydın adı (ör. "marka"). */
  tekil: string;
  /** Menüdeki grup. */
  grup: 'genel' | 'fiyat' | 'boyut' | 'sevkiyat' | 'sayim';
  aciklama: string;
  alanlar: TanimAlani[];
  /** Stok kartında bu tanımı kullanan alan; listede kaç kartta kullanıldığı gösterilir. */
  urunAlani?: 'marka' | 'kategori1' | 'kategori2' | 'kategori3';
}

export const STOK_TANIM_TURLERI = {
  marka: { ad: 'marka', baslik: 'Marka listesi', tekil: 'marka', grup: 'genel', urunAlani: 'marka', alanlar: [],
    aciklama: 'Stok kartlarındaki marka seçenekleri. Kaç kartta kullanıldığı listede görünür.' },
  sezon: { ad: 'sezon', baslik: 'Sezon listesi', tekil: 'sezon', grup: 'genel',
    alanlar: [{ ad: 'baslangic', etiket: 'Başlangıç', tip: 'metin', ipucu: 'Ör. Mart' }, { ad: 'bitis', etiket: 'Bitiş', tip: 'metin', ipucu: 'Ör. Ağustos' }],
    aciklama: 'Yaz, kış gibi satış sezonları; menü ve kampanya planında kullanılır.' },
  kategori1: { ad: 'kategori1', baslik: 'Kategori 1 listesi', tekil: 'kategori', grup: 'genel', urunAlani: 'kategori1', alanlar: [],
    aciklama: 'Ana kategori (ör. Hammadde, Ambalaj, İçecek).' },
  kategori2: { ad: 'kategori2', baslik: 'Kategori 2 listesi', tekil: 'alt kategori', grup: 'genel', urunAlani: 'kategori2', alanlar: [],
    aciklama: 'Alt kategori (ör. Et ürünleri, Ekmek).' },
  kategori3: { ad: 'kategori3', baslik: 'Kategori 3 listesi', tekil: '3. kategori', grup: 'genel', urunAlani: 'kategori3', alanlar: [],
    aciklama: 'Üçüncü kırılım (ör. Dondurulmuş, Taze).' },
  gider_grubu: { ad: 'gider_grubu', baslik: 'Stok gider grupları', tekil: 'gider grubu', grup: 'genel',
    alanlar: [{ ad: 'hesapKodu', etiket: 'Muhasebe hesabı', tip: 'metin', ipucu: 'Ör. 770.01' }],
    aciklama: 'Sarf ve giderleri muhasebe hesabına bağlayan gruplar.' },
  otv_grubu: { ad: 'otv_grubu', baslik: 'ÖTV grubu listesi', tekil: 'ÖTV grubu', grup: 'fiyat',
    alanlar: [{ ad: 'oran', etiket: 'ÖTV oranı', tip: 'yuzde' }], aciklama: 'Özel tüketim vergisi grupları ve oranları.' },
  indirim_grubu: { ad: 'indirim_grubu', baslik: 'İndirim grupları', tekil: 'indirim grubu', grup: 'fiyat',
    alanlar: [{ ad: 'oran', etiket: 'İndirim', tip: 'yuzde' }], aciklama: 'Stoklara ya da carilere uygulanacak hazır indirim oranları.' },
  fiyat_sablonu: { ad: 'fiyat_sablonu', baslik: 'Fiyat şablonları', tekil: 'fiyat şablonu', grup: 'fiyat',
    alanlar: [{ ad: 'karOrani', etiket: 'Kâr oranı', tip: 'yuzde' }, { ad: 'yuvarlama', etiket: 'Yuvarlama', tip: 'sayi', ipucu: 'Ör. 0,50' }],
    aciklama: 'Alış fiyatından satış fiyatı üretmek için kâr oranı ve yuvarlama kuralı.' },
  ek_hizmet: { ad: 'ek_hizmet', baslik: 'Ek hizmet listesi', tekil: 'ek hizmet', grup: 'fiyat',
    alanlar: [{ ad: 'fiyat', etiket: 'Fiyat (TL)', tip: 'sayi' }, { ad: 'kdv', etiket: 'KDV', tip: 'yuzde' }],
    aciklama: 'Nakliye, montaj, paketleme gibi stok dışı ek hizmetler.' },
  boyut: { ad: 'boyut', baslik: 'Boyut listesi', tekil: 'boyut', grup: 'boyut',
    alanlar: [{ ad: 'degerler', etiket: 'Değerler', tip: 'metin', ipucu: 'Virgülle: S, M, L, XL' }],
    aciklama: 'Boyutlu malzemede kullanılan boyutlar ve değerleri (beden, renk, gramaj).' },
  boyut_grubu: { ad: 'boyut_grubu', baslik: 'Boyut grupları', tekil: 'boyut grubu', grup: 'boyut',
    alanlar: [{ ad: 'boyutlar', etiket: 'Boyutlar', tip: 'metin', ipucu: 'Ör. Beden, Renk' }],
    aciklama: 'Birlikte kullanılan boyutların grubu.' },
  asorti: { ad: 'asorti', baslik: 'Asorti listesi', tekil: 'asorti', grup: 'boyut',
    alanlar: [{ ad: 'dagilim', etiket: 'Dağılım', tip: 'metin', ipucu: 'Ör. S:1 M:2 L:2 XL:1' }],
    aciklama: 'Bir paketteki boyut dağılımı (seri).' },
  sevk_rutu: { ad: 'sevk_rutu', baslik: 'Sevkiyat rutları', tekil: 'sevkiyat rutu', grup: 'sevkiyat',
    alanlar: [{ ad: 'bolge', etiket: 'Bölge', tip: 'metin', ipucu: 'Ör. Kadıköy, Ataşehir' }, { ad: 'gunler', etiket: 'Günler', tip: 'metin', ipucu: 'Ör. Pzt, Çrş, Cum' }],
    aciklama: 'Araçların düzenli dağıtım güzergâhları ve günleri.' },
  sevk_grubu: { ad: 'sevk_grubu', baslik: 'Sevkiyat grupları', tekil: 'sevkiyat grubu', grup: 'sevkiyat', alanlar: [],
    aciklama: 'Soğuk zincir, kuru gıda gibi birlikte sevk edilen ürün grupları.' },
  sevk_firmasi: { ad: 'sevk_firmasi', baslik: 'Sevkiyat firmaları', tekil: 'sevkiyat firması', grup: 'sevkiyat',
    alanlar: [{ ad: 'telefon', etiket: 'Telefon', tip: 'metin' }, { ad: 'takipAdresi', etiket: 'Takip adresi', tip: 'metin' }],
    aciklama: 'Kargo ve nakliye firmaları.' },
  sayim_sablonu: { ad: 'sayim_sablonu', baslik: 'Sayım şablonu listesi', tekil: 'sayım şablonu', grup: 'sayim',
    alanlar: [{ ad: 'kapsam', etiket: 'Kapsam', tip: 'metin', ipucu: 'Ör. Kategori: Hammadde' }, { ad: 'periyot', etiket: 'Periyot', tip: 'metin', ipucu: 'Ör. Haftalık' }],
    aciklama: 'Hangi stokların ne sıklıkla sayılacağını tanımlar.' },
  yazar: { ad: 'yazar', baslik: 'Yazar listesi', tekil: 'yazar', grup: 'genel', alanlar: [],
    aciklama: 'Kitap ve yayın satan işletmeler için yazarlar.' },
  nitelik: { ad: 'nitelik', baslik: 'Stok nitelik listesi', tekil: 'nitelik', grup: 'genel',
    alanlar: [{ ad: 'degerler', etiket: 'Değerler', tip: 'metin', ipucu: 'Ör. Vegan, Glutensiz, Helal' }],
    aciklama: 'Stoklara eklenen serbest nitelikler (alerjen, sertifika vb.).' },
} as const satisfies Record<string, TanimTuruBilgisi>;

export type StokTanimTuru = keyof typeof STOK_TANIM_TURLERI;
export const STOK_TANIM_TUR_ADLARI = Object.keys(STOK_TANIM_TURLERI) as StokTanimTuru[];
export const stokTanimTuruMu = (s: string): s is StokTanimTuru => s in STOK_TANIM_TURLERI;

/** Ek alanları türün tanımına göre temizler: bilinmeyen alanlar atılır, sayılar sayıya çevrilir. Hata varsa metnini döner. */
export function tanimEkiniDogrula(tur: StokTanimTuru, ek: Record<string, unknown> | undefined): { ek: Record<string, string | number>; hata?: string } {
  const sonuc: Record<string, string | number> = {};
  for (const a of STOK_TANIM_TURLERI[tur].alanlar as readonly TanimAlani[]) {
    const v = ek?.[a.ad];
    if (v == null || v === '') continue;
    if (a.tip === 'metin') { sonuc[a.ad] = String(v).trim().slice(0, 200); continue; }
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return { ek: sonuc, hata: `${a.etiket} geçerli bir sayı olmalı.` };
    if (a.tip === 'yuzde' && n > 100) return { ek: sonuc, hata: `${a.etiket} 0 ile 100 arasında olmalı.` };
    sonuc[a.ad] = Math.round(n * 10000) / 10000;
  }
  return { ek: sonuc };
}

/** Bir alış fiyatına fiyat şablonu uygular: kâr oranı eklenir, yuvarlama adımına yukarı yuvarlanır. */
export function sablonFiyati(alis: number, karOrani = 0, yuvarlama = 0): number {
  const ham = alis * (1 + karOrani / 100);
  if (!yuvarlama) return Math.round(ham * 100) / 100;
  return Math.round(Math.ceil(ham / yuvarlama - 1e-9) * yuvarlama * 100) / 100;
}
