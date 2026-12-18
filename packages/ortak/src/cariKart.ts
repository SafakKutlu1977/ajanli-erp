import { tcknGecerli } from './irsaliye.js';

/**
 * Cari kartının ek bilgileri (Desen cari kartı): Ayarlar sekmesindeki alanlar, telefon rehberi,
 * adres defteri, banka hesapları, istihbarat, risk teminatı, e-Devlet, kimlik ve kefil, notlar, etiketler.
 * Ana kolonlarda tutulmayan her şey carinin `kart` alanında saklanır; bu dosya şemayı ve temizleyiciyi tanımlar.
 */

export type KartAlanTipi = 'metin' | 'sayi' | 'kutu' | 'secim' | 'tarih' | 'eposta';
export interface KartAlani {
  ad: string; baslik: string; tip: KartAlanTipi; sutun: 1 | 2 | 3;
  secenekler?: [string, string][]; ipucu?: string; azami?: number; enAz?: number; enCok?: number;
}

export const SEVK_EVRAK_TURLERI: [string, string][] = [['', 'Hiçbiri'], ['irsaliye', 'İrsaliye'], ['fatura', 'Fatura'], ['irsaliyeli_fatura', 'İrsaliyeli fatura']];
export const BAKIYE_KONTROLLERI: [string, string][] = [['serbest', 'Serbest'], ['uyar', 'Uyar'], ['engelle', 'Engelle']];
export const CALISMA_DOVIZLERI: [string, string][] = [['TL', 'TL'], ['USD', 'USD'], ['EUR', 'EUR'], ['GBP', 'GBP']];
export const ALIM_EVRAKLARI: [string, string][] = [['', 'Hiçbiri'], ['siparis', 'Satınalma siparişi'], ['irsaliye', 'Alış irsaliyesi'], ['fatura', 'Alış faturası']];
export const VERGILENDIRME_USULLERI: [string, string][] = [['', 'Seçiniz'], ['bilanco', 'Bilanço esası'], ['isletme', 'İşletme esası'], ['serbest_meslek', 'Serbest meslek'], ['basit_usul', 'Basit usul'], ['muaf', 'Vergiden muaf']];
export const KISI_TURLERI: [string, string][] = [['', 'Seçiniz'], ['tuzel', 'Tüzel kişi'], ['sahis', 'Şahıs (gerçek kişi)'], ['kamu', 'Kamu kurumu'], ['yabanci', 'Yurt dışı']];

/** Ayarlar sekmesinin üç sütunu. Vergi, muhasebe ve fiyat grubu ana kolonlardadır, ekranda araya yerleştirilir. */
export const CARI_AYAR_ALANLARI: KartAlani[] = [
  { ad: 'mutabakatEposta', baslik: 'Mutabakat e-postası', tip: 'eposta', sutun: 1 },
  { ad: 'genelEtiket', baslik: 'Genel etiket', tip: 'metin', sutun: 1 },
  { ad: 'ticariEtiket', baslik: 'Ticari etiket', tip: 'metin', sutun: 1 },
  { ad: 'raporEtiketi', baslik: 'Rapor etiketi', tip: 'metin', sutun: 1 },
  { ad: 'hesapGrubu', baslik: 'Hesap grubu', tip: 'metin', sutun: 1 },
  { ad: 'grupIci', baslik: 'Grup içi', tip: 'kutu', sutun: 1, ipucu: 'Grup şirketi; konsolide raporlarda ayrılır' },
  { ad: 'tevkifatVar', baslik: 'Tevkifat var', tip: 'kutu', sutun: 1 },
  { ad: 'ekHizmettenMuaf', baslik: 'Ek hizmetten muaf', tip: 'kutu', sutun: 1 },
  { ad: 'babsMuaf', baslik: 'BA-BS muaf', tip: 'kutu', sutun: 1, ipucu: 'Ba-Bs mutabakat izlemesine alınmaz' },
  { ad: 'satisDurumuPasif', baslik: 'Satış durumu pasif', tip: 'kutu', sutun: 1, ipucu: 'Bu cariye yeni teklif ve sipariş açılamaz' },
  { ad: 'smsIstemiyorum', baslik: 'SMS istemiyorum', tip: 'kutu', sutun: 1 },
  { ad: 'satisSevkEvrakTuru', baslik: 'Satış sevk evrak türü', tip: 'secim', sutun: 1, secenekler: SEVK_EVRAK_TURLERI },
  { ad: 'calismaDovizi', baslik: 'Çalışma dövizi', tip: 'secim', sutun: 1, secenekler: CALISMA_DOVIZLERI },
  { ad: 'bakiyeKontrolu', baslik: 'Bakiye kontrolü', tip: 'secim', sutun: 1, secenekler: BAKIYE_KONTROLLERI, ipucu: 'Risk limiti aşılınca sipariş ve faturada ne olacağı' },
  { ad: 'b2bCarisi', baslik: 'B2B carisi', tip: 'kutu', sutun: 1 },
  { ad: 'wmsAktif', baslik: 'WMS aktif', tip: 'kutu', sutun: 1 },

  { ad: 'mutabakatTarihi', baslik: 'Mutabakat tarihi', tip: 'tarih', sutun: 2 },
  { ad: 'mutabakatSorumlusu', baslik: 'Mutabakat sorumlusu', tip: 'metin', sutun: 2 },
  { ad: 'onayTarihi', baslik: 'Onay tarihi', tip: 'tarih', sutun: 2 },
  { ad: 'odemeGrubu', baslik: 'Ödeme grubu', tip: 'metin', sutun: 2 },
  { ad: 'bolgeKodu', baslik: 'Bölge kodu', tip: 'metin', sutun: 2 },
  { ad: 'bolgeYoneticisi', baslik: 'Bölge yöneticisi', tip: 'metin', sutun: 2 },
  { ad: 'sevkiyatTuru', baslik: 'Sevkiyat türü', tip: 'metin', sutun: 2 },
  { ad: 'sevkiyatGrubu', baslik: 'Sevkiyat grubu', tip: 'metin', sutun: 2 },
  { ad: 'sevkiyatFirmasi', baslik: 'Sevkiyat firması', tip: 'metin', sutun: 2 },
  { ad: 'satisPersoneli', baslik: 'Satış personeli', tip: 'metin', sutun: 2 },
  { ad: 'satisOdemePlani', baslik: 'Satış ödeme planı', tip: 'metin', sutun: 2 },
  { ad: 'satinalmaOdemePlani', baslik: 'Satınalma ödeme planı', tip: 'metin', sutun: 2 },
  { ad: 'satinalmaPersoneli', baslik: 'Satınalma personeli', tip: 'metin', sutun: 2 },
  { ad: 'cepDepo', baslik: 'Cep depo', tip: 'metin', sutun: 2, ipucu: 'Konsinye / müşteri deposu' },
  { ad: 'aylikVade', baslik: 'Aylık vade %', tip: 'sayi', sutun: 2, enAz: 0, enCok: 100 },
  { ad: 'satisIskonto', baslik: 'Satış iskonto %', tip: 'sayi', sutun: 2, enAz: 0, enCok: 100 },
  { ad: 'alisIskonto', baslik: 'Alış iskonto %', tip: 'sayi', sutun: 2, enAz: 0, enCok: 100 },
  { ad: 'satisSatirIskonto', baslik: 'Satış satır iskonto %', tip: 'sayi', sutun: 2, enAz: 0, enCok: 100 },
  { ad: 'alisSatirIskonto', baslik: 'Alış satır iskonto %', tip: 'sayi', sutun: 2, enAz: 0, enCok: 100 },
  { ad: 'hesapKesimGunu', baslik: 'Hesap kesim günü', tip: 'sayi', sutun: 2, enAz: 0, enCok: 31, ipucu: 'Hesap kesim gününden sonra kaç gün içinde ödenmesi gerektiğini gösterir.' },
  { ad: 'kartSonOdemeGunu', baslik: 'K. kartı son ödeme günü', tip: 'sayi', sutun: 2, enAz: 0, enCok: 31 },

  { ad: 'yetkiGrubu', baslik: 'Yetki grubu', tip: 'metin', sutun: 3 },
  { ad: 'sektorEtiketi', baslik: 'Sektör etiketi', tip: 'metin', sutun: 3 },
  { ad: 'sezon', baslik: 'Sezon', tip: 'metin', sutun: 3 },
  { ad: 'sadakatKartNo', baslik: 'Sadakat kart no', tip: 'metin', sutun: 3 },
  { ad: 'btransMuaf', baslik: "BTRANS'tan muaf", tip: 'kutu', sutun: 3 },
  { ad: 'sifirKdv', baslik: 'Sıfır KDV', tip: 'kutu', sutun: 3, ipucu: 'İhraç kayıtlı / istisna satış' },
  { ad: 'karsMKodu', baslik: 'Karş. m. kodu', tip: 'metin', sutun: 3, ipucu: 'Karşı firmadaki muhasebe / cari kodumuz' },
  { ad: 'varsayilanAlimEvrak', baslik: 'Varsayılan alım evrakı', tip: 'secim', sutun: 3, secenekler: ALIM_EVRAKLARI },
  { ad: 'faturaOnaydanMuaf', baslik: 'Fatura onaydan muaf', tip: 'kutu', sutun: 3 },
  { ad: 'asgariSevkAgirligi', baslik: 'Asgari sevk ağırlığı', tip: 'sayi', sutun: 3, enAz: 0 },
  { ad: 'nakliyeBirimCarpani', baslik: 'Nakliye birim çarpanı', tip: 'sayi', sutun: 3, enAz: 0 },
  { ad: 'entegrasyonKodu', baslik: 'Entegrasyon kodu', tip: 'metin', sutun: 3 },
  { ad: 'musteriNo', baslik: 'Müşteri no', tip: 'metin', sutun: 3 },
  { ad: 'vergilendirmeUsulu', baslik: 'Vergilendirme usulü', tip: 'secim', sutun: 3, secenekler: VERGILENDIRME_USULLERI },
  { ad: 'kategori1', baslik: 'Kategori 1', tip: 'metin', sutun: 3 },
  { ad: 'kategori2', baslik: 'Kategori 2', tip: 'metin', sutun: 3 },
  { ad: 'kategori3', baslik: 'Kategori 3', tip: 'metin', sutun: 3 },
];

/** Üst bilgi ve diğer sekmelerin tekil alanları. */
export const CARI_UST_ALANLARI: KartAlani[] = [
  { ad: 'kisaAd', baslik: 'Kısa adı', tip: 'metin', sutun: 1, azami: 60 },
  { ad: 'kisiTuru', baslik: 'Türü', tip: 'secim', sutun: 1, secenekler: KISI_TURLERI },
  { ad: 'isyeriId', baslik: 'İşyeri', tip: 'metin', sutun: 2 },
  { ad: 'aciklama', baslik: 'Açıklama', tip: 'metin', sutun: 2 },
  { ad: 'bagliCariId', baslik: 'Bağlı olduğu cari', tip: 'metin', sutun: 3 },
  { ad: 'kepAdresi', baslik: 'KEP adresi', tip: 'eposta', sutun: 1 },
  { ad: 'mersisNo', baslik: 'MERSİS no', tip: 'metin', sutun: 1 },
  { ad: 'ticaretSicilNo', baslik: 'Ticaret sicil no', tip: 'metin', sutun: 1 },
  { ad: 'webAdresi', baslik: 'Web adresi', tip: 'metin', sutun: 1 },
  { ad: 'teminatTutari', baslik: 'Teminat tutarı', tip: 'sayi', sutun: 1, enAz: 0 },
  { ad: 'teminatTuru', baslik: 'Teminat türü', tip: 'metin', sutun: 1 },
  { ad: 'teminatBitis', baslik: 'Teminat bitiş tarihi', tip: 'tarih', sutun: 1 },
  { ad: 'riskAciklama', baslik: 'Risk açıklaması', tip: 'metin', sutun: 1 },
  { ad: 'istihbaratTarihi', baslik: 'İstihbarat tarihi', tip: 'tarih', sutun: 1 },
  { ad: 'istihbaratKaynagi', baslik: 'Kaynak', tip: 'metin', sutun: 1 },
  { ad: 'istihbaratPuani', baslik: 'Puan (1-10)', tip: 'sayi', sutun: 1, enAz: 1, enCok: 10 },
  { ad: 'kurulusYili', baslik: 'Kuruluş yılı', tip: 'sayi', sutun: 1, enAz: 1800, enCok: 2100 },
  { ad: 'calisanSayisi', baslik: 'Çalışan sayısı', tip: 'sayi', sutun: 1, enAz: 0 },
  { ad: 'yillikCiro', baslik: 'Yıllık ciro (TL)', tip: 'sayi', sutun: 1, enAz: 0 },
  { ad: 'istihbaratNotu', baslik: 'İstihbarat notu', tip: 'metin', sutun: 1, azami: 2000 },
  { ad: 'kimlikAdSoyad', baslik: 'Ad soyad', tip: 'metin', sutun: 1 },
  { ad: 'kimlikBabaAdi', baslik: 'Baba adı', tip: 'metin', sutun: 1 },
  { ad: 'kimlikDogumYeri', baslik: 'Doğum yeri', tip: 'metin', sutun: 1 },
  { ad: 'kimlikDogumTarihi', baslik: 'Doğum tarihi', tip: 'tarih', sutun: 1 },
  { ad: 'kimlikSeriNo', baslik: 'Kimlik seri no', tip: 'metin', sutun: 1 },
  { ad: 'uzunAciklama', baslik: 'Açıklama', tip: 'metin', sutun: 1, azami: 4000 },
];

export interface CariTelefon { ad: string; gorev?: string; telefon?: string; eposta?: string }
export interface CariAdres { baslik: string; adres: string; il?: string; ilce?: string; postaKodu?: string; sevk?: boolean; fatura?: boolean }
export interface CariBanka { banka: string; sube?: string; hesapNo?: string; iban?: string; doviz?: string }
export interface CariKefil { adSoyad: string; tckn?: string; telefon?: string; adres?: string; tutar?: number }
export interface CariNot { tarih: string; metin: string; yazan?: string }

export interface CariKart {
  telefonlar?: CariTelefon[]; adresler?: CariAdres[]; bankalar?: CariBanka[]; kefiller?: CariKefil[]; notlar?: CariNot[];
  etiketler?: string[]; ozelAlanlar?: Record<string, string>;
  [alan: string]: unknown;
}

/** Vergi kimlik numarası (10 hane) denetimi, GİB algoritması. */
export function vknGecerli(v: string): boolean {
  if (!/^[0-9]{10}$/.test(v)) return false;
  const d = [...v].map(Number);
  let top = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i] + 9 - i) % 10;
    let x = (t * 2 ** (9 - i)) % 9;
    if (t !== 0 && x === 0) x = 9;
    top += x;
  }
  return (10 - (top % 10)) % 10 === d[9];
}

const metin = (v: unknown, azami = 250) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, azami) : undefined);
const sayiOku = (v: unknown, a: KartAlani): number | undefined => {
  if (v === '' || v == null) return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) throw new Error(`${a.baslik} sayı olmalı.`);
  if (a.enAz != null && n < a.enAz) throw new Error(`${a.baslik} en az ${a.enAz} olmalı.`);
  if (a.enCok != null && n > a.enCok) throw new Error(`${a.baslik} en çok ${a.enCok} olmalı.`);
  return n;
};
const liste = <T>(v: unknown, sinir: number, donustur: (x: Record<string, unknown>) => T | undefined): T[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const l = v.slice(0, sinir).map((x) => (x && typeof x === 'object' ? donustur(x as Record<string, unknown>) : undefined)).filter((x): x is T => x !== undefined);
  return l.length ? l : undefined;
};
const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IBAN = /^TR[0-9]{24}$/;

/**
 * Gelen kart bilgisini şemaya göre temizler: bilinmeyen alanlar atılır, boşlar silinir, sayılar ve seçimler denetlenir.
 * Hatalı değerde açıklayıcı Error fırlatır.
 */
export function cariKartTemizle(girdi: unknown): CariKart {
  const g = (girdi && typeof girdi === 'object' ? girdi : {}) as Record<string, unknown>;
  const k: CariKart = {};
  for (const a of [...CARI_AYAR_ALANLARI, ...CARI_UST_ALANLARI]) {
    const v = g[a.ad];
    if (a.tip === 'kutu') { if (v === true) k[a.ad] = true; continue; }
    if (a.tip === 'sayi') { const n = sayiOku(v, a); if (n !== undefined) k[a.ad] = n; continue; }
    const s = metin(v, a.azami ?? 250);
    if (s === undefined) continue;
    if (a.tip === 'secim' && !a.secenekler!.some(([x]) => x === s)) throw new Error(`${a.baslik} için geçersiz seçim.`);
    if (a.tip === 'tarih' && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${a.baslik} tarih olmalı.`);
    if (a.tip === 'eposta' && !EPOSTA.test(s)) throw new Error(`${a.baslik} geçerli bir e-posta olmalı.`);
    k[a.ad] = s;
  }
  const tel = liste(g.telefonlar, 50, (x) => { const ad = metin(x.ad, 100); return ad ? { ad, gorev: metin(x.gorev, 60), telefon: metin(x.telefon, 30), eposta: metin(x.eposta, 120) } : undefined; });
  if (tel) {
    for (const t of tel) if (t.eposta && !EPOSTA.test(t.eposta)) throw new Error(`Telefon rehberi: ${t.ad} e-postası geçersiz.`);
    k.telefonlar = tel;
  }
  const adr = liste(g.adresler, 50, (x) => { const baslik = metin(x.baslik, 60); const adres = metin(x.adres, 500); return baslik && adres ? { baslik, adres, il: metin(x.il, 50), ilce: metin(x.ilce, 50), postaKodu: metin(x.postaKodu, 10), sevk: x.sevk === true || undefined, fatura: x.fatura === true || undefined } : undefined; });
  if (adr) k.adresler = adr;
  const bnk = liste(g.bankalar, 20, (x) => {
    const banka = metin(x.banka, 100); if (!banka) return undefined;
    const iban = metin(x.iban, 40)?.replace(/\s/g, '').toUpperCase();
    if (iban && !IBAN.test(iban)) throw new Error(`Banka hesapları: ${banka} IBAN'ı TR ile başlayan 26 karakter olmalı.`);
    return { banka, sube: metin(x.sube, 100), hesapNo: metin(x.hesapNo, 40), iban, doviz: metin(x.doviz, 3) };
  });
  if (bnk) k.bankalar = bnk;
  const kef = liste(g.kefiller, 10, (x) => {
    const adSoyad = metin(x.adSoyad, 100); if (!adSoyad) return undefined;
    const tckn = metin(x.tckn, 11);
    if (tckn && !tcknGecerli(tckn)) throw new Error(`Kefil ${adSoyad}: TC kimlik no geçersiz.`);
    const tutar = x.tutar === '' || x.tutar == null ? undefined : Number(x.tutar);
    return { adSoyad, tckn, telefon: metin(x.telefon, 30), adres: metin(x.adres, 300), tutar: Number.isFinite(tutar) ? tutar : undefined };
  });
  if (kef) k.kefiller = kef;
  const not = liste(g.notlar, 200, (x) => { const m = metin(x.metin, 2000); return m ? { tarih: metin(x.tarih, 30) ?? new Date().toISOString().slice(0, 10), metin: m, yazan: metin(x.yazan, 100) } : undefined; });
  if (not) k.notlar = not;
  if (Array.isArray(g.etiketler)) {
    const e = [...new Set(g.etiketler.map((x) => metin(x, 40)).filter((x): x is string => !!x))].slice(0, 30);
    if (e.length) k.etiketler = e;
  }
  if (g.ozelAlanlar && typeof g.ozelAlanlar === 'object') {
    const o = Object.fromEntries(Object.entries(g.ozelAlanlar as Record<string, unknown>).slice(0, 50)
      .map(([a, v]) => [metin(a, 60), metin(v, 500)]).filter(([a, v]) => a && v)) as Record<string, string>;
    if (Object.keys(o).length) k.ozelAlanlar = o;
  }
  // Silinmiş boş alanları JSON'a yazmamak için undefined'ları at.
  for (const x of Object.keys(k)) if (k[x] === undefined) delete k[x];
  for (const l of [k.telefonlar, k.adresler, k.bankalar, k.kefiller, k.notlar]) for (const s of (l ?? []) as unknown as Record<string, unknown>[]) for (const x of Object.keys(s)) if (s[x] === undefined) delete s[x];
  return k;
}
