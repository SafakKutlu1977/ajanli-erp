/**
 * Önizleme (tarayıcı) için üretim modülü: sunucudaki /uretim rotalarının aynı kurallarla tarayıcıda
 * çalışan karşılığı. Kurallar @erp/ortak/uretim'den gelir; burada yalnızca veri okunur/yazılır.
 */
import {
  ALIS_HAREKETLERI, VARSAYILAN_URETIM_AYARI, eanKontrolHanesi, gs1Coz, lotNoUret, ortalamaBirimMaliyet, receteHatasi, receteIhtiyaci,
  seriNoUret, sktHesapla, ssccOlustur, tasiyiciEtiketi, kgCarpani, tasiyiciDoldu, tasiyiciSigmaHatasi, tasiyiciTanimHatasi, type TasiyiciTanimi, toleransDurumu, uretilebilirMiktar, uretimAyariHatasi, uretimEtiketi, uretimFisNo,
  uretimMaliyeti, type UretimAyari, type UretimDurumu,
} from '@erp/ortak';
import type {
  IhtiyacListesi, Izlenebilirlik, ReceteDetay, ReceteGirdisi, ReceteOzeti, UretimApi, UretimFisDetay, UretimFisOzeti, UretimKayitGirdisi, UretimTamamlaGirdisi,
} from './uretimTipler';

// ------------------------------------------------------------------ Durum

interface DRecete extends Omit<ReceteGirdisi, 'satirlar' | 'depoId' | 'tuketimDepoId' | 'uretimGrubu' | 'rafOmruGun' | 'aciklama' | 'tasiyiciTanimId'> {
  tasiyiciTanimId?: string | null;
  id: string; firmaId: string; depoId: string | null; tuketimDepoId: string | null; uretimGrubu: string | null; rafOmruGun: number | null; aciklama: string | null;
  satirlar: { id: string; urunId: string; miktar: number; tolerans: number; sabit: boolean; aciklama: string | null }[];
  olusturmaZamani: string; guncellemeZamani: string;
}
interface DKayit { id: string; sira: number; seriNo: string; miktar: number; dara: number; tasiyiciId: string | null; personel: string | null; karekod: string; basimSayisi: number; zaman: string }
interface DTasiyici { id: string; sira: number; sscc: string; kapali: boolean; zaman: string; tanimId?: string | null; dara?: number; kapasiteAdet?: number | null; kapasiteKg?: number | null }
type DTanim = TasiyiciTanimi & { firmaId: string };
interface DFis {
  id: string; firmaId: string; sira: number; no: string; tarih: string; receteId: string; urunId: string; depoId: string; tuketimDepoId: string; durum: UretimDurumu;
  planlananMiktar: number; uretilenMiktar: number; planlananBaslangic: string | null; planlananBitis: string | null; uretimTarihi: string; skt: string | null;
  lotNo: string; birimIsletmeGideri: number; ekGider: number; malzemeMaliyeti: number | null; giderToplami: number | null; toplamMaliyet: number | null;
  birimMaliyet: number | null; personel: string | null; aciklama: string | null; baslamaZamani: string | null; tamamlanmaZamani: string | null; olusturmaZamani: string;
  satirlar: { id: string; sira: number; urunId: string; planlanan: number; miktar: number; tolerans: number; sabit: boolean; birimMaliyet: number | null }[];
  kayitlar: DKayit[]; tasiyicilar: DTasiyici[];
}
export interface UretimDurumuDemo {
  uretimAyar?: Record<string, UretimAyari & { ssccSira: number }>;
  uretimReceteler?: DRecete[];
  uretimFisler?: DFis[];
  uretimTasiyiciTanimlari?: DTanim[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type D = UretimDurumuDemo & Record<string, any>;

export interface UretimYardimcilari {
  d: () => D;
  yeniId: () => string;
  hata: (durum: number, kod: string, mesaj: string) => Error;
  izin: (firmaId: string, i: string) => void;
  bekle: <T>(v: T) => Promise<T>;
  kaydet: () => void;
  bugun: () => string;
  gunOnce: (n: number) => string;
  bakiye: (depoId: string, urunId: string) => number;
  /** Stok modülünün hareket yazıcısı (eksi stok engeliyle). */
  hareketYaz: (firmaId: string, h: { depoId: string; urunId: string; tur: string; yon: 1 | -1; miktar: number; birimMaliyet: number | null; lotNo: string | null;
    skt: string | null; belgeNo: string | null; aciklama: string | null; tarih?: string; uretimFisId: string }) => void;
  urunEkle: (id: string, firmaId: string, ek: Record<string, unknown>) => void;
  otomatikMuhasebe: (firmaId: string, id: string) => void;
  muhasebeFisSil: (firmaId: string, id: string) => void;
  muhasebeFisi: (firmaId: string, id: string) => { id: string; no: string } | undefined;
}

const y2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const y4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const simdi = () => new Date().toISOString();

export function uretimDemo(y: UretimYardimcilari) {
  const { yeniId, hata, izin, bekle, kaydet } = y;
  const D = () => y.d();
  const receteler = () => (D().uretimReceteler ??= []);
  const fisler = () => (D().uretimFisler ??= []);
  const tanimlar = () => (D().uretimTasiyiciTanimlari ??= []);
  const tanim = (id: string | null | undefined) => (id ? tanimlar().find((t) => t.id === id) : undefined);
  const urun = (id: string) => (D().urunler as any[]).find((u) => u.id === id);
  const depo = (id: string | null) => (D().depolar as any[]).find((x) => x.id === id);
  const gorunurUrun = (firmaId: string, id: string) => {
    const u = urun(id);
    if (!u || !(u.ortak || u.sahipFirmaId === firmaId) || u.aktif === false) throw hata(404, 'bulunamadi', 'Ürün bulunamadı.');
    return u;
  };
  const depoDenetle = (firmaId: string, id: string) => {
    const x = depo(id);
    if (!x || x.firmaId !== firmaId || !x.aktif) throw hata(404, 'bulunamadi', 'Depo bulunamadı.');
  };
  const islem = <T,>(f: () => T): T => {
    const yedek = JSON.stringify(D());
    try { return f(); } catch (e) { Object.assign(D(), JSON.parse(yedek)); throw e; }
  };
  const ayar = (firmaId: string): UretimAyari & { ssccSira: number } => ({ ...VARSAYILAN_URETIM_AYARI, ssccSira: 0, ...(D().uretimAyar?.[firmaId] ?? {}) });

  const birimMaliyet = (firmaId: string, urunId: string) => {
    const g = (D().hareketler as any[]).filter((h) => h.firmaId === firmaId && h.urunId === urunId && h.yon === 1 && (ALIS_HAREKETLERI as readonly string[]).includes(h.tur) && h.birimMaliyet != null);
    const kart = urun(urunId)?.firmaVerisi?.[firmaId]?.fiyatAyar?.alisFiyati ?? null;
    return ortalamaBirimMaliyet(g.map((h) => ({ miktar: h.miktar, birimMaliyet: h.birimMaliyet })), kart);
  };
  const stokMap = (depoId: string | null, ids: string[]) => new Map(ids.map((id) => [id, depoId ? y4(y.bakiye(depoId, id)) : 0]));
  const receteGetir = (firmaId: string, id: string) => {
    const r = receteler().find((x) => x.id === id && x.firmaId === firmaId);
    if (!r) throw hata(404, 'bulunamadi', 'Reçete bulunamadı.');
    return r;
  };
  const fisGetir = (firmaId: string, id: string) => {
    const f = fisler().find((x) => x.id === id && x.firmaId === firmaId);
    if (!f) throw hata(404, 'bulunamadi', 'Üretim fişi bulunamadı.');
    return f;
  };

  const receteOzeti = (r: DRecete): ReceteOzeti => {
    const u = urun(r.urunId);
    return { ...r, urunKodu: u?.kod ?? '?', urunAdi: u?.ad ?? '?', birim: u?.birim ?? '', barkod: u?.barkod ?? null, depoAdi: depo(r.depoId)?.ad ?? null,
      tuketimDepoAdi: depo(r.tuketimDepoId)?.ad ?? null, tasiyiciTanimId: r.tasiyiciTanimId ?? null, tasiyiciTanimAdi: tanim(r.tasiyiciTanimId)?.ad ?? null, satirSayisi: r.satirlar.length, fisSayisi: fisler().filter((f) => f.receteId === r.id).length };
  };
  const receteDetay = (r: DRecete): ReceteDetay => {
    const depoId = r.tuketimDepoId ?? r.depoId;
    const stok = stokMap(depoId, r.satirlar.map((s) => s.urunId));
    const satirlar = r.satirlar.map((s, i) => {
      const u = urun(s.urunId);
      return { ...s, sira: i + 1, urunKodu: u?.kod ?? '?', urunAdi: u?.ad ?? '?', birim: u?.birim ?? '', lotTakibi: !!u?.lotTakibi,
        birimMaliyet: birimMaliyet(r.firmaId, s.urunId), stok: depoId ? stok.get(s.urunId)! : null };
    });
    return { ...receteOzeti(r), satirlar,
      tahminiMaliyet: uretimMaliyeti({ satirlar, uretilen: r.miktar, birimIsletmeGideri: r.birimIsletmeGideri }),
      uretilebilir: depoId ? uretilebilirMiktar(r, stok) : null };
  };
  const agac = (firmaId: string, haric?: string) => {
    const m = new Map<string, string[]>();
    for (const r of receteler()) if (r.firmaId === firmaId && r.aktif && r.id !== haric) m.set(r.urunId, [...(m.get(r.urunId) ?? []), ...r.satirlar.map((s) => s.urunId)]);
    return m;
  };

  const kayitMiktari = (f: DFis) => y4(f.kayitlar.reduce((t, k) => t + k.miktar, 0));
  const ozet = (f: DFis): UretimFisOzeti => {
    const r = receteler().find((x) => x.id === f.receteId)!;
    const u = urun(f.urunId);
    const { satirlar: _s, kayitlar: _k, tasiyicilar: _t, firmaId: _f, sira: _si, ...v } = f;
    return { ...v, receteKodu: r?.kod ?? '?', receteAdi: r?.ad ?? '?', urunKodu: u?.kod ?? '?', urunAdi: u?.ad ?? '?', birim: u?.birim ?? '', barkod: u?.barkod ?? null,
      depoAdi: depo(f.depoId)?.ad ?? '', tuketimDepoAdi: depo(f.tuketimDepoId)?.ad ?? '', kayitSayisi: f.kayitlar.length, kayitMiktari: kayitMiktari(f) };
  };
  const etiket = (f: DFis, k: { seriNo: string; miktar: number }) => {
    const u = urun(f.urunId); const r = receteler().find((x) => x.id === f.receteId);
    return uretimEtiketi({ barkod: u?.barkod, urunKodu: u?.kod ?? '', birim: u?.birim ?? '', miktar: k.miktar, lotNo: f.lotNo, seriNo: k.seriNo,
      uretimTarihi: f.uretimTarihi, skt: f.skt, satilamaz: !!r?.satilamaz, ayar: ayar(f.firmaId) });
  };
  const detay = (f: DFis, uyarilar?: string[]): UretimFisDetay => {
    const r = receteler().find((x) => x.id === f.receteId)!;
    const u = urun(f.urunId);
    const tamam = f.durum === 'tamamlandi';
    const uretilen = tamam ? f.uretilenMiktar : (kayitMiktari(f) || f.planlananMiktar);
    const oran = uretilen / f.planlananMiktar;
    const hs = (D().hareketler as any[]).filter((h) => h.uretimFisId === f.id);
    const mf = y.muhasebeFisi(f.firmaId, f.id);
    return {
      ...ozet(f), kgBazli: r.kgBazli, tasiyiciZorunlu: r.tasiyiciZorunlu, tasiyiciTanimId: r.tasiyiciTanimId ?? null, qrOlustur: r.qrOlustur, satilamaz: r.satilamaz, receteMiktari: r.miktar,
      lotTakibi: !!u?.lotTakibi, sktTakibi: !!u?.sktTakibi, ayar: ayar(f.firmaId),
      satirlar: f.satirlar.map((s) => {
        const su = urun(s.urunId);
        const beklenen = y4(s.sabit ? s.planlanan : s.planlanan * oran);
        const miktar = tamam ? s.miktar : beklenen;
        return { ...s, urunKodu: su?.kod ?? '?', urunAdi: su?.ad ?? '?', birim: su?.birim ?? '', lotTakibi: !!su?.lotTakibi, beklenen, miktar,
          birimMaliyet: s.birimMaliyet ?? birimMaliyet(f.firmaId, s.urunId), stok: y4(y.bakiye(f.tuketimDepoId, s.urunId)), toleransDurumu: toleransDurumu(beklenen, miktar, s.tolerans) };
      }),
      kayitlar: f.kayitlar.map((k) => ({ ...k, sscc: f.tasiyicilar.find((t) => t.id === k.tasiyiciId)?.sscc ?? null, etiket: etiket(f, k) })),
      tasiyicilar: f.tasiyicilar.map((t) => {
        const ks = f.kayitlar.filter((k) => k.tasiyiciId === t.id);
        const miktar = y4(ks.reduce((x, k) => x + k.miktar, 0));
        const tn = tanim(t.tanimId);
        const daraToplami = y4((t.dara ?? 0) + ks.reduce((x, k) => x + k.dara, 0));
        const carpan = kgCarpani(u?.birim);
        return { ...t, tanimId: t.tanimId ?? null, tanimKodu: tn?.kod ?? null, tanimAdi: tn?.ad ?? null, tip: tn?.tip ?? 'palet', dara: t.dara ?? 0,
          kapasiteAdet: t.kapasiteAdet ?? null, kapasiteKg: t.kapasiteKg ?? null, daraToplami, brutKg: carpan ? y4(miktar * carpan + daraToplami) : null,
          miktar, kayitSayisi: ks.length, etiket: tasiyiciEtiketi({ sscc: t.sscc, barkod: u?.barkod, birim: u?.birim ?? '', toplamMiktar: miktar,
          kayitSayisi: ks.length, lotNo: f.lotNo, skt: f.skt, uretimTarihi: f.uretimTarihi, daraKg: daraToplami }) };
      }),
      hareketler: hs.map((h) => { const hu = urun(h.urunId); return { id: h.id, urunId: h.urunId, urunKodu: hu?.kod ?? '?', urunAdi: hu?.ad ?? '?', birim: hu?.birim ?? '',
        depoId: h.depoId, depoAdi: depo(h.depoId)?.ad ?? '', tur: h.tur, yon: h.yon, miktar: h.miktar, birimMaliyet: h.birimMaliyet ?? null, lotNo: h.lotNo ?? null, skt: h.skt ?? null, tarih: h.tarih }; })
        .sort((a, b) => b.yon - a.yon || a.urunKodu.localeCompare(b.urunKodu) || String(a.skt ?? '9').localeCompare(String(b.skt ?? '9'))),
      muhasebeFisId: mf?.id ?? null, muhasebeFisNo: mf?.no ?? null,
      ...(uyarilar ? { uyarilar } : {}),
    };
  };

  /** FEFO: lot takipli malzemenin tüketimini SKT'si en yakın lotlardan dağıtır. */
  const lotDagit = (firmaId: string, depoId: string, urunId: string, miktar: number) => {
    const m = new Map<string, { lotNo: string; skt: string | null; miktar: number }>();
    for (const h of D().hareketler as any[]) {
      if (h.firmaId !== firmaId || h.depoId !== depoId || h.urunId !== urunId || !h.lotNo) continue;
      const k = `${h.lotNo}|${h.skt ?? ''}`;
      const x = m.get(k) ?? { lotNo: h.lotNo, skt: h.skt ?? null, miktar: 0 };
      x.miktar = y4(x.miktar + h.yon * h.miktar); m.set(k, x);
    }
    const lotlar = [...m.values()].filter((x) => x.miktar > 0).sort((a, b) => (a.skt ?? '9').localeCompare(b.skt ?? '9') || a.lotNo.localeCompare(b.lotNo));
    const r: { lotNo: string | null; skt: string | null; miktar: number }[] = [];
    let kalan = miktar;
    for (const l of lotlar) { if (kalan <= 1e-9) break; const al = Math.min(kalan, l.miktar); r.push({ lotNo: l.lotNo, skt: l.skt, miktar: y4(al) }); kalan = y4(kalan - al); }
    if (kalan > 1e-9) r.push({ lotNo: null, skt: null, miktar: kalan });
    return r;
  };

  const tanimListesi = (firmaId: string, hepsi?: boolean) => tanimlar().filter((t) => t.firmaId === firmaId && (hepsi || t.aktif))
    .sort((a, b) => a.kod.localeCompare(b.kod, 'tr'))
    .map(({ firmaId: _f, ...t }) => ({ ...t, kullanimSayisi: fisler().reduce((n, f) => n + f.tasiyicilar.filter((x) => x.tanimId === t.id).length, 0) }));
  const kapasite = (t: DTasiyici) => ({ kapasiteAdet: t.kapasiteAdet ?? null, kapasiteKg: t.kapasiteKg ?? null });
  const doluluk = (f: DFis, tasiyiciId: string) => {
    const ks = f.kayitlar.filter((k) => k.tasiyiciId === tasiyiciId);
    const c = kgCarpani(urun(f.urunId)?.birim) ?? 0;
    return { adet: ks.length, kg: y4(ks.reduce((x, k) => x + k.miktar, 0) * c) };
  };
  const doluysaKapat = (f: DFis, tasiyiciId: string) => {
    const t = f.tasiyicilar.find((x) => x.id === tasiyiciId);
    if (t && !t.kapali && tasiyiciDoldu(kapasite(t), doluluk(f, t.id))) t.kapali = true;
  };
  const tasiyiciAc = (firmaId: string, f: DFis, tanimId?: string): DTasiyici => {
    const a = ayar(firmaId);
    if (!a.gs1FirmaOneki) throw hata(409, 'ayar_eksik', 'SSCC için Üretim ayarlarında GS1 firma ön ekini girin.');
    const tn = tanimId ? tanimlar().find((x) => x.id === tanimId && x.firmaId === firmaId && x.aktif) : undefined;
    if (tanimId && !tn) throw hata(404, 'bulunamadi', 'Taşıyıcı tanımı bulunamadı.');
    const sira = a.ssccSira + 1;
    D().uretimAyar = { ...(D().uretimAyar ?? {}), [firmaId]: { ...a, ssccSira: sira } };
    const t: DTasiyici = { id: yeniId(), sira: f.tasiyicilar.length + 1, sscc: ssccOlustur(a.gs1FirmaOneki, sira, a.ssccUzanti), kapali: false, zaman: simdi(),
      tanimId: tn?.id ?? null, dara: tn?.dara ?? 0, kapasiteAdet: tn?.kapasiteAdet ?? null, kapasiteKg: tn?.kapasiteKg ?? null };
    f.tasiyicilar.push(t);
    return t;
  };

  const kayitEkle = (firmaId: string, f: DFis, g: UretimKayitGirdisi) => {
    if (f.durum === 'planlandi') Object.assign(f, { durum: 'uretimde', baslamaZamani: simdi() });
    else if (f.durum !== 'uretimde') throw hata(409, 'gecersiz_durum', 'Yalnızca planlanan ya da üretimdeki fişe üretim kaydı girilir.');
    if (!(g.miktar > 0)) throw hata(400, 'gecersiz_girdi', 'Miktar sıfırdan büyük olmalı.');
    const adet = Math.max(1, Math.min(500, Math.floor(g.adet ?? 1)));
    const r = receteler().find((x) => x.id === f.receteId)!;
    const carpan = kgCarpani(urun(f.urunId)?.birim);
    const kg = carpan ? g.miktar * carpan : undefined;
    let secili: DTasiyici | undefined;
    if (g.tasiyiciId) {
      secili = f.tasiyicilar.find((x) => x.id === g.tasiyiciId);
      if (!secili) throw hata(404, 'bulunamadi', 'Taşıyıcı bulunamadı.');
      if (secili.kapali) throw hata(409, 'gecersiz_durum', 'Taşıyıcı kapatılmış; yeni taşıyıcı açın.');
      const h = tasiyiciSigmaHatasi(kapasite(secili), doluluk(f, secili.id), { adet, kg: kg != null ? kg * adet : undefined });
      if (h) throw hata(409, 'tasiyici_dolu', h);
    }
    if (r.tasiyiciZorunlu && g.tasiyicisiz) throw hata(409, 'tasiyici_gerekli', 'Bu reçetede taşıyıcı zorunlu.');
    const son = Math.max(0, ...f.kayitlar.map((k) => k.sira));
    const eklenen = [];
    for (let i = 1; i <= adet; i++) {
      const sira = son + i; const seriNo = seriNoUret(f.lotNo, sira);
      const e = etiket(f, { seriNo, miktar: g.miktar });
      // Taşıyıcı: seçilen; yoksa sığan son açık taşıyıcı; o da yoksa reçetenin taşıyıcı tanımıyla yenisi.
      let tasiyiciId: string | null = secili?.id ?? null;
      if (!secili && !g.tasiyicisiz) {
        let t = [...f.tasiyicilar].reverse().find((x) => !x.kapali && !tasiyiciSigmaHatasi(kapasite(x), doluluk(f, x.id), { adet: 1, kg }));
        if (!t && (r.tasiyiciTanimId || r.tasiyiciZorunlu) && ayar(firmaId).gs1FirmaOneki) t = tasiyiciAc(firmaId, f, r.tasiyiciTanimId ?? undefined);
        tasiyiciId = t?.id ?? null;
      }
      if (r.tasiyiciZorunlu && !tasiyiciId) throw hata(409, 'tasiyici_gerekli', 'Bu reçetede taşıyıcı zorunlu: önce taşıyıcı (palet) açın.');
      const k: DKayit = { id: yeniId(), sira, seriNo, miktar: g.miktar, dara: g.dara ?? 0, tasiyiciId, personel: g.personel || f.personel, karekod: e.icerik, basimSayisi: 0, zaman: simdi() };
      f.kayitlar.push(k);
      eklenen.push({ id: k.id, sira, seriNo, miktar: k.miktar, etiket: e });
      if (tasiyiciId) doluysaKapat(f, tasiyiciId);
    }
    return eklenen;
  };

  const tamamla = (firmaId: string, f: DFis, g: UretimTamamlaGirdisi) => {
    if (!['planlandi', 'uretimde'].includes(f.durum)) throw hata(409, 'gecersiz_durum', 'Bu fiş tamamlanabilir durumda değil.');
    const a = ayar(firmaId);
    const km = kayitMiktari(f);
    const uretilen = f.kayitlar.length ? km : (g.uretilen ?? f.planlananMiktar);
    if (f.kayitlar.length && g.uretilen && Math.abs(g.uretilen - km) > 1e-6) throw hata(409, 'gecersiz_girdi', `Üretim kayıtlarının toplamı ${km}; üretilen miktar kayıtlardan gelir.`);
    const oran = uretilen / f.planlananMiktar;
    const elle = new Map((g.satirlar ?? []).map((s) => [s.id, s.miktar]));
    const uyarilar: string[] = [];
    const tuketim = f.satirlar.map((s) => {
      const beklenen = y4(s.sabit ? s.planlanan : s.planlanan * oran);
      const miktar = y4(elle.get(s.id) ?? beklenen);
      const td = toleransDurumu(beklenen, miktar, s.tolerans);
      const u = urun(s.urunId);
      if (td !== 'uygun') uyarilar.push(`${u?.kod} ${u?.ad}: ${miktar} tüketildi, beklenen ${beklenen} (tolerans %${s.tolerans}, ${td}).`);
      return { s, miktar, birimMaliyet: birimMaliyet(firmaId, s.urunId) };
    });
    if (uyarilar.length && a.toleransEngelle) throw hata(409, 'tolerans_disi', `Tolerans dışı tüketim: ${uyarilar.join(' ')}`);
    const ekGider = g.ekGider ?? f.ekGider;
    const m = uretimMaliyeti({ satirlar: tuketim, uretilen, birimIsletmeGideri: f.birimIsletmeGideri, ekGider });
    const r = receteler().find((x) => x.id === f.receteId)!;
    const aciklama = `${f.no} ${r.kod}`;
    for (const t of tuketim) {
      Object.assign(t.s, { miktar: t.miktar, birimMaliyet: t.birimMaliyet });
      if (t.miktar <= 0) continue;
      const parcalar = urun(t.s.urunId)?.lotTakibi ? lotDagit(firmaId, f.tuketimDepoId, t.s.urunId, t.miktar) : [{ lotNo: null, skt: null, miktar: t.miktar }];
      for (const p of parcalar) y.hareketYaz(firmaId, { depoId: f.tuketimDepoId, urunId: t.s.urunId, tur: 'uretim_cikis', yon: -1, miktar: p.miktar, birimMaliyet: t.birimMaliyet,
        lotNo: p.lotNo, skt: p.skt, belgeNo: f.no, aciklama, tarih: f.tarih, uretimFisId: f.id });
    }
    y.hareketYaz(firmaId, { depoId: f.depoId, urunId: f.urunId, tur: 'uretim_giris', yon: 1, miktar: uretilen, birimMaliyet: m.birimMaliyet, lotNo: f.lotNo, skt: f.skt,
      belgeNo: f.no, aciklama, tarih: f.tarih, uretimFisId: f.id });
    Object.assign(f, { durum: 'tamamlandi', uretilenMiktar: uretilen, ekGider, malzemeMaliyeti: m.malzeme, giderToplami: m.gider, toplamMaliyet: m.toplam,
      birimMaliyet: m.birimMaliyet, baslamaZamani: f.baslamaZamani ?? simdi(), tamamlanmaZamani: simdi() });
    for (const t of f.tasiyicilar) t.kapali = true;
    y.otomatikMuhasebe(firmaId, f.id);
    return uyarilar;
  };

  const fisOlustur = (firmaId: string, g: Parameters<UretimApi['uretimFisiOlustur']>[1]) => {
    const r = receteGetir(firmaId, g.receteId);
    if (!r.aktif) throw hata(409, 'gecersiz_durum', 'Pasif reçeteyle üretim yapılamaz.');
    if (!(g.planlananMiktar > 0)) throw hata(400, 'gecersiz_girdi', 'Üretim miktarı sıfırdan büyük olmalı.');
    const depoId = g.depoId || r.depoId;
    if (!depoId) throw hata(400, 'gecersiz_girdi', 'Üretim deposu seçilmeli.');
    const tuketimDepoId = g.tuketimDepoId || r.tuketimDepoId || depoId;
    depoDenetle(firmaId, depoId); depoDenetle(firmaId, tuketimDepoId);
    const tarih = g.tarih || y.bugun();
    const uretimTarihi = g.uretimTarihi || tarih;
    const skt = g.skt || sktHesapla(uretimTarihi, r.rafOmruGun);
    if (skt && skt < uretimTarihi) throw hata(400, 'gecersiz_girdi', 'Son kullanma tarihi üretim tarihinden önce olamaz.');
    const u = urun(r.urunId);
    if (u?.sktTakibi && !skt) throw hata(400, 'gecersiz_girdi', `${u.kod} SKT takipli: son kullanma tarihi girin ya da reçeteye raf ömrü yazın.`);
    if (g.lotNo && !/^[!"%&'()*+,\-./0-9:;<=>?A-Z_a-z]{1,20}$/.test(g.lotNo)) throw hata(400, 'gecersiz_girdi', 'Lot numarası en fazla 20 karakter; yalnızca harf, rakam ve - . / gibi GS1 karakterleri.');
    const yil = Number(tarih.slice(0, 4));
    const sira = Math.max(0, ...fisler().filter((x) => x.firmaId === firmaId && x.tarih.startsWith(String(yil))).map((x) => x.sira)) + 1;
    const ihtiyac = receteIhtiyaci(r, g.planlananMiktar);
    const f: DFis = {
      id: yeniId(), firmaId, sira, no: uretimFisNo(yil, sira), tarih, receteId: r.id, urunId: r.urunId, depoId, tuketimDepoId, durum: 'planlandi',
      planlananMiktar: g.planlananMiktar, uretilenMiktar: 0, planlananBaslangic: g.planlananBaslangic || null, planlananBitis: g.planlananBitis || null,
      uretimTarihi, skt: skt ?? null, lotNo: g.lotNo || lotNoUret(uretimTarihi, sira), birimIsletmeGideri: g.birimIsletmeGideri ?? r.birimIsletmeGideri, ekGider: g.ekGider ?? 0,
      malzemeMaliyeti: null, giderToplami: null, toplamMaliyet: null, birimMaliyet: null, personel: g.personel || null, aciklama: g.aciklama || null,
      baslamaZamani: null, tamamlanmaZamani: null, olusturmaZamani: simdi(),
      satirlar: r.satirlar.map((s, i) => ({ id: yeniId(), sira: i + 1, urunId: s.urunId, planlanan: ihtiyac[i].miktar, miktar: ihtiyac[i].miktar, tolerans: s.tolerans, sabit: s.sabit, birimMaliyet: null })),
      kayitlar: [], tasiyicilar: [],
    };
    fisler().push(f);
    let uyarilar: string[] | undefined;
    if (g.tamamla) {
      if (r.qrOlustur) kayitEkle(firmaId, f, { miktar: g.planlananMiktar, personel: g.personel });
      uyarilar = tamamla(firmaId, f, { uretilen: r.qrOlustur ? undefined : g.planlananMiktar });
    } else if (g.baslat) Object.assign(f, { durum: 'uretimde', baslamaZamani: simdi() });
    return detay(f, uyarilar ?? []);
  };

  const receteYaz = (firmaId: string, g: ReceteGirdisi, id?: string) => {
    gorunurUrun(firmaId, g.urunId);
    for (const s of g.satirlar) gorunurUrun(firmaId, s.urunId);
    for (const x of [g.depoId, g.tuketimDepoId]) if (x) depoDenetle(firmaId, x);
    if (g.tasiyiciTanimId && !tanimlar().some((t) => t.id === g.tasiyiciTanimId && t.firmaId === firmaId)) throw hata(404, 'bulunamadi', 'Taşıyıcı tanımı bulunamadı.');
    if (!g.kod?.trim()) throw hata(400, 'gecersiz_girdi', 'Reçete kodu girilmeli.');
    if (!g.ad || g.ad.trim().length < 2) throw hata(400, 'gecersiz_girdi', 'Reçete adı en az 2 karakter olmalı.');
    const h = receteHatasi(g, agac(firmaId, id));
    if (h) throw hata(400, 'gecersiz_girdi', h);
    if (receteler().some((r) => r.firmaId === firmaId && r.kod === g.kod.trim() && r.id !== id)) throw hata(409, 'cakisma', `${g.kod} kodlu reçete zaten var.`);
    const v = {
      kod: g.kod.trim(), ad: g.ad.trim(), urunId: g.urunId, miktar: g.miktar, depoId: g.depoId || null, tuketimDepoId: g.tuketimDepoId || null, uretimGrubu: g.uretimGrubu || null,
      birimIsletmeGideri: g.birimIsletmeGideri ?? 0, rafOmruGun: g.rafOmruGun || null, kgBazli: !!g.kgBazli, tasiyiciZorunlu: !!g.tasiyiciZorunlu, qrOlustur: g.qrOlustur !== false,
      satilamaz: !!g.satilamaz, sablon: !!g.sablon, aktif: g.aktif !== false, aciklama: g.aciklama || null, tasiyiciTanimId: g.tasiyiciTanimId || null,
      satirlar: g.satirlar.map((s) => ({ id: yeniId(), urunId: s.urunId, miktar: s.miktar, tolerans: s.tolerans ?? 0, sabit: !!s.sabit, aciklama: s.aciklama || null })),
      guncellemeZamani: simdi(),
    };
    if (id) {
      const r = receteGetir(firmaId, id);
      if (r.urunId !== g.urunId && fisler().some((f) => f.receteId === id)) throw hata(409, 'gecersiz_durum', 'Üretim fişi olan reçetenin mamulü değiştirilemez; yeni reçete açın.');
      Object.assign(r, v);
      return r;
    }
    const r: DRecete = { id: yeniId(), firmaId, ...v, olusturmaZamani: simdi() };
    receteler().push(r);
    return r;
  };

  // ---------------------------------------------------------------- Örnek veri
  /** Önizlemede üretim örneği: köfte reçeteleri, hammaddeler (lotlu kıyma) ve örnek fişler. Bir kez kurulur. */
  /** Örnek taşıyıcı tanımları (palet, kasa). */
  const tanimKur = (M: string) => {
    const tn = (kod: string, ad: string, tip: TasiyiciTanimi['tip'], dara: number, kapasiteAdet: number | null, kapasiteKg: number | null, aciklama: string | null = null) => {
      const t: DTanim = { id: yeniId(), firmaId: M, kod, ad, tip, dara, kapasiteAdet, kapasiteKg, aktif: true, aciklama };
      tanimlar().push(t);
      return t.id;
    };
    const euro = tn('PL-01', 'Euro palet 80×120', 'palet', 25, 40, 800, 'Koli istifi en fazla 40 koli');
    const yarim = tn('PL-02', 'Yarım palet 60×80', 'palet', 12, 8, 220, 'Soğuk oda için 8 kasa');
    tn('KS-01', 'Gıda kasası (mavi)', 'kasa', 1.8, 4, 25);
    return { euro, yarim };
  };

  const kur = (): boolean => {
    const d = D();
    // Taşıyıcı tanımları sonradan geldi: önceki önizleme verisine de eklenir.
    if (d.uretimReceteler?.length && !tanimlar().length) {
      const { euro, yarim } = tanimKur('f-merkez');
      for (const r of receteler()) if (r.firmaId === 'f-merkez' && !r.tasiyiciTanimId) r.tasiyiciTanimId = r.kod === 'RCT.0001' ? euro : r.kod === 'RCT.0002' ? yarim : null;
      return true;
    }
    if (d.uretimReceteler?.length || !d.depolar?.some((x: any) => x.id === 'd-ana')) return false;
    const M = 'f-merkez';
    const barkod = (govde: string) => govde + eanKontrolHanesi(govde);
    const ekle = (id: string, ek: Record<string, unknown>) => { if (!urun(id)) y.urunEkle(id, M, { aktif: true, ortak: false, kdvOrani: 1, alisKdv: 1, iadeKdv: 1, ...ek }); };
    ekle('u-kiyma', { kod: 'HAM-005', ad: 'Dana kıyma', birim: 'KG', hesapTuru: 'hammadde', kategori1: 'Et ürünleri', lotTakibi: true, sktTakibi: true, rafReyon: 'S1-B-01' });
    ekle('u-sogan', { kod: 'HAM-006', ad: 'Kuru soğan', birim: 'KG', hesapTuru: 'hammadde', kategori1: 'Sebze', rafReyon: 'D1-A-02' });
    ekle('u-baharat', { kod: 'HAM-007', ad: 'Köfte baharatı', birim: 'KG', hesapTuru: 'hammadde', kategori1: 'Baharat', rafReyon: 'K1-C-01' });
    ekle('u-galeta', { kod: 'HAM-008', ad: 'Galeta unu', birim: 'KG', hesapTuru: 'hammadde', kategori1: 'Kuru gıda', rafReyon: 'K1-C-02' });
    ekle('u-harc', { kod: 'MAM-001', ad: 'Köfte harcı (25 kg kasa)', birim: 'KG', hesapTuru: 'mamul', kategori1: 'Yarı mamul', sktTakibi: true, lotTakibi: true,
      barkod: barkod('869000000010'), muhasebeKodu: '152.01', rafReyon: 'S1-B-04' });
    const h = (urunId: string, miktar: number, maliyet: number, lotNo: string | null = null, skt: string | null = null) =>
      d.hareketler.push({ id: yeniId(), firmaId: M, depoId: 'd-ana', urunId, tur: 'giris', yon: 1, miktar, birimMaliyet: maliyet, lotNo, skt, belgeNo: 'DMO-URT',
        aciklama: 'Üretim hammaddesi girişi', tarih: `${y.gunOnce(6)}T08:30:00`, zaman: Date.now() - 6 * 86_400_000 });
    h('u-kiyma', 60, 410, 'KY261201', y.gunOnce(-4));
    h('u-kiyma', 90, 425, 'KY261208', y.gunOnce(-9));
    h('u-sogan', 80, 18);
    h('u-baharat', 12, 260);
    h('u-galeta', 30, 52);
    // Hesap planı olan firmaya 7/A üretim hesapları
    for (const firmaId of [...new Set((d.muhHesaplar ?? []).map((x: any) => x.firmaId as string))]) {
      for (const [kod, ad] of [['710', 'DİREKT İLK MADDE VE MALZEME GİDERLERİ'], ['710.01', 'DİREKT İLK MADDE VE MALZEME GİDERLERİ'], ['711', 'DİREKT İLK MADDE VE MALZEME YANSITMA HESABI'],
        ['711.01', 'DİREKT İLK MADDE VE MALZEME YANSITMA'], ['730', 'GENEL ÜRETİM GİDERLERİ'], ['730.01', 'GENEL ÜRETİM GİDERLERİ'], ['731', 'GENEL ÜRETİM GİDERLERİ YANSITMA HESABI'],
        ['731.01', 'GENEL ÜRETİM GİDERLERİ YANSITMA']]) {
        if (!d.muhHesaplar.some((x: any) => x.firmaId === firmaId && x.kod === kod)) d.muhHesaplar.push({ id: yeniId(), firmaId, kod, ad, bakiyeTuru: 'borclu', aktif: true, aciklama: null });
      }
    }
    d.uretimAyar = { ...(d.uretimAyar ?? {}), [M]: { ...VARSAYILAN_URETIM_AYARI, gs1FirmaOneki: '8690000', ssccSira: 0 } };
    const { euro, yarim } = tanimKur(M);
    const r1 = receteYaz(M, { kod: 'RCT.0001', ad: 'Burger köftesi 120 g (100 adet)', urunId: 'u1', miktar: 100, depoId: 'd-ana', uretimGrubu: 'Et hazırlık', tasiyiciTanimId: euro,
      birimIsletmeGideri: 0.6, rafOmruGun: 5, kgBazli: false, tasiyiciZorunlu: false, qrOlustur: true, satilamaz: false, sablon: false, aktif: true,
      aciklama: 'Kasap hattında şekillendirilir, -18 °C şoklanır.',
      satirlar: [{ urunId: 'u-kiyma', miktar: 10.5, tolerans: 3, sabit: false }, { urunId: 'u-sogan', miktar: 1.2, tolerans: 5, sabit: false },
        { urunId: 'u-baharat', miktar: 0.3, tolerans: 0, sabit: false }, { urunId: 'u-galeta', miktar: 0.5, tolerans: 5, sabit: false }] });
    const r2 = receteYaz(M, { kod: 'RCT.0002', ad: 'Köfte harcı 25 kg', urunId: 'u-harc', miktar: 25, depoId: 'd-ana', uretimGrubu: 'Et hazırlık', tasiyiciTanimId: yarim,
      birimIsletmeGideri: 4, rafOmruGun: 3, kgBazli: true, tasiyiciZorunlu: false, qrOlustur: true, satilamaz: false, sablon: false, aktif: true,
      satirlar: [{ urunId: 'u-kiyma', miktar: 21.5, tolerans: 2, sabit: false }, { urunId: 'u-sogan', miktar: 2.4, tolerans: 5, sabit: false },
        { urunId: 'u-baharat', miktar: 0.6, tolerans: 0, sabit: false }, { urunId: 'u-galeta', miktar: 0.5, tolerans: 5, sabit: false }] });
    // Dün tamamlanan köfte üretimi (2 koli × 48 + 4 adet), bugün tartılan harç kasaları ve planlanan üretim.
    const f1 = fisler()[fisOlusturIc(M, { receteId: r1.id, planlananMiktar: 100, tarih: y.gunOnce(1), personel: 'Ali Usta' })];
    kayitEkle(M, f1, { miktar: 48, adet: 2, personel: 'Ali Usta' });
    kayitEkle(M, f1, { miktar: 4, personel: 'Ali Usta' });
    tamamla(M, f1, {});
    const f2 = fisler()[fisOlusturIc(M, { receteId: r2.id, planlananMiktar: 75, personel: 'Ayşe Kaya' })];
    kayitEkle(M, f2, { miktar: 25.12, dara: 1.8, personel: 'Ayşe Kaya' });
    kayitEkle(M, f2, { miktar: 24.86, dara: 1.8, personel: 'Ayşe Kaya' });
    fisOlusturIc(M, { receteId: r1.id, planlananMiktar: 200, tarih: y.gunOnce(-1), planlananBaslangic: `${y.gunOnce(-1)}T07:00`, planlananBitis: `${y.gunOnce(-1)}T12:00` });
    return true;
  };
  const fisOlusturIc = (firmaId: string, g: Parameters<UretimApi['uretimFisiOlustur']>[1]) => { fisOlustur(firmaId, g); return fisler().length - 1; };

  const fisGuncelle = (firmaId: string, id: string, g: Parameters<UretimApi['uretimFisiGuncelle']>[2]) => {
    const f = fisGetir(firmaId, id);
    if (!['planlandi', 'uretimde'].includes(f.durum)) throw hata(409, 'gecersiz_durum', 'Tamamlanan ya da iptal edilen fiş düzenlenemez.');
    if (g.lotNo && g.lotNo !== f.lotNo && f.kayitlar.length) throw hata(409, 'gecersiz_durum', 'Etiketi basılmış üretim kaydı varken lot numarası değiştirilemez.');
    if (f.kayitlar.length && ((g.skt && g.skt !== f.skt) || (g.uretimTarihi && g.uretimTarihi !== f.uretimTarihi))) {
      throw hata(409, 'gecersiz_durum', 'Etiketi basılmış üretim kaydı varken üretim tarihi ve SKT değiştirilemez; kayıtları silip yeniden girin.');
    }
    for (const x of [g.depoId, g.tuketimDepoId]) if (x) depoDenetle(firmaId, x);
    const uretimTarihi = g.uretimTarihi || f.uretimTarihi;
    const skt = g.skt === undefined ? f.skt : (g.skt || null);
    if (skt && skt < uretimTarihi) throw hata(400, 'gecersiz_girdi', 'Son kullanma tarihi üretim tarihinden önce olamaz.');
    const planlanan = g.planlananMiktar ?? f.planlananMiktar;
    if (!(planlanan > 0)) throw hata(400, 'gecersiz_girdi', 'Üretim miktarı sıfırdan büyük olmalı.');
    Object.assign(f, { tarih: g.tarih || f.tarih, depoId: g.depoId || f.depoId, tuketimDepoId: g.tuketimDepoId || f.tuketimDepoId, planlananMiktar: planlanan,
      planlananBaslangic: g.planlananBaslangic ?? f.planlananBaslangic, planlananBitis: g.planlananBitis ?? f.planlananBitis, uretimTarihi, skt, lotNo: g.lotNo || f.lotNo,
      birimIsletmeGideri: g.birimIsletmeGideri ?? f.birimIsletmeGideri, ekGider: g.ekGider ?? f.ekGider, personel: g.personel ?? f.personel, aciklama: g.aciklama ?? f.aciklama });
    if (g.planlananMiktar) {
      const r = receteler().find((x) => x.id === f.receteId)!;
      const ih = receteIhtiyaci(r, planlanan);
      r.satirlar.forEach((s, i) => { const fs = f.satirlar.find((x) => x.urunId === s.urunId); if (fs) Object.assign(fs, { planlanan: ih[i].miktar, miktar: ih[i].miktar }); });
    }
    for (const s of g.satirlar ?? []) { const fs = f.satirlar.find((x) => x.id === s.id); if (fs) fs.miktar = s.miktar; }
    return f;
  };

  // ---------------------------------------------------------------- Uçlar
  const api: UretimApi = {
    async uretimAyar(firmaId) { izin(firmaId, 'stok.oku'); const { ssccSira: _s, ...a } = ayar(firmaId); return bekle(a); },
    async uretimAyarKaydet(firmaId, a) {
      izin(firmaId, 'stok.yaz');
      const v: UretimAyari = { ...VARSAYILAN_URETIM_AYARI, ...a, gs1FirmaOneki: a.gs1FirmaOneki?.trim() || null };
      const h = uretimAyariHatasi(v);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      D().uretimAyar = { ...(D().uretimAyar ?? {}), [firmaId]: { ...v, ssccSira: ayar(firmaId).ssccSira } };
      kaydet();
      return bekle(v);
    },
    async receteler(firmaId, hepsi) {
      izin(firmaId, 'stok.oku');
      return bekle(receteler().filter((r) => r.firmaId === firmaId && (hepsi || r.aktif)).map(receteOzeti).sort((a, b) => a.kod.localeCompare(b.kod, 'tr', { numeric: true })));
    },
    async recete(firmaId, id) { izin(firmaId, 'stok.oku'); return bekle(receteDetay(receteGetir(firmaId, id))); },
    async receteKaydet(firmaId, g, id) { izin(firmaId, 'stok.yaz'); const r = islem(() => receteYaz(firmaId, g, id)); kaydet(); return bekle(receteDetay(r)); },
    async receteSil(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      receteGetir(firmaId, id);
      const n = fisler().filter((f) => f.receteId === id).length;
      if (n) throw hata(409, 'kullaniliyor', `Bu reçeteyle ${n} üretim fişi var; silinemez, pasife alın.`);
      D().uretimReceteler = receteler().filter((r) => r.id !== id);
      kaydet();
      return bekle({ silindi: true });
    },
    async receteIhtiyac(firmaId, id, miktar, depoId): Promise<IhtiyacListesi> {
      izin(firmaId, 'stok.oku');
      const r = receteDetay(receteGetir(firmaId, id));
      const dp = depoId ?? r.tuketimDepoId ?? r.depoId;
      const stok = stokMap(dp, r.satirlar.map((s) => s.urunId));
      const ih = receteIhtiyaci(r, miktar);
      const satirlar = r.satirlar.map((s, i) => ({ urunId: s.urunId, urunKodu: s.urunKodu, urunAdi: s.urunAdi, birim: s.birim, miktar: ih[i].miktar, alt: ih[i].alt, ust: ih[i].ust,
        sabit: ih[i].sabit, stok: stok.get(s.urunId) ?? 0, eksik: Math.max(0, y4(ih[i].miktar - (stok.get(s.urunId) ?? 0))), birimMaliyet: s.birimMaliyet, tutar: y2(ih[i].miktar * s.birimMaliyet) }));
      return bekle({ depoId: dp, miktar, satirlar, uretilebilir: uretilebilirMiktar(r, stok), maliyet: uretimMaliyeti({ satirlar, uretilen: miktar, birimIsletmeGideri: r.birimIsletmeGideri }) });
    },
    async uretimFisleri(firmaId, f = {}) {
      izin(firmaId, 'stok.oku');
      return bekle(fisler().filter((x) => x.firmaId === firmaId && (!f.durum || x.durum === f.durum) && (!f.receteId || x.receteId === f.receteId)
        && (!f.baslangic || x.tarih >= f.baslangic) && (!f.bitis || x.tarih <= f.bitis)).sort((a, b) => b.tarih.localeCompare(a.tarih) || b.sira - a.sira).map(ozet));
    },
    async uretimFisi(firmaId, id) { izin(firmaId, 'stok.oku'); return bekle(detay(fisGetir(firmaId, id))); },
    async uretimFisiOlustur(firmaId, g) { izin(firmaId, 'stok.yaz'); const r = islem(() => fisOlustur(firmaId, g)); kaydet(); return bekle(r); },
    async uretimFisiGuncelle(firmaId, id, g) { izin(firmaId, 'stok.yaz'); const f = islem(() => fisGuncelle(firmaId, id, g)); kaydet(); return bekle(detay(f)); },
    async uretimBaslat(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      if (f.durum !== 'planlandi') throw hata(409, 'gecersiz_durum', 'Yalnızca planlanan fiş üretime alınır.');
      Object.assign(f, { durum: 'uretimde', baslamaZamani: simdi() }); kaydet();
      return bekle(detay(f));
    },
    async uretimKaydiEkle(firmaId, id, g) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      const eklenen = islem(() => kayitEkle(firmaId, f, g)); kaydet();
      return bekle({ eklenen, fis: detay(f) });
    },
    async uretimKaydiSil(firmaId, id, kayitId) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      if (!['planlandi', 'uretimde'].includes(f.durum)) throw hata(409, 'gecersiz_durum', 'Tamamlanan fişin kaydı silinemez; önce üretimi geri alın.');
      if (!f.kayitlar.some((k) => k.id === kayitId)) throw hata(404, 'bulunamadi', 'Üretim kaydı bulunamadı.');
      f.kayitlar = f.kayitlar.filter((k) => k.id !== kayitId); kaydet();
      return bekle(detay(f));
    },
    async uretimEtiketBasildi(firmaId, id, kayitId) {
      izin(firmaId, 'stok.yaz');
      const k = fisGetir(firmaId, id).kayitlar.find((x) => x.id === kayitId);
      if (!k) throw hata(404, 'bulunamadi', 'Üretim kaydı bulunamadı.');
      k.basimSayisi += 1; kaydet();
      return bekle({ basimSayisi: k.basimSayisi });
    },
    async uretimTasiyiciAc(firmaId, id, tanimId) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      if (!['planlandi', 'uretimde'].includes(f.durum)) throw hata(409, 'gecersiz_durum', 'Tamamlanan fişe taşıyıcı açılmaz.');
      islem(() => tasiyiciAc(firmaId, f, tanimId ?? receteler().find((x) => x.id === f.receteId)?.tasiyiciTanimId ?? undefined));
      kaydet();
      return bekle(detay(f));
    },
    async uretimTasiyiciYenidenAc(firmaId, id, tasiyiciId) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      if (!['planlandi', 'uretimde'].includes(f.durum)) throw hata(409, 'gecersiz_durum', 'Tamamlanan fişin taşıyıcısı açılamaz.');
      const t = f.tasiyicilar.find((x) => x.id === tasiyiciId);
      if (!t) throw hata(404, 'bulunamadi', 'Taşıyıcı bulunamadı.');
      t.kapali = false; kaydet();
      return bekle(detay(f));
    },
    async uretimKaydiTasi(firmaId, id, kayitId, tasiyiciId) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      if (!['planlandi', 'uretimde'].includes(f.durum)) throw hata(409, 'gecersiz_durum', 'Tamamlanan fişin kaydı taşınamaz; önce üretimi geri alın.');
      const k = f.kayitlar.find((x) => x.id === kayitId);
      if (!k) throw hata(404, 'bulunamadi', 'Üretim kaydı bulunamadı.');
      if (k.tasiyiciId === tasiyiciId) return bekle(detay(f));
      if (!tasiyiciId && receteler().find((x) => x.id === f.receteId)?.tasiyiciZorunlu) throw hata(409, 'tasiyici_gerekli', 'Bu reçetede taşıyıcı zorunlu.');
      if (tasiyiciId) {
        const t = f.tasiyicilar.find((x) => x.id === tasiyiciId);
        if (!t) throw hata(404, 'bulunamadi', 'Taşıyıcı bulunamadı.');
        if (t.kapali) throw hata(409, 'gecersiz_durum', 'Kapalı taşıyıcıya kayıt eklenemez; önce taşıyıcıyı açın.');
        const c = kgCarpani(urun(f.urunId)?.birim);
        const h = tasiyiciSigmaHatasi(kapasite(t), doluluk(f, t.id), { adet: 1, kg: c ? k.miktar * c : undefined });
        if (h) throw hata(409, 'tasiyici_dolu', h);
      }
      k.tasiyiciId = tasiyiciId;
      if (tasiyiciId) doluysaKapat(f, tasiyiciId);
      kaydet();
      return bekle(detay(f));
    },
    async tasiyiciTanimlari(firmaId, hepsi) {
      izin(firmaId, 'stok.oku');
      return bekle(tanimListesi(firmaId, hepsi));
    },
    async tasiyiciTanimKaydet(firmaId, g, id) {
      izin(firmaId, 'stok.yaz');
      const v = { kod: (g.kod ?? '').trim(), ad: (g.ad ?? '').trim(), tip: g.tip ?? 'palet', dara: g.dara ?? 0, kapasiteAdet: g.kapasiteAdet ?? null, kapasiteKg: g.kapasiteKg ?? null,
        aktif: g.aktif !== false, aciklama: g.aciklama || null };
      const h = tasiyiciTanimHatasi(v);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      if (tanimlar().some((t) => t.firmaId === firmaId && t.kod === v.kod && t.id !== id)) throw hata(409, 'cakisma', `${v.kod} kodlu taşıyıcı zaten var.`);
      let t = id ? tanimlar().find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !t) throw hata(404, 'bulunamadi', 'Taşıyıcı tanımı bulunamadı.');
      if (t) Object.assign(t, v);
      else { t = { id: yeniId(), firmaId, ...v }; tanimlar().push(t); }
      kaydet();
      return bekle(tanimListesi(firmaId, true).find((x) => x.id === t!.id)!);
    },
    async tasiyiciTanimSil(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      const t = tanimlar().find((x) => x.id === id && x.firmaId === firmaId);
      if (!t) throw hata(404, 'bulunamadi', 'Taşıyıcı tanımı bulunamadı.');
      if (fisler().some((f) => f.tasiyicilar.some((x) => x.tanimId === id)) || receteler().some((r) => r.tasiyiciTanimId === id)) {
        throw hata(409, 'kullaniliyor', 'Bu taşıyıcı tanımı kullanılmış ya da reçeteye bağlı; silinemez, pasife alın.');
      }
      D().uretimTasiyiciTanimlari = tanimlar().filter((x) => x.id !== id); kaydet();
      return bekle({ silindi: true });
    },
    async uretimTasiyiciKapat(firmaId, id, tasiyiciId) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      const t = f.tasiyicilar.find((x) => x.id === tasiyiciId);
      if (!t) throw hata(404, 'bulunamadi', 'Taşıyıcı bulunamadı.');
      t.kapali = true; kaydet();
      return bekle(detay(f));
    },
    async uretimTamamla(firmaId, id, g = {}) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      const uyarilar = islem(() => tamamla(firmaId, f, g)); kaydet();
      return bekle(detay(f, uyarilar));
    },
    async uretimGeriAl(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      if (f.durum !== 'tamamlandi') throw hata(409, 'gecersiz_durum', 'Yalnızca tamamlanan üretim geri alınır.');
      const kalan = y4(y.bakiye(f.depoId, f.urunId));
      const u = urun(f.urunId);
      if (kalan + 1e-9 < f.uretilenMiktar) throw hata(409, 'yetersiz_stok', `Üretilen ${f.uretilenMiktar} ${u?.birim} ${u?.ad} depoda yok (kalan ${kalan}); satılmış ya da kullanılmış üretim geri alınamaz.`);
      if ((D().wmsHareketler ?? []).some((h: any) => h.depoId === f.depoId && h.urunId === f.urunId && h.lotNo === f.lotNo)) {
        throw hata(409, 'gecersiz_durum', 'Bu lot depo yönetiminde lokasyona yerleştirilmiş; önce yerleştirmeyi geri alın.');
      }
      y.muhasebeFisSil(firmaId, f.id);
      D().hareketler = (D().hareketler as any[]).filter((h) => h.uretimFisId !== f.id);
      Object.assign(f, { durum: 'uretimde', uretilenMiktar: 0, malzemeMaliyeti: null, giderToplami: null, toplamMaliyet: null, birimMaliyet: null, tamamlanmaZamani: null });
      for (const s of f.satirlar) s.birimMaliyet = null;
      kaydet();
      return bekle(detay(f));
    },
    async uretimIptal(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      const f = fisGetir(firmaId, id);
      if (f.durum === 'tamamlandi') throw hata(409, 'gecersiz_durum', 'Tamamlanan üretim iptal edilemez; önce geri alın.');
      if (f.durum === 'iptal') throw hata(409, 'gecersiz_durum', 'Fiş zaten iptal.');
      f.durum = 'iptal'; kaydet();
      return bekle(detay(f));
    },
    async uretimRaporu(firmaId, q = {}) {
      izin(firmaId, 'stok.oku');
      const bitis = q.bitis ?? y.bugun();
      const baslangic = q.baslangic ?? `${bitis.slice(0, 7)}-01`;
      const tamam = fisler().filter((f) => f.firmaId === firmaId && f.durum === 'tamamlandi' && f.tarih >= baslangic && f.tarih <= bitis);
      const urunler = new Map<string, any>();
      for (const f of tamam) {
        const u = urun(f.urunId);
        const x = urunler.get(f.urunId) ?? { urunId: f.urunId, urunKodu: u?.kod ?? '?', urunAdi: u?.ad ?? '?', birim: u?.birim ?? '', fisSayisi: 0, planlanan: 0, uretilen: 0, malzeme: 0, gider: 0, toplam: 0, etiketSayisi: 0 };
        Object.assign(x, { fisSayisi: x.fisSayisi + 1, planlanan: y4(x.planlanan + f.planlananMiktar), uretilen: y4(x.uretilen + f.uretilenMiktar), malzeme: y2(x.malzeme + (f.malzemeMaliyeti ?? 0)),
          gider: y2(x.gider + (f.giderToplami ?? 0)), toplam: y2(x.toplam + (f.toplamMaliyet ?? 0)), etiketSayisi: x.etiketSayisi + f.kayitlar.length });
        urunler.set(f.urunId, x);
      }
      const tuketim = new Map<string, any>();
      for (const f of tamam) for (const s of f.satirlar) {
        const u = urun(s.urunId);
        const x = tuketim.get(s.urunId) ?? { urunId: s.urunId, urunKodu: u?.kod ?? '?', urunAdi: u?.ad ?? '?', birim: u?.birim ?? '', beklenen: 0, miktar: 0, tutar: 0 };
        Object.assign(x, { beklenen: y4(x.beklenen + (s.sabit ? s.planlanan : s.planlanan * f.uretilenMiktar / f.planlananMiktar)), miktar: y4(x.miktar + s.miktar), tutar: y2(x.tutar + s.miktar * (s.birimMaliyet ?? 0)) });
        tuketim.set(s.urunId, x);
      }
      const d = fisler().filter((f) => f.firmaId === firmaId);
      return bekle({ baslangic, bitis,
        durumlar: { planlandi: d.filter((f) => f.durum === 'planlandi').length, uretimde: d.filter((f) => f.durum === 'uretimde').length, tamamlandi: tamam.length },
        urunler: [...urunler.values()].map((x) => ({ ...x, birimMaliyet: x.uretilen > 0 ? y4(x.toplam / x.uretilen) : null })).sort((a, b) => b.toplam - a.toplam),
        tuketim: [...tuketim.values()].map((x) => ({ ...x, sapma: y4(x.miktar - x.beklenen) })).sort((a, b) => b.tutar - a.tutar) });
    },
    async uretimIzle(firmaId, kod): Promise<Izlenebilirlik> {
      izin(firmaId, 'stok.oku');
      const k = kod.trim();
      const g = gs1Coz(k);
      const seri = g?.seri ?? k; const lot = g?.lot ?? k;
      const fs = fisler().filter((f) => f.firmaId === firmaId);
      let kayitId: string | null = null;
      let f = fs.find((x) => x.kayitlar.some((r) => { const e = r.seriNo === seri || r.karekod === k; if (e) kayitId = r.id; return e; }));
      f ??= fs.filter((x) => x.lotNo === lot || x.no === k).sort((a, b) => b.tarih.localeCompare(a.tarih))[0];
      if (!f) return bekle({ bulundu: false, kod: k });
      const fis = f;
      const sonraki = (D().hareketler as any[]).filter((h) => h.firmaId === firmaId && h.urunId === fis.urunId && h.lotNo === fis.lotNo && h.uretimFisId !== fis.id)
        .map((h) => ({ tur: h.tur, yon: h.yon, miktar: h.miktar, tarih: h.tarih, belgeNo: h.belgeNo ?? null, depoAdi: depo(h.depoId)?.ad ?? '' }));
      return bekle({ bulundu: true, kod: k, kayitId, fis: detay(fis), sonrakiHareketler: sonraki });
    },
  };
  return { api, kur };
}
