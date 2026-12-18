/**
 * Satınalma fatura türleri (Desen'deki Satınalma Evrak Türü listesi), tutar hesabı ve tanımlar.
 * Alış faturasının numarası tedarikçinin fatura numarasıdır; satınalma iade fişi kendi serisinde (SAIF-) numaralanır.
 */
import { satirTutari, siparisToplamlari } from './siparis.js';
import { TEVKIFAT_KODLARI } from './satisFatura.js';

export type AlisFaturaTuru =
  | 'alis' | 'alis_hizmet' | 'alinan_alis_fiyat_farki' | 'alinan_satis_fiyat_farki'
  | 'ithalat' | 'alis_kdvsiz' | 'alis_tevkifatli' | 'alis_iade';

export interface AlisFaturaTuruTanimi {
  kod: AlisFaturaTuru; ad: string; kisa: string;
  tip: 'SATIS' | 'IADE';
  /** Stok etkisi: alışta giriş, iadede çıkış; hizmet ve fiyat farkında yok. */
  stok: 'giris' | 'cikis' | null;
  /** Kimden alınır. */
  cari: 'tedarikci' | 'musteri';
  /** KDV %0'a sabitlenir (ithalatta KDV gümrükte ödenir). */
  kdvSifir: boolean;
  /** Tedarikçinin fatura numarası zorunlu (iade fişinde numarayı biz veririz). */
  belgeNoZorunlu: boolean;
  aciklama: string;
}

export const ALIS_FATURA_TURLERI: AlisFaturaTuruTanimi[] = [
  { kod: 'alis', ad: 'Toptan Alış Faturası', kisa: 'Toptan alış', tip: 'SATIS', stok: 'giris', cari: 'tedarikci', kdvSifir: false, belgeNoZorunlu: true,
    aciklama: 'Tedarikçiden mal alışı; stok girer, tedarikçi alacaklanır, KDV indirilecek KDV\'ye işlenir.' },
  { kod: 'alis_hizmet', ad: 'Alınan Hizmet Faturası', kisa: 'Alınan hizmet', tip: 'SATIS', stok: null, cari: 'tedarikci', kdvSifir: false, belgeNoZorunlu: true,
    aciklama: 'Kira, nakliye, bakım, danışmanlık gibi alınan hizmetler; stok etkilenmez, hizmet kartının gider hesabına işlenir.' },
  { kod: 'alinan_alis_fiyat_farki', ad: 'Satınalma Alınan Fiyat Farkı', kisa: 'Alış fiyat farkı', tip: 'SATIS', stok: null, cari: 'tedarikci', kdvSifir: false, belgeNoZorunlu: true,
    aciklama: 'Tedarikçinin sonradan kestiği fiyat farkı; stok miktarı değişmez, stok maliyeti artar.' },
  { kod: 'alinan_satis_fiyat_farki', ad: 'Satış Alınan Fiyat Farkı', kisa: 'Satış fiyat farkı', tip: 'SATIS', stok: null, cari: 'musteri', kdvSifir: false, belgeNoZorunlu: true,
    aciklama: 'Müşterinin lehine çıkan fiyat farkı için müşteriden gelen fatura; satış hasılatından düşülür.' },
  { kod: 'ithalat', ad: 'Satınalma İthalat Faturası', kisa: 'İthalat', tip: 'SATIS', stok: 'giris', cari: 'tedarikci', kdvSifir: true, belgeNoZorunlu: true,
    aciklama: 'Yurt dışından mal alışı; KDV gümrükte ödendiği için faturada KDV yoktur.' },
  { kod: 'alis_kdvsiz', ad: 'Satınalma KDV\'siz Fatura', kisa: 'KDV\'siz alış', tip: 'SATIS', stok: 'giris', cari: 'tedarikci', kdvSifir: true, belgeNoZorunlu: true,
    aciklama: 'KDV istisnalı alışlar (ör. ihraç kayıtlı alış); KDV %0.' },
  { kod: 'alis_tevkifatli', ad: 'Satınalma Tevkifatlı Fatura', kisa: 'Tevkifatlı alış', tip: 'SATIS', stok: 'giris', cari: 'tedarikci', kdvSifir: false, belgeNoZorunlu: true,
    aciklama: 'KDV\'nin tevkif edilen kısmını biz beyan edip öderiz; tedarikçiye kalan tutar borçlanılır.' },
  { kod: 'alis_iade', ad: 'Satınalma İade Faturası', kisa: 'Alış iade', tip: 'IADE', stok: 'cikis', cari: 'tedarikci', kdvSifir: false, belgeNoZorunlu: false,
    aciklama: 'Tedarikçiye geri gönderilen mal; stok düşer, tedarikçi borçlanır, KDV hesaplanan KDV\'ye işlenir.' },
];

export const alisFaturaTuru = (kod: string | null | undefined): AlisFaturaTuruTanimi =>
  ALIS_FATURA_TURLERI.find((t) => t.kod === kod) ?? ALIS_FATURA_TURLERI[0];
export const alisTuruMu = (kod: string | null | undefined) => ALIS_FATURA_TURLERI.some((t) => t.kod === kod);

export interface AlisFaturaSatiri { miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number }

export function alisFaturaHesapla<T extends AlisFaturaSatiri>(tur: AlisFaturaTuru, satirlar: T[], tevkifatKodu?: string | null) {
  const t = alisFaturaTuru(tur);
  const duz = satirlar.map((s) => ({ ...s, kdvOrani: t.kdvSifir ? 0 : s.kdvOrani }));
  const top = siparisToplamlari(duz);
  const brut = duz.reduce((x, s) => x + Math.round(s.miktar * s.birimFiyat * 100) / 100, 0);
  const tev = t.kod === 'alis_tevkifatli' ? TEVKIFAT_KODLARI.find((k) => k.kod === tevkifatKodu) : undefined;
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

export interface AlisFaturaGirdisi {
  evrakTuru: AlisFaturaTuru; cariId: string; depoId?: string | null; tarih?: string; aciklama?: string;
  /** Tedarikçinin fatura numarası. */
  belgeNo?: string | null;
  personelId?: string | null; tevkifatKodu?: string | null;
  iadeNedeniId?: string | null; iadeFaturaNo?: string | null; iadeFaturaTarihi?: string | null;
  satirlar: { urunId: string; miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number; aciklama?: string | null }[];
}

export function alisFaturaHatasi(g: AlisFaturaGirdisi): string | null {
  const t = ALIS_FATURA_TURLERI.find((x) => x.kod === g.evrakTuru);
  if (!t) return 'Evrak türü geçersiz.';
  if (!g.satirlar.length) return 'En az bir satır girilmeli.';
  if (g.satirlar.length > 500) return 'Bir faturada en fazla 500 satır olabilir.';
  for (const [i, s] of g.satirlar.entries()) {
    if (!(s.miktar > 0)) return `${i + 1}. satırda miktar sıfırdan büyük olmalı.`;
    if (!(s.birimFiyat >= 0)) return `${i + 1}. satırda birim fiyat eksi olamaz.`;
    if (!(s.iskontoOrani >= 0 && s.iskontoOrani <= 100)) return `${i + 1}. satırda iskonto 0-100 arası olmalı.`;
  }
  if (t.belgeNoZorunlu && !g.belgeNo?.trim()) return 'Tedarikçinin fatura numarasını girin.';
  if (t.stok && !g.depoId) return 'Stok hareketi olan faturada depo seçilmeli.';
  if (t.kod === 'alis_tevkifatli' && !TEVKIFAT_KODLARI.some((k) => k.kod === g.tevkifatKodu)) return 'Tevkifatlı faturada tevkifat kodu seçilmeli.';
  if (t.kod === 'alis_tevkifatli' && g.satirlar.every((s) => s.kdvOrani === 0)) return 'Tevkifat için KDV\'li satır olmalı.';
  if (t.kod === 'alis_iade' && !g.iadeNedeniId) return 'İade nedeni seçilmeli.';
  if (!(alisFaturaHesapla(g.evrakTuru, g.satirlar, g.tevkifatKodu).genelToplam > 0)) return 'Fatura tutarı sıfır olamaz.';
  return null;
}

/** Satınalma iade fişi numarası. */
export const alisIadeFisNo = (yil: number, sira: number) => `SAIF-${yil}-${String(sira).padStart(5, '0')}`;

export type SatinalmaTanimTuru = 'sa_personel' | 'sa_iade_nedeni' | 'sa_iade_kesinti_nedeni' | 'tedarikci_turu' | 'tedarikci_dosya_turu';
export const SATINALMA_TANIM_TURLERI: { tur: SatinalmaTanimTuru; ad: string; tekil: string; aciklama: string }[] = [
  { tur: 'sa_personel', ad: 'Satınalma personeli', tekil: 'personel', aciklama: 'Alış faturasında satınalmayı yapan personel seçilir; rapor personele göre alınır.' },
  { tur: 'sa_iade_nedeni', ad: 'Satınalma iade nedenleri', tekil: 'iade nedeni', aciklama: 'Satınalma iadesinde zorunlu; tedarikçiye neden iade edildiği raporlanır.' },
  { tur: 'sa_iade_kesinti_nedeni', ad: 'Satınalma iade kesinti nedenleri', tekil: 'kesinti nedeni', aciklama: 'Tedarikçinin iade bedelinden yaptığı kesintinin nedeni.' },
  { tur: 'tedarikci_turu', ad: 'Tedarikçi türleri', tekil: 'tedarikçi türü', aciklama: 'Tedarikçileri gruplamak için (üretici, distribütör, hizmet sağlayıcı…).' },
  { tur: 'tedarikci_dosya_turu', ad: 'Tedarikçi dosya türleri', tekil: 'dosya türü', aciklama: 'Tedarikçiden istenen belgeler (vergi levhası, imza sirküleri, gıda sicil belgesi…).' },
];
