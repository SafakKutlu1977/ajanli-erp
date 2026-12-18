/**
 * Numaralandırma: sistem içi evrak numaraları (firmaya özel ön ekler) ve e-Belge seri grupları (GİB numarası).
 * Fatura kesilince sistemin kendi evrak numarasını alır; e-Fatura / e-Arşiv numarası gönderim anında seçilen
 * seriden verilir (ör. AYM2026000000001). Böylece gönderilmeyen ya da iptal edilen evrak GİB sırasında boşluk bırakmaz.
 */
import { faturaNo } from './ubl.js';

// ------------------------------------------------------------------ Sistem içi evrak numaraları
export type EvrakNumaraTuru = 'satis_fatura' | 'satis_iade' | 'alis_iade' | 'irsaliye_satis' | 'irsaliye_alis';
export const EVRAK_NUMARALARI: { evrak: EvrakNumaraTuru; ad: string; varsayilan: string; aciklama: string }[] = [
  { evrak: 'satis_fatura', ad: 'Satış faturası', varsayilan: 'SF', aciklama: 'Kesilen her satış faturasının sistem içi numarası. e-Fatura / e-Arşiv numarası gönderimde ayrıca verilir.' },
  { evrak: 'satis_iade', ad: 'Satış iade fişi', varsayilan: 'SIF', aciklama: 'Müşteriden gelen iadelerin fişi.' },
  { evrak: 'alis_iade', ad: 'Satınalma iade fişi', varsayilan: 'SAIF', aciklama: 'Tedarikçiye yapılan iadelerin fişi.' },
  { evrak: 'irsaliye_satis', ad: 'Kâğıt çıkış irsaliyesi', varsayilan: 'IRS', aciklama: 'e-İrsaliye serisi yoksa çıkış irsaliyelerine verilir.' },
  { evrak: 'irsaliye_alis', ad: 'Giriş irsaliyesi', varsayilan: 'AIR', aciklama: 'Alış ve satış iade irsaliyelerinin sistem içi numarası.' },
];
/** SF-2026-00001 */
export const evrakNo = (onEk: string, yil: number, sira: number) => `${onEk}-${yil}-${String(sira).padStart(5, '0')}`;
export const evrakOnEki = (evrak: EvrakNumaraTuru, tanimli?: Partial<Record<EvrakNumaraTuru, string>> | null) =>
  tanimli?.[evrak] || EVRAK_NUMARALARI.find((x) => x.evrak === evrak)!.varsayilan;
export function evrakOnEkiHatasi(onEk: string): string | null {
  return /^[A-Z]{2,4}$/.test(onEk) ? null : 'Ön ek 2-4 büyük harf olmalı (ör. SF).';
}

// ------------------------------------------------------------------ e-Belge seri grupları
export type EBelgeSeriTuru = 'efatura' | 'eihracat' | 'earsiv' | 'eticaret' | 'eirsaliye';
export const EBELGE_SERI_TURLERI: { tur: EBelgeSeriTuru; ad: string; aciklama: string }[] = [
  { tur: 'efatura', ad: 'Özel entegratör e-Fatura seri grubu', aciklama: 'e-Fatura mükellefine kesilen faturalar.' },
  { tur: 'eihracat', ad: 'Özel entegratör e-İhracat fatura seri grubu', aciklama: 'İhracat faturaları (GİB İhracat senaryosu).' },
  { tur: 'earsiv', ad: 'Normal satış için e-Arşiv seri grubu', aciklama: 'e-Fatura mükellefi olmayana, internet dışı satışlarda kesilen e-Arşiv faturaları.' },
  { tur: 'eticaret', ad: 'E-ticaret için e-Arşiv seri grubu', aciklama: 'Yalnızca internet üzerinden yapılan satışların e-Arşiv faturaları.' },
  { tur: 'eirsaliye', ad: 'e-İrsaliye seri grubu', aciklama: 'e-İrsaliye mükellefine düzenlenen irsaliyeler.' },
];
export function seriKoduHatasi(kod: string): string | null {
  return /^[A-Z0-9]{3}$/.test(kod) ? null : 'Seri tam 3 harf ya da rakam olmalı (ör. AYM).';
}
/** Fatura gönderilirken hangi seri türleri seçilebilir. */
export function uygunSeriTurleri(senaryo: string, evrakTuru?: string | null): EBelgeSeriTuru[] {
  if (senaryo === 'EARSIVFATURA') return ['earsiv', 'eticaret'];
  if (senaryo === 'TICARIFATURA' || senaryo === 'TEMELFATURA') return evrakTuru === 'ihracat' ? ['eihracat', 'efatura'] : ['efatura'];
  return [];
}
/** Seri ve yıl için sıradaki GİB numarası: AYM + 2026 + 9 hane. */
export const ebelgeNo = (seri: string, yil: number, sira: number) => faturaNo(seri, yil, sira);
/** "AYM2026000000017" → 17 (seri/yıl tutmuyorsa 0). */
export function ebelgeSirasi(no: string | null | undefined, seri: string, yil: number): number {
  if (!no || !no.startsWith(`${seri}${yil}`) || no.length !== 16) return 0;
  return Number(no.slice(7)) || 0;
}
/** Kesimde sistem numarasıyla üretilen UBL'ye gönderimde GİB numarasını yazar. */
export function ublNoDegistir(xml: string, eski: string, yeni: string): string {
  return xml.replace(`<cbc:ID>${eski}</cbc:ID>`, `<cbc:ID>${yeni}</cbc:ID>`).replace(`#Signature_${eski}`, `#Signature_${yeni}`);
}
