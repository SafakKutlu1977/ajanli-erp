/**
 * Muhasebe: hesap planı, bağlantı kodları ve evrakların muhasebeleştirilmesi.
 *
 * Bir evrakın hangi hesaplara işleneceği şu sırayla bulunur:
 *  1. Kartın kendi muhasebe hesabı (cari, stok, kasa/banka kartı),
 *  2. Kartın muhasebe bağlantı kodu (ör. "Ticari mal" bağlantısı → 153.01 / 600.20 / 610.01),
 *  3. Firmanın genel bağlantıları (KDV oranına göre satış ve KDV hesapları dahil).
 * Hem API hem tarayıcıdaki önizleme aynı kuralları kullanır.
 */

import { sadelestir } from './aktarim.js';
import { tutarYaz } from './finans.js';

export type BakiyeTuru = 'borclu' | 'alacakli' | 'serbest';
export const BAKIYE_TURLERI: Record<BakiyeTuru, string> = { borclu: 'Borçlu', alacakli: 'Alacaklı', serbest: 'Serbest' };

export type MuhFisTuru = 'acilis' | 'mahsup' | 'tahsil' | 'tediye' | 'kapanis';
export const MUH_FIS_TURLERI: Record<MuhFisTuru, { ad: string; onEk: string }> = {
  acilis: { ad: 'Açılış fişi', onEk: 'AF' },
  mahsup: { ad: 'Mahsup fişi', onEk: 'MF' },
  tahsil: { ad: 'Tahsil fişi', onEk: 'TF' },
  tediye: { ad: 'Tediye fişi', onEk: 'TD' },
  kapanis: { ad: 'Kapanış fişi', onEk: 'KF' },
};
export const muhFisNo = (tur: MuhFisTuru, yil: number, sira: number) => `${MUH_FIS_TURLERI[tur].onEk}-${yil}-${String(sira).padStart(5, '0')}`;

export type MuhKaynakTuru = 'fatura' | 'finans' | 'stok' | 'cari' | 'ik' | 'uretim';
export const MUH_KAYNAK_TURLERI: Record<MuhKaynakTuru, string> = {
  fatura: 'Fatura', finans: 'Finans evrakı', stok: 'Stok evrakı', cari: 'Cari hareket', ik: 'İK fişi', uretim: 'Üretim fişi',
};

export interface MuhHesap { kod: string; ad: string; bakiyeTuru: BakiyeTuru; aktif?: boolean; aciklama?: string | null }

// ------------------------------------------------------------------ Hesap kodu yardımcıları

/** "120.01.0001" → "120.01"; ana hesapta undefined. */
export function ustKod(kod: string): string | undefined {
  const i = kod.lastIndexOf('.');
  return i > 0 ? kod.slice(0, i) : undefined;
}
export const hesapSeviyesi = (kod: string) => kod.split('.').length;
/** Kodun tüm üst hesapları, en üstten başlayarak: "120.01.0001" → ["120", "120.01"]. */
export function ustKodlar(kod: string): string[] {
  const p = kod.split('.');
  return p.slice(0, -1).map((_, i) => p.slice(0, i + 1).join('.'));
}
/** Hesap kodu biçimi: 3 haneli ana hesap ve noktayla ayrılmış alt kırılımlar. */
export const HESAP_KODU_DESENI = /^[0-9]{3}(\.[0-9A-Za-z]{1,10}){0,5}$/;

/** Hesap kodlarını doğal sırayla karşılaştırır (her kırılım sayısal). */
export function hesapKoduKarsilastir(a: string, b: string): number {
  const x = a.split('.'), y = b.split('.');
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    const n = Number(x[i]), m = Number(y[i]);
    const f = Number.isFinite(n) && Number.isFinite(m) ? n - m || x[i].length - y[i].length : x[i].localeCompare(y[i]);
    if (f) return f;
  }
  return 0;
}

/** Hesap kodunun ana grubundan varsayılan bakiye türü (1-2 aktif borçlu, 3-5 pasif alacaklı, 6xx gelir alacaklı…). */
export function varsayilanBakiyeTuru(kod: string): BakiyeTuru {
  const ana = kod.slice(0, 3);
  // Düzenleyici (-) hesaplar
  if (['103', '119', '122', '124', '129', '137', '139', '158', '199', '222', '224', '229', '237', '239', '241', '243', '244', '246', '247',
    '249', '257', '268', '278', '298', '299'].includes(ana)) return 'alacakli';
  if (['302', '308', '322', '337', '371', '402', '408', '422', '437', '501', '503', '580', '591', '610', '611', '612'].includes(ana)) return 'borclu';
  const g = ana[0];
  if (g === '1' || g === '2' || g === '7') return 'borclu';
  if (g === '3' || g === '4' || g === '5') return 'alacakli';
  if (g === '6') return /^6(1[0-2]|[2356789])/.test(ana) ? 'borclu' : 'alacakli';
  return 'serbest';
}

export function bakiyeTuruOku(v: unknown): BakiyeTuru | undefined {
  const s = sadelestir(String(v ?? ''));
  if (!s) return undefined;
  if (['borclu', 'borc', 'b', 'debit'].includes(s)) return 'borclu';
  if (['alacakli', 'alacak', 'a', 'credit'].includes(s)) return 'alacakli';
  if (['serbest', 's', 'her ikisi'].includes(s)) return 'serbest';
  return undefined;
}

/** Bir ana hesabın altında açılacak bir sonraki alt hesap kodu (mevcut kırılım genişliğine uyar). */
export function sonrakiAltKod(ana: string, kodlar: Iterable<string>): string {
  const on = ana + '.';
  let genislik = 0, enBuyuk = 0;
  for (const k of kodlar) {
    if (!k.startsWith(on)) continue;
    const parca = k.slice(on.length);
    if (parca.includes('.') || !/^[0-9]+$/.test(parca)) continue;
    genislik = Math.max(genislik, parca.length);
    enBuyuk = Math.max(enBuyuk, Number(parca));
  }
  return `${on}${String(enBuyuk + 1).padStart(genislik || 3, '0')}`;
}

// ------------------------------------------------------------------ Bağlantılar

export type BaglantiTuru = 'stok' | 'cari' | 'finans';
export interface BaglantiRolu { ad: string; baslik: string; aciklama: string }
export const BAGLANTI_ROLLERI: Record<BaglantiTuru, BaglantiRolu[]> = {
  stok: [
    { ad: 'stok', baslik: 'Stok hesabı', aciklama: 'Alış faturası ve stok girişlerinde borç (ör. 153.01).' },
    { ad: 'satis', baslik: 'Satış hesabı', aciklama: 'Satış faturasında alacak (ör. 600.20). Boşsa KDV oranının satış hesabı kullanılır.' },
    { ad: 'satisIade', baslik: 'Satıştan iade hesabı', aciklama: 'Satış iade faturasında borç (ör. 610.01).' },
    { ad: 'fire', baslik: 'Fire / zayi hesabı', aciklama: 'Fire evraklarında borç (ör. 689.01).' },
  ],
  cari: [
    { ad: 'cari', baslik: 'Cari hesap', aciklama: 'Ana hesap seçilirse her cariye bunun altında kendi hesabı açılır (ör. 120.01 → 120.01.001).' },
  ],
  finans: [
    { ad: 'hesap', baslik: 'Kasa / banka hesabı', aciklama: 'Kasa, banka veya POS kartının muhasebe hesabı.' },
  ],
};

export interface MuhBaglanti { id: string; tur: BaglantiTuru; kod: string; ad: string; hesaplar: Record<string, string> }

export type KdvOrani = 0 | 1 | 10 | 20;
export const KDV_ORANLARI: KdvOrani[] = [0, 1, 10, 20];
export interface KdvBaglantisi { satis?: string; hesaplanan?: string; indirilecek?: string; satisIadeKdv?: string }

export interface MuhasebeAyari {
  /** Evrak kaydedilince muhasebe fişi kendiliğinden oluşsun. */
  otomatik: boolean;
  /** Cari kartında hesap yoksa ana hesabın altında cariye özel hesap açılsın. */
  cariHesapAc: boolean;
  hesaplar: Record<string, string>;
  kdv: Partial<Record<`${KdvOrani}`, KdvBaglantisi>>;
}

export interface AyarAlani { ad: string; baslik: string; grup: string; aciklama?: string; /** Boş bırakılabilir; boşsa yedek hesap kullanılır. */ istege?: boolean }
export const MUHASEBE_AYAR_ALANLARI: AyarAlani[] = [
  { ad: 'musteriAna', baslik: 'Müşteri ana hesabı', grup: 'Cari', aciklama: 'Müşteri kartında hesap yoksa bunun altında açılır.' },
  { ad: 'tedarikciAna', baslik: 'Tedarikçi ana hesabı', grup: 'Cari', aciklama: 'Tedarikçi kartında hesap yoksa bunun altında açılır.' },
  { ad: 'stok', baslik: 'Stok hesabı', grup: 'Stok' },
  { ad: 'satis', baslik: 'Satış hesabı', grup: 'Stok', aciklama: 'KDV oranına özel satış hesabı yoksa kullanılır.' },
  { ad: 'satisIade', baslik: 'Satıştan iade hesabı', grup: 'Stok' },
  { ad: 'yurtdisiSatis', baslik: 'Yurt dışı satışlar hesabı', grup: 'Stok', istege: true, aciklama: 'İhracat faturaları (ör. 601.01). Boşsa %0 KDV satış hesabı kullanılır.' },
  { ad: 'sorumluKdv', baslik: 'Sorumlu sıfatıyla ödenecek KDV', grup: 'Stok', istege: true, aciklama: 'Tevkifatlı alışta tevkif edilen KDV (ör. 360.02). Boşsa hesaplanan KDV hesabı kullanılır.' },
  { ad: 'fire', baslik: 'Fire / zayi hesabı', grup: 'Stok' },
  { ad: 'sayimFazlasi', baslik: 'Sayım fazlası hesabı', grup: 'Stok' },
  { ad: 'sayimEksigi', baslik: 'Sayım eksiği hesabı', grup: 'Stok' },
  { ad: 'stokGirisKarsi', baslik: 'Faturasız stok girişi karşı hesabı', grup: 'Stok' },
  { ad: 'stokCikisKarsi', baslik: 'Stok çıkışı (sarf) karşı hesabı', grup: 'Stok' },
  { ad: 'kasa', baslik: 'Kasa hesabı', grup: 'Finans', aciklama: 'Kasa kartında hesap yoksa kullanılır.' },
  { ad: 'banka', baslik: 'Banka hesabı', grup: 'Finans' },
  { ad: 'pos', baslik: 'POS / kredi kartı hesabı', grup: 'Finans' },
  { ad: 'alinanCek', baslik: 'Portföydeki çekler', grup: 'Finans' },
  { ad: 'verilenCek', baslik: 'Verilen çekler', grup: 'Finans' },
  { ad: 'acilisKarsi', baslik: 'Açılış ve düzeltme karşı hesabı', grup: 'Genel', aciklama: 'Açılış bakiyeleri ve cari düzeltmelerinin karşı hesabı.' },
  { ad: 'personelGider', baslik: 'Personel giderleri', grup: 'İnsan kaynakları', aciklama: 'Bordro tahakkukunda brüt ücret ve işveren payları (ör. 770.01).' },
  { ad: 'odenecekUcret', baslik: 'Ödenecek ücretler', grup: 'İnsan kaynakları', aciklama: 'Personele ödenecek net (ör. 335.01).' },
  { ad: 'ucretGv', baslik: 'Ödenecek gelir vergisi', grup: 'İnsan kaynakları', aciklama: 'Ücret gelir vergisi stopajı (ör. 360.01).' },
  { ad: 'ucretDv', baslik: 'Ödenecek damga vergisi', grup: 'İnsan kaynakları', aciklama: 'Ücret damga vergisi (ör. 360.03).' },
  { ad: 'odenecekSgk', baslik: 'Ödenecek SGK primleri', grup: 'İnsan kaynakları', aciklama: 'İşçi ve işveren SGK, işsizlik primleri (ör. 361.01).' },
  { ad: 'uretimMadde', baslik: 'Direkt ilk madde ve malzeme giderleri', grup: 'Üretim', aciklama: 'Üretimde tüketilen hammaddeler (ör. 710.01).' },
  { ad: 'uretimMaddeYansitma', baslik: 'Direkt ilk madde yansıtma', grup: 'Üretim', aciklama: 'Mamul stoğuna aktarılan malzeme maliyeti (ör. 711.01).' },
  { ad: 'uretimGiderYansitma', baslik: 'Genel üretim giderleri yansıtma', grup: 'Üretim', aciklama: 'Mamule yüklenen işletme ve ek giderler (ör. 731.01).' },
  { ad: 'personelKesinti', baslik: 'Personel kesintileri', grup: 'İnsan kaynakları', aciklama: 'Avans, icra, BES gibi ücretten yapılan kesintiler (ör. 336.01).' },
];

export const VARSAYILAN_MUHASEBE_AYARI: MuhasebeAyari = {
  otomatik: true,
  cariHesapAc: true,
  hesaplar: {
    musteriAna: '120.01', tedarikciAna: '320.01', stok: '153.01', satis: '600.20', satisIade: '610.01', fire: '689.01',
    sayimFazlasi: '397.01', sayimEksigi: '197.01', stokGirisKarsi: '397.01', stokCikisKarsi: '621.01',
    kasa: '100.01', banka: '102.01', pos: '108.01', alinanCek: '101.01', verilenCek: '103.01', acilisKarsi: '549.01', sorumluKdv: '360.02',
    personelGider: '770.01', odenecekUcret: '335.01', ucretGv: '360.01', ucretDv: '360.03', odenecekSgk: '361.01', personelKesinti: '336.01',
    uretimMadde: '710.01', uretimMaddeYansitma: '711.01', uretimGiderYansitma: '731.01',
  },
  kdv: {
    0: { satis: '600.00' },
    1: { satis: '600.01', hesaplanan: '391.01', indirilecek: '191.01', satisIadeKdv: '191.01' },
    10: { satis: '600.10', hesaplanan: '391.10', indirilecek: '191.10', satisIadeKdv: '191.10' },
    20: { satis: '600.20', hesaplanan: '391.20', indirilecek: '191.20', satisIadeKdv: '191.20' },
  },
};

/** Tekdüzen hesap planına uygun, işletmelerin çoğuna yetecek başlangıç planı. */
export const STANDART_HESAP_PLANI: [string, string][] = [
  ['100', 'KASA'], ['100.01', 'MERKEZ TL KASA'], ['100.02', 'ŞUBE KASASI'],
  ['101', 'ALINAN ÇEKLER'], ['101.01', 'PORTFÖYDEKİ ÇEKLER'], ['101.02', 'TAHSİLDEKİ ÇEKLER'],
  ['102', 'BANKALAR'], ['102.01', 'BANKA TL HESABI 1'], ['102.02', 'BANKA TL HESABI 2'],
  ['103', 'VERİLEN ÇEKLER VE ÖDEME EMİRLERİ (-)'], ['103.01', 'VERİLEN ÇEKLER'],
  ['108', 'DİĞER HAZIR DEĞERLER'], ['108.01', 'POS / KREDİ KARTI ALACAKLARI 1'], ['108.02', 'POS / KREDİ KARTI ALACAKLARI 2'],
  ['120', 'ALICILAR'], ['120.01', 'YURT İÇİ ALICILAR'], ['120.02', 'YURT DIŞI ALICILAR'],
  ['121', 'ALACAK SENETLERİ'], ['121.01', 'PORTFÖYDEKİ SENETLER'],
  ['126', 'VERİLEN DEPOZİTO VE TEMİNATLAR'], ['126.01', 'VERİLEN DEPOZİTOLAR'],
  ['136', 'DİĞER ÇEŞİTLİ ALACAKLAR'], ['136.01', 'DİĞER ALACAKLAR'],
  ['150', 'İLK MADDE VE MALZEME'], ['150.01', 'HAMMADDE STOKLARI'], ['150.02', 'AMBALAJ MALZEMESİ'],
  ['152', 'MAMULLER'], ['152.01', 'MAMUL STOKLARI'],
  ['153', 'TİCARİ MALLAR'], ['153.01', 'TİCARİ MALLAR'],
  ['157', 'DİĞER STOKLAR'], ['157.01', 'DİĞER STOKLAR'],
  ['159', 'VERİLEN SİPARİŞ AVANSLARI'], ['159.01', 'VERİLEN AVANSLAR'],
  ['180', 'GELECEK AYLARA AİT GİDERLER'], ['180.01', 'PEŞİN ÖDENEN GİDERLER'],
  ['190', 'DEVREDEN KDV'], ['190.01', 'DEVREDEN KDV'],
  ['191', 'İNDİRİLECEK KDV'], ['191.01', '%1 İNDİRİLECEK KDV'], ['191.10', '%10 İNDİRİLECEK KDV'], ['191.20', '%20 İNDİRİLECEK KDV'],
  ['193', 'PEŞİN ÖDENEN VERGİLER VE FONLAR'], ['193.01', 'PEŞİN ÖDENEN VERGİLER'],
  ['195', 'İŞ AVANSLARI'], ['195.01', 'İŞ AVANSLARI'],
  ['196', 'PERSONEL AVANSLARI'], ['196.01', 'PERSONEL AVANSLARI'],
  ['197', 'SAYIM VE TESELLÜM NOKSANLARI'], ['197.01', 'SAYIM NOKSANLARI'],
  ['253', 'TESİS, MAKİNE VE CİHAZLAR'], ['253.01', 'MUTFAK EKİPMANLARI'],
  ['254', 'TAŞITLAR'], ['254.01', 'TAŞITLAR'],
  ['255', 'DEMİRBAŞLAR'], ['255.01', 'DEMİRBAŞLAR'],
  ['257', 'BİRİKMİŞ AMORTİSMANLAR (-)'], ['257.01', 'BİRİKMİŞ AMORTİSMANLAR'],
  ['300', 'BANKA KREDİLERİ'], ['300.01', 'BANKA KREDİLERİ'],
  ['320', 'SATICILAR'], ['320.01', 'YURT İÇİ SATICILAR'], ['320.02', 'YURT DIŞI SATICILAR'],
  ['321', 'BORÇ SENETLERİ'], ['321.01', 'BORÇ SENETLERİ'],
  ['331', 'ORTAKLARA BORÇLAR'], ['331.01', 'ORTAKLARA BORÇLAR'],
  ['335', 'PERSONELE BORÇLAR'], ['335.01', 'ÖDENECEK ÜCRETLER'],
  ['336', 'DİĞER ÇEŞİTLİ BORÇLAR'], ['336.01', 'DİĞER BORÇLAR'],
  ['340', 'ALINAN SİPARİŞ AVANSLARI'], ['340.01', 'ALINAN AVANSLAR'],
  ['360', 'ÖDENECEK VERGİ VE FONLAR'], ['360.01', 'ÖDENECEK GELİR VERGİSİ STOPAJI'], ['360.02', 'ÖDENECEK KDV'], ['360.03', 'ÖDENECEK DAMGA VERGİSİ'],
  ['361', 'ÖDENECEK SOSYAL GÜVENLİK KESİNTİLERİ'], ['361.01', 'ÖDENECEK SGK PRİMLERİ'],
  ['391', 'HESAPLANAN KDV'], ['391.01', '%1 HESAPLANAN KDV'], ['391.10', '%10 HESAPLANAN KDV'], ['391.20', '%20 HESAPLANAN KDV'],
  ['397', 'SAYIM VE TESELLÜM FAZLALARI'], ['397.01', 'SAYIM FAZLALARI'],
  ['500', 'SERMAYE'], ['500.01', 'ÖDENMİŞ SERMAYE'],
  ['549', 'ÖZEL FONLAR'], ['549.01', 'AÇILIŞ KARŞILIK HESABI'],
  ['570', 'GEÇMİŞ YILLAR KÂRLARI'], ['570.01', 'GEÇMİŞ YILLAR KÂRLARI'],
  ['580', 'GEÇMİŞ YILLAR ZARARLARI (-)'], ['580.01', 'GEÇMİŞ YILLAR ZARARLARI'],
  ['590', 'DÖNEM NET KÂRI'], ['590.01', 'DÖNEM NET KÂRI'],
  ['600', 'YURT İÇİ SATIŞLAR'], ['600.00', 'KDV\'SİZ SATIŞLAR'], ['600.01', '%1 KDV\'Lİ SATIŞLAR'], ['600.10', '%10 KDV\'Lİ SATIŞLAR'], ['600.20', '%20 KDV\'Lİ SATIŞLAR'],
  ['602', 'DİĞER GELİRLER'], ['602.01', 'DİĞER GELİRLER'],
  ['610', 'SATIŞTAN İADELER (-)'], ['610.01', 'SATIŞTAN İADELER'],
  ['611', 'SATIŞ İSKONTOLARI (-)'], ['611.01', 'SATIŞ İSKONTOLARI'],
  ['620', 'SATILAN MAMULLER MALİYETİ (-)'], ['620.01', 'SATILAN MAMULLER MALİYETİ'],
  ['621', 'SATILAN TİCARİ MALLAR MALİYETİ (-)'], ['621.01', 'SATILAN TİCARİ MALLAR MALİYETİ'],
  ['642', 'FAİZ GELİRLERİ'], ['642.01', 'FAİZ GELİRLERİ'],
  ['649', 'DİĞER OLAĞAN GELİR VE KÂRLAR'], ['649.01', 'DİĞER OLAĞAN GELİRLER'],
  ['653', 'KOMİSYON GİDERLERİ (-)'], ['653.01', 'POS KOMİSYONLARI'],
  ['659', 'DİĞER OLAĞAN GİDER VE ZARARLAR (-)'], ['659.01', 'DİĞER OLAĞAN GİDERLER'],
  ['689', 'DİĞER OLAĞANDIŞI GİDER VE ZARARLAR (-)'], ['689.01', 'FİRE VE ZAYİATLAR'],
  ['710', 'DİREKT İLK MADDE VE MALZEME GİDERLERİ'], ['710.01', 'DİREKT İLK MADDE VE MALZEME GİDERLERİ'],
  ['711', 'DİREKT İLK MADDE VE MALZEME YANSITMA HESABI'], ['711.01', 'DİREKT İLK MADDE VE MALZEME YANSITMA'],
  ['730', 'GENEL ÜRETİM GİDERLERİ'], ['730.01', 'GENEL ÜRETİM GİDERLERİ'],
  ['731', 'GENEL ÜRETİM GİDERLERİ YANSITMA HESABI'], ['731.01', 'GENEL ÜRETİM GİDERLERİ YANSITMA'],
  ['760', 'PAZARLAMA SATIŞ VE DAĞITIM GİDERLERİ'], ['760.01', 'PAZARLAMA GİDERLERİ'],
  ['770', 'GENEL YÖNETİM GİDERLERİ'], ['770.01', 'PERSONEL GİDERLERİ'], ['770.02', 'KİRA GİDERLERİ'], ['770.03', 'ELEKTRİK, SU, DOĞALGAZ'], ['770.04', 'DİĞER GENEL YÖNETİM GİDERLERİ'],
  ['780', 'FİNANSMAN GİDERLERİ'], ['780.01', 'BANKA FAİZ VE MASRAFLARI'],
];
export const standartHesapPlani = (): MuhHesap[] =>
  STANDART_HESAP_PLANI.map(([kod, ad]) => ({ kod, ad, bakiyeTuru: varsayilanBakiyeTuru(kod), aktif: true }));

// ------------------------------------------------------------------ Hesap planı aktarımı

export interface HesapSatiri { kod: string; ad: string; bakiyeTuru: BakiyeTuru; aktif: boolean; aciklama?: string }

export function hesapSatiriDogrula(h: Record<string, unknown>): { veri: HesapSatiri; hatalar: [] } | { veri?: undefined; hatalar: string[] } {
  const yazi = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
  const hatalar: string[] = [];
  const kod = yazi(h.kod), ad = yazi(h.ad).replace(/\s+/g, ' ');
  if (!kod) hatalar.push('Hesap kodu boş');
  else if (!HESAP_KODU_DESENI.test(kod)) hatalar.push(`Hesap kodu geçersiz: "${kod}" (ör. 120.01.001)`);
  if (ad.length < 2) hatalar.push('Hesap adı boş veya çok kısa');
  const btHam = yazi(h.bakiyeTuru);
  const bt = btHam ? bakiyeTuruOku(btHam) : (kod ? varsayilanBakiyeTuru(kod) : 'serbest');
  if (!bt) hatalar.push(`Bakiye türü anlaşılamadı: "${btHam}" (Borçlu, Alacaklı veya Serbest)`);
  const aktifHam = sadelestir(yazi(h.aktif));
  const aktif = !['hayir', 'pasif', 'h', '0', 'false', 'secili degil', 'iptal'].includes(aktifHam);
  if (hatalar.length) return { hatalar };
  return { hatalar: [], veri: { kod, ad: ad.slice(0, 200), bakiyeTuru: bt!, aktif, aciklama: yazi(h.aciklama) || undefined } };
}

/** Aktarılan planda üst hesabı olmayan kodları bulur (ör. 120.01.001 var ama 120.01 yok). */
export function eksikUstHesaplar(kodlar: Set<string>): string[] {
  const eksik = new Set<string>();
  for (const k of kodlar) for (const u of ustKodlar(k)) if (!kodlar.has(u)) eksik.add(u);
  return [...eksik].sort(hesapKoduKarsilastir);
}

// ------------------------------------------------------------------ Hesap çözücü

export interface CariMuh { id: string; kod: string; unvan: string; tur: 'musteri' | 'tedarikci' | 'her_ikisi'; muhasebeKodu?: string | null; baglantiId?: string | null }
export interface UrunMuh { id: string; kod: string; ad: string; muhasebeKodu?: string | null; baglantiId?: string | null }
export interface FinansHesapMuh { id: string; tur: 'kasa' | 'banka' | 'pos'; ad: string; muhasebeKodu?: string | null }

export interface FisSatiri { hesapKodu: string; aciklama?: string; borc: number; alacak: number }
export interface YeniHesap { kod: string; ad: string; bakiyeTuru: BakiyeTuru; cariId: string }
export interface FisTaslagi {
  tur: MuhFisTuru;
  tarih: string;
  aciklama: string;
  satirlar: FisSatiri[];
  /** Muhasebeleştirme sırasında cariye özel açılacak hesaplar. */
  yeniHesaplar: YeniHesap[];
  hatalar: string[];
  /** Tutarı olmayan ya da hesaba etkisi olmayan evrak (ör. depolar arası transfer). */
  gerekmez?: boolean;
}

const yuvarla = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export class HesapCozucu {
  private readonly altVar = new Set<string>();
  private readonly yeniler = new Map<string, YeniHesap>();
  readonly hatalar: string[] = [];

  constructor(
    private readonly hesaplar: Map<string, MuhHesap>,
    private readonly ayar: MuhasebeAyari,
    private readonly baglantilar: Map<string, MuhBaglanti>,
  ) {
    for (const k of hesaplar.keys()) { const u = ustKod(k); if (u) this.altVar.add(u); }
  }

  get yeniHesaplar() { return [...this.yeniler.values()]; }

  private hata(m: string) { if (!this.hatalar.includes(m)) this.hatalar.push(m); }

  /** Kod hareket görebilir mi? Değilse hata yazar ve undefined döner. */
  muavin(kod: string | null | undefined, ne: string): string | undefined {
    if (!kod) { this.hata(`${ne} için muhasebe hesabı tanımlı değil.`); return undefined; }
    if (this.yeniler.has(kod)) return kod;
    const h = this.hesaplar.get(kod);
    if (!h) { this.hata(`${ne}: ${kod} hesap planında yok.`); return undefined; }
    if (h.aktif === false) { this.hata(`${ne}: ${kod} ${h.ad} pasif.`); return undefined; }
    if (this.altVar.has(kod)) { this.hata(`${ne}: ${kod} ${h.ad} ana hesap; alt hesap seçin.`); return undefined; }
    return kod;
  }

  genel(ad: string, ne: string) { return this.muavin(this.ayar.hesaplar[ad], ne); }

  cari(c: CariMuh): string | undefined {
    const ne = `${c.kod} ${c.unvan}`;
    if (c.muhasebeKodu) return this.muavin(c.muhasebeKodu, ne);
    const bag = c.baglantiId ? this.baglantilar.get(c.baglantiId)?.hesaplar.cari : undefined;
    const ana = bag ?? this.ayar.hesaplar[c.tur === 'tedarikci' ? 'tedarikciAna' : 'musteriAna'];
    if (!ana) { this.hata(`${ne}: cari hesabı ve ana hesap tanımlı değil.`); return undefined; }
    const h = this.hesaplar.get(ana);
    if (h && !this.altVar.has(ana)) {
      // Bağlantı doğrudan muavin hesabı gösteriyor: tüm cariler aynı hesaba işlenir.
      if (bag) return this.muavin(ana, ne);
    }
    if (!h) { this.hata(`${ne}: ana hesap ${ana} hesap planında yok.`); return undefined; }
    const onceki = [...this.yeniler.values()].find((y) => y.cariId === c.id);
    if (onceki) return onceki.kod;
    if (!this.ayar.cariHesapAc) { this.hata(`${ne}: cari kartında muhasebe hesabı seçilmeli.`); return undefined; }
    const kod = sonrakiAltKod(ana, [...this.hesaplar.keys(), ...this.yeniler.keys()]);
    this.yeniler.set(kod, { kod, ad: c.unvan.toLocaleUpperCase('tr').slice(0, 200), bakiyeTuru: h.bakiyeTuru, cariId: c.id });
    return kod;
  }

  private bag(u: UrunMuh, rol: string) { return u.baglantiId ? this.baglantilar.get(u.baglantiId)?.hesaplar[rol] : undefined; }

  stok(u: UrunMuh) { return this.muavin(u.muhasebeKodu || this.bag(u, 'stok') || this.ayar.hesaplar.stok, `${u.kod} ${u.ad} stok hesabı`); }
  satis(u: UrunMuh, kdv: number) {
    return this.muavin(this.bag(u, 'satis') || this.ayar.kdv[`${kdv as KdvOrani}`]?.satis || this.ayar.hesaplar.satis, `${u.kod} ${u.ad} satış hesabı`);
  }
  yurtdisiSatis(u: UrunMuh) {
    return this.ayar.hesaplar.yurtdisiSatis ? this.genel('yurtdisiSatis', 'Yurt dışı satışlar hesabı') : this.satis(u, 0);
  }
  satisIade(u: UrunMuh) { return this.muavin(this.bag(u, 'satisIade') || this.ayar.hesaplar.satisIade, `${u.kod} ${u.ad} satış iade hesabı`); }
  sorumluKdv(oran: number) {
    return this.ayar.hesaplar.sorumluKdv ? this.genel('sorumluKdv', 'Sorumlu sıfatıyla ödenecek KDV hesabı') : this.kdv(oran, 'hesaplanan');
  }
  fire(u: UrunMuh) { return this.muavin(this.bag(u, 'fire') || this.ayar.hesaplar.fire, `${u.kod} ${u.ad} fire hesabı`); }
  kdv(oran: number, tur: keyof KdvBaglantisi) {
    const k = this.ayar.kdv[`${oran as KdvOrani}`];
    const kod = k?.[tur] || (tur === 'satisIadeKdv' ? k?.indirilecek : undefined);
    const ad = { hesaplanan: 'hesaplanan KDV', indirilecek: 'indirilecek KDV', satisIadeKdv: 'satış iade KDV', satis: 'satış' }[tur];
    return this.muavin(kod, `%${oran} ${ad}`);
  }
  finans(f: FinansHesapMuh) { return this.muavin(f.muhasebeKodu || this.ayar.hesaplar[f.tur], `${f.ad} (${f.tur})`); }
}

/** Satırları aynı hesap/yön/açıklamada birleştirir, sıfırları atar, borç önce gelecek şekilde sıralar. */
export function satirlariBirlestir(satirlar: FisSatiri[]): FisSatiri[] {
  const m = new Map<string, FisSatiri>();
  for (const s of satirlar) {
    if (!s.hesapKodu) continue;
    const yon = s.borc > 0 ? 'B' : 'A';
    const k = `${yon}|${s.hesapKodu}|${s.aciklama ?? ''}`;
    const v = m.get(k);
    if (v) { v.borc = yuvarla(v.borc + s.borc); v.alacak = yuvarla(v.alacak + s.alacak); } else m.set(k, { ...s, borc: yuvarla(s.borc), alacak: yuvarla(s.alacak) });
  }
  return [...m.values()].filter((s) => s.borc > 0 || s.alacak > 0)
    .sort((a, b) => (b.borc > 0 ? 1 : 0) - (a.borc > 0 ? 1 : 0));
}

/** Fişin denk olup olmadığını ve satırların geçerliliğini denetler. */
export function fisHatasi(satirlar: FisSatiri[]): string | undefined {
  if (satirlar.length < 2) return 'Fişte en az iki satır olmalı.';
  for (const s of satirlar) {
    if (!s.hesapKodu) return 'Her satırda hesap seçilmeli.';
    if (s.borc < 0 || s.alacak < 0) return 'Tutarlar eksi olamaz.';
    if ((s.borc > 0) === (s.alacak > 0)) return `${s.hesapKodu}: borç veya alacaktan yalnızca biri girilmeli.`;
  }
  const b = yuvarla(satirlar.reduce((t, s) => t + s.borc, 0)), a = yuvarla(satirlar.reduce((t, s) => t + s.alacak, 0));
  if (Math.abs(b - a) > 0.004) return `Fiş denk değil: borç ${tutarYaz(b)}, alacak ${tutarYaz(a)}.`;
  return undefined;
}

function taslak(c: HesapCozucu, tur: MuhFisTuru, tarih: string, aciklama: string, satirlar: FisSatiri[]): FisTaslagi {
  const birlesik = satirlariBirlestir(satirlar.filter((s) => s.hesapKodu));
  const hatalar = [...c.hatalar];
  if (!hatalar.length) { const h = fisHatasi(birlesik); if (h) hatalar.push(h); }
  return { tur, tarih, aciklama, satirlar: hatalar.length ? [] : birlesik, yeniHesaplar: hatalar.length ? [] : c.yeniHesaplar, hatalar };
}

// ------------------------------------------------------------------ Evrak → fiş

export interface FaturaMuh {
  yon: 'satis' | 'alis'; tip: 'SATIS' | 'IADE'; no: string; tarih: string; cari: CariMuh; durum?: string;
  /** Satış fatura türü (toptan, ihracat, alis_fiyat_farki, tevkifatli, iade…). */
  evrakTuru?: string | null;
  /** Tevkifatlı satışta KDV'nin alıcıca ödenen oranı (0,5 = 5/10). */
  tevkifatOrani?: number | null;
  satirlar: { urun: UrunMuh; tutar: number; kdvOrani: number }[];
}

/** Satış: 120 B / 600 A / 391 A. Alış: 153 B / 191 B / 320 A. İadeler tersine (satış iadesi 610 ve 191 ile). */
export function faturaFisi(f: FaturaMuh, c: HesapCozucu): FisTaslagi {
  const s: FisSatiri[] = [];
  const cariKod = c.cari(f.cari) ?? '';
  const aciklama = `${f.no} ${f.cari.unvan}`;
  let toplam = 0;
  for (const x of f.satirlar) {
    const tamKdv = yuvarla(x.tutar * x.kdvOrani / 100);
    // Tevkifatta KDV'nin tevkif edilen kısmı alıcı tarafından beyan edilir; satıcı yalnızca kalanı hesaplar.
    const kdv = f.tevkifatOrani ? yuvarla(tamKdv - yuvarla(tamKdv * f.tevkifatOrani)) : tamKdv;
    toplam += x.tutar + kdv;
    const B = (kod: string | undefined, t: number) => s.push({ hesapKodu: kod ?? '', aciklama, borc: t, alacak: 0 });
    const A = (kod: string | undefined, t: number) => s.push({ hesapKodu: kod ?? '', aciklama, borc: 0, alacak: t });
    if (f.yon === 'satis' && f.tip === 'SATIS') {
      // Satınalma fiyat farkı tedarikçiye kesilir: stok maliyetini düşürür. İhracat yurt dışı satışlara gider.
      const gelir = f.evrakTuru === 'alis_fiyat_farki' ? c.stok(x.urun) : f.evrakTuru === 'ihracat' ? c.yurtdisiSatis(x.urun) : c.satis(x.urun, x.kdvOrani);
      A(gelir, x.tutar); if (kdv) A(c.kdv(x.kdvOrani, 'hesaplanan'), kdv);
    }
    if (f.yon === 'satis' && f.tip === 'IADE') { B(c.satisIade(x.urun), x.tutar); if (kdv) B(c.kdv(x.kdvOrani, 'satisIadeKdv'), kdv); }
    if (f.yon === 'alis' && f.tip === 'SATIS') {
      // Müşteriden gelen fiyat farkı faturası satış hasılatını düşürür; diğer alışlar stok (hizmette kartın gider) hesabına.
      B(f.evrakTuru === 'alinan_satis_fiyat_farki' ? c.satisIade(x.urun) : c.stok(x.urun), x.tutar);
      // Tevkifatlı alışta KDV'nin tamamı indirilir, tevkif edilen kısım sorumlu sıfatıyla ödenecek KDV'ye alacak yazılır.
      if (tamKdv) B(c.kdv(x.kdvOrani, 'indirilecek'), tamKdv);
      if (tamKdv !== kdv) A(c.sorumluKdv(x.kdvOrani), yuvarla(tamKdv - kdv));
    }
    if (f.yon === 'alis' && f.tip === 'IADE') { A(c.stok(x.urun), x.tutar); if (kdv) A(c.kdv(x.kdvOrani, 'hesaplanan'), kdv); }
  }
  toplam = yuvarla(toplam);
  const cariBorclu = (f.yon === 'satis') === (f.tip === 'SATIS');
  s.push({ hesapKodu: cariKod, aciklama, borc: cariBorclu ? toplam : 0, alacak: cariBorclu ? 0 : toplam });
  const ad = `${f.yon === 'satis' ? 'Satış' : 'Alış'}${f.tip === 'IADE' ? ' iade' : ''} faturası ${f.no}`;
  return taslak(c, 'mahsup', f.tarih, ad, s);
}

export interface FinansEvrakMuh {
  tur: string; no: string; tarih: string; aciklama?: string | null;
  satirlar: { borc: number; alacak: number; aciklama?: string | null; hesap?: FinansHesapMuh | null; cari?: CariMuh | null; cek?: { yon: 'alinan' | 'verilen'; no: string } | null }[];
}

/** Finans evrakının çift taraflı satırları doğrudan muhasebe satırına dönüşür. */
export function finansFisi(e: FinansEvrakMuh, c: HesapCozucu, evrakAdi: string): FisTaslagi {
  const s = e.satirlar.map((x) => {
    const kod = x.hesap ? c.finans(x.hesap)
      : x.cari ? c.cari(x.cari)
      : x.cek ? c.genel(x.cek.yon === 'alinan' ? 'alinanCek' : 'verilenCek', `${x.cek.no} nolu çek`)
      : undefined;
    return { hesapKodu: kod ?? '', aciklama: x.aciklama || e.aciklama || `${e.no} ${evrakAdi}`, borc: x.borc, alacak: x.alacak };
  });
  const tur: MuhFisTuru = e.tur === 'kasa_tahsilat' ? 'tahsil' : e.tur === 'kasa_odeme' ? 'tediye' : 'mahsup';
  return taslak(c, tur, e.tarih, `${evrakAdi} ${e.no}`, s);
}

export interface StokEvrakMuh {
  tur: 'acilis' | 'giris' | 'cikis' | 'fire' | 'sayim' | 'transfer'; no: string; tarih: string;
  satirlar: { urun: UrunMuh; yon: 1 | -1; miktar: number; birimMaliyet?: number | null }[];
}

/** Stok evrakları maliyet tutarıyla işlenir; transfer ve maliyetsiz satırlar muhasebeye etki etmez. */
export function stokFisi(e: StokEvrakMuh, c: HesapCozucu): FisTaslagi {
  const ad = { acilis: 'Açılış', giris: 'Giriş', cikis: 'Çıkış', fire: 'Fire', sayim: 'Sayım', transfer: 'Transfer' }[e.tur];
  const bos: FisTaslagi = { tur: 'mahsup', tarih: e.tarih, aciklama: `${ad} evrakı ${e.no}`, satirlar: [], yeniHesaplar: [], hatalar: [], gerekmez: true };
  if (e.tur === 'transfer') return bos;
  const s: FisSatiri[] = [];
  const aciklama = `${e.no} ${ad.toLocaleLowerCase('tr')} evrakı`;
  for (const x of e.satirlar) {
    const t = yuvarla(x.miktar * (x.birimMaliyet ?? 0));
    if (!t) continue;
    const stok = c.stok(x.urun) ?? '';
    let karsi: string | undefined;
    if (e.tur === 'acilis') karsi = c.genel('acilisKarsi', 'Açılış karşı hesabı');
    else if (e.tur === 'giris') karsi = c.genel('stokGirisKarsi', 'Stok girişi karşı hesabı');
    else if (e.tur === 'cikis') karsi = c.genel('stokCikisKarsi', 'Stok çıkışı karşı hesabı');
    else if (e.tur === 'fire') karsi = c.fire(x.urun);
    else karsi = x.yon > 0 ? c.genel('sayimFazlasi', 'Sayım fazlası hesabı') : c.genel('sayimEksigi', 'Sayım eksiği hesabı');
    const giris = x.yon > 0;
    s.push({ hesapKodu: giris ? stok : karsi ?? '', aciklama, borc: t, alacak: 0 });
    s.push({ hesapKodu: giris ? karsi ?? '' : stok, aciklama, borc: 0, alacak: t });
  }
  if (!s.length && !c.hatalar.length) return bos;
  return taslak(c, e.tur === 'acilis' ? 'acilis' : 'mahsup', e.tarih, bos.aciklama, s);
}

export interface UretimFisMuh {
  no: string; tarih: string;
  mamul: { urun: UrunMuh; miktar: number };
  tuketim: { urun: UrunMuh; miktar: number; birimMaliyet: number }[];
  /** Mamule yüklenen işletme ve ek giderler. */
  gider: number;
}

/**
 * Üretim fişi (7/A): tüketilen malzemeler 710'a (stoktan çıkış), mamul maliyetiyle stoğa girer;
 * karşılığı 711 (malzeme) ve 731 (genel üretim gideri) yansıtma hesaplarıdır.
 */
export function uretimFisi(e: UretimFisMuh, c: HesapCozucu): FisTaslagi {
  const aciklama = `Üretim fişi ${e.no}`;
  const bos: FisTaslagi = { tur: 'mahsup', tarih: e.tarih, aciklama, satirlar: [], yeniHesaplar: [], hatalar: [], gerekmez: true };
  const s: FisSatiri[] = [];
  let malzeme = 0;
  for (const x of e.tuketim) {
    const t = yuvarla(x.miktar * x.birimMaliyet);
    if (!t) continue;
    malzeme = yuvarla(malzeme + t);
    const metin = `${e.no} ${x.urun.kod} üretime çıkış`;
    s.push({ hesapKodu: c.genel('uretimMadde', 'Direkt ilk madde ve malzeme gideri hesabı') ?? '', aciklama: metin, borc: t, alacak: 0 });
    s.push({ hesapKodu: c.stok(x.urun) ?? '', aciklama: metin, borc: 0, alacak: t });
  }
  const gider = yuvarla(e.gider);
  const toplam = yuvarla(malzeme + gider);
  if (!toplam) return bos;
  const metin = `${e.no} ${e.mamul.urun.kod} üretim girişi`;
  s.push({ hesapKodu: c.stok(e.mamul.urun) ?? '', aciklama: metin, borc: toplam, alacak: 0 });
  if (malzeme) s.push({ hesapKodu: c.genel('uretimMaddeYansitma', 'Direkt ilk madde yansıtma hesabı') ?? '', aciklama: metin, borc: 0, alacak: malzeme });
  if (gider) s.push({ hesapKodu: c.genel('uretimGiderYansitma', 'Genel üretim giderleri yansıtma hesabı') ?? '', aciklama: metin, borc: 0, alacak: gider });
  return taslak(c, 'mahsup', e.tarih, aciklama, s);
}

export interface CariHareketMuh {
  belgeTuru: string; belgeNo?: string | null; tarih: string; aciklama?: string | null; borc: number; alacak: number; cari: CariMuh;
}

/** Fatura ve finans evrakına bağlı olmayan cari hareketler (açılış, düzeltme, eski tahsilat/ödeme kayıtları). */
export function cariHareketFisi(h: CariHareketMuh, c: HesapCozucu): FisTaslagi {
  const cariKod = c.cari(h.cari) ?? '';
  const karsi = h.belgeTuru === 'tahsilat' || h.belgeTuru === 'odeme' ? c.genel('kasa', 'Kasa hesabı') : c.genel('acilisKarsi', 'Açılış ve düzeltme karşı hesabı');
  const aciklama = h.aciklama || `${h.cari.unvan} ${h.belgeTuru}`;
  const t = yuvarla(h.borc || h.alacak);
  const cariBorc = h.borc > 0;
  const s: FisSatiri[] = [
    { hesapKodu: cariKod, aciklama, borc: cariBorc ? t : 0, alacak: cariBorc ? 0 : t },
    { hesapKodu: karsi ?? '', aciklama, borc: cariBorc ? 0 : t, alacak: cariBorc ? t : 0 },
  ];
  const tur: MuhFisTuru = h.belgeTuru === 'acilis' ? 'acilis' : h.belgeTuru === 'tahsilat' ? 'tahsil' : h.belgeTuru === 'odeme' ? 'tediye' : 'mahsup';
  const ad = { acilis: 'Açılış', tahsilat: 'Tahsilat', odeme: 'Ödeme', iade: 'İade', duzeltme: 'Düzeltme' }[h.belgeTuru] ?? h.belgeTuru;
  return taslak(c, tur, h.tarih, `Cari ${ad.toLocaleLowerCase('tr')} ${h.belgeNo ?? ''}`.trim(), s);
}

// ------------------------------------------------------------------ Mizan

export interface MizanSatiri { kod: string; ad: string; seviye: number; borc: number; alacak: number; borcBakiye: number; alacakBakiye: number }

/**
 * Muavin hesap toplamlarından mizan: her üst hesap kendi altındakilerin toplamıdır.
 * seviye: 1 yalnızca ana hesaplar, 2 bir alt kırılım… 0 tümü.
 */
export function mizanHesapla(hesaplar: MuhHesap[], toplamlar: Map<string, { borc: number; alacak: number }>, seviye = 0, hareketsizler = false): MizanSatiri[] {
  const t = new Map<string, { borc: number; alacak: number }>();
  for (const [kod, v] of toplamlar) {
    for (const k of [...ustKodlar(kod), kod]) {
      const x = t.get(k) ?? { borc: 0, alacak: 0 };
      x.borc += v.borc; x.alacak += v.alacak; t.set(k, x);
    }
  }
  const adlar = new Map(hesaplar.map((h) => [h.kod, h.ad]));
  const kodlar = new Set<string>([...(hareketsizler ? hesaplar.map((h) => h.kod) : []), ...t.keys()]);
  return [...kodlar].filter((k) => !seviye || hesapSeviyesi(k) <= seviye).sort(hesapKoduKarsilastir).map((kod) => {
    const v = t.get(kod) ?? { borc: 0, alacak: 0 };
    const borc = yuvarla(v.borc), alacak = yuvarla(v.alacak), fark = yuvarla(borc - alacak);
    return { kod, ad: adlar.get(kod) ?? '', seviye: hesapSeviyesi(kod), borc, alacak, borcBakiye: fark > 0 ? fark : 0, alacakBakiye: fark < 0 ? -fark : 0 };
  });
}
