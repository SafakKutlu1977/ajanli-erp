/**
 * Önizleme (tarayıcı) için muhasebe: sunucudaki muhasebe rotalarının aynısı.
 * Kurallar @erp/ortak'taki muhasebe motorundan gelir; burada yalnızca veri okunur/yazılır.
 */
import {
  BAGLANTI_ROLLERI, FINANS_EVRAK_TURLERI, HESAP_KODU_DESENI, HesapCozucu, MUH_FIS_TURLERI, VARSAYILAN_MUHASEBE_AYARI,
  cariHareketFisi, faturaFisi, finansFisi, fisHatasi, hesapKoduKarsilastir, mizanHesapla, muhFisNo, satirlariBirlestir,
  standartHesapPlani, stokFisi, ustKod, bordroToplami, ikFisi, uretimFisi,
  type BakiyeTuru, type CariMuh, type FisTaslagi, type MuhBaglanti, type MuhFisTuru, type MuhHesap, type MuhKaynakTuru, type MuhasebeAyari, type UrunMuh,
} from '@erp/ortak';
import type { Api, MuhasebeBaglantisi } from './tipler';

export interface DemoMuhHesap { id: string; firmaId: string; kod: string; ad: string; bakiyeTuru: BakiyeTuru; aktif: boolean; aciklama: string | null }
export interface DemoMuhFis {
  id: string; firmaId: string; tur: MuhFisTuru; sira: number; no: string; tarih: string; aciklama: string | null;
  kaynakTur: MuhKaynakTuru | null; kaynakId: string | null; kaynakNo: string | null; tutar: number; olusturan: string; zaman: number;
  satirlar: { sira: number; hesapKodu: string; aciklama: string | null; borc: number; alacak: number }[];
}
export interface MuhasebeDurumu {
  muhHesaplar?: DemoMuhHesap[];
  muhBaglantilar?: (MuhasebeBaglantisi & { firmaId: string })[];
  muhAyar?: Record<string, MuhasebeAyari>;
  muhFisler?: DemoMuhFis[];
}

/** Demo durumundan muhasebenin okuduğu kısım (gevşek tipli: demo.ts'nin iç tipleri burada tekrar edilmez). */
/* eslint-disable @typescript-eslint/no-explicit-any */
type D = MuhasebeDurumu & Record<string, any>;

export interface MuhasebeYardimcilari {
  d: () => D;
  yeniId: () => string;
  hata: (durum: number, kod: string, mesaj: string) => Error;
  izin: (firmaId: string, i: string) => void;
  bekle: <T>(v: T) => Promise<T>;
  kaydet: () => void;
  bugun: () => string;
  kullanici: () => string;
}

type MuhApi = Pick<Api, 'muhasebeHesaplari' | 'muhasebeHesapKaydet' | 'muhasebeHesapSil' | 'standartHesapPlani' | 'muhasebeHareketleri' | 'mizan'
  | 'muhasebeFisleri' | 'muhasebeFisi' | 'muhasebeFisEkle' | 'muhasebeFisSil' | 'muhasebeBekleyenler' | 'muhasebelestir' | 'muhasebeKaynak'
  | 'muhasebeBaglantilari' | 'muhasebeBaglantiKaydet' | 'muhasebeBaglantiSil' | 'muhasebeAyari' | 'muhasebeAyarKaydet'>;

const yuvarla = (n: number) => Math.round(n * 100) / 100;

export function demoMuhasebe(y: MuhasebeYardimcilari) {
  const { yeniId, hata, izin, bekle, kaydet } = y;
  const hesaplar = (firmaId: string) => (y.d().muhHesaplar ??= []).filter((h) => h.firmaId === firmaId);
  const fisler = (firmaId: string) => (y.d().muhFisler ??= []).filter((f) => f.firmaId === firmaId);
  const baglantilar = (firmaId: string) => (y.d().muhBaglantilar ??= []).filter((b) => b.firmaId === firmaId);

  const ayar = (firmaId: string): MuhasebeAyari => {
    const a = y.d().muhAyar?.[firmaId];
    const v = VARSAYILAN_MUHASEBE_AYARI;
    if (!a) return structuredClone(v);
    return { otomatik: a.otomatik, cariHesapAc: a.cariHesapAc, hesaplar: { ...v.hesaplar, ...a.hesaplar },
      kdv: Object.fromEntries(Object.entries(v.kdv).map(([k, x]) => [k, { ...x, ...((a.kdv as any)?.[k] ?? {}) }])) };
  };

  const cozucu = (firmaId: string) => new HesapCozucu(
    new Map(hesaplar(firmaId).map((h) => [h.kod, h as MuhHesap])), ayar(firmaId),
    new Map(baglantilar(firmaId).map((b) => [b.id, b as MuhBaglanti])));

  const cariMuh = (id: string): CariMuh => {
    const c = y.d().cariler.find((x: any) => x.id === id);
    return { id: c.id, kod: c.kod, unvan: c.unvan, tur: c.tur, muhasebeKodu: c.muhasebeKodu ?? null, baglantiId: c.muhBaglantiId ?? null };
  };
  const urunMuh = (id: string): UrunMuh => {
    const u = y.d().urunler.find((x: any) => x.id === id);
    return { id: u.id, kod: u.kod, ad: u.ad, muhasebeKodu: u.muhasebeKodu ?? null, baglantiId: u.muhBaglantiId ?? null };
  };
  const cariFirmasi = (cariId: string) => y.d().cariler.find((c: any) => c.id === cariId)?.firmaId;

  interface Ozet { kaynakTur: MuhKaynakTuru; kaynakId: string; no: string; tarih: string; aciklama: string; tutar: number }
  const taslak = (firmaId: string, tur: MuhKaynakTuru, id: string): { ozet: Ozet; taslak: FisTaslagi } | undefined => {
    const c = cozucu(firmaId);
    const d = y.d();
    if (tur === 'fatura') {
      const f = d.faturalar.find((x: any) => x.id === id && x.firmaId === firmaId);
      if (!f) return undefined;
      const t = faturaFisi({ yon: f.yon, tip: f.tip === 'IADE' ? 'IADE' : 'SATIS', evrakTuru: f.evrakTuru, tevkifatOrani: f.tevkifatOrani, no: f.no, tarih: f.tarih, cari: cariMuh(f.cariId),
        satirlar: f.satirlar.map((s: any) => ({ urun: urunMuh(s.urunId), tutar: s.tutar, kdvOrani: s.kdvOrani })) }, c);
      return { ozet: { kaynakTur: tur, kaynakId: id, no: f.no, tarih: f.tarih, aciklama: t.aciklama, tutar: f.genelToplam }, taslak: t };
    }
    if (tur === 'finans') {
      const e = (d.finansEvraklar ?? []).find((x: any) => x.id === id && x.firmaId === firmaId);
      if (!e) return undefined;
      const t = finansFisi({ tur: e.tur, no: e.no, tarih: e.tarih, aciklama: e.aciklama, satirlar: e.satirlar.map((s: any) => {
        const h = s.hesapId ? d.finansHesaplar.find((x: any) => x.id === s.hesapId) : null;
        const k = s.cekId ? d.cekler.find((x: any) => x.id === s.cekId) : null;
        return { borc: s.borc, alacak: s.alacak, aciklama: s.aciklama, hesap: h && { id: h.id, tur: h.tur, ad: h.ad, muhasebeKodu: h.muhasebeKodu ?? null },
          cari: s.cariId ? cariMuh(s.cariId) : null, cek: k && { yon: k.yon, no: k.no } };
      }) }, c, FINANS_EVRAK_TURLERI[e.tur as keyof typeof FINANS_EVRAK_TURLERI].ad);
      const tutar = yuvarla(e.satirlar.reduce((x: number, s: any) => x + s.borc, 0));
      return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: t.aciklama, tutar }, taslak: t };
    }
    if (tur === 'stok') {
      const e = d.evraklar.find((x: any) => x.id === id && x.firmaId === firmaId);
      if (!e) return undefined;
      const hs = d.hareketler.filter((h: any) => h.evrakId === id && (e.tur !== 'transfer' || h.yon === -1));
      const t = stokFisi({ tur: e.tur, no: e.no, tarih: e.tarih,
        satirlar: hs.map((h: any) => ({ urun: urunMuh(h.urunId), yon: h.yon, miktar: h.miktar, birimMaliyet: h.birimMaliyet ?? 0 })) }, c);
      const tutar = yuvarla(hs.reduce((x: number, h: any) => x + h.miktar * (h.birimMaliyet ?? 0), 0));
      return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: t.aciklama, tutar }, taslak: t };
    }
    if (tur === 'ik') {
      const e = (d.ikFisler ?? []).find((x: any) => x.id === id && x.firmaId === firmaId);
      const b = e && (d.ikBordrolar ?? []).find((x: any) => x.id === e.bordroId);
      if (!e || !b) return undefined;
      const t = ikFisi({ tur: e.tur, no: e.no, tarih: e.tarih, donem: b.donem, odemeHesabi: e.odemeHesabi ?? undefined,
        toplam: bordroToplami(b.satirlar.map((x: any) => x.sonuc)) }, c);
      return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: t.aciklama, tutar: e.tutar }, taslak: t };
    }
    if (tur === 'uretim') {
      const e = (d.uretimFisler ?? []).find((x: any) => x.id === id && x.firmaId === firmaId);
      if (!e || e.durum !== 'tamamlandi') return undefined;
      const t = uretimFisi({ no: e.no, tarih: e.tarih, mamul: { urun: urunMuh(e.urunId), miktar: e.uretilenMiktar }, gider: e.giderToplami ?? 0,
        tuketim: e.satirlar.map((s: any) => ({ urun: urunMuh(s.urunId), miktar: s.miktar, birimMaliyet: s.birimMaliyet ?? 0 })) }, c);
      return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: t.aciklama, tutar: e.toplamMaliyet ?? 0 }, taslak: t };
    }
    const h = d.cariHareketler.find((x: any) => x.id === id && !x.finansEvrakId && !x.faturaId);
    if (!h || cariFirmasi(h.cariId) !== firmaId) return undefined;
    const t = cariHareketFisi({ belgeTuru: h.belgeTuru, belgeNo: h.belgeNo, tarih: h.tarih, aciklama: h.aciklama, borc: h.borc, alacak: h.alacak, cari: cariMuh(h.cariId) }, c);
    return { ozet: { kaynakTur: tur, kaynakId: id, no: h.belgeNo ?? '', tarih: h.tarih, aciklama: t.aciklama, tutar: h.borc || h.alacak }, taslak: t };
  };

  const fisYaz = (firmaId: string, t: FisTaslagi, kaynak?: { tur: MuhKaynakTuru; id: string; no: string }, olusturan = y.kullanici()) => {
    const d = y.d();
    for (const yh of t.yeniHesaplar) {
      if (!hesaplar(firmaId).some((h) => h.kod === yh.kod)) d.muhHesaplar!.push({ id: yeniId(), firmaId, kod: yh.kod, ad: yh.ad, bakiyeTuru: yh.bakiyeTuru, aktif: true, aciklama: null });
      const c = d.cariler.find((x: any) => x.id === yh.cariId);
      if (c && !c.muhasebeKodu) c.muhasebeKodu = yh.kod;
    }
    const yil = Number(t.tarih.slice(0, 4));
    const sira = Math.max(0, ...fisler(firmaId).filter((f) => f.tur === t.tur && f.tarih.startsWith(String(yil))).map((f) => f.sira)) + 1;
    const f: DemoMuhFis = { id: yeniId(), firmaId, tur: t.tur, sira, no: muhFisNo(t.tur, yil, sira), tarih: t.tarih, aciklama: t.aciklama.slice(0, 500),
      kaynakTur: kaynak?.tur ?? null, kaynakId: kaynak?.id ?? null, kaynakNo: kaynak?.no ?? null, olusturan, zaman: Date.now() + (y.d().sayac ?? 0),
      tutar: yuvarla(t.satirlar.reduce((x, s) => x + s.borc, 0)),
      satirlar: t.satirlar.map((s, i) => ({ sira: i + 1, hesapKodu: s.hesapKodu, aciklama: s.aciklama ?? null, borc: s.borc, alacak: s.alacak })) };
    d.muhFisler!.push(f);
    return f;
  };

  const kaynakFisi = (firmaId: string, tur: MuhKaynakTuru, id: string) => fisler(firmaId).find((f) => f.kaynakTur === tur && f.kaynakId === id);

  const muhasebelestir = (firmaId: string, tur: MuhKaynakTuru, id: string, olusturan?: string) => {
    const var_ = kaynakFisi(firmaId, tur, id);
    if (var_) return { fis: var_, hatalar: [] as string[] };
    const r = taslak(firmaId, tur, id);
    if (!r) throw hata(404, 'bulunamadi', 'Evrak bulunamadı.');
    if (r.taslak.gerekmez) return { gerekmez: true, hatalar: [] as string[] };
    if (r.taslak.hatalar.length) return { hatalar: r.taslak.hatalar };
    return { fis: fisYaz(firmaId, r.taslak, { tur, id, no: r.ozet.no }, olusturan), hatalar: [] as string[] };
  };

  const bekleyenler = (firmaId: string, f: { tur?: MuhKaynakTuru; baslangic?: string; bitis?: string } = {}) => {
    const d = y.d();
    const yok = (tur: MuhKaynakTuru, id: string) => !kaynakFisi(firmaId, tur, id);
    const tarihUygun = (t: string) => (!f.baslangic || t >= f.baslangic) && (!f.bitis || t <= f.bitis);
    const r: { tur: MuhKaynakTuru; id: string; tarih: string }[] = [];
    if (!f.tur || f.tur === 'fatura') for (const x of d.faturalar) if (x.firmaId === firmaId && x.durum !== 'iptal' && yok('fatura', x.id) && tarihUygun(x.tarih)) r.push({ tur: 'fatura', id: x.id, tarih: x.tarih });
    if (!f.tur || f.tur === 'finans') for (const x of d.finansEvraklar ?? []) if (x.firmaId === firmaId && yok('finans', x.id) && tarihUygun(x.tarih)) r.push({ tur: 'finans', id: x.id, tarih: x.tarih });
    if (!f.tur || f.tur === 'stok') for (const x of d.evraklar) if (x.firmaId === firmaId && x.tur !== 'transfer' && yok('stok', x.id) && tarihUygun(x.tarih)) r.push({ tur: 'stok', id: x.id, tarih: x.tarih });
    if (!f.tur || f.tur === 'ik') for (const x of d.ikFisler ?? []) if (x.firmaId === firmaId && yok('ik', x.id) && tarihUygun(x.tarih)) r.push({ tur: 'ik', id: x.id, tarih: x.tarih });
    if (!f.tur || f.tur === 'uretim') for (const x of d.uretimFisler ?? []) if (x.firmaId === firmaId && x.durum === 'tamamlandi' && yok('uretim', x.id) && tarihUygun(x.tarih)) r.push({ tur: 'uretim', id: x.id, tarih: x.tarih });
    if (!f.tur || f.tur === 'cari') for (const x of d.cariHareketler) if (!x.finansEvrakId && !x.faturaId && cariFirmasi(x.cariId) === firmaId && yok('cari', x.id) && tarihUygun(x.tarih)) r.push({ tur: 'cari', id: x.id, tarih: x.tarih });
    return r.sort((a, b) => a.tarih.localeCompare(b.tarih));
  };

  /** Evrak kaydında çağrılır: plan varsa ve otomatik açıksa fişi oluşturur; hata evrak kaydını engellemez. */
  const otomatik = (firmaId: string, tur: MuhKaynakTuru, id: string) => {
    if (!hesaplar(firmaId).length || !ayar(firmaId).otomatik) return;
    try { muhasebelestir(firmaId, tur, id); } catch { /* bekleyenlerde görünür */ }
  };
  const kaynakSil = (firmaId: string, tur: MuhKaynakTuru, id: string) => {
    const d = y.d();
    d.muhFisler = (d.muhFisler ?? []).filter((f) => !(f.firmaId === firmaId && f.kaynakTur === tur && f.kaynakId === id));
  };

  /** Kart kaydında: hesap planda ve muavin olmalı. */
  const kartHesabiDenetle = (firmaId: string, kod: string | null | undefined) => {
    if (!kod) return;
    const h = hesaplar(firmaId).find((x) => x.kod === kod);
    if (!h) throw hata(400, 'gecersiz_girdi', `${kod} hesap planında yok.`);
    if (hesaplar(firmaId).some((x) => x.kod.startsWith(kod + '.'))) throw hata(400, 'gecersiz_girdi', `${kod} ${h.ad} ana hesap; hareket görebilen alt hesap seçin.`);
  };
  const baglantiDenetle = (firmaId: string, id: string | null | undefined, tur: 'cari' | 'stok') => {
    if (id && baglantilar(firmaId).find((b) => b.id === id)?.tur !== tur) throw hata(400, 'gecersiz_girdi', 'Muhasebe bağlantı kodu bulunamadı.');
  };
  const kodlariDenetle = (firmaId: string, kodlar: string[]) => {
    const eksik = [...new Set(kodlar.filter(Boolean))].filter((k) => !hesaplar(firmaId).some((h) => h.kod === k));
    if (eksik.length) throw hata(400, 'gecersiz_girdi', `Hesap planında olmayan kod: ${eksik.join(', ')}`);
  };
  const hesapAdi = (firmaId: string, kod: string | null | undefined) => (kod ? hesaplar(firmaId).find((h) => h.kod === kod)?.ad ?? null : null);
  const baglantiAdi = (id: string | null | undefined) => {
    const b = id ? (y.d().muhBaglantilar ?? []).find((x) => x.id === id) : undefined;
    return b ? `${b.kod} ${b.ad}` : null;
  };

  /** Örnek veri: standart plan, finans kartlarının hesapları, birkaç bağlantı kodu ve mevcut evrakların fişleri. */
  const kur = () => {
    const d = y.d();
    if (d.muhHesaplar?.length) return;
    d.muhHesaplar = []; d.muhFisler = []; d.muhBaglantilar = []; d.muhAyar = {};
    for (const firmaId of ['f-merkez']) {
      for (const h of standartHesapPlani()) d.muhHesaplar.push({ id: yeniId(), firmaId, kod: h.kod, ad: h.ad, bakiyeTuru: h.bakiyeTuru, aktif: true, aciklama: null });
    }
    const kod: Record<string, string> = { 'fh-kasa': '100.01', 'fh-kasa2': '100.02', 'fh-zir': '102.01', 'fh-is': '102.02', 'fh-pos': '108.01', 'fh-kdk-kasa': '100.01', 'fh-kdk-pos': '108.01' };
    for (const h of d.finansHesaplar ?? []) if (kod[h.id]) h.muhasebeKodu = kod[h.id];
    const ad = (firmaId: string, k: string, yeni: string) => { const h = d.muhHesaplar!.find((x) => x.firmaId === firmaId && x.kod === k); if (h) h.ad = yeni; };
    ad('f-merkez', '100.02', 'MUTFAK AVANS KASASI'); ad('f-merkez', '102.01', 'ZİRAAT BANKASI TL'); ad('f-merkez', '102.02', 'İŞ BANKASI TL'); ad('f-merkez', '108.01', 'ZİRAAT SANAL POS');
    const bag = (firmaId: string, tur: 'stok' | 'cari', k: string, a: string, hs: Record<string, string>) => {
      const id = yeniId(); d.muhBaglantilar!.push({ id, firmaId, tur, kod: k, ad: a, hesaplar: hs, aktif: true }); return id;
    };
    const ham = bag('f-merkez', 'stok', 'HAM', 'Hammaddeler', { stok: '150.01', fire: '689.01' });
    const amb = bag('f-merkez', 'stok', 'AMB', 'Ambalaj malzemeleri', { stok: '150.02' });
    bag('f-merkez', 'stok', 'TIC', 'Ticari mallar', { stok: '153.01', satis: '600.20', satisIade: '610.01' });
    bag('f-merkez', 'cari', 'YD', 'Yurt dışı müşteriler', { cari: '120.02' });
    for (const u of d.urunler) {
      if (u.sahipFirmaId !== 'f-merkez' || u.muhBaglantiId) continue;
      if (u.kod.startsWith('HAM-')) u.muhBaglantiId = ham; else if (u.kod.startsWith('AMB-')) u.muhBaglantiId = amb;
    }
    for (const firmaId of ['f-merkez']) {
      const kisi = firmaId === 'f-merkez' ? 'Merkez Yönetici' : 'Kadıköy Franchise Sahibi';
      for (const b of bekleyenler(firmaId)) { try { muhasebelestir(firmaId, b.tur, b.id, kisi); } catch { /* yok say */ } }
    }
  };

  const tarihFiltresi = (t: string, f: { baslangic?: string; bitis?: string }) => (!f.baslangic || t >= f.baslangic) && (!f.bitis || t <= f.bitis);
  const fisGorunum = (f: DemoMuhFis) => {
    const { firmaId: _f, satirlar: _s, sira: _si, zaman: _z, ...r } = f;
    return { ...r, olusturmaZamani: new Date(f.zaman).toISOString() };
  };
  const fisDetay = (firmaId: string, id: string) => {
    const f = fisler(firmaId).find((x) => x.id === id);
    if (!f) throw hata(404, 'bulunamadi', 'Fiş bulunamadı.');
    return { ...fisGorunum(f), satirlar: f.satirlar.map((s) => ({ ...s, hesapAdi: hesapAdi(firmaId, s.hesapKodu) ?? '' })) };
  };
  const toplamlar = (firmaId: string, f: { baslangic?: string; bitis?: string } = {}) => {
    const m = new Map<string, { borc: number; alacak: number }>();
    for (const x of fisler(firmaId)) {
      if (!tarihFiltresi(x.tarih, f)) continue;
      for (const s of x.satirlar) { const v = m.get(s.hesapKodu) ?? { borc: 0, alacak: 0 }; v.borc += s.borc; v.alacak += s.alacak; m.set(s.hesapKodu, v); }
    }
    return m;
  };

  const api: MuhApi = {
    async muhasebeHesaplari(firmaId) {
      izin(firmaId, 'muhasebe.oku');
      const hs = hesaplar(firmaId);
      const mizan = new Map(mizanHesapla(hs, toplamlar(firmaId)).map((m) => [m.kod, m]));
      const ustler = new Set(hs.map((h) => ustKod(h.kod)).filter(Boolean));
      return bekle([...hs].sort((a, b) => hesapKoduKarsilastir(a.kod, b.kod)).map(({ firmaId: _f, ...h }) => {
        const m = mizan.get(h.kod);
        return { ...h, seviye: h.kod.split('.').length, altVar: ustler.has(h.kod), borc: m?.borc ?? 0, alacak: m?.alacak ?? 0, bakiye: yuvarla((m?.borc ?? 0) - (m?.alacak ?? 0)) };
      }));
    },
    async muhasebeHesapKaydet(firmaId, g, id) {
      izin(firmaId, 'muhasebe.yaz');
      const kod = g.kod.trim(), ad = g.ad.trim();
      if (!HESAP_KODU_DESENI.test(kod)) throw hata(400, 'gecersiz_girdi', 'Hesap kodu 3 haneli ana hesap ve noktayla ayrılmış kırılımlardan oluşmalı (ör. 120.01.001).');
      if (ad.length < 2) throw hata(400, 'gecersiz_girdi', 'Hesap adı en az 2 karakter olmalı.');
      const hs = hesaplar(firmaId);
      const o = id ? hs.find((h) => h.id === id) : undefined;
      if (id && !o) throw hata(404, 'bulunamadi', 'Hesap bulunamadı.');
      if (hs.some((h) => h.kod === kod && h.id !== id)) throw hata(409, 'kod_var', `${kod} kodlu hesap zaten var.`);
      const ust = ustKod(kod);
      if ((!o || o.kod !== kod) && ust) {
        const u = hs.find((h) => h.kod === ust);
        if (!u) throw hata(400, 'gecersiz_girdi', `Önce üst hesap ${ust} açılmalı.`);
        const n = fisler(firmaId).flatMap((f) => f.satirlar).filter((s) => s.hesapKodu === ust).length;
        if (n && !o) throw hata(409, 'hareket_var', `${ust} ${u.ad} hesabında ${n} hareket var; hareketli hesaba alt hesap açılamaz.`);
      }
      if (o && o.kod !== kod) {
        if (hs.some((h) => h.kod.startsWith(o.kod + '.'))) throw hata(409, 'alt_hesap_var', 'Alt hesabı olan hesabın kodu değiştirilemez.');
        if (fisler(firmaId).some((f) => f.satirlar.some((s) => s.hesapKodu === o.kod))) throw hata(409, 'hareket_var', 'Hareketi olan hesabın kodu değiştirilemez.');
        const d = y.d();
        for (const liste of [d.cariler, d.urunler, d.finansHesaplar ?? []]) for (const x of liste) if (x.muhasebeKodu === o.kod && (x.firmaId ?? x.sahipFirmaId) === firmaId) x.muhasebeKodu = kod;
      }
      const v = { kod, ad, bakiyeTuru: g.bakiyeTuru, aktif: g.aktif ?? true, aciklama: g.aciklama || null };
      if (o) Object.assign(o, v); else y.d().muhHesaplar!.push({ id: yeniId(), firmaId, ...v });
      kaydet();
      return bekle({ id: o?.id, ...v });
    },
    async muhasebeHesapSil(firmaId, id) {
      izin(firmaId, 'muhasebe.yaz');
      const o = hesaplar(firmaId).find((h) => h.id === id);
      if (!o) throw hata(404, 'bulunamadi', 'Hesap bulunamadı.');
      if (hesaplar(firmaId).some((h) => h.kod.startsWith(o.kod + '.'))) throw hata(409, 'alt_hesap_var', `${o.kod} hesabının alt hesapları var; önce onları silin.`);
      if (fisler(firmaId).some((f) => f.satirlar.some((s) => s.hesapKodu === o.kod))) throw hata(409, 'hareket_var', `${o.kod} hesabının hareketleri var; silinemez, pasife alınabilir.`);
      const d = y.d();
      for (const liste of [d.cariler, d.urunler, d.finansHesaplar ?? []]) for (const x of liste) if (x.muhasebeKodu === o.kod && (x.firmaId ?? x.sahipFirmaId) === firmaId) x.muhasebeKodu = null;
      d.muhHesaplar = d.muhHesaplar!.filter((h) => h.id !== id);
      kaydet();
      await bekle(null);
    },
    async standartHesapPlani(firmaId) {
      izin(firmaId, 'muhasebe.yaz');
      const mevcut = new Set(hesaplar(firmaId).map((h) => h.kod));
      const yeni = standartHesapPlani().filter((h) => !mevcut.has(h.kod));
      for (const h of yeni) y.d().muhHesaplar!.push({ id: yeniId(), firmaId, kod: h.kod, ad: h.ad, bakiyeTuru: h.bakiyeTuru, aktif: true, aciklama: null });
      kaydet();
      return bekle({ eklenen: yeni.length });
    },
    async muhasebeHareketleri(firmaId, f) {
      izin(firmaId, 'muhasebe.oku');
      const uyan = (k: string) => !f.kod || k === f.kod || k.startsWith(f.kod + '.');
      const a = f.ara?.toLocaleLowerCase('tr');
      const sirali = [...fisler(firmaId)].sort((x, z) => x.tarih.localeCompare(z.tarih) || x.zaman - z.zaman);
      let devir = 0;
      if (f.baslangic) for (const x of sirali) if (x.tarih < f.baslangic) for (const s of x.satirlar) if (uyan(s.hesapKodu)) devir += s.borc - s.alacak;
      let bakiye = devir;
      const satirlar = sirali.filter((x) => tarihFiltresi(x.tarih, f)).flatMap((x) => x.satirlar.filter((s) => uyan(s.hesapKodu)).map((s) => ({
        id: `${x.id}-${s.sira}`, fisId: x.id, fisNo: x.no, fisTuru: x.tur, tarih: x.tarih, hesapKodu: s.hesapKodu, hesapAdi: hesapAdi(firmaId, s.hesapKodu) ?? '',
        aciklama: s.aciklama, borc: s.borc, alacak: s.alacak, bakiye: 0, kaynakTur: x.kaynakTur, kaynakId: x.kaynakId, kaynakNo: x.kaynakNo })))
        .filter((s) => !a || [s.aciklama, s.fisNo, s.hesapAdi].some((v) => v?.toLocaleLowerCase('tr').includes(a)))
        .map((s) => ({ ...s, bakiye: yuvarla((bakiye += s.borc - s.alacak)) }));
      return bekle({ devir: yuvarla(devir), satirlar });
    },
    async mizan(firmaId, f) {
      izin(firmaId, 'muhasebe.oku');
      return bekle(mizanHesapla(hesaplar(firmaId), toplamlar(firmaId, f), f.seviye ?? 0, !!f.hareketsiz));
    },
    async muhasebeFisleri(firmaId, f = {}) {
      izin(firmaId, 'muhasebe.oku');
      const a = f.ara?.toLocaleLowerCase('tr');
      return bekle(fisler(firmaId).filter((x) => (!f.tur || x.tur === f.tur) && tarihFiltresi(x.tarih, f)
        && (!f.kaynakTur || (f.kaynakTur === 'elle' ? !x.kaynakTur : x.kaynakTur === f.kaynakTur))
        && (!a || [x.no, x.aciklama, x.kaynakNo].some((v) => v?.toLocaleLowerCase('tr').includes(a))))
        .sort((x, z) => z.tarih.localeCompare(x.tarih) || z.zaman - x.zaman).map(fisGorunum));
    },
    async muhasebeFisi(firmaId, id) {
      izin(firmaId, 'muhasebe.oku');
      return bekle(fisDetay(firmaId, id));
    },
    async muhasebeFisEkle(firmaId, g) {
      izin(firmaId, 'muhasebe.yaz');
      const c = cozucu(firmaId);
      for (const s of g.satirlar) c.muavin(s.hesapKodu, s.hesapKodu);
      if (c.hatalar.length) throw hata(400, 'gecersiz_girdi', c.hatalar.join(' '));
      const satirlar = satirlariBirlestir(g.satirlar.map((s) => ({ hesapKodu: s.hesapKodu, aciklama: s.aciklama || g.aciklama, borc: Number(s.borc) || 0, alacak: Number(s.alacak) || 0 })));
      const m = fisHatasi(satirlar);
      if (m) throw hata(400, 'gecersiz_girdi', m);
      const f = fisYaz(firmaId, { tur: g.tur, tarih: g.tarih || y.bugun(), aciklama: g.aciklama || MUH_FIS_TURLERI[g.tur].ad, satirlar, yeniHesaplar: [], hatalar: [] });
      kaydet();
      return bekle(fisDetay(firmaId, f.id));
    },
    async muhasebeFisSil(firmaId, id) {
      izin(firmaId, 'muhasebe.yaz');
      fisDetay(firmaId, id);
      y.d().muhFisler = y.d().muhFisler!.filter((f) => f.id !== id);
      kaydet();
      await bekle(null);
    },
    async muhasebeBekleyenler(firmaId, f = {}) {
      izin(firmaId, 'muhasebe.oku');
      const liste = [];
      for (const b of bekleyenler(firmaId, f)) {
        const r = taslak(firmaId, b.tur, b.id);
        if (!r || r.taslak.gerekmez) continue;
        liste.push({ ...r.ozet, fisTuru: r.taslak.tur, hatalar: r.taslak.hatalar, satirlar: r.taslak.satirlar, yeniHesaplar: r.taslak.yeniHesaplar.map((x) => x.kod) });
      }
      return bekle(liste);
    },
    async muhasebelestir(firmaId, kaynaklar) {
      izin(firmaId, 'muhasebe.yaz');
      const liste = kaynaklar ?? bekleyenler(firmaId);
      const olusan: string[] = [];
      const hatali: { tur: string; id: string; hatalar: string[] }[] = [];
      for (const x of liste) {
        const r = muhasebelestir(firmaId, x.tur, x.id);
        if (r.fis) olusan.push(r.fis.no); else if (r.hatalar.length) hatali.push({ tur: x.tur, id: x.id, hatalar: r.hatalar });
      }
      kaydet();
      return bekle({ olusan: olusan.length, fisler: olusan, hatali });
    },
    async muhasebeKaynak(firmaId, tur, id) {
      izin(firmaId, 'muhasebe.oku');
      const f = kaynakFisi(firmaId, tur, id);
      if (f) return bekle({ fisId: f.id, fisNo: f.no, hatalar: [] });
      const r = taslak(firmaId, tur, id);
      return bekle({ fisId: null, fisNo: null, gerekmez: !!r?.taslak.gerekmez, hatalar: r?.taslak.hatalar ?? [] });
    },
    async muhasebeBaglantilari(firmaId, tur) {
      izin(firmaId, 'muhasebe.oku');
      const d = y.d();
      return bekle(baglantilar(firmaId).filter((b) => !tur || b.tur === tur).sort((a, b) => a.tur.localeCompare(b.tur) || a.kod.localeCompare(b.kod))
        .map(({ firmaId: _f, ...b }) => ({ ...b, kullanim: d.cariler.filter((c: any) => c.muhBaglantiId === b.id).length + d.urunler.filter((u: any) => u.muhBaglantiId === b.id).length })));
    },
    async muhasebeBaglantiKaydet(firmaId, g, id) {
      izin(firmaId, 'muhasebe.yaz');
      const kod = g.kod.trim(), ad = g.ad.trim();
      if (!kod || ad.length < 2) throw hata(400, 'gecersiz_girdi', 'Kod ve ad girilmeli.');
      const roller = new Set(BAGLANTI_ROLLERI[g.tur].map((r) => r.ad));
      const hs = Object.fromEntries(Object.entries(g.hesaplar).map(([r, k]) => [r, k.trim()]).filter(([r, k]) => roller.has(r) && k));
      kodlariDenetle(firmaId, Object.values(hs));
      if (baglantilar(firmaId).some((b) => b.tur === g.tur && b.kod === kod && b.id !== id)) throw hata(409, 'kod_var', `${kod} kodlu bağlantı zaten var.`);
      const v = { tur: g.tur, kod, ad, hesaplar: hs, aktif: g.aktif ?? true };
      let b = id ? baglantilar(firmaId).find((x) => x.id === id) : undefined;
      if (id && !b) throw hata(404, 'bulunamadi', 'Bağlantı bulunamadı.');
      if (b) Object.assign(b, v); else { b = { id: yeniId(), firmaId, ...v }; y.d().muhBaglantilar!.push(b); }
      kaydet();
      const { firmaId: _f, ...r } = b;
      return bekle(r);
    },
    async muhasebeBaglantiSil(firmaId, id) {
      izin(firmaId, 'muhasebe.yaz');
      const d = y.d();
      const n = d.cariler.filter((c: any) => c.muhBaglantiId === id).length + d.urunler.filter((u: any) => u.muhBaglantiId === id).length;
      if (n) throw hata(409, 'kullaniliyor', `Bu bağlantı ${n} kartta kullanılıyor; önce kartlardan kaldırın.`);
      if (!baglantilar(firmaId).some((b) => b.id === id)) throw hata(404, 'bulunamadi', 'Bağlantı bulunamadı.');
      d.muhBaglantilar = d.muhBaglantilar!.filter((b) => b.id !== id);
      kaydet();
      await bekle(null);
    },
    async muhasebeAyari(firmaId) {
      izin(firmaId, 'muhasebe.oku');
      return bekle(ayar(firmaId));
    },
    async muhasebeAyarKaydet(firmaId, g) {
      izin(firmaId, 'muhasebe.yaz');
      kodlariDenetle(firmaId, [...Object.values(g.hesaplar), ...Object.values(g.kdv).flatMap((x) => Object.values(x ?? {}) as string[])]);
      (y.d().muhAyar ??= {})[firmaId] = structuredClone(g);
      kaydet();
      return bekle(ayar(firmaId));
    },
  };

  return { api, kur, otomatik, kaynakSil, kaynakFisi, kartHesabiDenetle, baglantiDenetle, hesapAdi, baglantiAdi, hesaplar };
}
