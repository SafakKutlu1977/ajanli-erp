import type { Birim, FiyatAyar, HesapTuru, UrunKartGirdisi, UrunKarti } from './tipler';

export const bosFiyatAyar = (): FiyatAyar => ({
  satisFiyati: null, satisDoviz: 'TRY', satisKdvDahil: false, satisIskonto: 0,
  alisFiyati: null, alisDoviz: 'TRY', alisKdvDahil: false, alisIskonto: 0, hedefKarlilik: null,
});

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
  boyutlar: [], varyantlar: [], bilesenler: [], eticaret: {}, fiyatAyar: bosFiyatAyar(),
});

/** Sunucudan gelen kartı düzenlenebilir girdiye çevirir. */
export function kartGirdisi(k: UrunKarti): UrunKartGirdisi {
  const { id: _i, sahipFirmaId: _s, duzenlenebilir: _d, tavsiyeFiyatlar: _t, dokumanlar: _k, maliyet: _m, depolar, tedarikciler, alternatifler, bilesenler, ...geri } = k;
  return {
    ...geri,
    fiyatAyar: geri.fiyatAyar ?? bosFiyatAyar(),
    depolar: depolar.filter((d) => d.ayarli).map((d) => ({ depoId: d.depoId, asgari: d.asgari, azami: d.azami, raf: d.raf })),
    tedarikciler: tedarikciler.map(({ cariAdi: _c, ...t }) => t),
    alternatifler: alternatifler.map((a) => a.id),
    bilesenler: bilesenler.map((b) => ({ bilesenId: b.bilesenId, miktar: b.miktar })),
  };
}

/** Girdideki boş metinleri temizler (API boş metni "yok" sayar). */
export function temizle(g: UrunKartGirdisi): UrunKartGirdisi {
  const ozel = Object.fromEntries(Object.entries(g.ozelAlanlar).filter(([a, d]) => a.trim() && d.trim()).map(([a, d]) => [a.trim(), d.trim()]));
  return { ...g, ozelAlanlar: ozel, barkodlar: g.barkodlar.filter((b) => b.barkod.trim()) };
}

/** Boyut değerlerinin tüm birleşimleri (ör. Renk × Beden). */
export function birlesimler(boyutlar: { ad: string; degerler: string[] }[]): Record<string, string>[] {
  return boyutlar.reduce<Record<string, string>[]>((acc, b) => acc.flatMap((o) => b.degerler.map((d) => ({ ...o, [b.ad]: d }))), [{}]);
}

/** Varyant kodu: ana kod + her değerin ilk 3 harfi (Türkçe karakterler sadeleştirilir). */
export function varyantKodu(kod: string, o: Record<string, string>): string {
  const sade = (t: string) => t.toLocaleUpperCase('tr').replace(/[ÇĞİÖŞÜ]/g, (h) => ({ Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' })[h]!).replace(/[^A-Z0-9]/g, '');
  return [kod, ...Object.values(o).map((d) => sade(d).slice(0, 3) || 'X')].join('-');
}
