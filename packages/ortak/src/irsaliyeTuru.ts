/**
 * İrsaliye türleri (Desen'deki Satış / Satınalma İrsaliye Evrak Türü listesi) ve siparişsiz irsaliye kuralları.
 * İrsaliye malın hareketini belgeler: stok irsaliyeyle girer/çıkar, fatura sonradan irsaliyelerden kesilir.
 */
import { plakaDuzenle, tcknGecerli } from './irsaliye.js';

export type IrsaliyeTuru = 'toptan_satis' | 'perakende_satis' | 'satis_iade' | 'toptan_alis' | 'alis_iade';

export interface IrsaliyeTuruTanimi {
  kod: IrsaliyeTuru; ad: string;
  /** Hangi modülün evrakı (irsaliye.yon). */
  yon: 'satis' | 'alis';
  stok: 'cikis' | 'giris';
  cari: 'musteri' | 'tedarikci';
  iade: boolean;
  /** Karşı tarafın irsaliye numarası zorunlu (malı bize gönderen düzenler). */
  belgeNoZorunlu: boolean;
  /** Faturalanınca oluşacak fatura türü. */
  faturaTuru: 'toptan' | 'perakende' | 'iade' | 'alis' | 'alis_iade';
  aciklama: string;
}

export const IRSALIYE_TURLERI: IrsaliyeTuruTanimi[] = [
  { kod: 'toptan_satis', ad: 'Toptan Satış İrsaliyesi', yon: 'satis', stok: 'cikis', cari: 'musteri', iade: false, belgeNoZorunlu: false, faturaTuru: 'toptan',
    aciklama: 'Şubeye ya da müşteriye giden mal; stok düşer, sonra irsaliyelerden fatura kesilir. e-İrsaliye ön eki varsa e-İrsaliye üretilir.' },
  { kod: 'perakende_satis', ad: 'Perakende Satış İrsaliyesi', yon: 'satis', stok: 'cikis', cari: 'musteri', iade: false, belgeNoZorunlu: false, faturaTuru: 'perakende',
    aciklama: 'Nihai tüketiciye giden mal; stok düşer.' },
  { kod: 'satis_iade', ad: 'Satış İade İrsaliyesi', yon: 'satis', stok: 'giris', cari: 'musteri', iade: true, belgeNoZorunlu: true, faturaTuru: 'iade',
    aciklama: 'Müşteriden geri gelen mal; stok girer. Müşterinin iade irsaliye numarası girilir, faturalanınca satış iade fişi oluşur.' },
  { kod: 'toptan_alis', ad: 'Toptan Alış İrsaliyesi', yon: 'alis', stok: 'giris', cari: 'tedarikci', iade: false, belgeNoZorunlu: true, faturaTuru: 'alis',
    aciklama: 'Tedarikçiden gelen mal (mal kabul); stok girer. Tedarikçinin irsaliye numarası girilir.' },
  { kod: 'alis_iade', ad: 'Satınalma İade İrsaliyesi', yon: 'alis', stok: 'cikis', cari: 'tedarikci', iade: true, belgeNoZorunlu: false, faturaTuru: 'alis_iade',
    aciklama: 'Tedarikçiye geri gönderilen mal; stok düşer. Faturalanınca satınalma iade fişi oluşur.' },
];

export const irsaliyeTuru = (kod: string | null | undefined, yon: 'satis' | 'alis' = 'satis'): IrsaliyeTuruTanimi =>
  IRSALIYE_TURLERI.find((t) => t.kod === kod) ?? IRSALIYE_TURLERI.find((t) => t.kod === (yon === 'alis' ? 'toptan_alis' : 'toptan_satis'))!;

export interface SiparissizIrsaliyeGirdisi {
  evrakTuru: IrsaliyeTuru; cariId: string; depoId: string; tarih?: string; belgeNo?: string | null; aciklama?: string | null;
  plaka?: string | null; soforAd?: string | null; soforTckn?: string | null; teslimAdresi?: string | null;
  iadeNedeniId?: string | null; personelId?: string | null;
  satirlar: { urunId: string; miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number }[];
}

export function irsaliyeHatasi(g: SiparissizIrsaliyeGirdisi, bugun: string): string | null {
  const t = IRSALIYE_TURLERI.find((x) => x.kod === g.evrakTuru);
  if (!t) return 'İrsaliye türü geçersiz.';
  if (!g.depoId) return 'Depo seçilmeli.';
  if (!g.satirlar.length) return 'En az bir satır girilmeli.';
  if (g.satirlar.length > 200) return 'Bir irsaliyede en fazla 200 satır olabilir.';
  for (const [i, s] of g.satirlar.entries()) {
    if (!(s.miktar > 0)) return `${i + 1}. satırda miktar sıfırdan büyük olmalı.`;
    if (!(s.birimFiyat >= 0)) return `${i + 1}. satırda birim fiyat eksi olamaz.`;
    if (!(s.iskontoOrani >= 0 && s.iskontoOrani <= 100)) return `${i + 1}. satırda iskonto 0-100 arası olmalı.`;
    if (![0, 1, 10, 20].includes(s.kdvOrani)) return `${i + 1}. satırda KDV oranı 0, 1, 10 ya da 20 olmalı.`;
  }
  if (g.tarih && g.tarih > bugun) return 'İrsaliye tarihi ileri bir gün olamaz.';
  if (t.belgeNoZorunlu && !g.belgeNo?.trim()) return 'Karşı tarafın irsaliye numarasını girin.';
  if (t.iade && !g.iadeNedeniId) return 'İade nedeni seçilmeli.';
  if (g.plaka && !plakaDuzenle(g.plaka)) return 'Plaka geçersiz (ör. 34 ABC 123).';
  if (g.soforTckn && !tcknGecerli(g.soforTckn)) return 'Şoförün T.C. kimlik numarası geçersiz.';
  return null;
}
