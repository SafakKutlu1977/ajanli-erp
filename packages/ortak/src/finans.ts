/**
 * Finans modülü: kasa, banka ve POS hesapları, çek/senet portföyü ve finans evrakları.
 *
 * Her finans evrakı çift taraflı satırlardan oluşur (toplam borç = toplam alacak).
 * Satır bir finans hesabına (kasa/banka/POS), bir cariye ya da bir çek/senede bağlanır.
 * Hesap satırında borç hesaba giriş, alacak hesaptan çıkıştır; cari satırı cari
 * hesaba aynen yazılır. Kurallar sunucuda ve önizlemede aynı fonksiyonla denetlenir.
 */

export type FinansHesapTuru = 'kasa' | 'banka' | 'pos';
export const FINANS_HESAP_TURLERI: Record<FinansHesapTuru, string> = { kasa: 'Kasa', banka: 'Banka', pos: 'POS' };
export const finansHesapTuruMu = (x: string): x is FinansHesapTuru => x in FINANS_HESAP_TURLERI;

export type CariSinifi = 'normal' | 'perakende' | 'aday';
export const CARI_SINIFLARI: Record<CariSinifi, string> = { normal: 'Cari hesap', perakende: 'Perakende cari', aday: 'Cari adayı' };

export type FinansEvrakTuru =
  | 'kasa_tahsilat' | 'kasa_odeme' | 'banka_gelen' | 'banka_giden' | 'pos_tahsilat' | 'virman'
  | 'cek_giris' | 'cek_cikis' | 'cek_tahsil' | 'cek_odeme' | 'mahsup';

/** Evrak listelerindeki gruplar (Desen: Kasa / Banka / Cari / Çek-senet bordro / Toplu fiş). */
export type FinansEvrakGrubu = 'kasa' | 'banka' | 'bordro' | 'mahsup';

export const FINANS_EVRAK_TURLERI: Record<FinansEvrakTuru, { ad: string; kisa: string; onEk: string; grup: FinansEvrakGrubu }> = {
  kasa_tahsilat: { ad: 'Kasa tahsilat makbuzu', kisa: 'Kasa tahsilat', onEk: 'KT', grup: 'kasa' },
  kasa_odeme: { ad: 'Kasa tediye makbuzu', kisa: 'Kasa ödeme', onEk: 'KO', grup: 'kasa' },
  banka_gelen: { ad: 'Gelen havale / EFT', kisa: 'Gelen havale', onEk: 'BG', grup: 'banka' },
  banka_giden: { ad: 'Gönderilen havale / EFT', kisa: 'Giden havale', onEk: 'BC', grup: 'banka' },
  pos_tahsilat: { ad: 'Kredi kartı (POS) tahsilatı', kisa: 'POS tahsilat', onEk: 'PT', grup: 'banka' },
  virman: { ad: 'Hesaplar arası virman', kisa: 'Virman', onEk: 'VR', grup: 'banka' },
  cek_giris: { ad: 'Çek/senet giriş bordrosu', kisa: 'Çek giriş', onEk: 'CG', grup: 'bordro' },
  cek_cikis: { ad: 'Çek/senet çıkış bordrosu', kisa: 'Çek çıkış', onEk: 'CC', grup: 'bordro' },
  cek_tahsil: { ad: 'Çek/senet tahsil bordrosu', kisa: 'Çek tahsil', onEk: 'CT', grup: 'bordro' },
  cek_odeme: { ad: 'Borç çeki/senedi ödeme bordrosu', kisa: 'Çek ödeme', onEk: 'CO', grup: 'bordro' },
  mahsup: { ad: 'Toplu fiş (mahsup)', kisa: 'Toplu fiş', onEk: 'MF', grup: 'mahsup' },
};
export const finansEvrakTuruMu = (x: string): x is FinansEvrakTuru => x in FINANS_EVRAK_TURLERI;

export type CekTuru = 'cek' | 'senet';
export type CekYonu = 'alinan' | 'verilen';
/** portfoy: alınan çek elimizde / verilen çek henüz ödenmedi. */
export type CekDurumu = 'portfoy' | 'tahsil' | 'ciro' | 'odendi';
export const cekDurumAdi = (yon: CekYonu, durum: CekDurumu): string =>
  durum === 'portfoy' ? (yon === 'alinan' ? 'Portföyde' : 'Ödenecek') : durum === 'tahsil' ? 'Tahsil edildi' : durum === 'ciro' ? 'Ciro edildi' : 'Ödendi';

export interface YeniCekGirdisi { tur: CekTuru; no: string; banka?: string; sube?: string; hesapNo?: string; kesideci?: string; vade: string }

export interface FinansSatirGirdisi {
  hesapId?: string; cariId?: string; cekId?: string; yeniCek?: YeniCekGirdisi;
  borc: number; alacak: number; vade?: string; aciklama?: string;
}

/** Bir satırın neye bağlandığı; çözümleyici sunucuda veritabanından, önizlemede bellekten doldurulur. */
export type SatirTuru = FinansHesapTuru | 'cari' | 'cekPortfoy' | 'cekVerilen' | 'yeniCek';
export interface SatirCozumu {
  hesap?: { tur: FinansHesapTuru; ad: string; aktif: boolean };
  cari?: { ad: string; aktif: boolean; aday: boolean };
  cek?: { no: string; yon: CekYonu; durum: CekDurumu; tutar: number };
}

const KURALLAR: Record<FinansEvrakTuru, { borc: SatirTuru[]; alacak: SatirTuru[] }> = {
  kasa_tahsilat: { borc: ['kasa'], alacak: ['cari'] },
  kasa_odeme: { borc: ['cari'], alacak: ['kasa'] },
  banka_gelen: { borc: ['banka'], alacak: ['cari'] },
  banka_giden: { borc: ['cari'], alacak: ['banka'] },
  pos_tahsilat: { borc: ['pos'], alacak: ['cari'] },
  virman: { borc: ['kasa', 'banka', 'pos'], alacak: ['kasa', 'banka', 'pos'] },
  cek_giris: { borc: ['yeniCek'], alacak: ['cari'] },
  cek_cikis: { borc: ['cari'], alacak: ['cekPortfoy', 'yeniCek'] },
  cek_tahsil: { borc: ['kasa', 'banka'], alacak: ['cekPortfoy'] },
  cek_odeme: { borc: ['cekVerilen'], alacak: ['banka', 'kasa'] },
  mahsup: { borc: ['cari', 'kasa', 'banka'], alacak: ['cari', 'kasa', 'banka'] },
};

const TUR_ADI: Record<SatirTuru, string> = {
  kasa: 'kasa', banka: 'banka hesabı', pos: 'POS hesabı', cari: 'cari', cekPortfoy: 'portföydeki alınan çek/senet',
  cekVerilen: 'ödenmemiş borç çeki/senedi', yeniCek: 'yeni çek/senet',
};

export const kurus = (n: number) => Math.round(n * 100) / 100;
const TL = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 1.234,50 TL biçiminde tutar (hata mesajları için). */
export const tutarYaz = (n: number) => `${TL.format(n)} TL`;

/**
 * Evrak satırlarını denetler. Hata varsa kullanıcıya gösterilecek mesajı, yoksa null döner.
 * `coz` her satırın bağlandığı kaydı bulur; bulamazsa undefined döner.
 */
export function finansEvrakHatasi(tur: FinansEvrakTuru, satirlar: FinansSatirGirdisi[], coz: (s: FinansSatirGirdisi) => SatirCozumu | undefined): string | null {
  if (satirlar.length < 2) return 'Evrakta en az iki satır olmalı (bir borç, bir alacak).';
  if (satirlar.length > 200) return 'Bir evrakta en fazla 200 satır olabilir.';
  const kural = KURALLAR[tur];
  let borc = 0; let alacak = 0;
  const cekler = new Set<string>();
  for (const [i, s] of satirlar.entries()) {
    const n = `${i + 1}. satır`;
    const baglar = [s.hesapId, s.cariId, s.cekId, s.yeniCek].filter((x) => x != null && x !== '').length;
    if (baglar !== 1) return `${n}: hesap, cari ya da çek/senetten yalnızca biri seçilmeli.`;
    if (!(s.borc >= 0) || !(s.alacak >= 0) || (s.borc > 0) === (s.alacak > 0)) return `${n}: borç ya da alacaktan yalnızca biri sıfırdan büyük girilmeli.`;
    if (kurus(s.borc) !== s.borc || kurus(s.alacak) !== s.alacak) return `${n}: tutar en fazla iki ondalık basamak olabilir.`;
    const cz = coz(s);
    let st: SatirTuru;
    if (s.hesapId) {
      if (!cz?.hesap) return `${n}: hesap bulunamadı.`;
      if (!cz.hesap.aktif) return `${n}: ${cz.hesap.ad} pasif; önce aktif edin.`;
      st = cz.hesap.tur;
    } else if (s.cariId) {
      if (!cz?.cari) return `${n}: cari bulunamadı.`;
      if (!cz.cari.aktif) return `${n}: ${cz.cari.ad} pasif carisine hareket girilemez.`;
      if (cz.cari.aday) return `${n}: ${cz.cari.ad} henüz cari adayı; önce cari hesaba dönüştürün.`;
      st = 'cari';
    } else if (s.cekId) {
      if (!cz?.cek) return `${n}: çek/senet bulunamadı.`;
      if (cekler.has(s.cekId)) return `${n}: ${cz.cek.no} numaralı çek/senet evrakta iki kez var.`;
      cekler.add(s.cekId);
      if (cz.cek.durum !== 'portfoy') return `${n}: ${cz.cek.no} numaralı çek/senet ${cekDurumAdi(cz.cek.yon, cz.cek.durum).toLocaleLowerCase('tr')}; bu işlemde kullanılamaz.`;
      st = cz.cek.yon === 'alinan' ? 'cekPortfoy' : 'cekVerilen';
      if (kurus(s.borc + s.alacak) !== cz.cek.tutar) return `${n}: tutar çek/senet tutarıyla (${tutarYaz(cz.cek.tutar)}) aynı olmalı.`;
    } else {
      const c = s.yeniCek!;
      if (!c.no?.trim()) return `${n}: çek/senet numarası girilmeli.`;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.vade ?? '')) return `${n}: çek/senet vadesi girilmeli.`;
      if (c.tur === 'cek' && tur === 'cek_giris' && !c.banka?.trim()) return `${n}: çekin bankası girilmeli.`;
      st = 'yeniCek';
    }
    const yer = s.borc > 0 ? kural.borc : kural.alacak;
    if (!yer.includes(st)) {
      return `${n}: ${FINANS_EVRAK_TURLERI[tur].ad} evrakında ${s.borc > 0 ? 'borç' : 'alacak'} tarafına ${TUR_ADI[st]} yazılamaz; ${yer.map((x) => TUR_ADI[x]).join(' ya da ')} seçin.`;
    }
    borc += s.borc; alacak += s.alacak;
  }
  if (kurus(borc) !== kurus(alacak)) return `Evrak dengede değil: borç ${tutarYaz(kurus(borc))}, alacak ${tutarYaz(kurus(alacak))}.`;
  if (tur === 'virman') {
    const ids = new Set(satirlar.map((s) => s.hesapId));
    if (ids.size < 2) return 'Virmanda kaynak ve hedef hesap farklı olmalı.';
  }
  return null;
}

/** KT-2026-00001 biçiminde evrak numarası. */
export function finansEvrakNo(tur: FinansEvrakTuru, yil: number, sira: number): string {
  return `${FINANS_EVRAK_TURLERI[tur].onEk}-${yil}-${String(sira).padStart(5, '0')}`;
}

/** Cari hareketine yazılacak belge türü. */
export function cariBelgeTuru(tur: FinansEvrakTuru, borc: number): 'tahsilat' | 'odeme' | 'cek' | 'mahsup' {
  if (tur === 'mahsup') return 'mahsup';
  if (tur.startsWith('cek_')) return 'cek';
  return borc > 0 ? 'odeme' : 'tahsilat';
}

/**
 * Kasa/banka/POS tahsilat ve ödemesi gibi iki satırlı evrakın satırlarını kurar (hızlı formlar için).
 * Virmanda `hesapId` kaynak (çıkan), `karsiHesapId` hedef (giren) hesaptır.
 */
export function basitEvrakSatirlari(tur: FinansEvrakTuru, g: { hesapId: string; karsiHesapId?: string; cariId?: string; tutar: number; vade?: string; aciklama?: string }): FinansSatirGirdisi[] {
  const ac = g.aciklama || undefined;
  if (tur === 'virman') return [{ hesapId: g.karsiHesapId, borc: g.tutar, alacak: 0, aciklama: ac }, { hesapId: g.hesapId, borc: 0, alacak: g.tutar, aciklama: ac }];
  const cariBorc = KURALLAR[tur].borc.includes('cari');
  const cari: FinansSatirGirdisi = { cariId: g.cariId, borc: cariBorc ? g.tutar : 0, alacak: cariBorc ? 0 : g.tutar, vade: g.vade || undefined, aciklama: ac };
  const hesap: FinansSatirGirdisi = { hesapId: g.hesapId, borc: cariBorc ? 0 : g.tutar, alacak: cariBorc ? g.tutar : 0, aciklama: ac };
  return cariBorc ? [cari, hesap] : [hesap, cari];
}

// ---------------------------------------------------------------- Vade analizi

export interface VadeHareketi { id: string; cariId: string; tarih: string; vade: string | null; borc: number; alacak: number }
export interface AcikKalem { id: string; cariId: string; tarih: string; vade: string; yon: 'borc' | 'alacak'; tutar: number; kalan: number; gun: number }

const gunFarki = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

/**
 * Cari bazında açık kalemler (FIFO): karşı taraftaki ödemeler en eski vadeli kalemi önce kapatır.
 * gun > 0 vadesi geçmiş gün sayısı, gun <= 0 vadeye kalan gün sayısıdır (eksi).
 */
export function acikKalemler(hareketler: VadeHareketi[], bugun: string): AcikKalem[] {
  const cariler = new Map<string, VadeHareketi[]>();
  for (const h of hareketler) (cariler.get(h.cariId) ?? cariler.set(h.cariId, []).get(h.cariId)!).push(h);
  const out: AcikKalem[] = [];
  for (const [cariId, hs] of cariler) {
    const net = kurus(hs.reduce((t, h) => t + h.borc - h.alacak, 0));
    if (net === 0) continue;
    const yon: 'borc' | 'alacak' = net > 0 ? 'borc' : 'alacak';
    const kalemler = hs.filter((h) => (yon === 'borc' ? h.borc : h.alacak) > 0)
      .map((h) => ({ id: h.id, cariId, tarih: h.tarih, vade: h.vade ?? h.tarih, yon, tutar: yon === 'borc' ? h.borc : h.alacak, kalan: yon === 'borc' ? h.borc : h.alacak, gun: 0 }))
      .sort((a, b) => a.vade.localeCompare(b.vade) || a.tarih.localeCompare(b.tarih));
    let odeme = hs.reduce((t, h) => t + (yon === 'borc' ? h.alacak : h.borc), 0);
    for (const k of kalemler) {
      const d = Math.min(k.kalan, odeme);
      k.kalan = kurus(k.kalan - d); odeme -= d;
      if (k.kalan > 0) out.push({ ...k, gun: gunFarki(bugun, k.vade) });
    }
  }
  return out.sort((a, b) => a.vade.localeCompare(b.vade));
}

/** Yaşlandırma dilimi: vadesi gelmemiş, 0-30, 31-60, 61-90, 90+ gün gecikmiş. */
export function vadeDilimi(gun: number): 'gelmedi' | 'g30' | 'g60' | 'g90' | 'g90ustu' {
  return gun <= 0 ? 'gelmedi' : gun <= 30 ? 'g30' : gun <= 60 ? 'g60' : gun <= 90 ? 'g90' : 'g90ustu';
}

// ---------------------------------------------------------------- Ba-Bs

/**
 * Ba-Bs mutabakat izleme. 565 sıra no.lu VUK Genel Tebliği ile Ba-Bs formlarının GİB'e
 * verilmesi kaldırıldı; tutarlar karşı firmayla mutabakat için izlenir. Eşik ayarlanabilir
 * (eski uygulamada KDV hariç 5.000 TL).
 */
export const BABS_ESIGI = 5000;
export interface BabsFaturasi { cariId: string; yon: 'satis' | 'alis'; tarih: string; matrah: number; iptal?: boolean }
export interface BabsSatiri { cariId: string; form: 'Ba' | 'Bs'; belgeSayisi: number; matrah: number; esikUstu: boolean }

export function babsHesapla(faturalar: BabsFaturasi[], ay: string, esik = BABS_ESIGI): BabsSatiri[] {
  const m = new Map<string, BabsSatiri>();
  for (const f of faturalar) {
    if (f.iptal || f.tarih.slice(0, 7) !== ay) continue;
    const form = f.yon === 'alis' ? 'Ba' : 'Bs';
    const k = `${form}|${f.cariId}`;
    const s = m.get(k) ?? m.set(k, { cariId: f.cariId, form, belgeSayisi: 0, matrah: 0, esikUstu: false }).get(k)!;
    s.belgeSayisi += 1; s.matrah = kurus(s.matrah + f.matrah);
  }
  return [...m.values()].map((s) => ({ ...s, esikUstu: s.matrah >= esik }))
    .sort((a, b) => a.form.localeCompare(b.form) || b.matrah - a.matrah);
}
