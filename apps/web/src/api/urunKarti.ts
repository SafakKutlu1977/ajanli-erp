import type { Birim, HesapTuru, UrunKartGirdisi, UrunKarti } from './tipler';

export const BIRIMLER: Birim[] = ['ADET', 'KG', 'GR', 'LT', 'ML', 'PAKET', 'KOLI', 'PORSIYON'];
export const KDV_ORANLARI = [0, 1, 10, 20];
export const HESAP_TURLERI: Record<HesapTuru, string> = {
  ticari_mal: 'Ticari mal', hammadde: 'Hammadde', yari_mamul: 'Yarı mamul', mamul: 'Mamul',
  sarf: 'Sarf malzemesi', hizmet: 'Hizmet', demirbas: 'Demirbaş',
};

/** Yeni kartın varsayılan değerleri. */
export const bosKart = (ortak = false): UrunKartGirdisi => ({
  kod: '', ad: '', kisaAd: '', digerAd: '', barkod: '', birim: 'ADET',
  kdvOrani: 20, alisKdv: 20, iadeKdv: 20, otvOrani: 0,
  kritikStok: 0, optimumStok: 0, tedarikGun: 0, tuketimGun: 0,
  marka: '', model: '', kategori1: '', kategori2: '', kategori3: '', hesapTuru: 'ticari_mal',
  gtipNo: '', mensei: '', rafReyon: '',
  lotTakibi: false, sktTakibi: false, seriTakibi: false, bakiyeKontrolu: true, iadeGun: 0, iadeEdilemez: false,
  posKodu: '', posaGitsin: false, teraziUrunu: false, teraziCarpani: 1,
  aciklama: '', ekAciklama: '', ozelAlanlar: {}, aktif: true, ortak,
  birimler: [], barkodlar: [], fiyatlar: [], depolar: [], tedarikciler: [], alternatifler: [],
});

/** Sunucudan gelen kartı düzenlenebilir girdiye çevirir. */
export function kartGirdisi(k: UrunKarti): UrunKartGirdisi {
  const { id: _i, sahipFirmaId: _s, duzenlenebilir: _d, tavsiyeFiyatlar: _t, depolar, tedarikciler, alternatifler, ...geri } = k;
  return {
    ...geri,
    depolar: depolar.filter((d) => d.ayarli).map((d) => ({ depoId: d.depoId, asgari: d.asgari, azami: d.azami, raf: d.raf })),
    tedarikciler: tedarikciler.map(({ cariAdi: _c, ...t }) => t),
    alternatifler: alternatifler.map((a) => a.id),
  };
}

/** Girdideki boş metinleri temizler (API boş metni "yok" sayar). */
export function temizle(g: UrunKartGirdisi): UrunKartGirdisi {
  const ozel = Object.fromEntries(Object.entries(g.ozelAlanlar).filter(([a, d]) => a.trim() && d.trim()).map(([a, d]) => [a.trim(), d.trim()]));
  return { ...g, ozelAlanlar: ozel, barkodlar: g.barkodlar.filter((b) => b.barkod.trim()) };
}
