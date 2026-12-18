/**
 * Satış fatura türleri (Desen'deki Evrak Türü listesi) ve tutar hesabı.
 * Her tür; GİB fatura tipini, stok etkisini, KDV davranışını ve muhasebe karşılığını belirler.
 */
import { satirTutari, siparisToplamlari } from './siparis.js';

export type SatisFaturaTuru =
  | 'toptan' | 'perakende' | 'hizmet' | 'satis_fiyat_farki' | 'alis_fiyat_farki'
  | 'ihracat' | 'kdvsiz' | 'ihrac_kayitli' | 'tevkifatli' | 'iade';

export type GibFaturaTipi = 'SATIS' | 'IADE' | 'ISTISNA' | 'IHRACKAYITLI' | 'TEVKIFAT';

export interface SatisFaturaTuruTanimi {
  kod: SatisFaturaTuru; ad: string; kisa: string;
  /** GİB InvoiceTypeCode. KDV'siz türde istisna kodu 351 ise SATIS olur. */
  tip: GibFaturaTipi;
  /** Stok etkisi: satışta çıkış, iadede giriş; hizmet ve fiyat farkında yok. */
  stok: 'cikis' | 'giris' | null;
  /** Kime kesilir. */
  cari: 'musteri' | 'tedarikci';
  /** KDV %0'a sabitlenir. */
  kdvSifir: boolean;
  /** Sabit istisna kodu (ihracat, ihraç kayıtlı). */
  istisnaKodu?: string;
  /** GİB'e e-Belge olarak gider mi (iade fişi gitmez; alıcının faturası kaydedilir). */
  eBelge: boolean;
  aciklama: string;
}

export const SATIS_FATURA_TURLERI: SatisFaturaTuruTanimi[] = [
  { kod: 'toptan', ad: 'Toptan Satış Faturası', kisa: 'Toptan', tip: 'SATIS', stok: 'cikis', cari: 'musteri', kdvSifir: false, eBelge: true,
    aciklama: 'Şubelere ve toptan müşterilere mal satışı; stok düşer, cari borçlanır.' },
  { kod: 'perakende', ad: 'Perakende Satış Faturası', kisa: 'Perakende', tip: 'SATIS', stok: 'cikis', cari: 'musteri', kdvSifir: false, eBelge: true,
    aciklama: 'Nihai tüketiciye satış; genelde e-Arşiv olarak kesilir.' },
  { kod: 'hizmet', ad: 'Verilen Hizmet Faturası', kisa: 'Hizmet', tip: 'SATIS', stok: null, cari: 'musteri', kdvSifir: false, eBelge: true,
    aciklama: 'Franchise bedeli, danışmanlık, kira gibi hizmetler; stok etkilenmez.' },
  { kod: 'satis_fiyat_farki', ad: 'Satış Verilen Fiyat Farkı', kisa: 'Satış fiyat farkı', tip: 'SATIS', stok: null, cari: 'musteri', kdvSifir: false, eBelge: true,
    aciklama: 'Daha önce satılan mala sonradan çıkan fiyat farkı müşteriye faturalanır; stok etkilenmez.' },
  { kod: 'alis_fiyat_farki', ad: 'Satınalma Verilen Fiyat Farkı', kisa: 'Alış fiyat farkı', tip: 'SATIS', stok: null, cari: 'tedarikci', kdvSifir: false, eBelge: true,
    aciklama: 'Tedarikçiden alınan mal için lehimize çıkan fiyat farkı tedarikçiye faturalanır; stok maliyeti düşer.' },
  { kod: 'ihracat', ad: 'Satış İhracat Faturası', kisa: 'İhracat', tip: 'ISTISNA', stok: 'cikis', cari: 'musteri', kdvSifir: true, istisnaKodu: '301', eBelge: true,
    aciklama: 'Yurt dışına mal satışı; KDV\'den istisna (11/1-a), yurt dışı satışlar hesabına işlenir.' },
  { kod: 'kdvsiz', ad: 'Satış KDV\'siz Fatura', kisa: 'KDV\'siz', tip: 'ISTISNA', stok: 'cikis', cari: 'musteri', kdvSifir: true, eBelge: true,
    aciklama: 'KDV istisnası olan satışlar; istisna kodu seçilir.' },
  { kod: 'ihrac_kayitli', ad: 'Satış İhraç Kayıtlı Fatura', kisa: 'İhraç kayıtlı', tip: 'IHRACKAYITLI', stok: 'cikis', cari: 'musteri', kdvSifir: true, istisnaKodu: '701', eBelge: true,
    aciklama: 'İhracatçıya ihraç kaydıyla teslim (3065 s. 11/1-c); KDV tahsil edilmez.' },
  { kod: 'tevkifatli', ad: 'Satış Tevkifatlı Fatura', kisa: 'Tevkifatlı', tip: 'TEVKIFAT', stok: 'cikis', cari: 'musteri', kdvSifir: false, eBelge: true,
    aciklama: 'KDV\'nin bir kısmını alıcı öder (ör. 5/10); cariye yalnızca tahsil edilecek KDV yazılır.' },
  { kod: 'iade', ad: 'Satış İade Faturası', kisa: 'Satış iade', tip: 'IADE', stok: 'giris', cari: 'musteri', kdvSifir: false, eBelge: false,
    aciklama: 'Müşteriden geri gelen mal; stok girer, cari alacaklanır, satıştan iadeler hesabına işlenir.' },
];

export const satisFaturaTuru = (kod: string | null | undefined): SatisFaturaTuruTanimi =>
  SATIS_FATURA_TURLERI.find((t) => t.kod === kod) ?? SATIS_FATURA_TURLERI[0];

/** KDV istisna kodları (GİB kod listesi, sık kullanılanlar). */
export const ISTISNA_KODLARI: [string, string][] = [
  ['301', '11/1-a Mal ihracatı'],
  ['302', '11/1-a Hizmet ihracatı'],
  ['308', '13/a Deniz, hava ve demiryolu taşıma araçlarının teslimi'],
  ['311', '14/1 Uluslararası taşımacılık'],
  ['317', '17/2-a Engellilerin eğitimi ve meslek araçları'],
  ['325', '13/i Basılı kitap ve süreli yayınların teslimi'],
  ['350', 'Diğer istisnalar'],
  ['351', 'İstisna olmayan diğer'],
  ['701', '3065 s. 11/1-c md. kapsamındaki ihraç kayıtlı satış'],
];

/** KDV tevkifat kodları (oran: pay / 10). */
export const TEVKIFAT_KODLARI: { kod: string; ad: string; pay: number }[] = [
  { kod: '601', ad: 'Yapım işleri ile bu işlerle birlikte ifa edilen mühendislik-mimarlık ve etüt-proje hizmetleri', pay: 4 },
  { kod: '602', ad: 'Etüt, plan-proje, danışmanlık, denetim vb.', pay: 9 },
  { kod: '603', ad: 'Makine, teçhizat, demirbaş ve taşıtlara ait tadil, bakım ve onarım hizmetleri', pay: 7 },
  { kod: '604', ad: 'Yemek servis hizmeti', pay: 5 },
  { kod: '605', ad: 'Organizasyon hizmeti', pay: 5 },
  { kod: '606', ad: 'İşgücü temin hizmetleri', pay: 9 },
  { kod: '607', ad: 'Özel güvenlik hizmeti', pay: 9 },
  { kod: '608', ad: 'Yapı denetim hizmetleri', pay: 9 },
  { kod: '612', ad: 'Temizlik hizmeti', pay: 9 },
  { kod: '613', ad: 'Çevre ve bahçe bakım hizmetleri', pay: 9 },
  { kod: '616', ad: 'Diğer hizmetler', pay: 5 },
  { kod: '624', ad: 'Yük taşımacılığı hizmeti', pay: 2 },
  { kod: '625', ad: 'Ticari reklam hizmetleri', pay: 3 },
  { kod: '627', ad: 'Demir-çelik ürünlerinin teslimi', pay: 5 },
  { kod: '650', ad: 'Diğerleri', pay: 5 },
];

export interface SatisFaturaSatiri { miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number }

/** Türün kurallarıyla satırları düzeltir (KDV'siz türlerde KDV 0) ve toplamları hesaplar. */
export function satisFaturaHesapla<T extends SatisFaturaSatiri>(tur: SatisFaturaTuru, satirlar: T[], tevkifatKodu?: string | null) {
  const t = satisFaturaTuru(tur);
  const duz = satirlar.map((s) => ({ ...s, kdvOrani: t.kdvSifir ? 0 : s.kdvOrani }));
  const top = siparisToplamlari(duz);
  const brut = duz.reduce((x, s) => x + Math.round(s.miktar * s.birimFiyat * 100) / 100, 0);
  const tev = t.kod === 'tevkifatli' ? TEVKIFAT_KODLARI.find((k) => k.kod === tevkifatKodu) : undefined;
  const tevkifatOrani = tev ? tev.pay / 10 : 0;
  const tevkifatTutari = Math.round(top.kdvToplam * tevkifatOrani * 100) / 100;
  return {
    satirlar: duz.map((s) => ({ ...s, tutar: satirTutari(s) })),
    brut: Math.round(brut * 100) / 100,
    iskonto: Math.round((brut - top.araToplam) * 100) / 100,
    araToplam: top.araToplam, kdvToplam: top.kdvToplam, tevkifatOrani, tevkifatTutari,
    genelToplam: Math.round((top.genelToplam - tevkifatTutari) * 100) / 100,
  };
}

export interface SatisFaturaGirdisi {
  evrakTuru: SatisFaturaTuru; cariId: string; depoId?: string | null; tarih?: string; aciklama?: string;
  satisPersoneliId?: string | null; istisnaKodu?: string | null; tevkifatKodu?: string | null;
  iadeNedeniId?: string | null; iadeFaturaNo?: string | null; iadeFaturaTarihi?: string | null; belgeNo?: string | null;
  satirlar: { urunId: string; miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number; aciklama?: string | null }[];
}

/** İş kuralı hatası (yoksa null). Cari ve ürün varlığı çağıran tarafta denetlenir. */
export function satisFaturaHatasi(g: SatisFaturaGirdisi): string | null {
  const t = SATIS_FATURA_TURLERI.find((x) => x.kod === g.evrakTuru);
  if (!t) return 'Evrak türü geçersiz.';
  if (!g.satirlar.length) return 'En az bir satır girilmeli.';
  if (g.satirlar.length > 500) return 'Bir faturada en fazla 500 satır olabilir.';
  for (const [i, s] of g.satirlar.entries()) {
    if (!(s.miktar > 0)) return `${i + 1}. satırda miktar sıfırdan büyük olmalı.`;
    if (!(s.birimFiyat >= 0)) return `${i + 1}. satırda birim fiyat eksi olamaz.`;
    if (!(s.iskontoOrani >= 0 && s.iskontoOrani <= 100)) return `${i + 1}. satırda iskonto 0-100 arası olmalı.`;
  }
  if (t.stok && !g.depoId) return 'Stok hareketi olan faturada depo seçilmeli.';
  if (t.kod === 'kdvsiz' && !ISTISNA_KODLARI.some(([k]) => k === g.istisnaKodu)) return 'KDV\'siz faturada istisna kodu seçilmeli.';
  if (t.kod === 'tevkifatli' && !TEVKIFAT_KODLARI.some((k) => k.kod === g.tevkifatKodu)) return 'Tevkifatlı faturada tevkifat kodu seçilmeli.';
  if (t.kod === 'tevkifatli' && g.satirlar.every((s) => s.kdvOrani === 0)) return 'Tevkifat için KDV\'li satır olmalı.';
  if (t.kod === 'iade' && !g.iadeNedeniId) return 'İade nedeni seçilmeli.';
  const tutar = satisFaturaHesapla(g.evrakTuru, g.satirlar, g.tevkifatKodu).genelToplam;
  if (!(tutar > 0)) return 'Fatura tutarı sıfır olamaz.';
  return null;
}

/** Faturanın GİB tipi: KDV'siz türde "istisna olmayan diğer" (351) seçilirse SATIS sayılır. */
export function gibTipi(tur: SatisFaturaTuru, istisnaKodu?: string | null): GibFaturaTipi {
  const t = satisFaturaTuru(tur);
  if (t.kod === 'kdvsiz' && istisnaKodu === '351') return 'SATIS';
  return t.tip;
}

/** İade fişi numarası (GİB'e gitmez). */
export const iadeFisNo = (yil: number, sira: number) => `SIF-${yil}-${String(sira).padStart(5, '0')}`;

export type SatisTanimTuru = 'personel' | 'iade_nedeni' | 'iade_kesinti_nedeni' | import('./alisFatura.js').SatinalmaTanimTuru;
export const SATIS_TANIM_TURLERI: { tur: 'personel' | 'iade_nedeni' | 'iade_kesinti_nedeni'; ad: string; tekil: string; aciklama: string }[] = [
  { tur: 'personel', ad: 'Satış personeli', tekil: 'personel', aciklama: 'Faturada satış personeli seçilir; satış raporu personele göre alınır.' },
  { tur: 'iade_nedeni', ad: 'Satış iade nedenleri', tekil: 'iade nedeni', aciklama: 'İade faturasında zorunlu; hangi nedenle iade alındığı raporlanır.' },
  { tur: 'iade_kesinti_nedeni', ad: 'Satış iade kesinti nedenleri', tekil: 'kesinti nedeni', aciklama: 'İadede bedelden yapılan kesintinin nedeni (hasar, eksik ambalaj…).' },
];

export type SatisRaporGrubu = 'tur' | 'cari' | 'urun' | 'personel' | 'ay' | 'gun';
export const SATIS_RAPOR_GRUPLARI: [SatisRaporGrubu, string][] = [
  ['tur', 'Evrak türüne göre'], ['cari', 'Cariye göre'], ['urun', 'Ürüne göre'], ['personel', 'Satış personeline göre'], ['ay', 'Aya göre'], ['gun', 'Güne göre'],
];
