/**
 * Önizleme (tarayıcı) için depo yönetimi (WMS) ve taşıma yönetimi (TMS): sunucudaki
 * /wms ve /tms rotalarının aynı kurallarla tarayıcıda çalışan karşılığı.
 * Kurallar @erp/ortak'taki wms/tms motorundan gelir; burada yalnızca veri okunur/yazılır.
 */
import {
  DEPOLAMA_TIPLERI, TESLIM_EDILEMEDI_NEDENLERI, VARSAYILAN_ROTA_AYARI, belgeUyarilari, birimOlcu, dolulukOzeti, ehliyetYeterli, gs1Coz,
  ikmalOnerileri, koordinatGecerli, lokasyonKodu, lokasyonKoduGecerli, maliyetDagit, navlunHesapla, plakaDuzenle, rotaOptimize, rotaOzeti,
  sayimFarklari, seferMaliyeti, seferNo, takipHatasi, tcknGecerli, tekrarlananSeriler, toplamaTahsisi, topluLokasyonlar, wmsGorevNo,
  yerlestirmeEngeli, yerlestirmeOner, yuklemePlani, yurumeSirasinaDiz, zamanSapmasiDk,
  type DagitimYontemi, type DurakDurumu, type LokasyonTipi, type MasrafTuru, type RotaAyari, type SeferDurumu, type SeferOlayTuru, type TahsisStogu,
  type WmsGorevDurumu, type WmsGorevTuru, type WmsHareketTuru, type YerlestirmeLokasyonu,
} from '@erp/ortak';
import type { Api, SevkiyatDurumu } from './tipler';
import type {
  LojistikApi, Lokasyon, LokasyonStogu, SeferDetay, SeferMasrafi, SeferOlayi, Sofor, TmsAyari, TmsArac, WmsGorevDetay, WmsGorevSatiri, WmsHareket, WmsKalem,
} from './lojistikTipler';

// ------------------------------------------------------------------ Durum

interface DLok {
  id: string; firmaId: string; depoId: string; kod: string; bolge: string; koridor: string | null; raf: string | null; seviye: string | null; goz: string | null;
  tip: LokasyonTipi; kapasite: number | null; karisikUrun: boolean; toplamaSirasi: number | null; aktif: boolean;
}
interface DLokUrun { lokasyonId: string; firmaId: string; urunId: string; asgari: number; azami: number }
interface DGorevSatir {
  id: string; sira: number; urunId: string; lotNo: string | null; skt: string | null; seriNo: string | null; kaynak: string | null; hedef: string | null;
  miktar: number; gerceklesen: number; sistem: number | null; sayilan: number | null; sevkiyatSatirId: string | null; durum: 'bekliyor' | 'tamam' | 'eksik'; islemZamani: string | null;
}
interface DGorev {
  id: string; firmaId: string; depoId: string; tur: WmsGorevTuru; sira: number; no: string; durum: WmsGorevDurumu; irsaliyeId: string | null; korSayim: boolean;
  stogaYansit: boolean; stokEvrakId: string | null; aciklama: string | null; oncelik: number; atanan: string | null; olusturmaZamani: string;
  baslamaZamani: string | null; tamamlanmaZamani: string | null; sevkiyatIdler: string[]; satirlar: DGorevSatir[];
}
interface DWmsHareket {
  id: string; firmaId: string; depoId: string; lokasyonId: string; urunId: string; lotNo: string; skt: string | null; seriNo: string; miktar: number;
  tur: WmsHareketTuru; gorevId: string | null; gorevSatirId: string | null; sevkiyatId: string | null; irsaliyeId: string | null; aciklama: string | null;
  kullanici: string | null; zaman: string;
}
type DSofor = Omit<Sofor, 'aktifSefer' | 'seferSayisi' | 'uyarilar'> & { firmaId: string };
interface DTarife {
  id: string; firmaId: string; ad: string; taseronCariId: string | null; sabitUcret: number; kmUcreti: number; kgUcreti: number; desiUcreti: number;
  durakUcreti: number; asgariUcret: number; aktif: boolean;
}
interface DDurak {
  id: string; sira: number; sevkiyatId: string; durum: DurakDurumu; mesafeKm: number | null; planlananVaris: string | null; varisZamani: string | null;
  teslimZamani: string | null; teslimAlan: string | null; neden: string | null; notlar: string | null; agirlikKg: number; hacimM3: number; desi: number; maliyetPayi: number | null;
}
interface DSefer {
  id: string; firmaId: string; sira: number; no: string; tarih: string; planlananCikis: string | null; durum: SeferDurumu; depoId: string; aracId: string;
  soforId: string | null; tarifeId: string | null; plaka: string | null; baslangicKm: number | null; bitisKm: number | null; planlananKm: number | null;
  planlananSure: number | null; cikisZamani: string | null; donusZamani: string | null; navlunTutari: number | null; maliyetToplami: number | null;
  navlunBelgeNo: string | null; aciklama: string | null; olusturmaZamani: string; duraklar: DDurak[]; masraflar: SeferMasrafi[]; olaylar: SeferOlayi[];
}
export interface LojistikDurumu {
  wmsLokasyonlar?: DLok[];
  wmsLokasyonUrun?: DLokUrun[];
  wmsGorevler?: DGorev[];
  wmsHareketler?: DWmsHareket[];
  tmsSoforler?: DSofor[];
  tmsTarifeler?: DTarife[];
  tmsAyar?: Record<string, TmsAyari>;
  tmsSeferler?: DSefer[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type D = LojistikDurumu & Record<string, any>;

export interface LojistikYardimcilari {
  d: () => D;
  yeniId: () => string;
  hata: (durum: number, kod: string, mesaj: string) => Error;
  izin: (firmaId: string, i: string) => void;
  izinVar: (firmaId: string, i: string) => boolean;
  bekle: <T>(v: T) => Promise<T>;
  kaydet: () => void;
  bugun: () => string;
  kullanici: () => string;
  /** Depo stoğu (stok hareketlerinden). */
  bakiye: (depoId: string, urunId: string) => number;
  /** Sayım farkını stok sayım evrakıyla depo stoğuna (ve muhasebeye) yansıtır. */
  sayimEvraki: (firmaId: string, g: { depoId: string; belgeNo: string; aciklama: string; satirlar: { urunId: string; miktar: number; yon: 1 | -1; lotNo?: string }[] }) => { id: string; no: string };
  evrakNo: (id: string) => string | null;
  /** Sevkiyat modülünün işlemleri (stok düşer, irsaliye oluşur / teslim kaydı). */
  api: () => Pick<Api, 'sevkiyatYolaCikar' | 'sevkiyatTeslim'>;
}

const y2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const y3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const simdi = () => new Date().toISOString();
const TMS_VARSAYILAN: TmsAyari = { yakitFiyati: 0, yolKatsayisi: VARSAYILAN_ROTA_AYARI.yolKatsayisi, ortalamaHiz: VARSAYILAN_ROTA_AYARI.ortalamaHizKmh,
  durakSuresi: VARSAYILAN_ROTA_AYARI.durakSuresiDk, dagitimYontemi: 'agirlik', depoyaDonus: true, kapasiteAsimiEngelle: true };

export function demoLojistik(y: LojistikYardimcilari) {
  const { yeniId, hata, izin, bekle, kaydet } = y;
  const D = () => y.d();
  const lokasyonlar = () => (D().wmsLokasyonlar ??= []);
  const sabitler = () => (D().wmsLokasyonUrun ??= []);
  const gorevler = () => (D().wmsGorevler ??= []);
  const hareketler = () => (D().wmsHareketler ??= []);
  const soforler = () => (D().tmsSoforler ??= []);
  const tarifeler = () => (D().tmsTarifeler ??= []);
  const seferler = () => (D().tmsSeferler ??= []);
  const urun = (id: string) => (D().urunler as any[]).find((u) => u.id === id);
  const depo = (id: string) => (D().depolar as any[]).find((x) => x.id === id);
  const cari = (id: string | null | undefined) => (D().cariler as any[]).find((x) => x.id === id);
  const sevkiyat = (id: string) => (D().sevkiyatlar as any[]).find((x) => x.id === id);
  const irsaliye = (id: string | null | undefined) => ((D().irsaliyeler ?? []) as any[]).find((x) => x.id === id);
  const siparis = (id: string) => (D().siparisler as any[]).find((x) => x.id === id);
  const arac = (id: string) => (D().araclar as any[]).find((x) => x.id === id);
  /** Bir işlemi yarıda kalırsa geri alınacak şekilde çalıştırır (sunucudaki transaction'ın karşılığı). */
  const islem = <T,>(f: () => T): T => {
    const yedek = JSON.stringify(D());
    try { return f(); } catch (e) { Object.assign(D(), JSON.parse(yedek)); throw e; }
  };
  const depoDenetle = (firmaId: string, depoId: string) => {
    const x = depo(depoId);
    if (!x || x.firmaId !== firmaId || !x.aktif) throw hata(404, 'bulunamadi', 'Depo bulunamadı.');
    return x;
  };
  const lokasyonGetir = (firmaId: string, id: string) => {
    const l = lokasyonlar().find((x) => x.id === id && x.firmaId === firmaId);
    if (!l) throw hata(404, 'bulunamadi', 'Lokasyon bulunamadı.');
    return l;
  };

  // ---------------------------------------------------------------- WMS yardımcıları
  /** wms_bakiye görünümünün karşılığı: (göz, ürün, lot, seri) başına toplam. */
  const bakiyeler = (f: { depoId?: string; lokasyonId?: string; urunId?: string; firmaId?: string } = {}) => {
    const m = new Map<string, { depoId: string; lokasyonId: string; urunId: string; lotNo: string; seriNo: string; skt: string | null; miktar: number; firmaId: string }>();
    for (const h of hareketler()) {
      if ((f.depoId && h.depoId !== f.depoId) || (f.lokasyonId && h.lokasyonId !== f.lokasyonId) || (f.urunId && h.urunId !== f.urunId) || (f.firmaId && h.firmaId !== f.firmaId)) continue;
      const k = `${h.lokasyonId}|${h.urunId}|${h.lotNo}|${h.seriNo}`;
      const b = m.get(k);
      if (b) { b.miktar = y3(b.miktar + h.miktar); if (h.skt && (!b.skt || h.skt < b.skt)) b.skt = h.skt; }
      else m.set(k, { depoId: h.depoId, lokasyonId: h.lokasyonId, urunId: h.urunId, lotNo: h.lotNo, seriNo: h.seriNo, skt: h.skt, miktar: y3(h.miktar), firmaId: h.firmaId });
    }
    return [...m.values()].filter((b) => Math.abs(b.miktar) > 1e-9);
  };
  const lokasyonToplami = (depoId: string, urunId: string) => y3(hareketler().filter((h) => h.depoId === depoId && h.urunId === urunId).reduce((t, h) => t + h.miktar, 0));
  const yerlesmemis = (depoId: string, urunId: string) => y3(y.bakiye(depoId, urunId) - lokasyonToplami(depoId, urunId));
  const yerlesmemisYeterli = (depoId: string, urunId: string, miktar: number) => {
    const m = yerlesmemis(depoId, urunId);
    if (m + 1e-9 < miktar) throw hata(409, 'yetersiz_stok', `${urun(urunId)?.ad ?? 'Ürün'} için depoda yerleşmemiş ${Math.max(0, m)} var, ${miktar} yerleştirilmek isteniyor.`);
  };
  const urunTakip = (urunId: string) => {
    const u = urun(urunId);
    if (!u) throw hata(404, 'bulunamadi', 'Ürün bulunamadı.');
    return { id: u.id as string, kod: u.kod as string, ad: u.ad as string, lotTakibi: !!u.lotTakibi, sktTakibi: !!u.sktTakibi, seriTakibi: !!u.seriTakibi };
  };
  const acikGorevSatirlari = (turler: WmsGorevTuru[]) => gorevler().filter((g) => ['acik', 'devam'].includes(g.durum) && turler.includes(g.tur))
    .flatMap((g) => g.satirlar.filter((s) => s.durum === 'bekliyor'));
  const yerlestirmeLokasyonlari = (depoId: string, idler?: string[]): YerlestirmeLokasyonu[] => {
    const bekleyen = acikGorevSatirlari(['yerlestirme', 'transfer']);
    return lokasyonlar().filter((l) => l.depoId === depoId && (!idler || idler.includes(l.id))).map((l) => ({
      id: l.id, kod: l.kod, tip: l.tip, aktif: l.aktif, bolge: l.bolge, koridor: l.koridor, raf: l.raf, seviye: l.seviye, toplamaSirasi: l.toplamaSirasi,
      kapasite: l.kapasite, karisikUrun: l.karisikUrun, sabitUrunId: sabitler().find((s) => s.lokasyonId === l.id)?.urunId ?? null,
      icerik: bakiyeler({ lokasyonId: l.id }).filter((b) => b.miktar > 0).map((b) => ({ urunId: b.urunId, lotNo: b.lotNo, miktar: b.miktar })),
      gelecek: y3(bekleyen.filter((s) => s.hedef === l.id).reduce((t, s) => t + s.miktar - s.gerceklesen, 0)),
    }));
  };
  /** Toplama tahsisi için depodaki göz stokları; açık toplama/transfer görevlerinde ayrılanlar düşülür. */
  const tahsisStogu = (depoId: string): (TahsisStogu & { urunId: string })[] => {
    const bekleyen = acikGorevSatirlari(['toplama', 'transfer']);
    return bakiyeler({ depoId }).filter((b) => b.miktar > 0).flatMap((b) => {
      const l = lokasyonlar().find((x) => x.id === b.lokasyonId);
      if (!l || !l.aktif) return [];
      const ayrilan = bekleyen.filter((s) => s.kaynak === b.lokasyonId && s.urunId === b.urunId && (s.lotNo ?? '') === b.lotNo && (s.seriNo ?? '') === b.seriNo)
        .reduce((t, s) => t + s.miktar - s.gerceklesen, 0);
      return [{ lokasyonId: l.id, kod: l.kod, tip: l.tip, bolge: l.bolge, koridor: l.koridor, raf: l.raf, seviye: l.seviye, toplamaSirasi: l.toplamaSirasi,
        urunId: b.urunId, lotNo: b.lotNo || null, skt: b.skt, seriNo: b.seriNo || null, miktar: b.miktar, ayrilan: y3(ayrilan) }];
    });
  };

  const ozelLokasyon = (firmaId: string, depoId: string, tip: 'kabul' | 'sevk') => {
    const v = lokasyonlar().filter((l) => l.depoId === depoId && l.tip === tip && l.aktif).sort((a, b) => a.kod.localeCompare(b.kod))[0];
    if (v) return v.id;
    const temel = tip === 'kabul' ? 'KABUL' : 'SEVK';
    let kod = temel;
    for (let i = 2; lokasyonlar().some((l) => l.depoId === depoId && l.kod === kod); i++) kod = `${temel}${i}`;
    const l: DLok = { id: yeniId(), firmaId, depoId, kod, bolge: temel, koridor: null, raf: null, seviye: null, goz: null, tip, kapasite: null, karisikUrun: true, toplamaSirasi: null, aktif: true };
    lokasyonlar().push(l);
    return l.id;
  };

  interface HareketGirdisi {
    depoId: string; lokasyonId: string; urunId: string; lotNo?: string | null; skt?: string | null; seriNo?: string | null; miktar: number; tur: WmsHareketTuru;
    gorevId?: string | null; gorevSatirId?: string | null; sevkiyatId?: string | null; irsaliyeId?: string | null; aciklama?: string | null;
  }
  const wmsYaz = (firmaId: string, h: HareketGirdisi) => {
    const lot = h.lotNo ?? ''; const seri = h.seriNo ?? '';
    if (h.miktar < 0) {
      const m = y3(hareketler().filter((x) => x.lokasyonId === h.lokasyonId && x.urunId === h.urunId && x.lotNo === lot && x.seriNo === seri).reduce((t, x) => t + x.miktar, 0));
      if (m + h.miktar < -1e-9) {
        const l = lokasyonlar().find((x) => x.id === h.lokasyonId);
        throw hata(409, 'yetersiz_stok', `${l?.kod} gözünde ${urun(h.urunId)?.ad}${lot ? ` (lot ${lot})` : ''}${seri ? ` (seri ${seri})` : ''} için ${m} var, ${-h.miktar} alınmak isteniyor.`);
      }
    } else if (seri) {
      const m = hareketler().filter((x) => x.firmaId === firmaId && x.urunId === h.urunId && x.seriNo === seri).reduce((t, x) => t + x.miktar, 0);
      if (m + h.miktar > 1 + 1e-9) throw hata(409, 'cakisma', `${seri} seri numarası zaten depoda.`);
    }
    hareketler().push({ id: yeniId(), firmaId, depoId: h.depoId, lokasyonId: h.lokasyonId, urunId: h.urunId, lotNo: lot, skt: h.skt ?? null, seriNo: seri,
      miktar: y3(h.miktar), tur: h.tur, gorevId: h.gorevId ?? null, gorevSatirId: h.gorevSatirId ?? null, sevkiyatId: h.sevkiyatId ?? null,
      irsaliyeId: h.irsaliyeId ?? null, aciklama: h.aciklama ?? null, kullanici: y.kullanici() || null, zaman: simdi() });
  };

  const gorevAc = (firmaId: string, g: { depoId: string; tur: WmsGorevTuru; irsaliyeId?: string | null; korSayim?: boolean; stogaYansit?: boolean; aciklama?: string | null; oncelik?: number; atanan?: string | null }) => {
    const yil = Number(y.bugun().slice(0, 4));
    const sira = Math.max(0, ...gorevler().filter((x) => x.firmaId === firmaId && x.tur === g.tur && x.olusturmaZamani.startsWith(String(yil))).map((x) => x.sira)) + 1;
    const gv: DGorev = { id: yeniId(), firmaId, depoId: g.depoId, tur: g.tur, sira, no: wmsGorevNo(g.tur, yil, sira), durum: 'acik', irsaliyeId: g.irsaliyeId ?? null,
      korSayim: g.korSayim ?? false, stogaYansit: g.stogaYansit ?? false, stokEvrakId: null, aciklama: g.aciklama ?? null, oncelik: g.oncelik ?? 2, atanan: g.atanan || null,
      olusturmaZamani: simdi(), baslamaZamani: null, tamamlanmaZamani: null, sevkiyatIdler: [], satirlar: [] };
    gorevler().push(gv);
    return gv;
  };
  type SatirGirdisi = { urunId: string; lotNo?: string | null; skt?: string | null; seriNo?: string | null; kaynak?: string | null; hedef?: string | null; miktar: number;
    sistem?: number | null; sevkiyatSatirId?: string | null; kod?: string | null; toplamaSirasi?: number | null };
  const satirlariYaz = (gv: DGorev, satirlar: SatirGirdisi[]) => {
    for (const s of satirlar) {
      gv.satirlar.push({ id: yeniId(), sira: gv.satirlar.length + 1, urunId: s.urunId, lotNo: s.lotNo || null, skt: s.skt ?? null, seriNo: s.seriNo || null,
        kaynak: s.kaynak ?? null, hedef: s.hedef ?? null, miktar: y3(s.miktar), gerceklesen: 0, sistem: s.sistem ?? null, sayilan: null,
        sevkiyatSatirId: s.sevkiyatSatirId ?? null, durum: 'bekliyor', islemZamani: null });
    }
  };
  const yerlestirmeSatirlari = (depoId: string, kalemler: { urunId: string; miktar: number; lotNo?: string | null; skt?: string | null; seriNo?: string | null; kaynak?: string | null }[]) => {
    const lok = yerlestirmeLokasyonlari(depoId);
    const r: SatirGirdisi[] = [];
    for (const k of kalemler) {
      const o = yerlestirmeOner(k.urunId, k.miktar, lok, k.lotNo);
      for (const x of o.oneriler) {
        r.push({ ...k, hedef: x.lokasyonId, miktar: x.miktar });
        lok.find((l) => l.id === x.lokasyonId)!.icerik.push({ urunId: k.urunId, lotNo: k.lotNo, miktar: x.miktar });
      }
      if (o.kalan > 0) r.push({ ...k, hedef: null, miktar: o.kalan });
    }
    return r;
  };
  const sevkiyatSatiri = (satirId: string | null) => {
    if (!satirId) return undefined;
    for (const sv of D().sevkiyatlar as any[]) { const x = sv.satirlar.find((s: any) => s.id === satirId); if (x) return { sv, x }; }
    return undefined;
  };

  const gorevDetay = (firmaId: string, id: string): WmsGorevDetay => {
    const g = gorevler().find((x) => x.id === id && x.firmaId === firmaId);
    if (!g) throw hata(404, 'bulunamadi', 'Görev bulunamadı.');
    const lk = (i: string | null) => (i ? lokasyonlar().find((l) => l.id === i) : undefined);
    const ir = irsaliye(g.irsaliyeId);
    const satirlar: (WmsGorevSatiri & { kod: string | null })[] = g.satirlar.map((s) => {
      const u = urun(s.urunId); const k = lk(s.kaynak); const h = lk(s.hedef); const ss = sevkiyatSatiri(s.sevkiyatSatirId);
      return { id: s.id, sira: s.sira, urunId: s.urunId, urunKodu: u?.kod ?? '', urunAdi: u?.ad ?? '', birim: u?.birim ?? '', barkod: u?.barkod ?? null,
        lotNo: s.lotNo, skt: s.skt, seriNo: s.seriNo, kaynakLokasyonId: s.kaynak, kaynakKod: k?.kod ?? null, hedefLokasyonId: s.hedef, hedefKod: h?.kod ?? null,
        toplamaSirasi: k?.toplamaSirasi ?? h?.toplamaSirasi ?? null, miktar: s.miktar, gerceklesen: s.gerceklesen,
        sistemMiktar: g.korSayim && g.durum !== 'tamamlandi' ? null : s.sistem, sayilan: s.sayilan, sevkiyatSatirId: s.sevkiyatSatirId,
        sevkiyatNo: ss?.sv.no ?? null, cariUnvan: ss?.sv.cariUnvan ?? null, durum: s.durum, islemZamani: s.islemZamani, kod: k?.kod ?? h?.kod ?? null };
    });
    const sirali = g.tur === 'toplama' || g.tur === 'sayim' ? yurumeSirasinaDiz(satirlar) : satirlar;
    const toplam = (f: (s: DGorevSatir) => number) => y3(g.satirlar.reduce((t, s) => t + f(s), 0));
    return {
      id: g.id, no: g.no, tur: g.tur, durum: g.durum, depoId: g.depoId, depoAdi: depo(g.depoId)?.ad ?? '', oncelik: g.oncelik, atanan: g.atanan, aciklama: g.aciklama,
      irsaliyeId: g.irsaliyeId, irsaliyeNo: ir?.no ?? null, irsaliyeCari: cari(ir?.cariId)?.unvan ?? null, korSayim: g.korSayim, stogaYansit: g.stogaYansit,
      stokEvrakId: g.stokEvrakId, stokEvrakNo: g.stokEvrakId ? y.evrakNo(g.stokEvrakId) : null, olusturmaZamani: g.olusturmaZamani,
      baslamaZamani: g.baslamaZamani, tamamlanmaZamani: g.tamamlanmaZamani, satirlar: sirali.map(({ kod: _k, ...s }) => s),
      sevkiyatlar: g.sevkiyatIdler.map((i) => sevkiyat(i)).filter(Boolean).map((sv) => ({ id: sv.id, no: sv.no, durum: sv.durum as SevkiyatDurumu, cariUnvan: sv.cariUnvan }))
        .sort((a, b) => a.no.localeCompare(b.no)),
      ozet: { satir: g.satirlar.length, tamam: g.satirlar.filter((s) => s.durum !== 'bekliyor').length, miktar: toplam((s) => s.miktar), gerceklesen: toplam((s) => s.gerceklesen) },
    };
  };
  const gorevGetir = (firmaId: string, id: string) => {
    const g = gorevler().find((x) => x.id === id && x.firmaId === firmaId);
    if (!g) throw hata(404, 'bulunamadi', 'Görev bulunamadı.');
    return g;
  };
  const acikGerekli = (g: DGorev) => { if (!['acik', 'devam'].includes(g.durum)) throw hata(409, 'gecersiz_durum', 'Görev kapanmış; işlem yapılamaz.'); };
  const basla = (g: DGorev) => { g.durum = 'devam'; g.baslamaZamani ??= simdi(); };

  /** Toplama görevini kapatır: toplananlar sevkiyat satırına yazılır, sevkiyat "toplandı" olur. */
  const toplamaTamamla = (g: DGorev) => {
    const toplanan = new Map<string, number>();
    for (const s of g.satirlar) if (s.sevkiyatSatirId) toplanan.set(s.sevkiyatSatirId, y3((toplanan.get(s.sevkiyatSatirId) ?? 0) + s.gerceklesen));
    const svler = new Set<any>();
    for (const [satirId, m] of toplanan) {
      const ss = sevkiyatSatiri(satirId);
      if (!ss || !['planlandi', 'toplandi'].includes(ss.sv.durum)) continue;
      ss.x.toplanan = Math.min(ss.x.miktar, m);
      svler.add(ss.sv);
    }
    for (const sv of svler) if (sv.satirlar.reduce((t: number, x: any) => t + (x.toplanan ?? 0), 0) > 0) sv.durum = 'toplandi';
    g.durum = 'tamamlandi'; g.tamamlanmaZamani = simdi();
  };

  const gorevuKapat = (firmaId: string, g: DGorev, yerlesmemisSifirla = false) => {
    if (g.tur === 'toplama') return toplamaTamamla(g);
    if (g.tur === 'sayim') {
      const guncel = (s: DGorevSatir) => y3(hareketler().filter((h) => h.lokasyonId === s.kaynak && h.urunId === s.urunId && h.lotNo === (s.lotNo ?? '') && h.seriNo === (s.seriNo ?? ''))
        .reduce((t, h) => t + h.miktar, 0));
      const satirlar = g.satirlar.map((s) => ({ s, guncel: guncel(s) }));
      const farklar = sayimFarklari(satirlar.map(({ s, guncel: m }) => ({ urunId: s.urunId, lotNo: s.lotNo, sistem: m, sayilan: s.sayilan })));
      // Yerleşmemiş miktar göz farkları yazılmadan önce alınır (göz düzeltmesi bu miktarı değiştirmez).
      if (g.stogaYansit && yerlesmemisSifirla) {
        // Sayılan ürünlerin hiçbir göze yerleşmemiş miktarı da yok sayılır: depo stoğu gözlerdeki toplama eşitlenir.
        for (const u of new Set(g.satirlar.filter((s) => s.sayilan != null).map((s) => s.urunId))) {
          const ym = y3(yerlesmemis(g.depoId, u));
          if (Math.abs(ym) > 1e-9) farklar.push({ urunId: u, lotNo: null, fark: -ym });
        }
      }
      for (const { s, guncel: m } of satirlar) {
        if (s.sayilan == null) continue;
        const fark = y3(s.sayilan - m);
        if (Math.abs(fark) < 1e-9) continue;
        wmsYaz(firmaId, { depoId: g.depoId, lokasyonId: s.kaynak!, urunId: s.urunId, lotNo: s.lotNo, skt: s.skt, seriNo: s.seriNo, miktar: fark, tur: 'sayim',
          gorevId: g.id, gorevSatirId: s.id, aciklama: `${g.no} sayım farkı` });
      }
      if (g.stogaYansit && farklar.length) {
        const ev = y.sayimEvraki(firmaId, { depoId: g.depoId, belgeNo: g.no, aciklama: `${g.no} lokasyon sayımı farkı`,
          satirlar: farklar.map((f) => ({ urunId: f.urunId, miktar: Math.abs(f.fark), yon: f.fark > 0 ? 1 : -1, lotNo: f.lotNo ?? undefined })) });
        g.stokEvrakId = ev.id;
      } else {
        for (const u of new Set(farklar.filter((f) => f.fark > 0).map((f) => f.urunId))) {
          if (yerlesmemis(g.depoId, u) < -1e-9) {
            throw hata(409, 'yetersiz_stok', `${urun(u)?.ad} sayımda depo stoğundan fazla çıktı. "Farkı stoğa yansıt" seçeneğiyle tamamlayın ya da sayımı düzeltin.`);
          }
        }
      }
    }
    g.durum = 'tamamlandi'; g.tamamlanmaZamani = simdi();
  };

  // ---------------------------------------------------------------- Sevkiyat bağlantıları (demo.ts çağırır)
  const sevkiyatBekleyeni = (sevkiyatId: string) => {
    const m = new Map<string, { depoId: string; lokasyonId: string; urunId: string; lotNo: string; seriNo: string; skt: string | null; miktar: number; firmaId: string }>();
    for (const h of hareketler().filter((x) => x.sevkiyatId === sevkiyatId)) {
      const k = `${h.lokasyonId}|${h.urunId}|${h.lotNo}|${h.seriNo}`;
      const b = m.get(k);
      if (b) { b.miktar = y3(b.miktar + h.miktar); if (h.skt && (!b.skt || h.skt < b.skt)) b.skt = h.skt; }
      else m.set(k, { depoId: h.depoId, lokasyonId: h.lokasyonId, urunId: h.urunId, lotNo: h.lotNo, seriNo: h.seriNo, skt: h.skt, miktar: h.miktar, firmaId: h.firmaId });
    }
    return [...m.values()].filter((x) => x.miktar > 1e-9);
  };
  let seferdenCalisiyor = false;
  const baglanti = {
    /** Sevkiyat yola çıkınca sevk alanında onun için bekleyen mal lokasyon defterinden düşülür. */
    sevkCikisi(firmaId: string, sevkiyatId: string) {
      for (const x of sevkiyatBekleyeni(sevkiyatId)) {
        wmsYaz(firmaId, { ...x, miktar: -x.miktar, tur: 'sevk', sevkiyatId, aciklama: 'Sevkiyat yola çıktı' });
      }
    },
    toplamaEngeli(sevkiyatId: string) {
      const g = gorevler().find((x) => ['acik', 'devam'].includes(x.durum) && x.sevkiyatIdler.includes(sevkiyatId));
      if (g) throw hata(409, 'gecersiz_durum', `Bu sevkiyatın açık depo toplama görevi var (${g.no}). Toplamayı görevden yapın ya da görevi iptal edin.`);
    },
    /** Sevkiyat iptalinde sevk alanındaki mal geldiği göze döner, açık toplama görevlerinden satırları çıkarılır. */
    sevkIptali(firmaId: string, sevkiyatId: string) {
      const sv = sevkiyat(sevkiyatId);
      const satirIdler = new Set<string>((sv?.satirlar ?? []).map((x: any) => x.id));
      for (const x of sevkiyatBekleyeni(sevkiyatId)) {
        wmsYaz(firmaId, { ...x, miktar: -x.miktar, tur: 'iade', sevkiyatId, aciklama: 'Sevkiyat iptal edildi' });
        let kalan = x.miktar;
        const kaynaklar = new Map<string, number>();
        for (const g of gorevler()) for (const s of g.satirlar) {
          if (s.sevkiyatSatirId && satirIdler.has(s.sevkiyatSatirId) && s.urunId === x.urunId && (s.lotNo ?? '') === x.lotNo && (s.seriNo ?? '') === x.seriNo && s.kaynak && s.gerceklesen > 0) {
            kaynaklar.set(s.kaynak, y3((kaynaklar.get(s.kaynak) ?? 0) + s.gerceklesen));
          }
        }
        for (const [lok, m0] of kaynaklar) {
          const m = y3(Math.min(kalan, m0));
          if (m <= 0) continue;
          wmsYaz(firmaId, { ...x, lokasyonId: lok, miktar: m, tur: 'iade', sevkiyatId: null, aciklama: 'Sevkiyat iptali: göze geri kondu' });
          kalan = y3(kalan - m);
        }
      }
      for (const g of gorevler().filter((x) => ['acik', 'devam'].includes(x.durum) && x.sevkiyatIdler.includes(sevkiyatId))) {
        g.satirlar = g.satirlar.flatMap((s) => {
          if (!s.sevkiyatSatirId || !satirIdler.has(s.sevkiyatSatirId)) return [s];
          return s.gerceklesen > 0 ? [{ ...s, miktar: s.gerceklesen, durum: 'eksik' as const }] : [];
        });
        g.sevkiyatIdler = g.sevkiyatIdler.filter((i) => i !== sevkiyatId);
        if (!g.satirlar.length) { g.durum = 'iptal'; g.tamamlanmaZamani = simdi(); }
        else if (!g.satirlar.some((s) => s.durum === 'bekliyor')) toplamaTamamla(g);
      }
    },
    irsaliyeIptalEngeli(irsaliyeId: string) {
      const g = gorevler().find((x) => x.irsaliyeId === irsaliyeId && x.durum !== 'iptal');
      if (g) throw hata(409, 'gecersiz_durum', `Bu irsaliyenin depo mal kabulü yapılmış (${g.no}). Önce mal kabul görevini iptal edin.`);
    },
    /** Seferdeki sevkiyat sevkiyat ekranından yola çıkarılamaz, teslim ya da iptal edilemez. */
    seferEngeli(sevkiyatId: string, islemAdi: string) {
      if (seferdenCalisiyor) return;
      const s = seferler().find((x) => !['tamamlandi', 'iptal'].includes(x.durum) && x.duraklar.some((d) => d.sevkiyatId === sevkiyatId));
      if (s) throw hata(409, 'gecersiz_durum', `Bu sevkiyat ${s.no} seferinde. Sefer ekranından ${islemAdi}.`);
    },
  };

  // ---------------------------------------------------------------- TMS yardımcıları
  const ayar = (firmaId: string): TmsAyari => ({ ...TMS_VARSAYILAN, ...(D().tmsAyar?.[firmaId] ?? {}) });
  const rotaAyari = (a: TmsAyari): RotaAyari => ({ ...VARSAYILAN_ROTA_AYARI, yolKatsayisi: a.yolKatsayisi, ortalamaHizKmh: a.ortalamaHiz, durakSuresiDk: a.durakSuresi });
  const sevkiyatYuku = (sv: any) => {
    const t = { kg: 0, m3: 0, desi: 0, olcusuz: 0 };
    for (const x of sv.satirlar) {
      const o = birimOlcu(urun(x.urunId)?.eticaret);
      const m = x.toplanan ?? x.miktar;
      t.kg += o.kg * m; t.m3 += o.m3 * m; t.desi += o.desi * m;
      if (!o.olcuVar) t.olcusuz++;
    }
    return { kg: y3(t.kg), m3: Math.round(t.m3 * 10000) / 10000, desi: y2(t.desi), olcusuz: t.olcusuz };
  };
  const durakKonumu = (sv: any) => { const c = cari(sv.cariId); return { enlem: sv.enlem ?? c?.enlem ?? null, boylam: sv.boylam ?? c?.boylam ?? null, il: sv.il ?? c?.il ?? null }; };
  const seferGetir = (firmaId: string, id: string) => {
    const s = seferler().find((x) => x.id === id && x.firmaId === firmaId);
    if (!s) throw hata(404, 'bulunamadi', 'Sefer bulunamadı.');
    return s;
  };
  const durumGerekli = (s: DSefer, izinli: SeferDurumu[], islemAdi: string) => {
    if (!izinli.includes(s.durum)) throw hata(409, 'gecersiz_durum', `Sefer ${islemAdi} için uygun durumda değil.`);
  };
  const aracSoforDenetle = (firmaId: string, aracId: string, soforId: string | null | undefined, tarih: string, haricSefer?: string) => {
    const a = arac(aracId);
    if (!a || a.firmaId !== firmaId || !a.aktif) throw hata(404, 'bulunamadi', 'Araç bulunamadı.');
    const ab = belgeUyarilari(a.plaka, { Muayene: a.muayeneBitis, 'Trafik sigortası': a.sigortaBitis }, tarih, 0).filter((x) => x.durum === 'gecti');
    if (ab.length) throw hata(409, 'gecersiz_durum', `${a.plaka}: ${ab.map((x) => x.belge).join(', ')} süresi ${ab[0].bitis} tarihinde doldu.`);
    const mesgul = seferler().find((s) => s.aracId === aracId && ['yukleniyor', 'yolda'].includes(s.durum) && s.id !== haricSefer);
    if (mesgul) throw hata(409, 'gecersiz_durum', `${a.plaka} şu an ${mesgul.no} seferinde.`);
    const sid = soforId ?? a.soforId ?? null;
    if (sid) {
      const s = soforler().find((x) => x.id === sid && x.firmaId === firmaId);
      if (!s || !s.aktif) throw hata(404, 'bulunamadi', 'Şoför bulunamadı.');
      const sb = belgeUyarilari(s.adSoyad, { Ehliyet: s.ehliyetBitis, SRC: s.srcBitis, Psikoteknik: s.psikoteknikBitis }, tarih, 0).filter((x) => x.durum === 'gecti');
      if (sb.length) throw hata(409, 'gecersiz_durum', `${s.adSoyad}: ${sb.map((x) => x.belge).join(', ')} süresi dolmuş.`);
      if (s.ehliyetSinifi && !ehliyetYeterli(s.ehliyetSinifi, a.tip, a.kapasiteKg)) throw hata(409, 'gecersiz_durum', `${s.adSoyad} ehliyet sınıfı (${s.ehliyetSinifi}) ${a.tip ?? 'bu araç'} için yetmiyor.`);
    }
    return { a, soforId: sid as string | null };
  };
  const planiYenile = (firmaId: string, s: DSefer, o: { optimize?: boolean; sira?: string[] } = {}) => {
    const ay = ayar(firmaId); const ra = rotaAyari(ay);
    const dp = depo(s.depoId);
    const merkez = { id: 'depo', enlem: dp?.enlem ?? null, boylam: dp?.boylam ?? null, il: dp?.il ?? null };
    const nokta = (dr: DDurak) => ({ id: dr.id, ...durakKonumu(sevkiyat(dr.sevkiyatId)) });
    let sira = [...s.duraklar].sort((a, b) => a.sira - b.sira).map((x) => x.id);
    if (o.sira) {
      if (o.sira.length !== sira.length || o.sira.some((x) => !sira.includes(x))) throw hata(400, 'gecersiz_girdi', 'Durak sırası seferin duraklarıyla uyuşmuyor.');
      sira = o.sira;
    } else if (o.optimize) sira = rotaOptimize(merkez, s.duraklar.map(nokta), { donus: ay.depoyaDonus, ayar: ra }).sira;
    const sirali = sira.map((id) => s.duraklar.find((x) => x.id === id)!);
    const oz = rotaOzeti(merkez, sirali.map(nokta), { donus: ay.depoyaDonus, ayar: ra });
    const cikis = s.cikisZamani ?? s.planlananCikis;
    sirali.forEach((dr, i) => {
      const b = oz.bacaklar[i]; const yk = sevkiyatYuku(sevkiyat(dr.sevkiyatId));
      Object.assign(dr, { sira: i + 1, mesafeKm: b.mesafeKm, planlananVaris: cikis && b.varisDk != null ? new Date(Date.parse(cikis) + b.varisDk * 60000).toISOString() : null,
        agirlikKg: yk.kg, hacimM3: yk.m3, desi: yk.desi });
    });
    s.duraklar = sirali;
    s.planlananKm = oz.toplamKm; s.planlananSure = oz.toplamDk;
    return { ay, oz };
  };
  const kapasiteDenetle = (s: DSefer, ay: TmsAyari) => {
    const a = arac(s.aracId);
    const p = yuklemePlani(s.duraklar.map((x) => ({ id: x.id, kg: x.agirlikKg, m3: x.hacimM3, desi: x.desi })), a ?? {});
    if (p.asimlar.length && ay.kapasiteAsimiEngelle) throw hata(409, 'kapasite_asimi', `Araç kapasitesi aşılıyor: ${p.asimlar.join(' ')}`);
    return p;
  };
  const durakEkle = (firmaId: string, s: DSefer, ids: string[]) => {
    for (const id of ids) {
      const sv = sevkiyat(id);
      if (!sv || sv.firmaId !== firmaId) throw hata(404, 'bulunamadi', 'Sevkiyat bulunamadı.');
      if (sv.depoId !== s.depoId) throw hata(400, 'gecersiz_girdi', `${sv.no} başka depodan çıkıyor; seferdeki sevkiyatlar aynı depodan olmalı.`);
      if (!['planlandi', 'toplandi'].includes(sv.durum)) throw hata(409, 'gecersiz_durum', `${sv.no} sefere eklenebilir durumda değil (${sv.durum}).`);
      const baska = seferler().find((x) => x.id !== s.id && !['tamamlandi', 'iptal'].includes(x.durum) && x.duraklar.some((d) => d.sevkiyatId === id));
      if (baska) throw hata(409, 'cakisma', `${sv.no} zaten ${baska.no} seferinde.`);
    }
    for (const id of ids) {
      if (s.duraklar.some((d) => d.sevkiyatId === id)) continue;
      s.duraklar.push({ id: yeniId(), sira: s.duraklar.length + 1, sevkiyatId: id, durum: 'bekliyor', mesafeKm: null, planlananVaris: null, varisZamani: null,
        teslimZamani: null, teslimAlan: null, neden: null, notlar: null, agirlikKg: 0, hacimM3: 0, desi: 0, maliyetPayi: null });
    }
  };
  const olayYaz = (s: DSefer, o: { tur: SeferOlayTuru; durakId?: string | null; enlem?: number; boylam?: number; aciklama?: string | null }) => {
    const k = koordinatGecerli(o.enlem, o.boylam);
    s.olaylar.unshift({ id: yeniId(), tur: o.tur, zaman: simdi(), enlem: k ? o.enlem! : null, boylam: k ? o.boylam! : null, aciklama: o.aciklama ?? null,
      durakId: o.durakId ?? null, kullanici: y.kullanici() || null });
  };
  const seferDetay = (firmaId: string, id: string): SeferDetay => {
    const s = seferGetir(firmaId, id);
    const dp = depo(s.depoId); const a = arac(s.aracId) ?? {}; const so = soforler().find((x) => x.id === s.soforId); const t = tarifeler().find((x) => x.id === s.tarifeId);
    const duraklar = [...s.duraklar].sort((x, z) => x.sira - z.sira).map((dr) => {
      const sv = sevkiyat(dr.sevkiyatId) ?? {}; const c = cari(sv.cariId); const k = durakKonumu(sv);
      const ir = ((D().irsaliyeler ?? []) as any[]).find((i) => i.sevkiyatId === sv.id && !i.iptal);
      return { ...dr, sevkiyatNo: sv.no, sevkiyatDurumu: sv.durum, irsaliyeNo: sv.irsaliyeNo ?? null, irsaliyeBelgeNo: ir?.no ?? null, siparisNo: sv.siparisNo,
        cariId: sv.cariId, cariUnvan: sv.cariUnvan, cariTelefon: c?.telefon ?? null, adres: sv.teslimAdresi ?? c?.adres ?? null, il: k.il, ilce: sv.ilce ?? c?.ilce ?? null,
        enlem: k.enlem, boylam: k.boylam, satirSayisi: sv.satirlar?.length ?? 0 };
    });
    const ay = ayar(firmaId);
    const yukleme = yuklemePlani(duraklar.map((x) => ({ id: x.id, kg: x.agirlikKg, m3: x.hacimM3, desi: x.desi })), a);
    const km = s.bitisKm != null && s.baslangicKm != null ? s.bitisKm - s.baslangicKm : s.planlananKm ?? 0;
    const navlun = t ? navlunHesapla(t, { km, kg: yukleme.kg, desi: yukleme.desi, durak: duraklar.length }) : null;
    const maliyet = seferMaliyeti({ km, yakitTuketimi: a.sahiplik === 'taseron' ? null : a.yakitTuketimi, yakitFiyati: ay.yakitFiyati, masraflar: s.masraflar, navlun: navlun?.tutar ?? null });
    const sonKonum = s.olaylar.find((o) => o.enlem != null && o.boylam != null);
    return {
      id: s.id, no: s.no, tarih: s.tarih, planlananCikis: s.planlananCikis, durum: s.durum, depoId: s.depoId, depoAdi: dp?.ad ?? '', depoEnlem: dp?.enlem ?? null,
      depoBoylam: dp?.boylam ?? null, depoIl: dp?.il ?? null, aracId: s.aracId, plaka: s.plaka ?? a.plaka, aracTipi: a.tip ?? null, sahiplik: a.sahiplik ?? 'oz',
      kapasiteKg: a.kapasiteKg ?? null, kapasiteM3: a.kapasiteM3 ?? null, kapasitePalet: a.kapasitePalet ?? null, yakitTuketimi: a.yakitTuketimi ?? null,
      soforId: s.soforId, soforAdi: so?.adSoyad ?? null, soforTelefon: so?.telefon ?? null, tarifeId: s.tarifeId, tarifeAdi: t?.ad ?? null,
      baslangicKm: s.baslangicKm, bitisKm: s.bitisKm, planlananKm: s.planlananKm, planlananSure: s.planlananSure, cikisZamani: s.cikisZamani, donusZamani: s.donusZamani,
      navlunTutari: s.navlunTutari, maliyetToplami: s.maliyetToplami, navlunBelgeNo: s.navlunBelgeNo, aciklama: s.aciklama, olusturmaZamani: s.olusturmaZamani,
      duraklar, masraflar: s.masraflar, olaylar: s.olaylar, yukleme, navlun, maliyet, kmGercek: s.bitisKm != null && s.baslangicKm != null ? km : null,
      ilerleme: { durak: duraklar.length, teslim: duraklar.filter((x) => x.durum === 'teslim_edildi').length, edilemedi: duraklar.filter((x) => x.durum === 'teslim_edilemedi').length,
        sapmalar: duraklar.map((x) => zamanSapmasiDk(x.planlananVaris, x.teslimZamani)) },
      sonKonum: sonKonum ? { enlem: sonKonum.enlem!, boylam: sonKonum.boylam!, zaman: sonKonum.zaman } : null,
    };
  };
  const tarihGecerli = (t?: string | null) => !t || /^\d{4}-\d{2}-\d{2}$/.test(t);

  // ---------------------------------------------------------------- Örnek veri
  /** Örnek depo adresleri, şoförler, araç ayrıntıları ve tarife; bir kez kurulur. */
  const kur = (): boolean => {
    if (D().wmsLokasyonlar) return false;
    const f = 'f-merkez';
    const ana = depo('d-ana');
    if (!ana) { D().wmsLokasyonlar = []; return true; }
    Object.assign(ana, { enlem: ana.enlem ?? 41.0, boylam: ana.boylam ?? 29.12, il: ana.il ?? 'İstanbul' });
    const sg = depo('d-soguk'); if (sg) Object.assign(sg, { enlem: sg.enlem ?? 41.0, boylam: sg.boylam ?? 29.12, il: sg.il ?? 'İstanbul' });
    const lok: DLok[] = [];
    for (const k of [1, 2]) for (const r of [1, 2, 3]) for (const s of [1, 2]) {
      const a = { bolge: 'A', koridor: String(k).padStart(2, '0'), raf: String(r).padStart(2, '0'), seviye: String(s) };
      lok.push({ id: yeniId(), firmaId: f, depoId: 'd-ana', kod: lokasyonKodu(a), ...a, goz: null, tip: s === 1 ? 'raf' : 'raf', kapasite: s === 1 ? 600 : 2000,
        karisikUrun: false, toplamaSirasi: null, aktif: true });
    }
    for (const [kod, tip] of [['KABUL', 'kabul'], ['SEVK', 'sevk'], ['KRNT', 'karantina']] as const) {
      lok.push({ id: yeniId(), firmaId: f, depoId: 'd-ana', kod, bolge: kod, koridor: null, raf: null, seviye: null, goz: null, tip, kapasite: null, karisikUrun: true, toplamaSirasi: null, aktif: true });
    }
    D().wmsLokasyonlar = lok;
    D().wmsLokasyonUrun = [];
    // Ana depodaki stoğun bir kısmı gözlere yerleşik başlar; kalan "yerleşmemiş" görünür.
    const stoklu = (D().urunler as any[]).map((u) => ({ u, m: y.bakiye('d-ana', u.id) })).filter((x) => x.m > 0).slice(0, 4);
    stoklu.forEach(({ u, m }, i) => {
      const l = lok[i * 2];
      const miktar = Math.min(Math.floor(m * 0.6), l.kapasite ?? m);
      if (miktar > 0) wmsYaz(f, { depoId: 'd-ana', lokasyonId: l.id, urunId: u.id, miktar, tur: 'yerlestirme', aciklama: 'Açılış yerleşimi' });
      if (i === 0) D().wmsLokasyonUrun!.push({ lokasyonId: l.id, firmaId: f, urunId: u.id, asgari: Math.round(miktar / 2), azami: l.kapasite ?? miktar });
    });
    // Navlun ve kapasite hesabı için örnek ürün ölçüleri (yalnızca boş olanlara).
    const olculer: Record<string, { agirlikKg: number; enCm: number; boyCm: number; yukseklikCm: number }> = {
      u1: { agirlikKg: 0.13, enCm: 11, boyCm: 11, yukseklikCm: 1.5 }, u2: { agirlikKg: 0.08, enCm: 11, boyCm: 11, yukseklikCm: 6 },
      u3: { agirlikKg: 0.02, enCm: 8, boyCm: 8, yukseklikCm: 0.3 }, u4: { agirlikKg: 1, enCm: 20, boyCm: 30, yukseklikCm: 5 },
      u5: { agirlikKg: 0.03, enCm: 12, boyCm: 12, yukseklikCm: 7 },
    };
    for (const [id, o] of Object.entries(olculer)) {
      const u = urun(id);
      if (u && !u.eticaret?.agirlikKg && !u.eticaret?.enCm) u.eticaret = { ...(u.eticaret ?? {}), ...o };
    }
    const b = y.bugun(); const ileri = (gun: number) => { const t = new Date(`${b}T12:00:00`); t.setDate(t.getDate() + gun); return t.toISOString().slice(0, 10); };
    D().tmsSoforler = [
      { id: 'sf1', firmaId: f, adSoyad: 'Mehmet Demir', tckn: '10000000146', telefon: '0532 100 10 10', ehliyetSinifi: 'C', ehliyetNo: 'A123456', ehliyetBitis: ileri(900),
        srcBitis: ileri(400), psikoteknikBitis: ileri(20), gunlukHarcirah: 450, aktif: true },
      { id: 'sf2', firmaId: f, adSoyad: 'Hasan Yıldız', tckn: null, telefon: '0533 200 20 20', ehliyetSinifi: 'B', ehliyetNo: 'B654321', ehliyetBitis: ileri(1200),
        srcBitis: null, psikoteknikBitis: null, gunlukHarcirah: 400, aktif: true },
    ];
    const a1 = arac('a1'); if (a1) Object.assign(a1, { tip: 'Frigorifik kamyonet', sahiplik: 'oz', kapasiteM3: 12, kapasitePalet: 4, yakitTuketimi: 12, km: 84250,
      muayeneBitis: ileri(160), sigortaBitis: ileri(25), kaskoBitis: ileri(200), sogutmali: true, soforId: 'sf1' });
    const a2 = arac('a2'); if (a2) Object.assign(a2, { tip: 'Panelvan', sahiplik: 'oz', kapasiteM3: 8, kapasitePalet: 2, yakitTuketimi: 9, km: 51200,
      muayeneBitis: ileri(300), sigortaBitis: ileri(120), kaskoBitis: null, sogutmali: false, soforId: 'sf2' });
    D().tmsTarifeler = [{ id: 'tr1', firmaId: f, ad: 'Şehirlerarası parsiyel', taseronCariId: null, sabitUcret: 750, kmUcreti: 18, kgUcreti: 0.6, desiUcreti: 0, durakUcreti: 150, asgariUcret: 1500, aktif: true }];
    D().tmsAyar = { [f]: { ...TMS_VARSAYILAN, yakitFiyati: 46.5 } };
    D().tmsSeferler = [];
    D().wmsGorevler = [];
    return true;
  };

  // ---------------------------------------------------------------- API
  const api: LojistikApi = {
    // ============================================================ WMS
    async wmsLokasyonlar(firmaId, depoId) {
      izin(firmaId, 'stok.oku');
      const b = bakiyeler({ firmaId });
      return bekle(lokasyonlar().filter((l) => l.firmaId === firmaId && (!depoId || l.depoId === depoId)).map((l): Lokasyon => {
        const su = sabitler().find((s) => s.lokasyonId === l.id); const u = su ? urun(su.urunId) : undefined;
        const ic = b.filter((x) => x.lokasyonId === l.id);
        const { firmaId: _f, ...v } = l;
        return { ...v, depoAdi: depo(l.depoId)?.ad ?? '', miktar: y3(ic.reduce((t, x) => t + x.miktar, 0)), urunSayisi: new Set(ic.filter((x) => x.miktar > 0).map((x) => x.urunId)).size,
          sabitUrunId: su?.urunId ?? null, sabitUrunKodu: u?.kod ?? null, sabitUrunAdi: u?.ad ?? null, sabitAsgari: su?.asgari ?? null, sabitAzami: su?.azami ?? null };
      }).sort((a, z) => (depo(a.depoId)?.kod ?? '').localeCompare(depo(z.depoId)?.kod ?? '') || a.kod.localeCompare(z.kod)));
    },
    async wmsLokasyonKaydet(firmaId, g, id) {
      izin(firmaId, 'stok.yaz');
      if (!g.bolge?.trim()) throw hata(400, 'gecersiz_girdi', 'Bölge girilmeli.');
      const temiz = (v?: string) => (v?.trim() ? v.trim() : null);
      const adres = { bolge: g.bolge.trim().toLocaleUpperCase('tr'), koridor: temiz(g.koridor), raf: temiz(g.raf), seviye: temiz(g.seviye), goz: temiz(g.goz) };
      const kod = (temiz(g.kod) ?? lokasyonKodu(adres)).toLocaleUpperCase('tr');
      if (!lokasyonKoduGecerli(kod)) throw hata(400, 'gecersiz_girdi', 'Lokasyon kodu yalnızca harf, rakam ve tire içerebilir (ör. A-01-02-3).');
      depoDenetle(firmaId, g.depoId);
      if (lokasyonlar().some((l) => l.depoId === g.depoId && l.kod === kod && l.id !== id)) throw hata(409, 'cakisma', `${kod} kodlu lokasyon bu depoda zaten var.`);
      const deger = { depoId: g.depoId, kod, ...adres, tip: g.tip, kapasite: g.kapasite || null, karisikUrun: g.karisikUrun, toplamaSirasi: g.toplamaSirasi ?? null, aktif: g.aktif };
      if (id) {
        const l = lokasyonGetir(firmaId, id);
        if (l.depoId !== g.depoId) throw hata(400, 'gecersiz_girdi', 'Lokasyonun deposu değiştirilemez.');
        const m = y3(bakiyeler({ lokasyonId: id }).reduce((t, x) => t + x.miktar, 0));
        if (m > 0 && !g.aktif) throw hata(409, 'gecersiz_durum', `${l.kod} gözünde ${m} birim mal var; boşaltmadan pasife alınamaz.`);
        if (m > 0 && g.kapasite != null && g.kapasite < m) throw hata(409, 'gecersiz_durum', `Gözde ${m} birim var; kapasite bundan küçük olamaz.`);
        Object.assign(l, deger);
      } else lokasyonlar().push({ id: yeniId(), firmaId, ...deger });
      kaydet();
      return bekle({ tamam: true });
    },
    async wmsTopluLokasyon(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      depoDenetle(firmaId, g.depoId);
      let adresler;
      try { adresler = topluLokasyonlar({ ...g, hane: g.hane ?? 2 }); } catch (e) { throw hata(400, 'gecersiz_girdi', (e as Error).message); }
      const mevcut = new Set(lokasyonlar().filter((l) => l.depoId === g.depoId).map((l) => l.kod));
      const yeni = adresler.map((a) => ({ ...a, kod: lokasyonKodu(a) })).filter((a) => !mevcut.has(a.kod));
      for (const a of yeni) {
        lokasyonlar().push({ id: yeniId(), firmaId, depoId: g.depoId, kod: a.kod, bolge: a.bolge, koridor: a.koridor ?? null, raf: a.raf ?? null, seviye: a.seviye ?? null,
          goz: a.goz ?? null, tip: g.tip, kapasite: g.kapasite || null, karisikUrun: g.karisikUrun, toplamaSirasi: null, aktif: true });
      }
      kaydet();
      return bekle({ eklenen: yeni.length, mevcut: adresler.length - yeni.length });
    },
    async wmsSabitUrun(firmaId, lokasyonId, g) {
      izin(firmaId, 'stok.yaz');
      const l = lokasyonGetir(firmaId, lokasyonId);
      if (!DEPOLAMA_TIPLERI.includes(l.tip)) throw hata(400, 'gecersiz_girdi', 'Yalnızca raf ve zemin gözleri bir ürüne ayrılabilir.');
      if (g.urunId && (g.azami == null || g.asgari > g.azami)) throw hata(400, 'gecersiz_girdi', 'Azami miktar girilmeli ve asgariden küçük olmamalı.');
      if (g.urunId) {
        if (!urun(g.urunId)) throw hata(404, 'bulunamadi', 'Ürün bulunamadı.');
        if (bakiyeler({ lokasyonId }).some((b) => b.urunId !== g.urunId && b.miktar > 0)) throw hata(409, 'gecersiz_durum', `${l.kod} gözünde başka ürün var; önce boşaltın.`);
      }
      D().wmsLokasyonUrun = sabitler().filter((s) => s.lokasyonId !== lokasyonId);
      if (g.urunId) sabitler().push({ lokasyonId, firmaId, urunId: g.urunId, asgari: g.asgari, azami: g.azami! });
      kaydet();
      return bekle({ tamam: true });
    },
    async wmsStok(firmaId, f = {}) {
      izin(firmaId, 'stok.oku');
      const b = bakiyeler({ firmaId, depoId: f.depoId, lokasyonId: f.lokasyonId, urunId: f.urunId });
      return bekle(b.map((x): LokasyonStogu => {
        const l = lokasyonlar().find((z) => z.id === x.lokasyonId); const u = urun(x.urunId);
        const sv = l?.tip === 'sevk' ? sevkiyatBekleyeniAnahtar(x) : null;
        return { depoId: x.depoId, depoAdi: depo(x.depoId)?.ad ?? '', lokasyonId: x.lokasyonId, lokasyonKodu: l?.kod ?? '', lokasyonTipi: l?.tip ?? 'raf', urunId: x.urunId,
          urunKodu: u?.kod ?? '', urunAdi: u?.ad ?? '', birim: u?.birim ?? '', lotNo: x.lotNo || null, skt: x.skt, seriNo: x.seriNo || null, miktar: x.miktar, sevkiyatId: sv };
      }).sort((a, z) => a.lokasyonKodu.localeCompare(z.lokasyonKodu) || a.urunKodu.localeCompare(z.urunKodu) || (a.skt ?? '9').localeCompare(z.skt ?? '9')));
    },
    async wmsMutabakat(firmaId, depoId) {
      izin(firmaId, 'stok.oku');
      depoDenetle(firmaId, depoId);
      const idler = new Set<string>([...(D().hareketler as any[]).filter((h) => h.depoId === depoId).map((h) => h.urunId), ...hareketler().filter((h) => h.depoId === depoId).map((h) => h.urunId)]);
      return bekle([...idler].map((uid) => {
        const u = urun(uid); const dm = y3(y.bakiye(depoId, uid)); const lm = lokasyonToplami(depoId, uid);
        return { urunId: uid, urunKodu: u?.kod ?? '', urunAdi: u?.ad ?? '', birim: u?.birim ?? '', rafReyon: u?.rafReyon ?? null, depoMiktari: dm, lokasyonMiktari: lm, fark: y3(dm - lm) };
      }).filter((x) => Math.abs(x.fark) > 1e-9).sort((a, z) => a.urunKodu.localeCompare(z.urunKodu)));
    },
    async wmsHareketler(firmaId, f = {}) {
      izin(firmaId, 'stok.oku');
      return bekle(hareketler().filter((h) => h.firmaId === firmaId && (!f.depoId || h.depoId === f.depoId) && (!f.lokasyonId || h.lokasyonId === f.lokasyonId)
        && (!f.urunId || h.urunId === f.urunId) && (!f.gorevId || h.gorevId === f.gorevId))
        .slice(-1000).reverse().map((h): WmsHareket => {
          const u = urun(h.urunId);
          return { id: h.id, zaman: h.zaman, tur: h.tur, depoId: h.depoId, lokasyonKodu: lokasyonlar().find((l) => l.id === h.lokasyonId)?.kod ?? '', urunId: h.urunId,
            urunKodu: u?.kod ?? '', urunAdi: u?.ad ?? '', lotNo: h.lotNo || null, skt: h.skt, seriNo: h.seriNo || null, miktar: h.miktar,
            gorevNo: gorevler().find((g) => g.id === h.gorevId)?.no ?? null, sevkiyatNo: h.sevkiyatId ? sevkiyat(h.sevkiyatId)?.no ?? null : null,
            irsaliyeNo: irsaliye(h.irsaliyeId)?.no ?? null, aciklama: h.aciklama, kullanici: h.kullanici };
        }));
    },
    async wmsBarkod(firmaId, depoId, kod0) {
      izin(firmaId, 'stok.oku');
      const ham = kod0.trim();
      if (!ham) throw hata(400, 'gecersiz_girdi', 'Barkod boş.');
      const kod = ham.toLocaleUpperCase('tr');
      const l = lokasyonlar().find((x) => x.depoId === depoId && x.kod === kod);
      if (l) return bekle({ tur: 'lokasyon' as const, lokasyon: { id: l.id, kod: l.kod, tip: l.tip, aktif: l.aktif } });
      const gs1 = gs1Coz(ham);
      const urunBul = (b: string) => (D().urunler as any[]).find((u) => (u.ortak || u.sahipFirmaId === firmaId) && u.aktif !== false
        && (u.barkod === b || u.kod === b || (u.barkodlar ?? []).some((x: any) => x?.barkod === b) || (u.varyantlar ?? []).some((v: any) => v?.barkod === b)));
      const u = urunBul(gs1?.barkod ?? ham) ?? (gs1?.gtin ? urunBul(gs1.gtin) : undefined);
      if (u) return bekle({ tur: 'urun' as const, urun: { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, lotTakibi: !!u.lotTakibi, sktTakibi: !!u.sktTakibi, seriTakibi: !!u.seriTakibi },
        lotNo: gs1?.lot ?? null, skt: gs1?.skt ?? null, seriNo: gs1?.seri ?? null, miktar: gs1?.miktar ?? null });
      const s = bakiyeler({ depoId }).find((b) => b.seriNo === ham && b.miktar > 0);
      if (s) {
        const su = urun(s.urunId);
        return bekle({ tur: 'seri' as const, seriNo: ham, urunId: s.urunId, urunKodu: su?.kod ?? '', urunAdi: su?.ad ?? '', lokasyonId: s.lokasyonId,
          lokasyonKodu: lokasyonlar().find((x) => x.id === s.lokasyonId)?.kod ?? '', lotNo: s.lotNo || null, skt: s.skt });
      }
      throw hata(404, 'bulunamadi', `"${ham}" ne lokasyon ne de ürün barkodu olarak bulunamadı.`);
    },
    async wmsMalKabulListesi(firmaId, f = {}) {
      izin(firmaId, 'stok.oku');
      return bekle(((D().irsaliyeler ?? []) as any[]).filter((i) => i.firmaId === firmaId && !i.iptal && kabulTuru(i) && (!f.depoId || i.depoId === f.depoId)).map((i) => {
        const g = gorevler().find((x) => x.irsaliyeId === i.id && x.durum !== 'iptal');
        return { id: i.id, no: i.no, yon: i.yon, evrakTuru: evrakTuru(i), tarih: i.tarih, belgeNo: i.belgeNo, depoId: i.depoId, depoAdi: depo(i.depoId)?.ad ?? '',
          cariUnvan: cari(i.cariId)?.unvan ?? '', satirSayisi: i.satirlar.length, toplamMiktar: y3(i.satirlar.reduce((t: number, x: any) => t + x.miktar, 0)),
          gorevId: g?.id ?? null, gorevNo: g?.no ?? null, gorevDurumu: g?.durum ?? null };
      }).filter((x) => f.hepsi || !x.gorevId || ['acik', 'devam'].includes(x.gorevDurumu!)).sort((a, z) => z.tarih.localeCompare(a.tarih) || z.no.localeCompare(a.no)).slice(0, 300));
    },
    async wmsMalKabulDetay(firmaId, irsaliyeId) {
      izin(firmaId, 'stok.oku');
      const i = irsaliye(irsaliyeId);
      if (!i || i.firmaId !== firmaId) throw hata(404, 'bulunamadi', 'İrsaliye bulunamadı.');
      const top = new Map<string, number>();
      for (const x of i.satirlar) top.set(x.urunId, y3((top.get(x.urunId) ?? 0) + x.miktar));
      return bekle({ id: i.id, no: i.no, tarih: i.tarih, depoId: i.depoId, depoAdi: depo(i.depoId)?.ad ?? '', cariUnvan: cari(i.cariId)?.unvan ?? '', belgeNo: i.belgeNo,
        satirlar: [...top].map(([uid, m]) => { const u = urun(uid); return { urunId: uid, urunKodu: u?.kod ?? '', urunAdi: u?.ad ?? '', birim: u?.birim ?? '', barkod: u?.barkod ?? null,
          lotTakibi: !!u?.lotTakibi, sktTakibi: !!u?.sktTakibi, seriTakibi: !!u?.seriTakibi, miktar: m }; }) });
    },
    async wmsMalKabul(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        const i = irsaliye(g.irsaliyeId);
        if (!i || i.firmaId !== firmaId) throw hata(404, 'bulunamadi', 'İrsaliye bulunamadı.');
        if (i.iptal) throw hata(409, 'gecersiz_durum', 'İptal edilmiş irsaliyenin mal kabulü yapılmaz.');
        if (!kabulTuru(i)) throw hata(400, 'gecersiz_girdi', 'Mal kabul yalnızca alış ve satış iade irsaliyelerinden yapılır.');
        const var_ = gorevler().find((x) => x.irsaliyeId === i.id && x.durum !== 'iptal');
        if (var_) throw hata(409, 'cakisma', `Bu irsaliyenin mal kabulü zaten yapıldı (${var_.no}).`);
        const beklenen = new Map<string, number>();
        for (const x of i.satirlar) beklenen.set(x.urunId, y3((beklenen.get(x.urunId) ?? 0) + x.miktar));
        const kalemler: WmsKalem[] = (g.satirlar ?? [...beklenen].map(([urunId, miktar]) => ({ urunId, miktar }))).filter((k) => k.miktar > 0);
        if (!kalemler.length) throw hata(400, 'gecersiz_girdi', 'Kabul edilecek satır yok.');
        const tekrar = tekrarlananSeriler(kalemler);
        if (tekrar.length) throw hata(400, 'gecersiz_girdi', `Aynı seri numarası iki kez okutuldu: ${tekrar.join(', ')}`);
        const sayilan = new Map<string, number>();
        for (const k of kalemler) {
          if (!beklenen.has(k.urunId)) throw hata(400, 'gecersiz_girdi', 'İrsaliyede olmayan ürün kabul edilemez.');
          const h = takipHatasi(urunTakip(k.urunId), k);
          if (h) throw hata(400, 'gecersiz_girdi', h);
          sayilan.set(k.urunId, y3((sayilan.get(k.urunId) ?? 0) + k.miktar));
        }
        for (const [u, m] of sayilan) {
          if (m > (beklenen.get(u) ?? 0) + 1e-9) throw hata(400, 'gecersiz_girdi', `${urun(u)?.ad}: irsaliyede ${beklenen.get(u)} var, ${m} kabul edilemez. Fazla gelen mal için ayrı irsaliye girin.`);
          yerlesmemisYeterli(i.depoId, u, m);
        }
        let kabulLok = g.lokasyonId;
        if (kabulLok) {
          const l = lokasyonGetir(firmaId, kabulLok);
          if (l.depoId !== i.depoId || !l.aktif) throw hata(400, 'gecersiz_girdi', 'Mal kabul alanı irsaliyenin deposunda ve aktif olmalı.');
        } else kabulLok = ozelLokasyon(firmaId, i.depoId, 'kabul');
        const gv = gorevAc(firmaId, { depoId: i.depoId, tur: 'yerlestirme', irsaliyeId: i.id, atanan: g.atanan, aciklama: `${i.no} mal kabulü` });
        for (const k of kalemler) {
          wmsYaz(firmaId, { depoId: i.depoId, lokasyonId: kabulLok, urunId: k.urunId, lotNo: k.lotNo, skt: k.skt, seriNo: k.seriNo, miktar: k.miktar, tur: 'kabul',
            gorevId: gv.id, irsaliyeId: i.id, aciklama: `${i.no} mal kabul` });
        }
        satirlariYaz(gv, yerlestirmeSatirlari(i.depoId, kalemler.map((k) => ({ ...k, kaynak: kabulLok }))));
        const farklar = [...beklenen].map(([u, m]) => ({ urunId: u, beklenen: m, sayilan: sayilan.get(u) ?? 0 })).filter((x) => Math.abs(x.beklenen - x.sayilan) > 1e-9);
        return { ...gorevDetay(firmaId, gv.id), kabulFarklari: farklar };
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsGorevler(firmaId, f = {}) {
      izin(firmaId, 'stok.oku');
      const turler = f.tur?.split(','); const durumlar = f.durum?.split(',');
      return bekle(gorevler().filter((g) => g.firmaId === firmaId && (!turler || turler.includes(g.tur)) && (!durumlar || durumlar.includes(g.durum)) && (!f.depoId || g.depoId === f.depoId))
        .sort((a, z) => Number(['acik', 'devam'].includes(z.durum)) - Number(['acik', 'devam'].includes(a.durum)) || a.oncelik - z.oncelik || z.olusturmaZamani.localeCompare(a.olusturmaZamani))
        .slice(0, 500).map((g) => ({ id: g.id, no: g.no, tur: g.tur, durum: g.durum, depoId: g.depoId, depoAdi: depo(g.depoId)?.ad ?? '', oncelik: g.oncelik, atanan: g.atanan,
          aciklama: g.aciklama, irsaliyeNo: irsaliye(g.irsaliyeId)?.no ?? null, olusturmaZamani: g.olusturmaZamani, tamamlanmaZamani: g.tamamlanmaZamani,
          satirSayisi: g.satirlar.length, tamamSatir: g.satirlar.filter((s) => s.durum !== 'bekliyor').length, miktar: y3(g.satirlar.reduce((t, s) => t + s.miktar, 0)),
          sevkiyatlar: g.sevkiyatIdler.map((i) => sevkiyat(i)?.no).filter(Boolean).sort().join(', ') || null })));
    },
    async wmsGorev(firmaId, id) {
      izin(firmaId, 'stok.oku');
      return bekle(gorevDetay(firmaId, id));
    },
    async wmsGorevGuncelle(firmaId, id, g) {
      izin(firmaId, 'stok.yaz');
      const gv = gorevGetir(firmaId, id);
      acikGerekli(gv);
      gv.atanan = g.atanan?.trim() || null;
      if (g.oncelik) gv.oncelik = g.oncelik;
      if (g.aciklama?.trim()) gv.aciklama = g.aciklama.trim();
      kaydet();
      return bekle(gorevDetay(firmaId, id));
    },
    async wmsYerlestirmeGorevi(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        depoDenetle(firmaId, g.depoId);
        if (!g.satirlar.length) throw hata(400, 'gecersiz_girdi', 'Yerleştirilecek satır yok.');
        const tekrar = tekrarlananSeriler(g.satirlar);
        if (tekrar.length) throw hata(400, 'gecersiz_girdi', `Aynı seri numarası iki kez girildi: ${tekrar.join(', ')}`);
        const toplam = new Map<string, number>();
        for (const k of g.satirlar) {
          if (!(k.miktar > 0)) throw hata(400, 'gecersiz_girdi', 'Miktar sıfırdan büyük olmalı.');
          const h = takipHatasi(urunTakip(k.urunId), k);
          if (h) throw hata(400, 'gecersiz_girdi', h);
          toplam.set(k.urunId, y3((toplam.get(k.urunId) ?? 0) + k.miktar));
        }
        for (const [u, m] of toplam) yerlesmemisYeterli(g.depoId, u, m);
        const gv = gorevAc(firmaId, { depoId: g.depoId, tur: 'yerlestirme', atanan: g.atanan, aciklama: 'Yerleşmemiş stoğun yerleştirilmesi' });
        satirlariYaz(gv, yerlestirmeSatirlari(g.depoId, g.satirlar));
        return gorevDetay(firmaId, gv.id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsToplanacak(firmaId, depoId) {
      izin(firmaId, 'stok.oku');
      const gorevli = new Set(gorevler().filter((g) => ['acik', 'devam'].includes(g.durum)).flatMap((g) => g.sevkiyatIdler));
      return bekle((D().sevkiyatlar as any[]).filter((sv) => sv.firmaId === firmaId && sv.durum === 'planlandi' && (!depoId || sv.depoId === depoId) && !gorevli.has(sv.id))
        .sort((a, z) => a.planTarihi.localeCompare(z.planTarihi) || a.sira - z.sira)
        .map((sv) => ({ id: sv.id, no: sv.no, planTarihi: sv.planTarihi, depoId: sv.depoId, depoAdi: sv.depoAdi, cariUnvan: sv.cariUnvan, siparisNo: sv.siparisNo,
          satirSayisi: sv.satirlar.length, toplamMiktar: y3(sv.satirlar.reduce((t: number, x: any) => t + x.miktar, 0)) })));
    },
    async wmsToplamaGorevi(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        const ids = [...new Set(g.sevkiyatIdler)];
        if (!ids.length) throw hata(400, 'gecersiz_girdi', 'En az bir sevkiyat seçin.');
        const svler = ids.map((i) => sevkiyat(i));
        if (svler.some((sv) => !sv || sv.firmaId !== firmaId)) throw hata(404, 'bulunamadi', 'Sevkiyat bulunamadı.');
        svler.sort((a, z) => a.planTarihi.localeCompare(z.planTarihi) || a.sira - z.sira);
        const depoId = svler[0].depoId as string;
        if (svler.some((sv) => sv.depoId !== depoId)) throw hata(400, 'gecersiz_girdi', 'Tek toplama görevindeki sevkiyatlar aynı depodan olmalı.');
        for (const sv of svler) {
          if (sv.durum !== 'planlandi') throw hata(409, 'gecersiz_durum', `${sv.no} toplama için uygun durumda değil.`);
          baglanti.toplamaEngeli(sv.id);
        }
        const stok = tahsisStogu(depoId);
        const yeni: SatirGirdisi[] = [];
        for (const sv of svler) for (const x of sv.satirlar) {
          const urunStogu = stok.filter((s) => s.urunId === x.urunId);
          const t = toplamaTahsisi(x.miktar, urunStogu, y.bugun());
          for (const a of t.satirlar) {
            yeni.push({ urunId: x.urunId, lotNo: a.lotNo, skt: a.skt, seriNo: a.seriNo, kaynak: a.lokasyonId, miktar: a.miktar, sevkiyatSatirId: x.id, kod: a.kod,
              toplamaSirasi: urunStogu.find((s) => s.lokasyonId === a.lokasyonId)?.toplamaSirasi });
            const s = urunStogu.find((s) => s.lokasyonId === a.lokasyonId && s.lotNo === a.lotNo && s.seriNo === a.seriNo)!;
            s.ayrilan = (s.ayrilan ?? 0) + a.miktar;
          }
          if (t.eksik > 0) yeni.push({ urunId: x.urunId, kaynak: null, miktar: t.eksik, sevkiyatSatirId: x.id, kod: null });
        }
        const gv = gorevAc(firmaId, { depoId, tur: 'toplama', atanan: g.atanan, oncelik: g.oncelik,
          aciklama: svler.length > 1 ? `Dalga toplama: ${svler.length} sevkiyat` : `${svler[0].no} toplama` });
        gv.sevkiyatIdler = svler.map((sv) => sv.id);
        satirlariYaz(gv, yurumeSirasinaDiz(yeni));
        return gorevDetay(firmaId, gv.id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsSayimGorevi(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        depoDenetle(firmaId, g.depoId);
        const bolge = g.bolge?.trim().toLocaleUpperCase('tr');
        const lok = lokasyonlar().filter((l) => l.depoId === g.depoId && l.aktif && (!g.lokasyonIdler?.length || g.lokasyonIdler.includes(l.id)) && (!bolge || l.bolge === bolge));
        if (!lok.length) throw hata(400, 'gecersiz_girdi', 'Sayılacak lokasyon bulunamadı.');
        const b = lok.flatMap((l) => bakiyeler({ lokasyonId: l.id }).filter((x) => x.miktar > 0 && (!g.urunId || x.urunId === g.urunId)).map((x) => ({ ...x, l })));
        if (!b.length && g.urunId) throw hata(400, 'gecersiz_girdi', 'Seçilen ürün bu lokasyonlarda yok.');
        const gv = gorevAc(firmaId, { depoId: g.depoId, tur: 'sayim', korSayim: g.korSayim, stogaYansit: g.stogaYansit, atanan: g.atanan,
          aciklama: bolge ? `${bolge} bölgesi sayımı` : `${lok.length} lokasyon sayımı` });
        satirlariYaz(gv, yurumeSirasinaDiz(b.map((x) => ({ urunId: x.urunId, lotNo: x.lotNo, skt: x.skt, seriNo: x.seriNo, kaynak: x.lokasyonId, miktar: x.miktar, sistem: x.miktar,
          kod: x.l.kod, toplamaSirasi: x.l.toplamaSirasi }))));
        return gorevDetay(firmaId, gv.id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsSayimGir(firmaId, id, satirlar) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        const gv = gorevGetir(firmaId, id);
        acikGerekli(gv);
        if (gv.tur !== 'sayim') throw hata(400, 'gecersiz_girdi', 'Bu bir sayım görevi değil.');
        for (const s of satirlar) {
          if (!(s.sayilan >= 0)) throw hata(400, 'gecersiz_girdi', 'Sayılan miktar sıfır ya da daha büyük olmalı.');
          if (s.satirId) {
            const x = gv.satirlar.find((z) => z.id === s.satirId);
            if (!x) throw hata(404, 'bulunamadi', 'Görev satırı bulunamadı.');
            Object.assign(x, { sayilan: s.sayilan, gerceklesen: s.sayilan, durum: 'tamam', islemZamani: simdi() });
          } else {
            if (!s.lokasyonId || !s.urunId) throw hata(400, 'gecersiz_girdi', 'Bulunan mal için lokasyon ve ürün okutulmalı.');
            const l = lokasyonGetir(firmaId, s.lokasyonId);
            if (l.depoId !== gv.depoId) throw hata(400, 'gecersiz_girdi', 'Lokasyon görevin deposunda değil.');
            const u = urunTakip(s.urunId);
            if (s.sayilan > 0) { const h = takipHatasi(u, { ...s, miktar: u.seriTakibi ? 1 : s.sayilan }); if (h) throw hata(400, 'gecersiz_girdi', h); }
            gv.satirlar.push({ id: yeniId(), sira: gv.satirlar.length + 1, urunId: s.urunId, lotNo: s.lotNo || null, skt: s.skt || null, seriNo: s.seriNo || null, kaynak: s.lokasyonId,
              hedef: null, miktar: 0, gerceklesen: s.sayilan, sistem: 0, sayilan: s.sayilan, sevkiyatSatirId: null, durum: 'tamam', islemZamani: simdi() });
          }
        }
        basla(gv);
        return gorevDetay(firmaId, id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsSatirOnay(firmaId, id, satirId, g) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        const gv = gorevGetir(firmaId, id);
        acikGerekli(gv);
        if (gv.tur === 'sayim') throw hata(400, 'gecersiz_girdi', 'Sayım satırları sayım girişinden kaydedilir.');
        const s = gv.satirlar.find((x) => x.id === satirId);
        if (!s) throw hata(404, 'bulunamadi', 'Görev satırı bulunamadı.');
        if (s.durum !== 'bekliyor') throw hata(409, 'gecersiz_durum', 'Bu satır zaten kapandı.');
        const u = urunTakip(s.urunId);
        if (!(g.miktar > 0)) throw hata(400, 'gecersiz_girdi', 'Miktar sıfırdan büyük olmalı.');
        const kalan = y3(s.miktar - s.gerceklesen);
        if (g.miktar > kalan + 1e-9) throw hata(400, 'gecersiz_girdi', `${u.ad} için en fazla ${kalan} onaylanabilir.`);
        let lot = g.lotNo || s.lotNo; const seri = g.seriNo || s.seriNo; let skt = g.skt || s.skt;
        const ortak = { depoId: gv.depoId, urunId: s.urunId, gorevId: gv.id, gorevSatirId: s.id };
        if (gv.tur === 'toplama') {
          const kaynak = g.lokasyonId ?? s.kaynak;
          if (kaynak) {
            const l = lokasyonGetir(firmaId, kaynak);
            if (l.depoId !== gv.depoId) throw hata(400, 'gecersiz_girdi', 'Okutulan göz görevin deposunda değil.');
            if (kaynak !== s.kaynak || (g.lotNo && g.lotNo !== s.lotNo)) {
              const b = bakiyeler({ lokasyonId: kaynak, urunId: s.urunId }).filter((x) => x.miktar > 0 && (!g.lotNo || x.lotNo === g.lotNo) && (!seri || x.seriNo === seri))
                .sort((a, z) => (a.skt ?? '9').localeCompare(z.skt ?? '9'))[0];
              if (!b) throw hata(409, 'yetersiz_stok', `${l.kod} gözünde ${u.ad} yok.`);
              lot = b.lotNo || null; skt = b.skt;
            }
            wmsYaz(firmaId, { ...ortak, lokasyonId: kaynak, lotNo: lot, skt, seriNo: seri, miktar: -g.miktar, tur: 'toplama' });
          } else yerlesmemisYeterli(gv.depoId, s.urunId, g.miktar);
          const sevk = ozelLokasyon(firmaId, gv.depoId, 'sevk');
          wmsYaz(firmaId, { ...ortak, lokasyonId: sevk, lotNo: lot, skt, seriNo: seri, miktar: g.miktar, tur: 'toplama', sevkiyatId: sevkiyatSatiri(s.sevkiyatSatirId)?.sv.id ?? null });
          Object.assign(s, { kaynak: kaynak ?? null, lotNo: lot, skt, seriNo: seri });
        } else {
          const hedef = g.lokasyonId ?? s.hedef;
          if (!hedef) throw hata(400, 'gecersiz_girdi', 'Hedef gözü okutun.');
          const [hl] = yerlestirmeLokasyonlari(gv.depoId, [hedef]);
          if (!hl) throw hata(400, 'gecersiz_girdi', 'Okutulan göz görevin deposunda değil.');
          if (hedef === s.hedef) hl.gelecek = Math.max(0, (hl.gelecek ?? 0) - kalan);
          if (!DEPOLAMA_TIPLERI.includes(hl.tip) && hl.tip !== 'karantina' && hl.tip !== 'iade') throw hata(400, 'gecersiz_girdi', `${hl.kod} bir depolama gözü değil.`);
          const engel = yerlestirmeEngeli(hl, s.urunId, g.miktar);
          if (engel) throw hata(409, 'gecersiz_durum', engel);
          if (u.seriTakibi && !seri) throw hata(400, 'gecersiz_girdi', `${u.ad} seri numaralı: seri numarasını okutun.`);
          const tur = gv.tur === 'transfer' ? 'transfer' : 'yerlestirme';
          if (s.kaynak) wmsYaz(firmaId, { ...ortak, lokasyonId: s.kaynak, lotNo: lot, skt, seriNo: seri, miktar: -g.miktar, tur });
          else yerlesmemisYeterli(gv.depoId, s.urunId, g.miktar);
          wmsYaz(firmaId, { ...ortak, lokasyonId: hedef, lotNo: lot, skt, seriNo: seri, miktar: g.miktar, tur });
          if (hedef !== s.hedef) {
            if (g.miktar < kalan - 1e-9) {
              s.miktar = y3(s.miktar - g.miktar);
              gv.satirlar.push({ ...s, id: yeniId(), sira: gv.satirlar.length + 1, lotNo: lot, skt, seriNo: seri, hedef, miktar: g.miktar, gerceklesen: g.miktar,
                durum: 'tamam', islemZamani: simdi() });
              basla(gv);
              return gorevDetay(firmaId, gv.id);
            }
            s.hedef = hedef;
          }
        }
        s.gerceklesen = y3(s.gerceklesen + g.miktar);
        s.durum = s.gerceklesen >= s.miktar - 1e-9 ? 'tamam' : 'bekliyor';
        s.islemZamani = simdi();
        basla(gv);
        if (!gv.satirlar.some((x) => x.durum === 'bekliyor')) gorevuKapat(firmaId, gv);
        return gorevDetay(firmaId, gv.id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsGorevTamamla(firmaId, id, g = {}) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        const gv = gorevGetir(firmaId, id);
        acikGerekli(gv);
        if (g.stogaYansit !== undefined && gv.tur === 'sayim') {
          if (g.stogaYansit && !y.izinVar(firmaId, 'stok.yaz')) throw hata(403, 'yasak', 'Stoğa yansıtmak için stok yazma yetkisi gerekir.');
          gv.stogaYansit = g.stogaYansit;
        }
        const bekleyen = gv.satirlar.filter((s) => s.durum === 'bekliyor');
        if (bekleyen.length && !g.eksikKapat) {
          throw hata(409, 'gecersiz_durum', gv.tur === 'sayim' ? `${bekleyen.length} satır sayılmadı. Sayılmayanları farksız kabul etmek için onay verin.`
            : `${bekleyen.length} satır henüz onaylanmadı. Eksik olarak kapatmak için onay verin.`);
        }
        for (const s of bekleyen) s.durum = 'eksik';
        gorevuKapat(firmaId, gv, gv.tur === 'sayim' && !!g.yerlesmemisSifirla);
        return gorevDetay(firmaId, id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsGorevIptal(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        const gv = gorevGetir(firmaId, id);
        acikGerekli(gv);
        const m = new Map<string, { depoId: string; lokasyonId: string; urunId: string; lotNo: string; seriNo: string; skt: string | null; sevkiyatId: string | null; miktar: number }>();
        for (const h of hareketler().filter((x) => x.gorevId === id)) {
          const k = `${h.lokasyonId}|${h.urunId}|${h.lotNo}|${h.seriNo}|${h.sevkiyatId ?? ''}`;
          const b = m.get(k);
          if (b) { b.miktar = y3(b.miktar + h.miktar); if (h.skt && (!b.skt || h.skt < b.skt)) b.skt = h.skt; }
          else m.set(k, { depoId: h.depoId, lokasyonId: h.lokasyonId, urunId: h.urunId, lotNo: h.lotNo, seriNo: h.seriNo, skt: h.skt, sevkiyatId: h.sevkiyatId, miktar: h.miktar });
        }
        // Önce girişler geri alınır (çıkış), sonra çıkışlar (giriş): böylece seri tekilliği korunur.
        for (const x of [...m.values()].filter((v) => Math.abs(v.miktar) > 1e-9).sort((a, z) => z.miktar - a.miktar)) {
          wmsYaz(firmaId, { ...x, miktar: -x.miktar, tur: 'duzeltme', gorevId: id, aciklama: `${gv.no} iptal edildi` });
        }
        gv.durum = 'iptal'; gv.tamamlanmaZamani = simdi();
        return gorevDetay(firmaId, id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsTransfer(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      islem(() => {
        if (g.kaynakLokasyonId === g.hedefLokasyonId) throw hata(400, 'gecersiz_girdi', 'Kaynak ve hedef göz aynı olamaz.');
        if (!(g.miktar > 0)) throw hata(400, 'gecersiz_girdi', 'Miktar sıfırdan büyük olmalı.');
        const k = lokasyonGetir(firmaId, g.kaynakLokasyonId);
        const [h] = yerlestirmeLokasyonlari(k.depoId, [g.hedefLokasyonId]);
        if (!h) throw hata(400, 'gecersiz_girdi', 'Hedef göz aynı depoda olmalı.');
        const engel = yerlestirmeEngeli(h, g.urunId, g.miktar);
        if (engel) throw hata(409, 'gecersiz_durum', engel);
        const son = hareketler().filter((x) => x.lokasyonId === k.id && x.urunId === g.urunId && x.lotNo === (g.lotNo ?? '') && x.seriNo === (g.seriNo ?? '')).at(-1);
        if (k.tip === 'sevk' && son?.sevkiyatId) throw hata(409, 'gecersiz_durum', 'Sevk alanında sevkiyat için bekleyen mal taşınamaz; sevkiyatı iptal edin.');
        const ortak = { depoId: k.depoId, urunId: g.urunId, lotNo: g.lotNo, seriNo: g.seriNo, skt: son?.skt ?? null, tur: 'transfer' as const, aciklama: g.aciklama ?? null };
        wmsYaz(firmaId, { ...ortak, lokasyonId: k.id, miktar: -g.miktar });
        wmsYaz(firmaId, { ...ortak, lokasyonId: h.id, miktar: g.miktar });
      });
      kaydet();
      return bekle({ tamam: true });
    },
    async wmsIkmal(firmaId, depoId) {
      izin(firmaId, 'stok.oku');
      depoDenetle(firmaId, depoId);
      return bekle(ikmalHesapla(depoId));
    },
    async wmsIkmalGorevi(firmaId, depoId, atanan) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        depoDenetle(firmaId, depoId);
        const o = ikmalHesapla(depoId);
        if (!o.length) throw hata(409, 'gecersiz_durum', 'İkmal gereken toplama gözü yok.');
        const gv = gorevAc(firmaId, { depoId, tur: 'transfer', atanan, oncelik: 1, aciklama: `İkmal: ${o.length} toplama gözü` });
        satirlariYaz(gv, yurumeSirasinaDiz(o.flatMap((x) => x.kaynaklar.map((k) => ({ urunId: x.urunId, lotNo: k.lotNo, skt: k.skt, seriNo: k.seriNo, kaynak: k.lokasyonId,
          hedef: x.hedefLokasyonId, miktar: k.miktar, kod: k.kod })))));
        return gorevDetay(firmaId, gv.id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async wmsOzet(firmaId, depoId) {
      izin(firmaId, 'stok.oku');
      const b = bakiyeler({ firmaId, depoId });
      const lok = lokasyonlar().filter((l) => l.firmaId === firmaId && (!depoId || l.depoId === depoId))
        .map((l) => ({ tip: l.tip, aktif: l.aktif, kapasite: l.kapasite, miktar: y3(b.filter((x) => x.lokasyonId === l.id).reduce((t, x) => t + x.miktar, 0)) }));
      const acikGorev: Partial<Record<WmsGorevTuru, number>> = {};
      for (const g of gorevler().filter((g) => g.firmaId === firmaId && ['acik', 'devam'].includes(g.durum) && (!depoId || g.depoId === depoId))) acikGorev[g.tur] = (acikGorev[g.tur] ?? 0) + 1;
      const bugun = y.bugun(); const ileri = new Date(`${bugun}T12:00:00`); ileri.setDate(ileri.getDate() + 30); const s30 = ileri.toISOString().slice(0, 10);
      const sktli = b.filter((x) => x.miktar > 0 && x.skt);
      const wmsDepolar = new Set(lokasyonlar().filter((l) => l.firmaId === firmaId).map((l) => l.depoId));
      let yer = 0; let fazla = 0;
      for (const dId of wmsDepolar) {
        if (depoId && dId !== depoId) continue;
        const idler = new Set<string>([...(D().hareketler as any[]).filter((h) => h.depoId === dId).map((h) => h.urunId), ...hareketler().filter((h) => h.depoId === dId).map((h) => h.urunId)]);
        for (const u of idler) { const f = yerlesmemis(dId, u); if (f > 1e-9) yer++; else if (f < -1e-9) fazla++; }
      }
      const once30 = new Date(`${bugun}T12:00:00`); once30.setDate(once30.getDate() - 30); const o30 = once30.toISOString().slice(0, 10);
      const bekleyenKabul = ((D().irsaliyeler ?? []) as any[]).filter((i) => i.firmaId === firmaId && !i.iptal && kabulTuru(i) && i.tarih >= o30 && (!depoId || i.depoId === depoId)
        && !gorevler().some((g) => g.irsaliyeId === i.id && g.durum !== 'iptal')).length;
      const gorevli = new Set(gorevler().filter((g) => ['acik', 'devam'].includes(g.durum)).flatMap((g) => g.sevkiyatIdler));
      const toplanacak = (D().sevkiyatlar as any[]).filter((sv) => sv.firmaId === firmaId && sv.durum === 'planlandi' && (!depoId || sv.depoId === depoId) && !gorevli.has(sv.id)).length;
      return bekle({ doluluk: dolulukOzeti(lok), acikGorev, sktGecen: sktli.filter((x) => x.skt! < bugun).length, sktYaklasan: sktli.filter((x) => x.skt! >= bugun && x.skt! <= s30).length,
        yerlesmemisUrun: yer, fazlaKayit: fazla, bekleyenKabul, toplanacakSevkiyat: toplanacak });
    },

    // ============================================================ TMS
    async tmsAyar(firmaId) {
      izin(firmaId, 'siparis.oku');
      return bekle(ayar(firmaId));
    },
    async tmsAyarKaydet(firmaId, a) {
      izin(firmaId, 'siparis.yaz');
      if (!(a.yakitFiyati >= 0)) throw hata(400, 'gecersiz_girdi', 'Yakıt fiyatı geçersiz.');
      if (!(a.yolKatsayisi >= 1 && a.yolKatsayisi <= 3)) throw hata(400, 'gecersiz_girdi', 'Yol katsayısı 1 ile 3 arasında olmalı.');
      if (!(a.ortalamaHiz >= 5 && a.ortalamaHiz <= 120)) throw hata(400, 'gecersiz_girdi', 'Ortalama hız 5 ile 120 km/sa arasında olmalı.');
      if (!(a.durakSuresi >= 0 && a.durakSuresi <= 240)) throw hata(400, 'gecersiz_girdi', 'Durak süresi 0 ile 240 dakika arasında olmalı.');
      D().tmsAyar = { ...D().tmsAyar, [firmaId]: { ...a } };
      kaydet();
      return bekle(ayar(firmaId));
    },
    async tmsDepolar(firmaId) {
      izin(firmaId, 'siparis.oku');
      return bekle((D().depolar as any[]).filter((x) => x.firmaId === firmaId && x.aktif).sort((a, z) => a.kod.localeCompare(z.kod))
        .map((x) => ({ id: x.id, kod: x.kod, ad: x.ad, enlem: x.enlem ?? null, boylam: x.boylam ?? null, il: x.il ?? null })));
    },
    async tmsDepoKonum(firmaId, depoId, g) {
      izin(firmaId, 'siparis.yaz');
      const x = (D().depolar as any[]).find((z) => z.id === depoId && z.firmaId === firmaId);
      if (!x) throw hata(404, 'bulunamadi', 'Depo bulunamadı.');
      if ((g.enlem != null || g.boylam != null) && !koordinatGecerli(g.enlem, g.boylam)) throw hata(400, 'gecersiz_girdi', 'Enlem ve boylam geçersiz.');
      Object.assign(x, { enlem: g.enlem ?? null, boylam: g.boylam ?? null, il: g.il?.trim() || null });
      kaydet();
      return bekle({ tamam: true });
    },
    async tmsCariKonum(firmaId, cariId, g) {
      izin(firmaId, 'siparis.yaz');
      const c = (D().cariler as any[]).find((z) => z.id === cariId && z.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      if ((g.enlem != null || g.boylam != null) && !koordinatGecerli(g.enlem, g.boylam)) throw hata(400, 'gecersiz_girdi', 'Enlem ve boylam geçersiz.');
      Object.assign(c, { enlem: g.enlem ?? null, boylam: g.boylam ?? null });
      kaydet();
      return bekle({ tamam: true });
    },
    async tmsSoforler(firmaId) {
      izin(firmaId, 'siparis.oku');
      const b = y.bugun();
      return bekle(soforler().filter((s) => s.firmaId === firmaId).sort((a, z) => Number(z.aktif) - Number(a.aktif) || a.adSoyad.localeCompare(z.adSoyad, 'tr')).map(({ firmaId: _f, ...s }) => ({
        ...s, aktifSefer: seferler().find((x) => x.soforId === s.id && ['yukleniyor', 'yolda'].includes(x.durum))?.no ?? null,
        seferSayisi: seferler().filter((x) => x.soforId === s.id && x.durum === 'tamamlandi').length,
        uyarilar: belgeUyarilari(s.adSoyad, { Ehliyet: s.ehliyetBitis, SRC: s.srcBitis, Psikoteknik: s.psikoteknikBitis }, b) })));
    },
    async tmsSoforKaydet(firmaId, g, id) {
      izin(firmaId, 'siparis.yaz');
      if (!g.adSoyad || g.adSoyad.trim().length < 2) throw hata(400, 'gecersiz_girdi', 'Şoförün adını ve soyadını yazın.');
      if (g.tckn && !tcknGecerli(g.tckn)) throw hata(400, 'gecersiz_girdi', 'T.C. kimlik numarası geçersiz.');
      if (![g.ehliyetBitis, g.srcBitis, g.psikoteknikBitis].every(tarihGecerli)) throw hata(400, 'gecersiz_girdi', 'Tarih geçersiz.');
      if (g.tckn && soforler().some((s) => s.firmaId === firmaId && s.tckn === g.tckn && s.id !== id)) throw hata(409, 'cakisma', 'Bu T.C. kimlik numarasıyla şoför zaten kayıtlı.');
      const v = { adSoyad: g.adSoyad.trim(), tckn: g.tckn || null, telefon: g.telefon || null, ehliyetSinifi: g.ehliyetSinifi || null, ehliyetNo: g.ehliyetNo || null,
        ehliyetBitis: g.ehliyetBitis || null, srcBitis: g.srcBitis || null, psikoteknikBitis: g.psikoteknikBitis || null, gunlukHarcirah: Number(g.gunlukHarcirah) || 0, aktif: g.aktif };
      if (id) {
        const s = soforler().find((x) => x.id === id && x.firmaId === firmaId);
        if (!s) throw hata(404, 'bulunamadi', 'Şoför bulunamadı.');
        Object.assign(s, v);
      } else soforler().push({ id: yeniId(), firmaId, ...v });
      kaydet();
      return bekle({ tamam: true });
    },
    async tmsAraclar(firmaId) {
      izin(firmaId, 'siparis.oku');
      const b = y.bugun();
      return bekle((D().araclar as any[]).filter((a) => a.firmaId === firmaId).sort((a, z) => Number(z.aktif) - Number(a.aktif) || a.plaka.localeCompare(z.plaka)).map((a): TmsArac => ({
        id: a.id, plaka: a.plaka, ad: a.ad ?? null, tip: a.tip ?? null, sahiplik: a.sahiplik ?? 'oz', taseronCariId: a.taseronCariId ?? null, taseronUnvan: cari(a.taseronCariId)?.unvan ?? null,
        kapasiteKg: a.kapasiteKg ?? null, kapasiteM3: a.kapasiteM3 ?? null, kapasitePalet: a.kapasitePalet ?? null, yakitTuketimi: a.yakitTuketimi ?? null, km: a.km ?? 0,
        muayeneBitis: a.muayeneBitis ?? null, sigortaBitis: a.sigortaBitis ?? null, kaskoBitis: a.kaskoBitis ?? null, sogutmali: !!a.sogutmali, soforId: a.soforId ?? null,
        soforAdi: soforler().find((s) => s.id === a.soforId)?.adSoyad ?? null, aktif: a.aktif,
        aktifSefer: seferler().find((x) => x.aracId === a.id && ['yukleniyor', 'yolda'].includes(x.durum))?.no ?? null,
        seferSayisi: seferler().filter((x) => x.aracId === a.id && x.durum === 'tamamlandi').length,
        uyarilar: belgeUyarilari(a.plaka, { Muayene: a.muayeneBitis, 'Trafik sigortası': a.sigortaBitis, Kasko: a.kaskoBitis }, b) })));
    },
    async tmsAracKaydet(firmaId, g, id) {
      izin(firmaId, 'siparis.yaz');
      const plaka = plakaDuzenle(g.plaka ?? '');
      if (!plaka) throw hata(400, 'gecersiz_girdi', 'Plaka geçersiz (ör. 34 ABC 123).');
      if (g.sahiplik === 'taseron' && !g.taseronCariId) throw hata(400, 'gecersiz_girdi', 'Taşeron araçta nakliyeci cari seçilmeli.');
      if (![g.muayeneBitis, g.sigortaBitis, g.kaskoBitis].every(tarihGecerli)) throw hata(400, 'gecersiz_girdi', 'Tarih geçersiz.');
      if ((D().araclar as any[]).some((a) => a.firmaId === firmaId && a.plaka === plaka && a.id !== id)) throw hata(409, 'cakisma', 'Bu plaka zaten kayıtlı.');
      if (g.taseronCariId && !cari(g.taseronCariId)) throw hata(404, 'bulunamadi', 'Nakliyeci cari bulunamadı.');
      const so = g.soforId ? soforler().find((s) => s.id === g.soforId && s.firmaId === firmaId) : undefined;
      if (g.soforId && !so) throw hata(404, 'bulunamadi', 'Şoför bulunamadı.');
      if (id && !g.aktif) {
        const m = seferler().find((s) => s.aracId === id && !['tamamlandi', 'iptal'].includes(s.durum));
        if (m) throw hata(409, 'gecersiz_durum', `Araç ${m.no} seferinde; pasife alınamaz.`);
      }
      const v = { plaka, ad: g.ad || null, tip: g.tip || null, sahiplik: g.sahiplik, taseronCariId: g.sahiplik === 'taseron' ? g.taseronCariId ?? null : null,
        kapasiteKg: g.kapasiteKg || null, kapasiteM3: g.kapasiteM3 || null, kapasitePalet: g.kapasitePalet || null, yakitTuketimi: g.yakitTuketimi || null, km: Number(g.km) || 0,
        muayeneBitis: g.muayeneBitis || null, sigortaBitis: g.sigortaBitis || null, kaskoBitis: g.kaskoBitis || null, sogutmali: !!g.sogutmali, soforId: g.soforId || null, aktif: g.aktif,
        ...(so ? { soforAd: so.adSoyad, soforTckn: so.tckn } : {}) };
      if (id) {
        const a = arac(id);
        if (!a || a.firmaId !== firmaId) throw hata(404, 'bulunamadi', 'Araç bulunamadı.');
        Object.assign(a, v);
      } else (D().araclar as any[]).push({ id: yeniId(), firmaId, soforAd: null, soforTckn: null, ...v });
      kaydet();
      return bekle({ tamam: true });
    },
    async tmsTarifeler(firmaId) {
      izin(firmaId, 'siparis.oku');
      return bekle(tarifeler().filter((t) => t.firmaId === firmaId).sort((a, z) => Number(z.aktif) - Number(a.aktif) || a.ad.localeCompare(z.ad, 'tr'))
        .map(({ firmaId: _f, ...t }) => ({ ...t, taseronUnvan: cari(t.taseronCariId)?.unvan ?? null })));
    },
    async tmsTarifeKaydet(firmaId, g, id) {
      izin(firmaId, 'siparis.yaz');
      if (!g.ad || g.ad.trim().length < 2) throw hata(400, 'gecersiz_girdi', 'Tarife adı girilmeli.');
      const sayi = (n: unknown) => { const v = Number(n) || 0; if (v < 0) throw hata(400, 'gecersiz_girdi', 'Ücretler eksi olamaz.'); return v; };
      const v = { ad: g.ad.trim(), taseronCariId: g.taseronCariId || null, sabitUcret: sayi(g.sabitUcret), kmUcreti: sayi(g.kmUcreti), kgUcreti: sayi(g.kgUcreti),
        desiUcreti: sayi(g.desiUcreti), durakUcreti: sayi(g.durakUcreti), asgariUcret: sayi(g.asgariUcret), aktif: g.aktif };
      if (id) {
        const t = tarifeler().find((x) => x.id === id && x.firmaId === firmaId);
        if (!t) throw hata(404, 'bulunamadi', 'Tarife bulunamadı.');
        Object.assign(t, v);
      } else tarifeler().push({ id: yeniId(), firmaId, ...v });
      kaydet();
      return bekle({ tamam: true });
    },
    async tmsPlanlanacak(firmaId, depoId) {
      izin(firmaId, 'siparis.oku');
      const seferde = new Set(seferler().filter((s) => !['tamamlandi', 'iptal'].includes(s.durum)).flatMap((s) => s.duraklar.map((x) => x.sevkiyatId)));
      return bekle((D().sevkiyatlar as any[]).filter((sv) => sv.firmaId === firmaId && ['planlandi', 'toplandi'].includes(sv.durum) && (!depoId || sv.depoId === depoId) && !seferde.has(sv.id))
        .sort((a, z) => a.planTarihi.localeCompare(z.planTarihi) || a.sira - z.sira).map((sv) => {
          const c = cari(sv.cariId); const k = durakKonumu(sv); const yk = sevkiyatYuku(sv);
          return { id: sv.id, no: sv.no, durum: sv.durum, planTarihi: sv.planTarihi, depoId: sv.depoId, depoAdi: sv.depoAdi, cariUnvan: sv.cariUnvan,
            adres: sv.teslimAdresi ?? c?.adres ?? null, il: k.il, ilce: sv.ilce ?? c?.ilce ?? null, enlem: k.enlem, boylam: k.boylam, siparisNo: sv.siparisNo,
            satirSayisi: sv.satirlar.length, agirlikKg: yk.kg, hacimM3: yk.m3, desi: yk.desi, olcusuzKalem: yk.olcusuz };
        }));
    },
    async tmsSeferler(firmaId, f = {}) {
      izin(firmaId, 'siparis.oku');
      const durumlar = f.durum?.split(',');
      const acik = (s: DSefer) => Number(['planlandi', 'yukleniyor', 'yolda'].includes(s.durum));
      return bekle(seferler().filter((s) => s.firmaId === firmaId && (!durumlar || durumlar.includes(s.durum)) && (!f.baslangic || s.tarih >= f.baslangic)
        && (!f.bitis || s.tarih <= f.bitis) && (!f.aracId || s.aracId === f.aracId))
        .sort((a, z) => acik(z) - acik(a) || z.tarih.localeCompare(a.tarih) || z.sira - a.sira).slice(0, 500).map((s) => {
          const a = arac(s.aracId) ?? {};
          return { id: s.id, no: s.no, tarih: s.tarih, durum: s.durum, depoId: s.depoId, depoAdi: depo(s.depoId)?.ad ?? '', aracId: s.aracId, plaka: s.plaka ?? a.plaka,
            sahiplik: a.sahiplik ?? 'oz', soforAdi: soforler().find((x) => x.id === s.soforId)?.adSoyad ?? null, planlananKm: s.planlananKm, planlananSure: s.planlananSure,
            gercekKm: s.bitisKm != null && s.baslangicKm != null ? s.bitisKm - s.baslangicKm : null, cikisZamani: s.cikisZamani, donusZamani: s.donusZamani,
            maliyetToplami: s.maliyetToplami, navlunTutari: s.navlunTutari, durakSayisi: s.duraklar.length,
            teslimSayisi: s.duraklar.filter((x) => x.durum === 'teslim_edildi').length, edilemediSayisi: s.duraklar.filter((x) => x.durum === 'teslim_edilemedi').length,
            agirlikKg: y3(s.duraklar.reduce((t, x) => t + x.agirlikKg, 0)), kapasiteKg: a.kapasiteKg ?? null };
        }));
    },
    async tmsSefer(firmaId, id) {
      izin(firmaId, 'siparis.oku');
      return bekle(seferDetay(firmaId, id));
    },
    async tmsSeferOlustur(firmaId, g) {
      izin(firmaId, 'siparis.yaz');
      const sonuc = islem(() => {
        depoDenetle(firmaId, g.depoId);
        const ids = [...new Set(g.sevkiyatIdler ?? [])];
        if (!ids.length) throw hata(400, 'gecersiz_girdi', 'En az bir sevkiyat seçin.');
        if (ids.length > 60) throw hata(400, 'gecersiz_girdi', 'Bir seferde en fazla 60 durak olabilir.');
        const tarih = g.tarih || y.bugun();
        const { a, soforId } = aracSoforDenetle(firmaId, g.aracId, g.soforId, tarih);
        let tarifeId = g.tarifeId || null;
        if (tarifeId) { if (!tarifeler().some((t) => t.id === tarifeId && t.firmaId === firmaId && t.aktif)) throw hata(404, 'bulunamadi', 'Tarife bulunamadı.'); }
        else if (a.sahiplik === 'taseron') tarifeId = tarifeler().find((t) => t.aktif && t.taseronCariId && t.taseronCariId === a.taseronCariId)?.id ?? null;
        const yil = Number(tarih.slice(0, 4));
        const sira = Math.max(0, ...seferler().filter((s) => s.firmaId === firmaId && s.tarih.startsWith(String(yil))).map((s) => s.sira)) + 1;
        const s: DSefer = { id: yeniId(), firmaId, sira, no: seferNo(yil, sira), tarih, planlananCikis: g.planlananCikis || null, durum: 'planlandi', depoId: g.depoId,
          aracId: g.aracId, soforId, tarifeId, plaka: a.plaka, baslangicKm: null, bitisKm: null, planlananKm: null, planlananSure: null, cikisZamani: null, donusZamani: null,
          navlunTutari: null, maliyetToplami: null, navlunBelgeNo: null, aciklama: g.aciklama || null, olusturmaZamani: simdi(), duraklar: [], masraflar: [], olaylar: [] };
        seferler().push(s);
        durakEkle(firmaId, s, ids);
        const { ay } = planiYenile(firmaId, s, { optimize: g.optimize ?? true });
        kapasiteDenetle(s, ay);
        return seferDetay(firmaId, s.id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async tmsSeferGuncelle(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz');
      const sonuc = islem(() => {
        const s = seferGetir(firmaId, id);
        durumGerekli(s, ['planlandi', 'yukleniyor'], 'değişiklik');
        const aracId = g.aracId || s.aracId;
        const { a, soforId } = aracSoforDenetle(firmaId, aracId, g.soforId || (g.aracId ? undefined : s.soforId), g.tarih || s.tarih, id);
        if (g.tarifeId && !tarifeler().some((t) => t.id === g.tarifeId && t.firmaId === firmaId)) throw hata(404, 'bulunamadi', 'Tarife bulunamadı.');
        Object.assign(s, { aracId, plaka: a.plaka, soforId, tarifeId: g.tarifeId || s.tarifeId, tarih: g.tarih || s.tarih, planlananCikis: g.planlananCikis || s.planlananCikis,
          aciklama: g.aciklama || s.aciklama });
        let optimize = false;
        if (g.sevkiyatIdler) {
          if (!g.sevkiyatIdler.length) throw hata(400, 'gecersiz_girdi', 'En az bir sevkiyat seçin.');
          s.duraklar = s.duraklar.filter((x) => g.sevkiyatIdler!.includes(x.sevkiyatId));
          durakEkle(firmaId, s, g.sevkiyatIdler);
          optimize = !g.sira;
        }
        const { ay } = planiYenile(firmaId, s, { sira: g.sira, optimize });
        kapasiteDenetle(s, ay);
        return seferDetay(firmaId, id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async tmsSeferOptimize(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor'], 'rota optimizasyonu');
      planiYenile(firmaId, s, { optimize: true });
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsSeferYukle(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const sonuc = islem(() => {
        const s = seferGetir(firmaId, id);
        durumGerekli(s, ['planlandi'], 'yüklemeye başlama');
        aracSoforDenetle(firmaId, s.aracId, s.soforId, s.tarih, id);
        const { ay } = planiYenile(firmaId, s);
        kapasiteDenetle(s, ay);
        s.durum = 'yukleniyor';
        return seferDetay(firmaId, id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async tmsSeferCikis(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz');
      if (!y.izinVar(firmaId, 'stok.yaz')) throw hata(403, 'yasak', 'Yola çıkış için stok yazma yetkisi gerekir.');
      if (g.soforTckn && !tcknGecerli(g.soforTckn)) throw hata(400, 'gecersiz_girdi', 'T.C. kimlik numarası geçersiz.');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor'], 'yola çıkış');
      const { a, soforId } = aracSoforDenetle(firmaId, s.aracId, s.soforId, y.bugun(), id);
      if (!s.duraklar.length) throw hata(400, 'gecersiz_girdi', 'Seferde durak yok.');
      const svler = s.duraklar.map((x) => sevkiyat(x.sevkiyatId));
      const bekleyen = svler.filter((sv) => sv.durum !== 'toplandi');
      if (bekleyen.length) throw hata(409, 'gecersiz_durum', `Önce toplanması gereken sevkiyat var: ${bekleyen.map((sv) => sv.no).join(', ')}.`);
      const { ay } = planiYenile(firmaId, s);
      kapasiteDenetle(s, ay);
      const so = soforler().find((x) => x.id === soforId);
      const soforAd = so?.adSoyad ?? g.soforAd; const soforTckn = so?.tckn ?? g.soforTckn;
      // Ön denetim: duraklardan biri yarıda kalmasın diye stok ve e-İrsaliye şoför bilgisi baştan bakılır.
      const gerek = new Map<string, number>();
      for (const sv of svler) for (const x of sv.satirlar) gerek.set(`${sv.depoId}|${x.urunId}`, (gerek.get(`${sv.depoId}|${x.urunId}`) ?? 0) + (x.toplanan ?? x.miktar));
      for (const [k, m] of gerek) {
        const [dId, uId] = k.split('|'); const u = urun(uId); const mevcut = y.bakiye(dId, uId);
        if (u?.bakiyeKontrolu !== false && mevcut + 1e-9 < m) throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${u?.ad} için depoda ${mevcut} var, seferde ${m} çıkılmak isteniyor.`);
      }
      const firma = (D().firmalar as any[]).find((f) => f.id === firmaId);
      if (firma?.ayar?.irsaliyeOnEki && svler.some((sv) => cari(sv.cariId)?.eirsaliyeEtiket) && (!soforAd || !soforTckn)) {
        throw hata(400, 'gecersiz_girdi', 'e-İrsaliye için şoförün adı ve T.C. kimlik numarası gerekir.');
      }
      seferdenCalisiyor = true;
      try {
        for (const sv of svler) await y.api().sevkiyatYolaCikar(firmaId, sv.id, { aracId: s.aracId, soforAd: soforAd ?? undefined, soforTckn: soforTckn ?? undefined });
      } finally { seferdenCalisiyor = false; }
      Object.assign(s, { durum: 'yolda', cikisZamani: simdi(), baslangicKm: g.baslangicKm ?? a.km ?? 0, plaka: a.plaka, soforId });
      planiYenile(firmaId, s);
      olayYaz(s, { tur: 'cikis', enlem: g.enlem, boylam: g.boylam, aciklama: `${s.duraklar.length} durak, ${a.plaka}` });
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsDurakVaris(firmaId, id, durakId, g = {}) {
      izin(firmaId, 'siparis.yaz');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['yolda'], 'varış kaydı');
      const dr = durakGetir(s, durakId);
      if (dr.durum !== 'bekliyor') throw hata(409, 'gecersiz_durum', 'Bu durak için varış zaten kaydedildi.');
      Object.assign(dr, { durum: 'vardi', varisZamani: simdi() });
      olayYaz(s, { tur: 'varis', durakId, enlem: g.enlem, boylam: g.boylam });
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsDurakTeslim(firmaId, id, durakId, g) {
      izin(firmaId, 'siparis.yaz');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['yolda'], 'teslim');
      const dr = durakGetir(s, durakId);
      if (!['bekliyor', 'vardi'].includes(dr.durum)) throw hata(409, 'gecersiz_durum', 'Bu durak kapanmış.');
      const alan = g.teslimAlan?.trim() ?? '';
      if (alan.length < 2) throw hata(400, 'gecersiz_girdi', 'Teslim alan kişiyi yazın.');
      seferdenCalisiyor = true;
      try { await y.api().sevkiyatTeslim(firmaId, dr.sevkiyatId, alan); } finally { seferdenCalisiyor = false; }
      const n = simdi();
      Object.assign(dr, { durum: 'teslim_edildi', varisZamani: dr.varisZamani ?? n, teslimZamani: n, teslimAlan: alan, notlar: g.notlar || null });
      olayYaz(s, { tur: 'teslim', durakId, enlem: g.enlem, boylam: g.boylam, aciklama: `Teslim alan: ${alan}` });
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsDurakTeslimEdilemedi(firmaId, id, durakId, g) {
      izin(firmaId, 'siparis.yaz');
      if (!(TESLIM_EDILEMEDI_NEDENLERI as readonly string[]).includes(g.neden)) throw hata(400, 'gecersiz_girdi', 'Teslim edilememe nedenini seçin.');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['yolda'], 'teslim kaydı');
      const dr = durakGetir(s, durakId);
      if (!['bekliyor', 'vardi'].includes(dr.durum)) throw hata(409, 'gecersiz_durum', 'Bu durak kapanmış.');
      Object.assign(dr, { durum: 'teslim_edilemedi', varisZamani: dr.varisZamani ?? simdi(), neden: g.neden, notlar: g.notlar || null });
      olayYaz(s, { tur: 'teslim_edilemedi', durakId, aciklama: [g.neden, g.notlar].filter(Boolean).join(' · ') });
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsSeferOlay(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz');
      if (g.tur === 'konum' && !koordinatGecerli(g.enlem, g.boylam)) throw hata(400, 'gecersiz_girdi', 'Konum bildiriminde enlem ve boylam gerekir.');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['yukleniyor', 'yolda'], 'takip kaydı');
      olayYaz(s, { tur: g.tur, enlem: g.enlem, boylam: g.boylam, aciklama: g.aciklama || null });
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsMasrafEkle(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz');
      if (!(g.tutar > 0)) throw hata(400, 'gecersiz_girdi', 'Tutar sıfırdan büyük olmalı.');
      const kdv = g.kdvOrani ?? 20;
      if (![0, 1, 10, 20].includes(kdv)) throw hata(400, 'gecersiz_girdi', 'KDV oranı 0, 1, 10 ya da 20 olmalı.');
      if (!tarihGecerli(g.tarih)) throw hata(400, 'gecersiz_girdi', 'Tarih geçersiz.');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor', 'yolda'], 'masraf girişi');
      s.masraflar.push({ id: yeniId(), tur: g.tur as MasrafTuru, tarih: g.tarih || y.bugun(), tutar: g.tutar, kdvOrani: kdv, litre: g.tur === 'yakit' ? g.litre || null : null,
        belgeNo: g.belgeNo || null, aciklama: g.aciklama || null });
      s.masraflar.sort((a, z) => a.tarih.localeCompare(z.tarih));
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsMasrafSil(firmaId, id, masrafId) {
      izin(firmaId, 'siparis.yaz');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor', 'yolda'], 'masraf silme');
      if (!s.masraflar.some((m) => m.id === masrafId)) throw hata(404, 'bulunamadi', 'Masraf bulunamadı.');
      s.masraflar = s.masraflar.filter((m) => m.id !== masrafId);
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsSeferTamamla(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz');
      const sonuc = islem(() => {
        const s = seferGetir(firmaId, id);
        durumGerekli(s, ['yolda'], 'tamamlama');
        const acik = s.duraklar.filter((x) => ['bekliyor', 'vardi'].includes(x.durum)).length;
        if (acik) throw hata(409, 'gecersiz_durum', `${acik} durağın teslim durumu girilmedi.`);
        const bas = s.baslangicKm;
        if (g.bitisKm != null && bas != null && g.bitisKm < bas) throw hata(400, 'gecersiz_girdi', `Dönüş kilometresi çıkıştakinden (${bas}) küçük olamaz.`);
        const bitis = g.bitisKm ?? (bas != null ? bas + (s.planlananKm ?? 0) : null);
        Object.assign(s, { bitisKm: bitis, donusZamani: simdi(), navlunBelgeNo: g.navlunBelgeNo || null });
        const dt = seferDetay(firmaId, id);
        const paylar = maliyetDagit(dt.maliyet.toplam, dt.duraklar.map((x) => ({ id: x.id, kg: x.agirlikKg, desi: x.desi, mesafeKm: x.mesafeKm })), ayar(firmaId).dagitimYontemi as DagitimYontemi);
        for (const dr of s.duraklar) dr.maliyetPayi = paylar[dr.id] ?? null;
        Object.assign(s, { durum: 'tamamlandi', navlunTutari: dt.navlun?.tutar ?? null, maliyetToplami: dt.maliyet.toplam });
        const a = arac(s.aracId);
        if (a && bitis != null) a.km = Math.max(a.km ?? 0, bitis);
        olayYaz(s, { tur: 'donus', aciklama: bitis != null ? `Dönüş km: ${bitis}` : null });
        return seferDetay(firmaId, id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async tmsSeferIptal(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const s = seferGetir(firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor'], 'iptal');
      s.durum = 'iptal';
      kaydet();
      return bekle(seferDetay(firmaId, id));
    },
    async tmsTakip(firmaId) {
      izin(firmaId, 'siparis.oku');
      return bekle(seferler().filter((s) => s.firmaId === firmaId && ['yukleniyor', 'yolda'].includes(s.durum))
        .sort((a, z) => (a.cikisZamani ?? '9').localeCompare(z.cikisZamani ?? '9') || a.no.localeCompare(z.no)).map((s) => {
          const so = soforler().find((x) => x.id === s.soforId);
          const sirali = [...s.duraklar].sort((a, z) => a.sira - z.sira);
          const sd = sirali.find((x) => ['bekliyor', 'vardi'].includes(x.durum));
          const sv = sd ? sevkiyat(sd.sevkiyatId) : undefined;
          const konum = s.olaylar.find((o) => o.enlem != null);
          const son = s.olaylar[0];
          return { id: s.id, no: s.no, durum: s.durum, plaka: s.plaka ?? arac(s.aracId)?.plaka ?? '', soforAdi: so?.adSoyad ?? null, soforTelefon: so?.telefon ?? null,
            cikisZamani: s.cikisZamani, planlananKm: s.planlananKm, durakSayisi: s.duraklar.length,
            kapananDurak: s.duraklar.filter((x) => ['teslim_edildi', 'teslim_edilemedi'].includes(x.durum)).length,
            siradakiDurak: sd && sv ? { cari: sv.cariUnvan, il: durakKonumu(sv).il, planlananVaris: sd.planlananVaris, sira: sd.sira } : null,
            sonKonum: konum ? { enlem: konum.enlem!, boylam: konum.boylam!, zaman: konum.zaman } : null,
            sonOlay: son ? { tur: son.tur, zaman: son.zaman, aciklama: son.aciklama } : null };
        }));
    },
    async tmsUyarilar(firmaId, gun = 30) {
      izin(firmaId, 'siparis.oku');
      const b = y.bugun();
      return bekle([
        ...(D().araclar as any[]).filter((a) => a.firmaId === firmaId && a.aktif)
          .flatMap((a) => belgeUyarilari(a.plaka, { Muayene: a.muayeneBitis, 'Trafik sigortası': a.sigortaBitis, Kasko: a.kaskoBitis }, b, gun).map((u) => ({ ...u, tur: 'arac' as const }))),
        ...soforler().filter((s) => s.firmaId === firmaId && s.aktif)
          .flatMap((s) => belgeUyarilari(s.adSoyad, { Ehliyet: s.ehliyetBitis, SRC: s.srcBitis, Psikoteknik: s.psikoteknikBitis }, b, gun).map((u) => ({ ...u, tur: 'sofor' as const }))),
      ].sort((x, z) => x.kalanGun - z.kalanGun));
    },
    async tmsMaliyetRaporu(firmaId, f = {}) {
      izin(firmaId, 'siparis.oku');
      const tam = seferler().filter((s) => s.firmaId === firmaId && s.durum === 'tamamlandi' && (!f.baslangic || s.tarih >= f.baslangic) && (!f.bitis || s.tarih <= f.bitis))
        .sort((a, z) => z.tarih.localeCompare(a.tarih) || z.no.localeCompare(a.no));
      const sf = tam.map((s) => {
        const a = arac(s.aracId) ?? {};
        return { id: s.id, no: s.no, tarih: s.tarih, plaka: s.plaka ?? a.plaka, sahiplik: a.sahiplik ?? 'oz', soforAdi: soforler().find((x) => x.id === s.soforId)?.adSoyad ?? null,
          km: s.bitisKm != null && s.baslangicKm != null ? s.bitisKm - s.baslangicKm : s.planlananKm, maliyet: s.maliyetToplami, navlun: s.navlunTutari, durak: s.duraklar.length,
          teslim: s.duraklar.filter((x) => x.durum === 'teslim_edildi').length, kg: y3(s.duraklar.reduce((t, x) => t + x.agirlikKg, 0)),
          yakit: y2(s.masraflar.filter((m) => m.tur === 'yakit').reduce((t, m) => t + m.tutar, 0)) };
      });
      const cm = new Map<string, { cariId: string; unvan: string; sevkiyat: number; kg: number; maliyet: number; siparisler: Set<string> }>();
      for (const s of tam) for (const dr of s.duraklar) {
        const sv = sevkiyat(dr.sevkiyatId); if (!sv) continue;
        const c = cm.get(sv.cariId) ?? { cariId: sv.cariId, unvan: sv.cariUnvan, sevkiyat: 0, kg: 0, maliyet: 0, siparisler: new Set<string>() };
        c.sevkiyat++; c.kg = y3(c.kg + dr.agirlikKg); c.maliyet = y2(c.maliyet + (dr.maliyetPayi ?? 0)); c.siparisler.add(sv.siparisId);
        cm.set(sv.cariId, c);
      }
      const cariler = [...cm.values()].map(({ siparisler: sp, ...c }) => ({ ...c,
        siparisTutari: y2([...sp].reduce((t, i) => t + (siparis(i)?.satirlar ?? []).reduce((a: number, x: any) => a + (x.tutar ?? 0), 0), 0)) }))
        .sort((a, z) => z.maliyet - a.maliyet);
      const t = sf.reduce((a, s) => ({ km: a.km + (s.km ?? 0), maliyet: a.maliyet + (s.maliyet ?? 0), kg: a.kg + s.kg, durak: a.durak + s.durak, teslim: a.teslim + s.teslim }),
        { km: 0, maliyet: 0, kg: 0, durak: 0, teslim: 0 });
      return bekle({ seferler: sf, cariler, toplam: { ...t, sefer: sf.length, maliyet: y2(t.maliyet), kmBasina: t.km ? y2(t.maliyet / t.km) : null,
        kgBasina: t.kg ? y2(t.maliyet / t.kg) : null, teslimOrani: t.durak ? Math.round((t.teslim / t.durak) * 1000) / 10 : null } });
    },
  };

  // ---------------------------------------------------------------- Küçük yardımcılar (api'den sonra tanımlanabilir: yalnızca çağrı anında kullanılır)
  function evrakTuru(i: any): string { return i.evrakTuru ?? (i.yon === 'alis' ? 'toptan_alis' : 'toptan_satis'); }
  function kabulTuru(i: any): boolean { const t = evrakTuru(i); return (i.yon === 'alis' && t === 'toptan_alis') || t === 'satis_iade'; }
  function sevkiyatBekleyeniAnahtar(b: { lokasyonId: string; urunId: string; lotNo: string; seriNo: string }): string | null {
    const m = new Map<string, number>();
    for (const h of hareketler()) {
      if (!h.sevkiyatId || h.lokasyonId !== b.lokasyonId || h.urunId !== b.urunId || h.lotNo !== b.lotNo || h.seriNo !== b.seriNo) continue;
      m.set(h.sevkiyatId, y3((m.get(h.sevkiyatId) ?? 0) + h.miktar));
    }
    return [...m].find(([, v]) => v > 0)?.[0] ?? null;
  }
  function durakGetir(s: DSefer, durakId: string) {
    const dr = s.duraklar.find((x) => x.id === durakId);
    if (!dr) throw hata(404, 'bulunamadi', 'Durak bulunamadı.');
    return dr;
  }
  function ikmalHesapla(depoId: string) {
    const bekleyen = acikGorevSatirlari(['yerlestirme', 'transfer', 'toplama']);
    const gozler = sabitler().flatMap((su) => {
      const l = lokasyonlar().find((x) => x.id === su.lokasyonId);
      if (!l || l.depoId !== depoId || !l.aktif) return [];
      return [{ lokasyonId: l.id, kod: l.kod, urunId: su.urunId, asgari: su.asgari, azami: su.azami,
        mevcut: y3(bakiyeler({ lokasyonId: l.id, urunId: su.urunId }).reduce((t, b) => t + b.miktar, 0)),
        gelecek: y3(bekleyen.filter((s) => s.hedef === l.id).reduce((t, s) => t + s.miktar - s.gerceklesen, 0)) }];
    });
    return ikmalOnerileri(gozler, tahsisStogu(depoId), y.bugun()).map((o) => {
      const gz = gozler.find((x) => x.lokasyonId === o.hedefLokasyonId)!; const u = urun(o.urunId);
      return { ...o, urunKodu: u?.kod ?? '', urunAdi: u?.ad ?? '', mevcut: gz.mevcut, asgari: gz.asgari, azami: gz.azami };
    });
  }

  return { api, kur, ...baglanti };
}
