/**
 * Fiyat çözümleme: siparişe, faturaya ya da POS'a hangi fiyatın geleceğini belirler.
 * Sıra: carinin fiyat grubundaki geçerli fiyat → grupsuz (genel) fiyat → kartın varsayılan fiyatı.
 * Aynı kademede birim tutan, tarihi geçerli ve asgari miktarı karşılanan satırlar arasından
 * en büyük asgari miktarlı (kademeli fiyat), sonra en yeni başlangıçlı olan seçilir.
 */
export type ParaBirimi = 'TRY' | 'USD' | 'EUR';

export interface FiyatSatiri {
  tur: 'satis' | 'alis';
  fiyatGrubuId?: string | null;
  birim: string;
  minMiktar?: number | null;
  fiyat: number;
  paraBirimi: ParaBirimi;
  kdvDahil: boolean;
  baslangic?: string | null;
  bitis?: string | null;
}

export interface VarsayilanFiyat { fiyat?: number | null; paraBirimi: ParaBirimi; kdvDahil: boolean; iskonto: number }

export interface FiyatSorusu {
  tur: 'satis' | 'alis';
  fiyatGrubuId?: string | null;
  birim: string;
  miktar: number;
  tarih: string;
  kdvOrani: number;
}

export interface FiyatSonucu {
  /** Belgeye yazılacak KDV hariç birim fiyat (para biriminde). */
  birimFiyat: number;
  /** Kartta girilen ham fiyat. */
  fiyat: number;
  paraBirimi: ParaBirimi;
  kdvDahil: boolean;
  iskontoOrani: number;
  kaynak: 'grup' | 'genel' | 'varsayilan';
  minMiktar?: number;
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function fiyatCoz(satirlar: FiyatSatiri[], s: FiyatSorusu, varsayilan?: VarsayilanFiyat | null): FiyatSonucu | null {
  const uygun = satirlar.filter((x) => x.tur === s.tur && x.birim === s.birim
    && (x.minMiktar ?? 1) <= s.miktar + 1e-9
    && (!x.baslangic || x.baslangic <= s.tarih) && (!x.bitis || x.bitis >= s.tarih));
  const sec = (l: FiyatSatiri[]) => [...l].sort((a, b) => (b.minMiktar ?? 1) - (a.minMiktar ?? 1)
    || (b.baslangic ?? '').localeCompare(a.baslangic ?? ''))[0];
  const net = (f: number, kdvDahil: boolean) => r4(kdvDahil ? f / (1 + s.kdvOrani / 100) : f);
  const grup = s.fiyatGrubuId ? sec(uygun.filter((x) => x.fiyatGrubuId === s.fiyatGrubuId)) : undefined;
  const bulunan = grup ?? sec(uygun.filter((x) => !x.fiyatGrubuId));
  if (bulunan) {
    return { birimFiyat: net(bulunan.fiyat, bulunan.kdvDahil), fiyat: bulunan.fiyat, paraBirimi: bulunan.paraBirimi, kdvDahil: bulunan.kdvDahil,
      iskontoOrani: 0, kaynak: grup ? 'grup' : 'genel', minMiktar: bulunan.minMiktar ?? 1 };
  }
  if (varsayilan?.fiyat != null) {
    return { birimFiyat: net(varsayilan.fiyat, varsayilan.kdvDahil), fiyat: varsayilan.fiyat, paraBirimi: varsayilan.paraBirimi,
      kdvDahil: varsayilan.kdvDahil, iskontoOrani: varsayilan.iskonto, kaynak: 'varsayilan' };
  }
  return null;
}

/** Hedef kârlılığa göre önerilen satış fiyatı (KDV hariç). */
export const hedefSatisFiyati = (maliyet: number, karlilikYuzde: number) => r4(maliyet * (1 + karlilikYuzde / 100));

/** Satış fiyatının maliyete göre kâr oranı (yüzde). */
export const karOrani = (satis: number, maliyet: number) => (maliyet > 0 ? Math.round(((satis - maliyet) / maliyet) * 10000) / 100 : null);
