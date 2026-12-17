/** Sipariş hesapları: API, önizleme ve arayüz aynı kuralı kullanır. */
export type SiparisTuru = 'satis' | 'satinalma';
export type SiparisDurumu = 'taslak' | 'onaylandi' | 'kismi' | 'tamamlandi' | 'iptal';

export const SIPARIS_DURUMLARI: Record<SiparisDurumu, string> = {
  taslak: 'Taslak', onaylandi: 'Onaylandı', kismi: 'Kısmi teslim', tamamlandi: 'Tamamlandı', iptal: 'İptal',
};
export const SIPARIS_TURLERI: Record<SiparisTuru, string> = { satis: 'Satış', satinalma: 'Satınalma' };

export interface SiparisSatirGirdisi { miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number }

const yuvarla = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** İskonto sonrası, KDV hariç satır tutarı. */
export const satirTutari = (s: SiparisSatirGirdisi) => yuvarla(s.miktar * s.birimFiyat * (1 - s.iskontoOrani / 100));

export function siparisToplamlari(satirlar: SiparisSatirGirdisi[]) {
  let ara = 0; let kdv = 0;
  for (const s of satirlar) {
    const t = satirTutari(s);
    ara += t; kdv += yuvarla(t * s.kdvOrani / 100);
  }
  return { araToplam: yuvarla(ara), kdvToplam: yuvarla(kdv), genelToplam: yuvarla(ara + kdv) };
}

/** Belge numarası: SS-2026-00001 (satış) ya da SA-2026-00001 (satınalma). */
export const siparisNo = (tur: SiparisTuru, yil: number, sira: number) =>
  `${tur === 'satis' ? 'SS' : 'SA'}-${yil}-${String(sira).padStart(5, '0')}`;

/** Teslimattan sonra siparişin yeni durumu. */
export function teslimSonrasiDurum(satirlar: { miktar: number; teslimMiktar: number }[]): SiparisDurumu {
  const hepsi = satirlar.every((s) => s.teslimMiktar >= s.miktar);
  const hic = satirlar.every((s) => s.teslimMiktar === 0);
  return hepsi ? 'tamamlandi' : hic ? 'onaylandi' : 'kismi';
}
