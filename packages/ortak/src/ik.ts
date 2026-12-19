/**
 * İnsan kaynakları: bordro hesabı (brüt/net, SGK, işsizlik, gelir ve damga vergisi, asgari ücret istisnası),
 * yıllık izin hakkı, iş günü sayımı, PDKS süreleri, başka programlardan bordro aktarımı ve İK muhasebe fişleri.
 * API ve tarayıcıdaki önizleme aynı kuralları kullanır.
 */
import { HesapCozucu, satirlariBirlestir, fisHatasi, type FisSatiri, type FisTaslagi } from './muhasebe.js';
import { sadelestir, sayiOku, type HamSatir } from './aktarim.js';

const yuvarla = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ------------------------------------------------------------------ Tanımlar

export type IkTanimTuru = 'departman' | 'unvan' | 'bolum' | 'izin_turu' | 'vardiya' | 'odeme_anahtari' | 'egitim_kategori' | 'egitim_grubu' | 'soru_kategori';
export interface IkTanimBilgisi { tur: IkTanimTuru; ad: string; tekil: string; aciklama: string }
export const IK_TANIM_TURLERI: IkTanimBilgisi[] = [
  { tur: 'departman', ad: 'Departman listesi', tekil: 'Departman', aciklama: 'Personelin bağlı olduğu departmanlar (muhasebe, mutfak, satış…). Organizasyon şeması departmanlara göre de kurulur.' },
  { tur: 'unvan', ad: 'Ünvan listesi', tekil: 'Ünvan', aciklama: 'Görev ünvanları (şef, aşçı, kasiyer, muhasebe uzmanı…).' },
  { tur: 'bolum', ad: 'Bölüm listesi', tekil: 'Bölüm', aciklama: 'Departmanların alt bölümleri ya da üretim/servis alanları.' },
  { tur: 'izin_turu', ad: 'İzin türü listesi', tekil: 'İzin türü', aciklama: 'Yıllık, mazeret, rapor, ücretsiz izin gibi türler. Ücretsiz izin bordroda çalışılan günden düşer; yıllık izin hak edilen izinden düşer.' },
  { tur: 'vardiya', ad: 'Vardiya listesi', tekil: 'Vardiya', aciklama: 'Vardiyanın başlangıç, bitiş ve mola süresi. PDKS geç kalmayı ve fazla mesaiyi vardiyaya göre hesaplar.' },
  { tur: 'odeme_anahtari', ad: 'İK ödeme anahtarı listesi', tekil: 'Ödeme anahtarı', aciklama: 'Bordrodaki ek ödeme (prim, yemek, yol, ikramiye) ve kesinti (avans, icra, BES) kalemleri; SGK, gelir ve damga vergisine tabi olup olmadıkları.' },
  { tur: 'egitim_kategori', ad: 'Eğitim kategori listesi', tekil: 'Eğitim kategorisi', aciklama: 'İş güvenliği, hijyen, satış gibi eğitim kategorileri.' },
  { tur: 'egitim_grubu', ad: 'Eğitim grupları', tekil: 'Eğitim grubu', aciklama: 'Eğitimlerin düzenlendiği gruplar (yeni başlayanlar, şube müdürleri…).' },
  { tur: 'soru_kategori', ad: 'Soru kategori listesi', tekil: 'Soru kategorisi', aciklama: 'Sınav sorularının kategorileri.' },
];
export const ikTanimTuruMu = (s: string): s is IkTanimTuru => IK_TANIM_TURLERI.some((t) => t.tur === s);

/** Tanım türüne göre ek alanlar. */
export interface IzinTuruEk { ucretli: boolean; yillik: boolean }
export interface VardiyaEk { baslangic: string; bitis: string; mola: number }
export interface OdemeAnahtariEk { yon: 'ek_odeme' | 'kesinti'; sgk: boolean; gv: boolean; dv: boolean }
export type IkTanimEk = Partial<IzinTuruEk & VardiyaEk & OdemeAnahtariEk>;

export const VARSAYILAN_IK_TANIMLARI: { tur: IkTanimTuru; kod: string; ad: string; ek?: IkTanimEk }[] = [
  { tur: 'departman', kod: 'YON', ad: 'Yönetim' }, { tur: 'departman', kod: 'MUH', ad: 'Muhasebe ve finans' },
  { tur: 'departman', kod: 'OPR', ad: 'Operasyon' }, { tur: 'departman', kod: 'MTF', ad: 'Mutfak' }, { tur: 'departman', kod: 'SAT', ad: 'Satış ve servis' },
  { tur: 'unvan', kod: 'GM', ad: 'Genel müdür' }, { tur: 'unvan', kod: 'MDR', ad: 'Şube müdürü' }, { tur: 'unvan', kod: 'SEF', ad: 'Şef' },
  { tur: 'unvan', kod: 'ASC', ad: 'Aşçı' }, { tur: 'unvan', kod: 'KSY', ad: 'Kasiyer' }, { tur: 'unvan', kod: 'UZM', ad: 'Uzman' },
  { tur: 'bolum', kod: 'SICAK', ad: 'Sıcak mutfak' }, { tur: 'bolum', kod: 'SALON', ad: 'Salon' }, { tur: 'bolum', kod: 'DEPO', ad: 'Depo' },
  { tur: 'izin_turu', kod: 'YIL', ad: 'Yıllık ücretli izin', ek: { ucretli: true, yillik: true } },
  { tur: 'izin_turu', kod: 'MAZ', ad: 'Mazeret izni', ek: { ucretli: true, yillik: false } },
  { tur: 'izin_turu', kod: 'RPR', ad: 'Raporlu (istirahat)', ek: { ucretli: false, yillik: false } },
  { tur: 'izin_turu', kod: 'UCZ', ad: 'Ücretsiz izin', ek: { ucretli: false, yillik: false } },
  { tur: 'izin_turu', kod: 'DOG', ad: 'Doğum / babalık izni', ek: { ucretli: true, yillik: false } },
  { tur: 'vardiya', kod: 'SAB', ad: 'Sabah', ek: { baslangic: '08:00', bitis: '16:30', mola: 30 } },
  { tur: 'vardiya', kod: 'AKS', ad: 'Akşam', ek: { baslangic: '15:00', bitis: '23:30', mola: 30 } },
  { tur: 'vardiya', kod: 'OFS', ad: 'Ofis', ek: { baslangic: '09:00', bitis: '18:00', mola: 60 } },
  { tur: 'odeme_anahtari', kod: 'PRM', ad: 'Prim', ek: { yon: 'ek_odeme', sgk: true, gv: true, dv: true } },
  { tur: 'odeme_anahtari', kod: 'IKR', ad: 'İkramiye', ek: { yon: 'ek_odeme', sgk: true, gv: true, dv: true } },
  { tur: 'odeme_anahtari', kod: 'YOL', ad: 'Yol yardımı', ek: { yon: 'ek_odeme', sgk: true, gv: true, dv: true } },
  { tur: 'odeme_anahtari', kod: 'YMK', ad: 'Yemek kartı (istisna)', ek: { yon: 'ek_odeme', sgk: false, gv: false, dv: false } },
  { tur: 'odeme_anahtari', kod: 'AVS', ad: 'Avans kesintisi', ek: { yon: 'kesinti', sgk: false, gv: false, dv: false } },
  { tur: 'odeme_anahtari', kod: 'ICR', ad: 'İcra kesintisi', ek: { yon: 'kesinti', sgk: false, gv: false, dv: false } },
  { tur: 'odeme_anahtari', kod: 'BES', ad: 'BES kesintisi', ek: { yon: 'kesinti', sgk: false, gv: false, dv: false } },
  { tur: 'egitim_kategori', kod: 'ISG', ad: 'İş sağlığı ve güvenliği' }, { tur: 'egitim_kategori', kod: 'HIJ', ad: 'Gıda hijyeni' },
  { tur: 'egitim_kategori', kod: 'HZM', ad: 'Müşteri hizmeti' },
  { tur: 'egitim_grubu', kod: 'YENI', ad: 'Yeni başlayanlar' }, { tur: 'egitim_grubu', kod: 'MDR', ad: 'Şube müdürleri' },
  { tur: 'soru_kategori', kod: 'GNL', ad: 'Genel' }, { tur: 'soru_kategori', kod: 'MEV', ad: 'Mevzuat' },
];

/** Tanımın ek alanlarını türüne göre süzer ve doğrular. */
export function ikTanimEkiniDogrula(tur: IkTanimTuru, ek: IkTanimEk | undefined): { ek: IkTanimEk; hata?: string } {
  const e = ek ?? {};
  if (tur === 'izin_turu') return { ek: { ucretli: !!e.ucretli, yillik: !!e.yillik } };
  if (tur === 'odeme_anahtari') {
    const yon = e.yon === 'kesinti' ? 'kesinti' : 'ek_odeme';
    return { ek: yon === 'kesinti' ? { yon, sgk: false, gv: false, dv: false } : { yon, sgk: !!e.sgk, gv: !!e.gv, dv: !!e.dv } };
  }
  if (tur === 'vardiya') {
    const saat = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!saat.test(e.baslangic ?? '') || !saat.test(e.bitis ?? '')) return { ek: {}, hata: 'Vardiya başlangıç ve bitişi SS:DD biçiminde olmalı.' };
    const mola = Number(e.mola ?? 0);
    if (!Number.isInteger(mola) || mola < 0 || mola > 240) return { ek: {}, hata: 'Mola 0-240 dakika olmalı.' };
    if (vardiyaDakika({ baslangic: e.baslangic!, bitis: e.bitis!, mola }) <= 0) return { ek: {}, hata: 'Vardiya süresi moladan uzun olmalı.' };
    return { ek: { baslangic: e.baslangic, bitis: e.bitis, mola } };
  }
  return { ek: {} };
}

// ------------------------------------------------------------------ Personel

export type SgkDurumu = 'normal' | 'emekli' | 'cirak';
export const SGK_DURUMLARI: Record<SgkDurumu, string> = { normal: 'Tüm sigorta kolları (4/a)', emekli: 'Sosyal güvenlik destek primi (emekli)', cirak: 'Çırak / stajyer' };
export type UcretTipi = 'brut' | 'net';
export const CIKIS_NEDENLERI: [string, string][] = [
  ['01', 'Deneme süreli iş sözleşmesinin işverence feshi'], ['03', 'Belirsiz süreli iş sözleşmesinin işçi tarafından feshi'],
  ['04', 'Belirsiz süreli iş sözleşmesinin işverence haklı sebep bildirilmeden feshi'], ['05', 'Belirli süreli iş sözleşmesinin sona ermesi'],
  ['08', 'Emeklilik (yaşlılık) veya toptan ödeme nedeniyle'], ['09', 'Malulen emeklilik nedeniyle'], ['10', 'Ölüm'],
  ['12', 'Askerlik'], ['13', 'Kadın işçinin evlenmesi'], ['14', 'Emeklilik için yaş dışında diğer şartların tamamlanması'],
  ['22', 'Diğer nedenler'], ['25', 'İşçi tarafından işverenin ahlak ve iyi niyet kurallarına aykırı davranışı nedeniyle fesih'],
  ['29', 'İşveren tarafından işçinin ahlak ve iyi niyet kurallarına aykırı davranışı nedeniyle fesih'],
];

/** TC kimlik numarası denetimi (11 hane, ilk hane 0 değil, 10. ve 11. hane algoritması). */
export function tcknGecerliMi(t: string): boolean {
  if (!/^[1-9]\d{10}$/.test(t)) return false;
  const d = t.split('').map(Number);
  const tek = d[0] + d[2] + d[4] + d[6] + d[8];
  const cift = d[1] + d[3] + d[5] + d[7];
  if (((tek * 7 - cift) % 10 + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

/** IBAN (TR) denetimi: TR + 24 hane, mod 97. */
export function ibanGecerliMi(iban: string): boolean {
  const s = iban.replace(/\s+/g, '').toUpperCase();
  if (!/^TR\d{24}$/.test(s)) return false;
  const yeni = s.slice(4) + s.slice(0, 4);
  const sayi = yeni.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let kalan = 0;
  for (const c of sayi) kalan = (kalan * 10 + Number(c)) % 97;
  return kalan === 1;
}

export interface PersonelGirdisi {
  kod: string; ad: string; soyad: string; tckn?: string | null; iseGiris: string; cikisTarihi?: string | null; cikisNedeni?: string | null;
  ucretTipi: UcretTipi; ucret: number; sgkDurumu: SgkDurumu; engellilik?: 0 | 1 | 2 | 3; iban?: string | null; dogumTarihi?: string | null;
}
export function personelHatasi(p: PersonelGirdisi): string | undefined {
  if (!p.kod?.trim()) return 'Sicil numarası girilmeli.';
  if (!p.ad?.trim() || !p.soyad?.trim()) return 'Ad ve soyad girilmeli.';
  if (p.tckn && !tcknGecerliMi(p.tckn)) return 'TC kimlik numarası geçersiz.';
  if (p.iban && !ibanGecerliMi(p.iban)) return 'IBAN geçersiz (TR ile başlayan 26 karakter olmalı).';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.iseGiris ?? '')) return 'İşe giriş tarihi girilmeli.';
  if (p.cikisTarihi && p.cikisTarihi < p.iseGiris) return 'Çıkış tarihi işe girişten önce olamaz.';
  if (p.cikisTarihi && !p.cikisNedeni) return 'Çıkış nedeni (SGK kodu) seçilmeli.';
  if (p.dogumTarihi && p.dogumTarihi >= p.iseGiris) return 'Doğum tarihi işe girişten önce olmalı.';
  if (!Number.isFinite(p.ucret) || p.ucret < 0) return 'Ücret eksi olamaz.';
  return undefined;
}

// ------------------------------------------------------------------ Bordro parametreleri

export interface BordroParametreleri {
  yil: number;
  /** Aylık brüt asgari ücret. */
  asgariUcret: number;
  /** SGK prime esas kazanç üst sınırı (aylık). */
  sgkTavan: number;
  /** Gelir vergisi tarifesi: [dilim üst sınırı (kümülatif matrah), oran]. Son dilimin sınırı Infinity. */
  gvDilimleri: [number, number][];
  damgaOrani: number;
  sgkIsci: number; issizlikIsci: number; sgkIsveren: number; issizlikIsveren: number;
  /** 5 puanlık hazine teşviki (işveren payından düşer). */
  tesvik: number;
  /** SGDP (emekli) oranları. */
  sgdpIsci: number; sgdpIsveren: number;
  /** Aylık engelli indirimi, dereceye göre. */
  engelliIndirimi: [number, number, number];
  /** Kıdem tazminatı tavanı ve geçerli olduğu başlangıç tarihleri. */
  kidemTavani: [string, number][];
  /** Günlük yemek istisnası. */
  yemekIstisnasi: number;
}

export const BORDRO_PARAMETRELERI: Record<number, BordroParametreleri> = {
  2025: {
    yil: 2025, asgariUcret: 26005.5, sgkTavan: 195041.4,
    gvDilimleri: [[158000, 0.15], [330000, 0.2], [1200000, 0.27], [4300000, 0.35], [Infinity, 0.4]],
    damgaOrani: 0.00759, sgkIsci: 0.14, issizlikIsci: 0.01, sgkIsveren: 0.2175, issizlikIsveren: 0.02, tesvik: 0.05,
    sgdpIsci: 0.075, sgdpIsveren: 0.2475, engelliIndirimi: [9900, 5700, 2400],
    kidemTavani: [['2025-01-01', 46655.43], ['2025-07-01', 53919.68]], yemekIstisnasi: 240,
  },
  2026: {
    yil: 2026, asgariUcret: 33030, sgkTavan: 297270,
    gvDilimleri: [[190000, 0.15], [400000, 0.2], [1500000, 0.27], [5300000, 0.35], [Infinity, 0.4]],
    damgaOrani: 0.00759, sgkIsci: 0.14, issizlikIsci: 0.01, sgkIsveren: 0.2175, issizlikIsveren: 0.02, tesvik: 0.05,
    sgdpIsci: 0.075, sgdpIsveren: 0.2475, engelliIndirimi: [12000, 7000, 3000],
    kidemTavani: [['2026-01-01', 64948.77], ['2026-07-01', 73729.87]], yemekIstisnasi: 300,
  },
};

/** Yılın parametreleri; tanımlı değilse en yakın önceki yılınki. */
export function bordroParametreleri(yil: number): BordroParametreleri {
  if (BORDRO_PARAMETRELERI[yil]) return BORDRO_PARAMETRELERI[yil];
  const yillar = Object.keys(BORDRO_PARAMETRELERI).map(Number).sort((a, b) => a - b);
  const y = [...yillar].reverse().find((x) => x <= yil) ?? yillar[0];
  return { ...BORDRO_PARAMETRELERI[y], yil };
}

export function kidemTavani(tarih: string): number {
  const p = bordroParametreleri(Number(tarih.slice(0, 4)));
  return [...p.kidemTavani].reverse().find(([t]) => t <= tarih)?.[1] ?? p.kidemTavani[0][1];
}

/** Kümülatif matraha göre gelir vergisi (tarifenin tamamı, 0'dan matraha kadar). */
export function gelirVergisiTarifesi(matrah: number, dilimler: [number, number][]): number {
  let vergi = 0, alt = 0;
  for (const [ust, oran] of dilimler) {
    if (matrah <= alt) break;
    vergi += (Math.min(matrah, ust) - alt) * oran;
    alt = ust;
  }
  return vergi;
}

/** Bu ay kesilecek gelir vergisi: (önceki kümülatif + bu ay) vergisi − önceki kümülatif vergisi. */
export const aylikGelirVergisi = (oncekiKumulatif: number, matrah: number, p: BordroParametreleri) =>
  yuvarla(gelirVergisiTarifesi(oncekiKumulatif + matrah, p.gvDilimleri) - gelirVergisiTarifesi(oncekiKumulatif, p.gvDilimleri));

/** Asgari ücretin o aydaki gelir vergisi (istisna tutarı), tam ay için. */
export function asgariUcretGvIstisnasi(ay: number, p: BordroParametreleri): number {
  const matrah = yuvarla(p.asgariUcret * (1 - p.sgkIsci - p.issizlikIsci));
  return aylikGelirVergisi(matrah * (ay - 1), matrah, p);
}
export const asgariUcretDvIstisnasi = (p: BordroParametreleri) => yuvarla(p.asgariUcret * p.damgaOrani);

// ------------------------------------------------------------------ Bordro hesabı

export interface BordroKalemi { ad: string; tutar: number; sgk?: boolean; gv?: boolean; dv?: boolean; anahtarId?: string | null }
export interface BordroGirdisi {
  /** Dönem, YYYY-AA. */
  donem: string;
  /** Ücrete esas gün (0-30). */
  gun: number;
  ucretTipi: UcretTipi;
  /** Aylık sözleşme ücreti (brüt ya da net). */
  ucret: number;
  sgkDurumu: SgkDurumu;
  engellilik?: 0 | 1 | 2 | 3;
  tesvik?: boolean;
  /** Fazla mesai saati; saat ücretinin %50 fazlasıyla (aylık brüt / 225 × 1,5). */
  fazlaMesaiSaat?: number;
  ekOdemeler?: BordroKalemi[];
  kesintiler?: BordroKalemi[];
  /** Yıl içinde önceki aylardan devreden gelir vergisi matrahı. */
  kumulatifMatrah?: number;
}

export interface BordroSonucu {
  donem: string; gun: number;
  asilUcret: number; fazlaMesai: number; ekOdeme: number; brut: number;
  sgkMatrahi: number; sgkIsci: number; issizlikIsci: number;
  engelliIndirimi: number; gvMatrahi: number; kumulatifMatrah: number;
  hesaplananGv: number; gvIstisnasi: number; gelirVergisi: number;
  hesaplananDv: number; dvIstisnasi: number; damgaVergisi: number;
  net: number; kesinti: number; odenecek: number;
  sgkIsveren: number; issizlikIsveren: number; tesvikTutari: number; maliyet: number;
}

function brutHesapla(g: BordroGirdisi, aylikBrut: number): BordroSonucu {
  const [yil, ay] = g.donem.split('-').map(Number);
  const p = bordroParametreleri(yil);
  const gun = Math.max(0, Math.min(30, g.gun));
  const oran = gun / 30;
  const asilUcret = yuvarla(aylikBrut * oran);
  const fazlaMesai = yuvarla((aylikBrut / 225) * 1.5 * (g.fazlaMesaiSaat ?? 0));
  const ekler = g.ekOdemeler ?? [];
  const ekOdeme = yuvarla(ekler.reduce((t, e) => t + e.tutar, 0));
  const brut = yuvarla(asilUcret + fazlaMesai + ekOdeme);
  const tabi = (k: 'sgk' | 'gv' | 'dv') => asilUcret + fazlaMesai + ekler.filter((e) => e[k] !== false).reduce((t, e) => t + e.tutar, 0);
  const cirak = g.sgkDurumu === 'cirak';
  const emekli = g.sgkDurumu === 'emekli';
  const taban = (cirak ? p.asgariUcret / 2 : p.asgariUcret) * oran;
  const sgkMatrahi = gun > 0 ? yuvarla(Math.min(Math.max(tabi('sgk'), taban), p.sgkTavan * oran)) : 0;
  // Çırakta yalnızca iş kazası/GSS primi işverence ödenir; işçiden kesinti yapılmaz.
  const sgkIsci = cirak ? 0 : yuvarla(sgkMatrahi * (emekli ? p.sgdpIsci : p.sgkIsci));
  const issizlikIsci = cirak || emekli ? 0 : yuvarla(sgkMatrahi * p.issizlikIsci);
  const engelliIndirimi = g.engellilik ? p.engelliIndirimi[g.engellilik - 1] : 0;
  const gvTabi = tabi('gv');
  const sgkPayi = tabi('sgk') > 0 ? (sgkIsci + issizlikIsci) * Math.min(1, gvTabi / Math.max(tabi('sgk'), 1)) : 0;
  const gvMatrahi = yuvarla(Math.max(0, gvTabi - sgkPayi - engelliIndirimi));
  const kumulatif = g.kumulatifMatrah ?? 0;
  const hesaplananGv = aylikGelirVergisi(kumulatif, gvMatrahi, p);
  const gvIstisnasi = yuvarla(Math.min(hesaplananGv, asgariUcretGvIstisnasi(ay, p) * oran));
  const gelirVergisi = yuvarla(hesaplananGv - gvIstisnasi);
  const hesaplananDv = yuvarla(tabi('dv') * p.damgaOrani);
  const dvIstisnasi = yuvarla(Math.min(hesaplananDv, asgariUcretDvIstisnasi(p) * oran));
  const damgaVergisi = yuvarla(hesaplananDv - dvIstisnasi);
  const net = yuvarla(brut - sgkIsci - issizlikIsci - gelirVergisi - damgaVergisi);
  const kesinti = yuvarla((g.kesintiler ?? []).reduce((t, k) => t + k.tutar, 0));
  const isverenOrani = cirak ? 0.02 + 0.075 : emekli ? p.sgdpIsveren : p.sgkIsveren;
  const sgkIsveren = yuvarla(sgkMatrahi * isverenOrani);
  const issizlikIsveren = cirak || emekli ? 0 : yuvarla(sgkMatrahi * p.issizlikIsveren);
  const tesvikTutari = g.tesvik && g.sgkDurumu === 'normal' ? yuvarla(sgkMatrahi * p.tesvik) : 0;
  return {
    donem: g.donem, gun, asilUcret, fazlaMesai, ekOdeme, brut, sgkMatrahi, sgkIsci, issizlikIsci, engelliIndirimi, gvMatrahi,
    kumulatifMatrah: yuvarla(kumulatif + gvMatrahi), hesaplananGv, gvIstisnasi, gelirVergisi, hesaplananDv, dvIstisnasi, damgaVergisi,
    net, kesinti, odenecek: yuvarla(net - kesinti), sgkIsveren, issizlikIsveren, tesvikTutari,
    maliyet: yuvarla(brut + sgkIsveren + issizlikIsveren - tesvikTutari),
  };
}

/**
 * Bir personelin aylık bordrosu. Net ücretli personelde sözleşmedeki net (tam ay, ek ödemesiz) tutarı
 * verecek brüt ücret bulunur; gün, fazla mesai ve ek ödemeler o brüt üzerinden hesaplanır.
 */
export function bordroHesapla(g: BordroGirdisi): BordroSonucu {
  if (g.ucretTipi === 'brut') return brutHesapla(g, g.ucret);
  const hedef = { ...g, gun: 30, fazlaMesaiSaat: 0, ekOdemeler: [], kesintiler: [] };
  let alt = g.ucret, ust = g.ucret * 2.2 + 1000;
  for (let i = 0; i < 80; i++) {
    const orta = (alt + ust) / 2;
    if (brutHesapla(hedef, orta).net < g.ucret) alt = orta; else ust = orta;
  }
  return brutHesapla(g, yuvarla(ust));
}

/** Bordro satırlarının toplamı (sayısal alanlar). */
export type BordroToplami = Omit<BordroSonucu, 'donem'> & { kisi: number };
export const BORDRO_ALANLARI: (keyof Omit<BordroSonucu, 'donem' | 'gun'>)[] = [
  'asilUcret', 'fazlaMesai', 'ekOdeme', 'brut', 'sgkMatrahi', 'sgkIsci', 'issizlikIsci', 'engelliIndirimi', 'gvMatrahi', 'kumulatifMatrah',
  'hesaplananGv', 'gvIstisnasi', 'gelirVergisi', 'hesaplananDv', 'dvIstisnasi', 'damgaVergisi', 'net', 'kesinti', 'odenecek',
  'sgkIsveren', 'issizlikIsveren', 'tesvikTutari', 'maliyet',
];
export const BORDRO_ALAN_ADLARI: Record<(typeof BORDRO_ALANLARI)[number], string> = {
  asilUcret: 'Asıl ücret', fazlaMesai: 'Fazla mesai', ekOdeme: 'Ek ödemeler', brut: 'Toplam brüt', sgkMatrahi: 'SGK matrahı',
  sgkIsci: 'SGK işçi payı', issizlikIsci: 'İşsizlik işçi payı', engelliIndirimi: 'Engelli indirimi', gvMatrahi: 'GV matrahı',
  kumulatifMatrah: 'Kümülatif GV matrahı', hesaplananGv: 'Hesaplanan GV', gvIstisnasi: 'Asgari ücret GV istisnası', gelirVergisi: 'Gelir vergisi',
  hesaplananDv: 'Hesaplanan DV', dvIstisnasi: 'Asgari ücret DV istisnası', damgaVergisi: 'Damga vergisi', net: 'Net ücret', kesinti: 'Kesintiler',
  odenecek: 'Ödenecek net', sgkIsveren: 'SGK işveren payı', issizlikIsveren: 'İşsizlik işveren payı', tesvikTutari: '5 puan teşvik', maliyet: 'İşveren maliyeti',
};
export function bordroToplami(satirlar: Omit<BordroSonucu, 'donem'>[]): BordroToplami {
  const t = { gun: 0, kisi: satirlar.length } as BordroToplami;
  for (const a of BORDRO_ALANLARI) t[a] = yuvarla(satirlar.reduce((x, s) => x + (s[a] ?? 0), 0));
  t.gun = satirlar.reduce((x, s) => x + s.gun, 0);
  return t;
}

// ------------------------------------------------------------------ Dönem ve gün

export const donemGecerliMi = (d: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(d);
export const donemAdi = (d: string) => `${['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'][Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
export const AY_ADLARI = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const ayGunu = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
export const donemBasi = (d: string) => `${d}-01`;
export const donemSonu = (d: string) => `${d}-${String(ayGunu(d)).padStart(2, '0')}`;

const gunEkle = (t: string, n: number) => { const d = new Date(`${t}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const gunFarki = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * Bordroda ücrete esas gün: ay 30 gün sayılır. Ay içinde giren/çıkan personelde çalışılan takvim günü
 * (ay 31 çekse de en fazla 30), ücretsiz izin ve raporlu günler düşülür.
 */
export function bordroGunu(donem: string, iseGiris: string, cikis: string | null | undefined, ucretsizGun = 0): number {
  const bas = donemBasi(donem), son = donemSonu(donem);
  if (iseGiris > son || (cikis && cikis < bas)) return 0;
  const b = iseGiris > bas ? iseGiris : bas;
  const s = cikis && cikis < son ? cikis : son;
  const tamAy = b === bas && s === son;
  const gun = tamAy ? 30 : Math.min(30, gunFarki(b, s) + 1);
  return Math.max(0, gun - ucretsizGun);
}

// ------------------------------------------------------------------ Resmi tatiller ve izin

export interface ResmiTatil { tarih: string; ad: string; yarim?: boolean }

/** Ulusal bayram ve genel tatiller (2490 / 2429 sayılı kanun). Dini bayram tarihleri Diyanet takvimine göre. */
export function resmiTatiller(yil: number): ResmiTatil[] {
  const sabit: ResmiTatil[] = [
    { tarih: `${yil}-01-01`, ad: 'Yılbaşı' }, { tarih: `${yil}-04-23`, ad: 'Ulusal Egemenlik ve Çocuk Bayramı' },
    { tarih: `${yil}-05-01`, ad: 'Emek ve Dayanışma Günü' }, { tarih: `${yil}-05-19`, ad: 'Atatürk\'ü Anma, Gençlik ve Spor Bayramı' },
    { tarih: `${yil}-07-15`, ad: 'Demokrasi ve Milli Birlik Günü' }, { tarih: `${yil}-08-30`, ad: 'Zafer Bayramı' },
    { tarih: `${yil}-10-28`, ad: 'Cumhuriyet Bayramı arifesi', yarim: true }, { tarih: `${yil}-10-29`, ad: 'Cumhuriyet Bayramı' },
  ];
  const dini: Record<number, [string, string]> = { 2025: ['03-29', '06-05'], 2026: ['03-19', '05-26'], 2027: ['03-08', '05-15'], 2028: ['02-25', '05-03'] };
  const r = [...sabit];
  const d = dini[yil];
  if (d) {
    const ram = `${yil}-${d[0]}`, kur = `${yil}-${d[1]}`;
    r.push({ tarih: ram, ad: 'Ramazan Bayramı arifesi', yarim: true });
    for (let i = 1; i <= 3; i++) r.push({ tarih: gunEkle(ram, i), ad: `Ramazan Bayramı ${i}. gün` });
    r.push({ tarih: kur, ad: 'Kurban Bayramı arifesi', yarim: true });
    for (let i = 1; i <= 4; i++) r.push({ tarih: gunEkle(kur, i), ad: `Kurban Bayramı ${i}. gün` });
  }
  // Aynı güne düşen tatilleri birleştir (2027'de Kurban 4. gün = 19 Mayıs).
  const m = new Map<string, ResmiTatil>();
  for (const t of r) { const v = m.get(t.tarih); m.set(t.tarih, v ? { tarih: t.tarih, ad: `${v.ad} / ${t.ad}`, yarim: v.yarim && t.yarim } : t); }
  return [...m.values()].sort((a, b) => a.tarih.localeCompare(b.tarih));
}

/**
 * İzin süresine sayılan gün: pazar (hafta tatili) ve tam gün resmi tatiller sayılmaz, yarım gün tatil yarım sayılır.
 * Cumartesi, haftalık çalışma 5 güne bölünmüş olsa da iş günü sayılır (Yargıtay); ayarla kapatılabilir.
 */
export function izinGunuSay(bas: string, bit: string, tatiller: ResmiTatil[], cumartesiIsGunu = true): number {
  if (bit < bas) return 0;
  const tm = new Map(tatiller.map((t) => [t.tarih, t]));
  let gun = 0;
  for (let t = bas; t <= bit; t = gunEkle(t, 1)) {
    const hg = new Date(`${t}T00:00:00Z`).getUTCDay();
    if (hg === 0 || (hg === 6 && !cumartesiIsGunu)) continue;
    const tatil = tm.get(t);
    gun += tatil ? (tatil.yarim ? 0.5 : 0) : 1;
  }
  return gun;
}

export interface YillikIzinKademesi { kidemYili: number; gun: number }
/** İş Kanunu md. 53: 1-5 yıl 14, 5-15 yıl 20, 15 yıl ve üstü 26 gün. */
export const VARSAYILAN_YILLIK_IZIN: YillikIzinKademesi[] = [{ kidemYili: 1, gun: 14 }, { kidemYili: 6, gun: 20 }, { kidemYili: 15, gun: 26 }];
export interface IkAyari { yillikIzin: YillikIzinKademesi[]; cumartesiIsGunu: boolean; gencYasliAsgari: number; haftalikSaat: number }
export const VARSAYILAN_IK_AYARI: IkAyari = { yillikIzin: VARSAYILAN_YILLIK_IZIN, cumartesiIsGunu: true, gencYasliAsgari: 20, haftalikSaat: 45 };

export function ikAyariHatasi(a: IkAyari): string | undefined {
  if (!a.yillikIzin.length) return 'En az bir izin kademesi girilmeli.';
  const s = [...a.yillikIzin].sort((x, y) => x.kidemYili - y.kidemYili);
  if (s[0].kidemYili !== 1) return 'İlk kademe 1. kıdem yılından başlamalı.';
  for (const k of s) if (!Number.isInteger(k.kidemYili) || k.kidemYili < 1 || k.gun < 14 || k.gun > 60) return 'İzin günü yasal en az 14, en çok 60 gün olabilir.';
  if (new Set(s.map((k) => k.kidemYili)).size !== s.length) return 'Aynı kıdem yılı iki kez girilemez.';
  if (a.gencYasliAsgari < 20 || a.gencYasliAsgari > 60) return '18 yaş altı ve 50 yaş üstü için en az 20 gün verilmeli.';
  if (a.haftalikSaat <= 0 || a.haftalikSaat > 45) return 'Haftalık çalışma süresi en çok 45 saat olabilir.';
  return undefined;
}

const yilEkle = (t: string, n: number) => `${Number(t.slice(0, 4)) + n}${t.slice(4)}`;

/** Hak ediş tarihleri ve her yılın izin günü (işe girişten itibaren tamamlanan her kıdem yılı için). */
export function yillikIzinHaklari(iseGiris: string, dogum: string | null | undefined, tarih: string, a: IkAyari = VARSAYILAN_IK_AYARI, cikis?: string | null) {
  const son = cikis && cikis < tarih ? cikis : tarih;
  const kademeler = [...a.yillikIzin].sort((x, y) => x.kidemYili - y.kidemYili);
  const r: { kidemYili: number; tarih: string; gun: number }[] = [];
  for (let k = 1; k < 80; k++) {
    const t = yilEkle(iseGiris, k);
    if (t > son) break;
    let gun = [...kademeler].reverse().find((x) => x.kidemYili <= k)?.gun ?? 14;
    if (dogum) {
      const yas = Number(t.slice(0, 4)) - Number(dogum.slice(0, 4)) - (t.slice(5) < dogum.slice(5) ? 1 : 0);
      if (yas < 18 || yas >= 50) gun = Math.max(gun, a.gencYasliAsgari);
    }
    r.push({ kidemYili: k, tarih: t, gun });
  }
  return r;
}

export function kidemYili(iseGiris: string, tarih: string): number {
  const y = Number(tarih.slice(0, 4)) - Number(iseGiris.slice(0, 4));
  return Math.max(0, tarih.slice(5) < iseGiris.slice(5) ? y - 1 : y);
}

export interface IzinDurumu { hakEdilen: number; kullanilan: number; kalan: number; sonrakiHakTarihi: string; sonrakiHakGun: number; kidem: number }
export function izinDurumu(iseGiris: string, dogum: string | null | undefined, tarih: string, kullanilan: number, a: IkAyari = VARSAYILAN_IK_AYARI, devir = 0, cikis?: string | null): IzinDurumu {
  const haklar = yillikIzinHaklari(iseGiris, dogum, tarih, a, cikis);
  const hakEdilen = haklar.reduce((t, h) => t + h.gun, 0) + devir;
  const sonraki = yillikIzinHaklari(iseGiris, dogum, yilEkle(tarih, 1), a).find((h) => h.tarih > tarih);
  return { hakEdilen, kullanilan, kalan: hakEdilen - kullanilan, sonrakiHakTarihi: sonraki?.tarih ?? '', sonrakiHakGun: sonraki?.gun ?? 0, kidem: kidemYili(iseGiris, tarih) };
}

// ------------------------------------------------------------------ PDKS

const dk = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
export const saatGecerliMi = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function vardiyaDakika(v: VardiyaEk): number {
  let fark = dk(v.bitis) - dk(v.baslangic);
  if (fark <= 0) fark += 1440;
  return fark - v.mola;
}

export interface PdksSonucu { calisma: number; gecKalma: number; erkenCikis: number; fazlaMesai: number; eksik: number }
/** Bir günlük giriş-çıkıştan çalışma, geç kalma ve fazla mesai (dakika). Gece vardiyasında çıkış ertesi güne geçer. */
export function pdksHesapla(giris: string, cikis: string, v?: VardiyaEk | null): PdksSonucu {
  let sure = dk(cikis) - dk(giris);
  if (sure <= 0) sure += 1440;
  if (!v) {
    const calisma = Math.max(0, sure - (sure > 7.5 * 60 ? 60 : sure > 4 * 60 ? 30 : 15));
    return { calisma, gecKalma: 0, erkenCikis: 0, fazlaMesai: Math.max(0, calisma - 7.5 * 60), eksik: 0 };
  }
  const calisma = Math.max(0, sure - v.mola);
  const plan = vardiyaDakika(v);
  const fark = (a: number, b: number) => { const f = a - b; return f > 720 ? f - 1440 : f < -720 ? f + 1440 : f; };
  const gecKalma = Math.max(0, fark(dk(giris), dk(v.baslangic)));
  const erkenCikis = Math.max(0, fark(dk(v.bitis), dk(cikis)));
  return { calisma, gecKalma, erkenCikis, fazlaMesai: Math.max(0, calisma - plan), eksik: Math.max(0, plan - calisma) };
}

/** Fazla mesai dakikasını bordro saatine çevirir (yarım saate yuvarlanır, yıllık 270 saat sınırına dikkat edilir). */
export const fazlaMesaiSaati = (dakika: number) => Math.floor(dakika / 30) / 2;

// ------------------------------------------------------------------ Bordro aktarımı

export interface BordroAktarimAlani { ad: keyof BordroAktarimSatiri; baslik: string; zorunlu?: boolean; esanlamlar: string[] }
export interface BordroAktarimSatiri {
  tckn?: string; sicil?: string; adSoyad?: string; gun?: number; brut?: number; sgkMatrahi?: number; sgkIsci?: number; issizlikIsci?: number;
  gvMatrahi?: number; gelirVergisi?: number; gvIstisnasi?: number; damgaVergisi?: number; net?: number; kesinti?: number; odenecek?: number;
  sgkIsveren?: number; issizlikIsveren?: number; tesvikTutari?: number; fazlaMesai?: number; ekOdeme?: number;
}
export const BORDRO_AKTARIM_ALANLARI: BordroAktarimAlani[] = [
  { ad: 'tckn', baslik: 'TC kimlik no', esanlamlar: ['tckn', 'tc kimlik no', 'tc no', 'tc', 'kimlik no', 'tc kimlik', 'tc kimlik numarasi'] },
  { ad: 'sicil', baslik: 'Sicil no', esanlamlar: ['sicil', 'sicil no', 'sicil numarasi', 'personel kodu', 'personel no', 'kod'] },
  { ad: 'adSoyad', baslik: 'Adı soyadı', esanlamlar: ['adi soyadi', 'ad soyad', 'adsoyad', 'personel', 'personel adi', 'isim', 'calisan'] },
  { ad: 'gun', baslik: 'Gün', esanlamlar: ['gun', 'prim gunu', 'calisma gunu', 'sgk gun', 'gun sayisi', 'ucret gunu'] },
  { ad: 'brut', baslik: 'Toplam brüt', zorunlu: true, esanlamlar: ['brut', 'toplam brut', 'brut ucret', 'brut toplam', 'kazanc toplami', 'toplam kazanc', 'brut kazanc'] },
  { ad: 'fazlaMesai', baslik: 'Fazla mesai', esanlamlar: ['fazla mesai', 'fm', 'fazla calisma', 'mesai'] },
  { ad: 'ekOdeme', baslik: 'Ek ödemeler', esanlamlar: ['ek odeme', 'ek odemeler', 'prim', 'sosyal yardim'] },
  { ad: 'sgkMatrahi', baslik: 'SGK matrahı', esanlamlar: ['sgk matrahi', 'spek', 'prime esas kazanc', 'sgk matrah'] },
  { ad: 'sgkIsci', baslik: 'SGK işçi payı', esanlamlar: ['sgk isci', 'sgk isci payi', 'sigorta isci', 'sgk primi isci', 'sgk isci primi', 'sgdp isci'] },
  { ad: 'issizlikIsci', baslik: 'İşsizlik işçi payı', esanlamlar: ['issizlik isci', 'issizlik isci payi', 'isz isci', 'issizlik'] },
  { ad: 'gvMatrahi', baslik: 'GV matrahı', esanlamlar: ['gv matrahi', 'gelir vergisi matrahi', 'vergi matrahi'] },
  { ad: 'gelirVergisi', baslik: 'Gelir vergisi', esanlamlar: ['gelir vergisi', 'gv', 'odenecek gv', 'kesilecek gv', 'gelir vergisi kesintisi'] },
  { ad: 'gvIstisnasi', baslik: 'GV istisnası', esanlamlar: ['gv istisnasi', 'asgari ucret gv istisnasi', 'agi', 'gv istisna'] },
  { ad: 'damgaVergisi', baslik: 'Damga vergisi', esanlamlar: ['damga vergisi', 'dv', 'damga', 'odenecek dv'] },
  { ad: 'net', baslik: 'Net ücret', esanlamlar: ['net', 'net ucret', 'net maas', 'net kazanc'] },
  { ad: 'kesinti', baslik: 'Diğer kesintiler', esanlamlar: ['kesinti', 'kesintiler', 'diger kesintiler', 'avans', 'icra'] },
  { ad: 'odenecek', baslik: 'Ödenecek net', esanlamlar: ['odenecek', 'odenecek net', 'ele gecen', 'net odenecek', 'odenen'] },
  { ad: 'sgkIsveren', baslik: 'SGK işveren payı', esanlamlar: ['sgk isveren', 'sgk isveren payi', 'sigorta isveren', 'isveren sgk'] },
  { ad: 'issizlikIsveren', baslik: 'İşsizlik işveren payı', esanlamlar: ['issizlik isveren', 'issizlik isveren payi', 'isz isveren'] },
  { ad: 'tesvikTutari', baslik: 'Teşvik tutarı', esanlamlar: ['tesvik', 'tesvik tutari', '5 puan', 'hazine yardimi', 'indirim'] },
];

export function bordroAktarimEsle(sutunlar: string[]): Record<string, string> {
  const r: Record<string, string> = {};
  const kullanilan = new Set<string>();
  for (const a of BORDRO_AKTARIM_ALANLARI) {
    const s = sutunlar.find((x) => !kullanilan.has(x) && a.esanlamlar.includes(sadelestir(x)))
      ?? sutunlar.find((x) => !kullanilan.has(x) && a.esanlamlar.some((e) => e.length > 4 && sadelestir(x).includes(e)));
    if (s) { r[a.ad] = s; kullanilan.add(s); }
  }
  return r;
}

export interface BordroAktarimDogrulama { veri?: BordroAktarimSatiri; hatalar: string[]; uyarilar: string[] }

/**
 * Başka programın bordro satırını okur. Eksik kalemler tutarlı biçimde tamamlanır (SGK matrahı brütten,
 * net brütten kesintiler düşülerek); verilen net ile hesaplanan net 1 TL'den fazla ayrışırsa uyarı verilir.
 */
export function bordroAktarimSatiriDogrula(h: HamSatir): BordroAktarimDogrulama {
  const hatalar: string[] = [], uyarilar: string[] = [];
  const metin = (k: string) => { const v = h[k]; return v === null || v === undefined ? undefined : String(v).trim() || undefined; };
  const s: BordroAktarimSatiri = {};
  const tckn = metin('tckn')?.replace(/\D/g, '');
  if (tckn) { if (tcknGecerliMi(tckn)) s.tckn = tckn; else hatalar.push(`TC kimlik no geçersiz: ${metin('tckn')}`); }
  s.sicil = metin('sicil');
  s.adSoyad = metin('adSoyad');
  if (!s.tckn && !s.sicil) hatalar.push('TC kimlik no ya da sicil no olmalı.');
  for (const a of BORDRO_AKTARIM_ALANLARI) {
    if (['tckn', 'sicil', 'adSoyad'].includes(a.ad)) continue;
    const v = sayiOku(h[a.ad]);
    if (v === undefined) continue;
    if (Number.isNaN(v)) { hatalar.push(`${a.baslik} sayı değil: ${String(h[a.ad])}`); continue; }
    if (v < 0) { hatalar.push(`${a.baslik} eksi olamaz.`); continue; }
    (s as Record<string, unknown>)[a.ad] = yuvarla(v);
  }
  if (s.brut === undefined && !hatalar.length) hatalar.push('Toplam brüt boş.');
  if (s.gun !== undefined && (s.gun > 31 || !Number.isInteger(s.gun))) hatalar.push('Gün 0-31 arasında tam sayı olmalı.');
  if (hatalar.length) return { hatalar, uyarilar };
  s.gun = Math.min(30, s.gun ?? 30);
  s.sgkMatrahi ??= s.brut;
  s.sgkIsci ??= 0; s.issizlikIsci ??= 0; s.gelirVergisi ??= 0; s.damgaVergisi ??= 0; s.kesinti ??= 0;
  s.sgkIsveren ??= 0; s.issizlikIsveren ??= 0; s.tesvikTutari ??= 0; s.fazlaMesai ??= 0; s.ekOdeme ??= 0; s.gvIstisnasi ??= 0;
  s.gvMatrahi ??= yuvarla(s.brut! - s.sgkIsci - s.issizlikIsci);
  const hesapNet = yuvarla(s.brut! - s.sgkIsci - s.issizlikIsci - s.gelirVergisi - s.damgaVergisi);
  if (s.net === undefined) s.net = hesapNet;
  else if (Math.abs(s.net - hesapNet) > 1) uyarilar.push(`Net ${s.net} ile brütten hesaplanan net ${hesapNet} tutmuyor.`);
  const hesapOdenecek = yuvarla(s.net - s.kesinti);
  if (s.odenecek === undefined) s.odenecek = hesapOdenecek;
  else if (Math.abs(s.odenecek - hesapOdenecek) > 1) uyarilar.push(`Ödenecek ${s.odenecek} ile net − kesinti ${hesapOdenecek} tutmuyor.`);
  return { veri: s, hatalar, uyarilar };
}

/** Aktarılan satırı bordro sonucuna çevirir (tutarlar dosyadaki gibi kalır). */
export function aktarimdanBordro(donem: string, s: BordroAktarimSatiri, kumulatifOnceki = 0): BordroSonucu {
  const brut = s.brut ?? 0;
  const fm = s.fazlaMesai ?? 0, ek = s.ekOdeme ?? 0;
  const gvIst = s.gvIstisnasi ?? 0, gv = s.gelirVergisi ?? 0, dv = s.damgaVergisi ?? 0;
  const isveren = (s.sgkIsveren ?? 0) + (s.issizlikIsveren ?? 0) - (s.tesvikTutari ?? 0);
  return {
    donem, gun: s.gun ?? 30, asilUcret: yuvarla(brut - fm - ek), fazlaMesai: fm, ekOdeme: ek, brut,
    sgkMatrahi: s.sgkMatrahi ?? brut, sgkIsci: s.sgkIsci ?? 0, issizlikIsci: s.issizlikIsci ?? 0, engelliIndirimi: 0,
    gvMatrahi: s.gvMatrahi ?? 0, kumulatifMatrah: yuvarla(kumulatifOnceki + (s.gvMatrahi ?? 0)),
    hesaplananGv: yuvarla(gv + gvIst), gvIstisnasi: gvIst, gelirVergisi: gv, hesaplananDv: dv, dvIstisnasi: 0, damgaVergisi: dv,
    net: s.net ?? 0, kesinti: s.kesinti ?? 0, odenecek: s.odenecek ?? 0,
    sgkIsveren: s.sgkIsveren ?? 0, issizlikIsveren: s.issizlikIsveren ?? 0, tesvikTutari: s.tesvikTutari ?? 0, maliyet: yuvarla(brut + isveren),
  };
}

// ------------------------------------------------------------------ Muhasebe

export type IkFisTuru = 'tahakkuk' | 'odeme';
export const IK_FIS_TURLERI: Record<IkFisTuru, { ad: string; onEk: string }> = {
  tahakkuk: { ad: 'İK tahakkuk fişi', onEk: 'IKT' },
  odeme: { ad: 'İK ödeme fişi', onEk: 'IKO' },
};
export const ikFisNo = (tur: IkFisTuru, yil: number, sira: number) => `${IK_FIS_TURLERI[tur].onEk}-${yil}-${String(sira).padStart(5, '0')}`;

export interface IkFisMuh {
  tur: IkFisTuru; no: string; tarih: string; donem: string;
  toplam: Pick<BordroToplami, 'brut' | 'sgkIsci' | 'issizlikIsci' | 'gelirVergisi' | 'damgaVergisi' | 'net' | 'kesinti' | 'odenecek' | 'sgkIsveren' | 'issizlikIsveren' | 'tesvikTutari'>;
  /** Ödeme fişinde ödemenin yapıldığı hesap türü. */
  odemeHesabi?: 'banka' | 'kasa';
}

/**
 * Tahakkuk: 770 Personel giderleri B (brüt + işveren payları − teşvik) / 335 Ödenecek ücretler A (ödenecek net) /
 * 360 GV ve DV A / 361 SGK A (işçi + işveren − teşvik) / 336 Personel kesintileri A.
 * Ödeme: 335 B / banka (ya da kasa) A.
 */
export function ikFisi(e: IkFisMuh, c: HesapCozucu): FisTaslagi {
  const t = e.toplam;
  const aciklama = `${donemAdi(e.donem)} bordrosu`;
  const s: FisSatiri[] = [];
  const B = (kod: string | undefined, x: number, a = aciklama) => s.push({ hesapKodu: kod ?? '', aciklama: a, borc: yuvarla(x), alacak: 0 });
  const A = (kod: string | undefined, x: number, a = aciklama) => s.push({ hesapKodu: kod ?? '', aciklama: a, borc: 0, alacak: yuvarla(x) });
  if (e.tur === 'tahakkuk') {
    B(c.genel('personelGider', 'Personel giderleri hesabı'), t.brut + t.sgkIsveren + t.issizlikIsveren - t.tesvikTutari);
    A(c.genel('odenecekUcret', 'Ödenecek ücretler hesabı'), t.odenecek, `${aciklama} ödenecek net`);
    A(c.genel('ucretGv', 'Ödenecek gelir vergisi hesabı'), t.gelirVergisi, `${aciklama} gelir vergisi`);
    A(c.genel('ucretDv', 'Ödenecek damga vergisi hesabı'), t.damgaVergisi, `${aciklama} damga vergisi`);
    A(c.genel('odenecekSgk', 'Ödenecek SGK primleri hesabı'), t.sgkIsci + t.issizlikIsci + t.sgkIsveren + t.issizlikIsveren - t.tesvikTutari, `${aciklama} SGK primleri`);
    if (t.kesinti) A(c.genel('personelKesinti', 'Personel kesintileri hesabı'), t.kesinti, `${aciklama} kesintiler`);
  } else {
    B(c.genel('odenecekUcret', 'Ödenecek ücretler hesabı'), t.odenecek, `${aciklama} ücret ödemesi`);
    A(c.genel(e.odemeHesabi ?? 'banka', e.odemeHesabi === 'kasa' ? 'Kasa hesabı' : 'Banka hesabı'), t.odenecek, `${aciklama} ücret ödemesi`);
  }
  const birlesik = satirlariBirlestir(s.filter((x) => x.hesapKodu));
  const hatalar = [...c.hatalar];
  if (!hatalar.length) { const h = fisHatasi(birlesik); if (h) hatalar.push(h); }
  const ad = `${IK_FIS_TURLERI[e.tur].ad} ${e.no}`;
  return { tur: e.tur === 'odeme' && e.odemeHesabi === 'kasa' ? 'tediye' : 'mahsup', tarih: e.tarih, aciklama: ad, satirlar: hatalar.length ? [] : birlesik, yeniHesaplar: [], hatalar };
}

// ------------------------------------------------------------------ Raporlar

export interface BordroRaporSatiri extends BordroSonucu { personelId: string; personelKod: string; adSoyad: string; departman?: string | null }

/** Personel × ay tablosu (brüt ya da net). */
export function yillikTablo(satirlar: BordroRaporSatiri[], alan: keyof Omit<BordroSonucu, 'donem'>) {
  const m = new Map<string, { personelId: string; personelKod: string; adSoyad: string; departman?: string | null; aylar: number[]; toplam: number }>();
  for (const s of satirlar) {
    const x = m.get(s.personelId) ?? { personelId: s.personelId, personelKod: s.personelKod, adSoyad: s.adSoyad, departman: s.departman, aylar: Array(12).fill(0), toplam: 0 };
    const ay = Number(s.donem.slice(5, 7)) - 1;
    x.aylar[ay] = yuvarla(x.aylar[ay] + (s[alan] as number));
    x.toplam = yuvarla(x.toplam + (s[alan] as number));
    m.set(s.personelId, x);
  }
  return [...m.values()].sort((a, b) => a.adSoyad.localeCompare(b.adSoyad, 'tr'));
}

/** Ay × kalem tablosu (brüt maaş tablosu genel). */
export function aylikGenelTablo(satirlar: BordroRaporSatiri[]) {
  return Array.from({ length: 12 }, (_, i) => {
    const ay = satirlar.filter((s) => Number(s.donem.slice(5, 7)) === i + 1);
    return { ay: i + 1, ...bordroToplami(ay) };
  });
}

// ------------------------------------------------------------------ Bordro taslağı

export interface BordroSatirGirdisi { gun: number; fazlaMesaiSaat: number; ekOdemeler: BordroKalemi[]; kesintiler: BordroKalemi[] }
export interface PersonelBordroBilgisi {
  iseGiris: string; cikisTarihi?: string | null; ucretTipi: UcretTipi; ucret: number; sgkDurumu: SgkDurumu;
  engellilik?: number | null; tesvik?: boolean; ekOdemeler?: { anahtarId: string; tutar: number }[];
}
export interface OdemeAnahtari { id: string; ad: string; ek: IkTanimEk }

/** Ay içindeki ücretsiz izin ve rapor günleri (takvim günü, ay 30 gün sayılır). */
export function ucretsizIzinGunu(donem: string, izinler: { baslangic: string; bitis: string; ucretli: boolean; durum: string }[]): number {
  const bas = donemBasi(donem), son = donemSonu(donem);
  let gun = 0;
  for (const i of izinler) {
    if (i.ucretli || i.durum !== 'onaylandi' || i.bitis < bas || i.baslangic > son) continue;
    const b = i.baslangic > bas ? i.baslangic : bas, s = i.bitis < son ? i.bitis : son;
    gun += gunFarki(b, s) + 1;
  }
  return Math.min(30, gun);
}

/** Personel kartı, izinler ve PDKS'den bordro satırının girdisi. */
export function bordroSatirGirdisi(p: PersonelBordroBilgisi, donem: string, ucretsizGun: number, fazlaMesaiDakika: number, anahtarlar: OdemeAnahtari[]): BordroSatirGirdisi {
  const gun = bordroGunu(donem, p.iseGiris, p.cikisTarihi, ucretsizGun);
  const ekOdemeler: BordroKalemi[] = [], kesintiler: BordroKalemi[] = [];
  for (const e of p.ekOdemeler ?? []) {
    const a = anahtarlar.find((x) => x.id === e.anahtarId);
    if (!a || !e.tutar) continue;
    if (a.ek.yon === 'kesinti') kesintiler.push({ ad: a.ad, tutar: e.tutar, anahtarId: a.id });
    else ekOdemeler.push({ ad: a.ad, tutar: e.tutar, sgk: a.ek.sgk !== false, gv: a.ek.gv !== false, dv: a.ek.dv !== false, anahtarId: a.id });
  }
  return { gun, fazlaMesaiSaat: fazlaMesaiSaati(fazlaMesaiDakika), ekOdemeler, kesintiler };
}

export function personelBordrosu(p: PersonelBordroBilgisi, donem: string, g: BordroSatirGirdisi, kumulatifMatrah: number): BordroSonucu {
  return bordroHesapla({
    donem, gun: g.gun, ucretTipi: p.ucretTipi, ucret: p.ucret, sgkDurumu: p.sgkDurumu, engellilik: (p.engellilik ?? 0) as 0,
    tesvik: p.tesvik, fazlaMesaiSaat: g.fazlaMesaiSaat, ekOdemeler: g.ekOdemeler, kesintiler: g.kesintiler, kumulatifMatrah,
  });
}

export function bordroSatirGirdisiHatasi(g: BordroSatirGirdisi): string | undefined {
  if (!Number.isFinite(g.gun) || g.gun < 0 || g.gun > 30) return 'Gün 0-30 arasında olmalı.';
  if (!Number.isFinite(g.fazlaMesaiSaat) || g.fazlaMesaiSaat < 0 || g.fazlaMesaiSaat > 270) return 'Fazla mesai yılda en çok 270 saat olabilir.';
  for (const k of [...g.ekOdemeler, ...g.kesintiler]) {
    if (!k.ad?.trim()) return 'Her kalemin adı olmalı.';
    if (!Number.isFinite(k.tutar) || k.tutar < 0) return `${k.ad}: tutar eksi olamaz.`;
  }
  return undefined;
}
