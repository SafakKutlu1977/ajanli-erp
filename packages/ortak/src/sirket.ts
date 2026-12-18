/**
 * Şirket bilgileri: ERP'yi kullanan (merkez) şirketin künyesi.
 * Unvan, vergi no, vergi dairesi, il/ilçe, iletişim, IBAN ve logo firma tablosunun kolonlarında,
 * geri kalanı (adres parçaları, sicil numaraları, e-Belge etiketleri, e-Arşiv imza, e-Defter, özel alanlar,
 * dokümanlar) firma.kunye jsonb alanında tutulur.
 */
import { tcknGecerli } from './irsaliye.js';
import { vknGecerli } from './cariKart.js';
import { belgeAyarHatasi } from './teklif.js';

export const SIRKET_DURUMLARI: [string, string][] = [['faal', 'Faal şirket'], ['tasfiye', 'Tasfiye halinde'], ['kapali', 'Kapalı']];
export const HESAP_DOVIZLERI: [string, string][] = [['', 'Seçiniz'], ['TRY', 'TL'], ['USD', 'USD'], ['EUR', 'EUR'], ['GBP', 'GBP']];

export interface SirketDokumani { ad: string; tur: string; boyut: number; veri: string; tarih: string }
export interface EArsivImza { adSoyad?: string; tckn?: string; unvan?: string }
export interface SirketKunye {
  kisaAd?: string; sskNo?: string; ticaretSicilNo?: string; mersisNo?: string;
  mahalle?: string; cadde?: string; sokak?: string; binaNo?: string; kapiNo?: string; binaAdi?: string; postaKodu?: string;
  fax?: string; naceKodu?: string;
  hesapDoviz?: string; efaturaPk?: string; efaturaGb?: string; eirsaliyePk?: string; eirsaliyeGb?: string;
  maliMuhurSeriNo?: string; efaturaIdGrubu?: string; dipNot?: string;
  earsivImza?: EArsivImza;
  sirketDurumu?: string;
  ozelAlanlar?: Record<string, string>;
  dokumanlar?: SirketDokumani[];
}

/** Ekranda ve API'de taşınan tüm şirket bilgileri. */
export interface SirketBilgileri {
  tur: 'merkez' | 'franchise' | 'bagimsiz';
  unvan: string; vergiNo: string; vergiDairesi: string | null;
  il: string | null; ilce: string | null; adres: string | null;
  telefon: string | null; eposta: string | null; web: string | null; iban: string | null; logo: string | null;
  kunye: SirketKunye;
}
export type SirketBilgileriGirdisi = Omit<SirketBilgileri, 'tur' | 'adres'>;

/** Adres parçalarından fatura ve irsaliyede kullanılan tek satırlık adres. */
export function adresBirlestir(k: SirketKunye): string | null {
  const p = [k.mahalle, k.cadde, k.sokak, k.binaAdi, k.binaNo && `No:${k.binaNo}`, k.kapiNo && `D:${k.kapiNo}`, k.postaKodu]
    .map((x) => (x ?? '').trim()).filter(Boolean);
  return p.length ? p.join(' ') : null;
}

const ETIKET = /^urn:mail:[^\s@]+@[^\s@]+$/;
const DOKUMAN_AZAMI = 700_000;
const DOKUMAN_SAYISI = 10;

function metin(v: unknown, azami: number): string | undefined {
  if (v == null) return undefined;
  if (typeof v !== 'string') throw new Error('Metin bekleniyordu.');
  const t = v.trim();
  if (!t) return undefined;
  if (t.length > azami) throw new Error(`En fazla ${azami} karakter girilebilir.`);
  return t;
}

/** Künyeyi bilinen alanlara indirger ve doğrular; hata varsa Türkçe mesajla Error atar. */
export function sirketKunyeTemizle(girdi: unknown): SirketKunye {
  if (girdi == null) return {};
  if (typeof girdi !== 'object' || Array.isArray(girdi)) throw new Error('Şirket künyesi nesne olmalı.');
  const g = girdi as Record<string, unknown>;
  const k: SirketKunye = {};
  const al = (ad: keyof SirketKunye, azami = 100) => { const v = metin(g[ad], azami); if (v !== undefined) (k as Record<string, unknown>)[ad] = v; };
  for (const ad of ['kisaAd', 'sskNo', 'ticaretSicilNo', 'mahalle', 'cadde', 'sokak', 'binaAdi', 'fax', 'maliMuhurSeriNo', 'efaturaIdGrubu'] as const) al(ad);
  for (const ad of ['binaNo', 'kapiNo'] as const) al(ad, 20);
  al('dipNot', 1000);
  al('mersisNo', 20); al('postaKodu', 10); al('naceKodu', 10); al('hesapDoviz', 3);
  for (const ad of ['efaturaPk', 'efaturaGb', 'eirsaliyePk', 'eirsaliyeGb'] as const) al(ad, 200);
  al('sirketDurumu', 20);

  if (k.mersisNo && !/^\d{16}$/.test(k.mersisNo)) throw new Error('MERSİS numarası 16 haneli olmalı.');
  if (k.postaKodu && !/^\d{5}$/.test(k.postaKodu)) throw new Error('Posta kodu 5 haneli olmalı.');
  if (k.naceKodu && !/^\d{2}(\.?\d{2}){0,2}$/.test(k.naceKodu)) throw new Error('NACE kodu 2, 4 ya da 6 haneli olmalı (ör. 46.39.03).');
  if (k.hesapDoviz && !HESAP_DOVIZLERI.some(([d]) => d === k.hesapDoviz)) throw new Error('Hesap döviz türü geçersiz.');
  if (k.sirketDurumu && !SIRKET_DURUMLARI.some(([d]) => d === k.sirketDurumu)) throw new Error('Şirket durumu geçersiz.');
  for (const [ad, etiket] of [['efaturaPk', 'e-Fatura PK'], ['efaturaGb', 'e-Fatura GB'], ['eirsaliyePk', 'e-İrsaliye PK'], ['eirsaliyeGb', 'e-İrsaliye GB']] as const) {
    if (k[ad] && !ETIKET.test(k[ad]!)) throw new Error(`${etiket} etiketi urn:mail:...@... biçiminde olmalı.`);
  }

  if (g.earsivImza != null) {
    if (typeof g.earsivImza !== 'object' || Array.isArray(g.earsivImza)) throw new Error('e-Arşiv imza bilgisi geçersiz.');
    const i = g.earsivImza as Record<string, unknown>;
    const imza: EArsivImza = { adSoyad: metin(i.adSoyad, 100), tckn: metin(i.tckn, 11), unvan: metin(i.unvan, 100) };
    if (imza.tckn && !tcknGecerli(imza.tckn)) throw new Error('Yetkili imza T.C. kimlik numarası geçersiz.');
    if (imza.adSoyad || imza.tckn || imza.unvan) k.earsivImza = JSON.parse(JSON.stringify(imza));
  }

  if (g.ozelAlanlar != null) {
    if (typeof g.ozelAlanlar !== 'object' || Array.isArray(g.ozelAlanlar)) throw new Error('Özel alanlar geçersiz.');
    const o: Record<string, string> = {};
    for (const [ad, v] of Object.entries(g.ozelAlanlar as Record<string, unknown>).slice(0, 50)) {
      const a = metin(ad, 60); const d = metin(v, 500);
      if (a && d) o[a] = d;
    }
    if (Object.keys(o).length) k.ozelAlanlar = o;
  }

  if (g.dokumanlar != null) {
    if (!Array.isArray(g.dokumanlar)) throw new Error('Dokümanlar liste olmalı.');
    if (g.dokumanlar.length > DOKUMAN_SAYISI) throw new Error(`En fazla ${DOKUMAN_SAYISI} doküman eklenebilir.`);
    k.dokumanlar = g.dokumanlar.map((x) => {
      const d = x as Record<string, unknown>;
      const ad = metin(d.ad, 200); const veri = typeof d.veri === 'string' ? d.veri : '';
      if (!ad) throw new Error('Doküman adı boş olamaz.');
      if (!/^data:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/=]+$/.test(veri)) throw new Error(`${ad}: dosya verisi geçersiz.`);
      if (veri.length > DOKUMAN_AZAMI) throw new Error(`${ad}: dosya 500 KB'ı geçmemeli.`);
      return { ad, tur: metin(d.tur, 100) ?? '', boyut: Number(d.boyut) || 0, veri, tarih: metin(d.tarih, 30) ?? '' };
    });
    if (!k.dokumanlar.length) delete k.dokumanlar;
  }
  return k;
}

/** Şirket bilgileri girdisinin hatasını döndürür (yoksa null). */
export function sirketBilgileriHatasi(g: SirketBilgileriGirdisi, oncekiVergiNo?: string): string | null {
  if (!g.unvan || g.unvan.trim().length < 2) return 'Şirket adı zorunludur.';
  if (!/^\d{10,11}$/.test(g.vergiNo ?? '')) return 'Vergi no 10, TC kimlik no 11 haneli olmalı.';
  // Kayıtlı numara değişmediyse kontrol hanesi yeniden denetlenmez (Uyarılar ekranı ayrıca bildirir).
  if (g.vergiNo === oncekiVergiNo) return belgeAyarHatasi({ logo: g.logo, eposta: g.eposta, telefon: g.telefon, web: g.web, iban: g.iban });
  if (g.vergiNo.length === 10 && !vknGecerli(g.vergiNo)) return 'Vergi numarasının kontrol hanesi tutmuyor.';
  if (g.vergiNo.length === 11 && !tcknGecerli(g.vergiNo)) return 'T.C. kimlik numarası geçersiz.';
  return belgeAyarHatasi({ logo: g.logo, eposta: g.eposta, telefon: g.telefon, web: g.web, iban: g.iban });
}
