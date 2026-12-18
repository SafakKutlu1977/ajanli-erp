/**
 * Analiz > Maliyet analizi: satılan malın maliyeti (SMM), brüt kâr ve marj.
 *
 * Maliyetin neye göre hesaplanacağı firmanın maliyet ayarındadır:
 *  - yöntem: hareketli ağırlıklı ortalama, FIFO (ilk giren ilk çıkar), dönem ortalaması, son alış ya da standart maliyet;
 *  - reçeteli (bileşenli) ürünlerde maliyet bileşenlerin o günkü maliyetinden toplanır;
 *  - fire payı ve genel gider payı (işçilik, enerji, kira…) birim maliyete yüzde olarak eklenir;
 *  - alış maliyeti bulunamazsa standart maliyet (kartın alış fiyatı), son alış ya da sıfır kullanılır.
 * Sunucu ve önizleme (demo) aynı hesabı bu dosyadan yapar.
 */

export type MaliyetYontemiKodu = 'hareketliOrtalama' | 'fifo' | 'donemOrtalama' | 'sonAlis' | 'standart';
export type MaliyetYoksa = 'standart' | 'sonAlis' | 'sifir';
export type MaliyetKaynagi = MaliyetYontemiKodu | 'recete' | 'yedekStandart' | 'yedekSonAlis' | 'hizmet' | 'yok';
export type MaliyetGrubu = 'urun' | 'kategori' | 'hesapTuru' | 'cari' | 'ay';
export type MaliyetDurumu = 'zarar' | 'hedefAlti' | 'iyi' | 'maliyetsiz';

export const MALIYET_YONTEMLERI: { kod: MaliyetYontemiKodu; ad: string; kisa: string; aciklama: string }[] = [
  { kod: 'hareketliOrtalama', ad: 'Hareketli ağırlıklı ortalama', kisa: 'Ağ. ortalama',
    aciklama: 'Her alışta eldeki stokla yeni alış birlikte ortalanır; satış o günkü ortalamadan maliyetlenir. Türkiye\'de en yaygın yöntem (VUK 274).' },
  { kod: 'fifo', ad: 'FIFO (ilk giren ilk çıkar)', kisa: 'FIFO',
    aciklama: 'Çıkışlar en eski alış partisinden düşülür; satışın maliyeti tükettiği partilerin fiyatıdır.' },
  { kod: 'donemOrtalama', ad: 'Dönem ağırlıklı ortalaması', kisa: 'Dönem ort.',
    aciklama: 'Rapor dönemindeki tüm alışların ağırlıklı ortalaması; dönemde alış yoksa önceki alışlar kullanılır.' },
  { kod: 'sonAlis', ad: 'Son alış fiyatı', kisa: 'Son alış',
    aciklama: 'Satış tarihine kadarki son alışın birim maliyeti. Yenileme maliyetini görmek için uygundur.' },
  { kod: 'standart', ad: 'Standart maliyet', kisa: 'Standart',
    aciklama: 'Stok kartındaki alış fiyatı sabit maliyet kabul edilir. Gerçek maliyetle sapmayı izlemek için kullanılır.' },
];

export const MALIYET_KAYNAK_ADI: Record<MaliyetKaynagi, string> = {
  hareketliOrtalama: 'Ağ. ortalama', fifo: 'FIFO', donemOrtalama: 'Dönem ort.', sonAlis: 'Son alış', standart: 'Standart',
  recete: 'Reçete', hizmet: 'Hizmet', yedekStandart: 'Standart (yedek)', yedekSonAlis: 'Son alış (yedek)', yok: 'Maliyet yok',
};

export interface MaliyetAyari {
  yontem: MaliyetYontemiKodu;
  /** Bileşenli (reçeteli) ürünlerde maliyet bileşenlerden toplansın. */
  receteMaliyeti: boolean;
  /** Fire payı, % (0–100). */
  firePayi: number;
  /** Genel gider payı: işçilik, enerji, kira… % (0–500). */
  giderPayi: number;
  maliyetYoksa: MaliyetYoksa;
  /** Kartta hedef kârlılık yoksa kullanılan hedef brüt marj, %. */
  hedefMarj: number;
  /** Satış iadeleri satıştan ve maliyetten düşülsün. */
  iadeleriDus: boolean;
}

export const VARSAYILAN_MALIYET_AYARI: MaliyetAyari = {
  yontem: 'hareketliOrtalama', receteMaliyeti: true, firePayi: 0, giderPayi: 0, maliyetYoksa: 'standart', hedefMarj: 25, iadeleriDus: true,
};

export function maliyetAyariHatasi(a: MaliyetAyari): string | null {
  if (!MALIYET_YONTEMLERI.some((y) => y.kod === a.yontem)) return 'Geçersiz maliyet yöntemi.';
  if (!['standart', 'sonAlis', 'sifir'].includes(a.maliyetYoksa)) return 'Geçersiz yedek maliyet seçimi.';
  if (!(a.firePayi >= 0 && a.firePayi <= 100)) return 'Fire payı %0 ile %100 arasında olmalı.';
  if (!(a.giderPayi >= 0 && a.giderPayi <= 500)) return 'Genel gider payı %0 ile %500 arasında olmalı.';
  if (!(a.hedefMarj >= 0 && a.hedefMarj < 100)) return 'Hedef marj %0 ile %99 arasında olmalı.';
  return null;
}

export interface MaliyetUrunu {
  id: string; kod: string; ad: string; birim: string;
  kategori: string | null; hesapTuru: string | null;
  /** Standart maliyet: kartın alış fiyatı (TL). */
  standart: number | null;
  /** Karttaki hedef kârlılık, %. */
  hedefMarj: number | null;
}
export interface MaliyetHareketi {
  urunId: string; tarih: string; sira: number; yon: 1 | -1; miktar: number;
  birimMaliyet: number | null;
  /** Açılış, giriş ya da mal kabulü: maliyeti alış maliyetidir. */
  alis: boolean;
}
export interface MaliyetSatisi {
  faturaId: string; faturaNo: string; tarih: string; cariId: string; cariAd: string;
  urunId: string; miktar: number; tutar: number; iade: boolean;
}
export interface MaliyetBileseni { urunId: string; bilesenId: string; miktar: number }

export interface MaliyetSatiri {
  faturaId: string; faturaNo: string; tarih: string; ay: string; cariId: string; cariAd: string;
  urunId: string; kod: string; ad: string; kategori: string | null; hesapTuru: string | null;
  miktar: number; tutar: number; bazMaliyet: number; birimMaliyet: number; smm: number; kar: number;
  kaynak: MaliyetKaynagi; iade: boolean;
}
export interface ReceteKalemi { urunId: string; kod: string; ad: string; birim: string; miktar: number; birimMaliyet: number | null; tutar: number }
export interface MaliyetDokumu {
  hareketliOrtalama: number | null; fifo: number | null; donemOrtalama: number | null; sonAlis: number | null; standart: number | null;
  recete: ReceteKalemi[] | null;
  /** Dönem sonunda elde kalan FIFO partileri (en eskiden). */
  partiler: { tarih: string; miktar: number; birimMaliyet: number }[];
  alisSayisi: number;
}
export interface MaliyetUrunOzeti {
  urunId: string; kod: string; ad: string; birim: string; kategori: string | null; hesapTuru: string | null;
  miktar: number; tutar: number; ortFiyat: number; bazMaliyet: number; birimMaliyet: number;
  smm: number; kar: number; marj: number | null; hedefMarj: number; durum: MaliyetDurumu; kaynak: MaliyetKaynagi;
  dokum: MaliyetDokumu;
}
export interface MaliyetToplami { tutar: number; smm: number; kar: number; marj: number | null }
export interface MaliyetAnalizi {
  baslangic: string; bitis: string; ayar: MaliyetAyari;
  ozet: MaliyetToplami & { satirSayisi: number; urunSayisi: number; maliyetsiz: number; zararli: number; hedefAlti: number; iadeTutari: number;
    fireTutari: number; giderTutari: number };
  /** Aynı satışların her yöntemle SMM'si: yöntem seçimi kârı nasıl etkiler. */
  yontemler: (MaliyetToplami & { yontem: MaliyetYontemiKodu })[];
  urunler: MaliyetUrunOzeti[];
  satirlar: MaliyetSatiri[];
}

export interface MaliyetGirdisi {
  baslangic: string; bitis: string; ayar: MaliyetAyari;
  urunler: MaliyetUrunu[]; hareketler: MaliyetHareketi[]; satislar: MaliyetSatisi[]; bilesenler: MaliyetBileseni[];
}

const yuvarla = (n: number, b = 2) => Math.round(n * 10 ** b) / 10 ** b;
const marj = (tutar: number, kar: number) => (Math.abs(tutar) > 0.005 ? yuvarla((kar / tutar) * 100, 1) : null);

/** Bir ürünün hareketlerinden tarih → birim maliyet sorgulayan yapı. */
class UrunMaliyeti {
  private ortSnap: { tarih: string; deger: number }[] = [];
  private fifoGun = new Map<string, number>();
  private fifoSnap: { tarih: string; deger: number }[] = [];
  private alislar: { tarih: string; miktar: number; birimMaliyet: number }[] = [];
  partiler: { tarih: string; miktar: number; birimMaliyet: number }[] = [];

  constructor(hareketler: MaliyetHareketi[], private bitis: string) {
    const hs = [...hareketler].sort((a, b) => (a.tarih === b.tarih ? a.sira - b.sira : a.tarih < b.tarih ? -1 : 1));
    let q = 0; let v = 0; let ort: number | null = null; let son: number | null = null;
    const partiler: { tarih: string; miktar: number; birimMaliyet: number }[] = [];
    let gunTutar = 0; let gunMiktar = 0; let gun = '';
    const gunKapat = () => {
      if (!gun) return;
      if (ort !== null) this.ortSnap.push({ tarih: gun, deger: ort });
      if (gunMiktar > 0) this.fifoGun.set(gun, gunTutar / gunMiktar);
      const bas = partiler[0]?.birimMaliyet ?? son;
      if (bas !== null) this.fifoSnap.push({ tarih: gun, deger: bas });
      gunTutar = 0; gunMiktar = 0;
    };
    for (const h of hs) {
      if (h.tarih !== gun) { gunKapat(); gun = h.tarih; }
      if (h.miktar <= 0) continue;
      if (h.yon === 1) {
        const c: number | null = h.alis && h.birimMaliyet != null ? h.birimMaliyet : (ort ?? partiler[0]?.birimMaliyet ?? son);
        if (h.alis && h.birimMaliyet != null) { this.alislar.push({ tarih: h.tarih, miktar: h.miktar, birimMaliyet: h.birimMaliyet }); son = h.birimMaliyet; }
        if (c === null) continue; // maliyeti bilinmeyen giriş: ortalamayı bozmaz
        if (q < 0) { q = 0; v = 0; }
        q += h.miktar; v += h.miktar * c; ort = q > 0 ? v / q : c;
        partiler.push({ tarih: h.tarih, miktar: h.miktar, birimMaliyet: c });
      } else {
        if (ort !== null) { v -= h.miktar * ort; }
        q -= h.miktar;
        if (q <= 0) v = 0;
        let kalan = h.miktar;
        while (kalan > 1e-9 && partiler.length) {
          const p = partiler[0]; const al = Math.min(p.miktar, kalan);
          gunTutar += al * p.birimMaliyet; gunMiktar += al; p.miktar -= al; kalan -= al;
          if (p.miktar <= 1e-9) partiler.shift();
        }
        if (kalan > 1e-9 && son !== null) { gunTutar += kalan * son; gunMiktar += kalan; } // eksi stok: son bilinen maliyet
      }
    }
    gunKapat();
    this.partiler = partiler.map((p) => ({ ...p, miktar: yuvarla(p.miktar, 3), birimMaliyet: yuvarla(p.birimMaliyet, 4) }));
  }

  private static once(l: { tarih: string; deger: number }[], tarih: string): number | null {
    let r: number | null = null;
    for (const x of l) { if (x.tarih > tarih) break; r = x.deger; }
    return r;
  }
  get alisSayisi() { return this.alislar.length; }
  hareketliOrtalama(tarih: string) { return UrunMaliyeti.once(this.ortSnap, tarih); }
  fifo(tarih: string) { return this.fifoGun.get(tarih) ?? UrunMaliyeti.once(this.fifoSnap, tarih); }
  sonAlis(tarih: string) {
    let r: number | null = null;
    for (const a of this.alislar) { if (a.tarih > tarih) break; r = a.birimMaliyet; }
    return r;
  }
  donemOrtalama(baslangic: string) {
    const ort = (l: typeof this.alislar) => { const m = l.reduce((t, a) => t + a.miktar, 0); return m > 0 ? l.reduce((t, a) => t + a.miktar * a.birimMaliyet, 0) / m : null; };
    const donem = this.alislar.filter((a) => a.tarih >= baslangic && a.tarih <= this.bitis);
    return ort(donem) ?? ort(this.alislar.filter((a) => a.tarih <= this.bitis));
  }
}

export function maliyetAnalizi(g: MaliyetGirdisi): MaliyetAnalizi {
  const { ayar } = g;
  const urunler = new Map(g.urunler.map((u) => [u.id, u]));
  const hareketGrubu = new Map<string, MaliyetHareketi[]>();
  for (const h of g.hareketler) { if (h.tarih <= g.bitis) (hareketGrubu.get(h.urunId) ?? hareketGrubu.set(h.urunId, []).get(h.urunId)!).push(h); }
  const tarihce = new Map<string, UrunMaliyeti>();
  const tarihceAl = (id: string) => tarihce.get(id) ?? tarihce.set(id, new UrunMaliyeti(hareketGrubu.get(id) ?? [], g.bitis)).get(id)!;
  const recete = new Map<string, MaliyetBileseni[]>();
  for (const b of g.bilesenler) (recete.get(b.urunId) ?? recete.set(b.urunId, []).get(b.urunId)!).push(b);

  /** Yöntemle bulunan ham maliyet; reçete ve yedek kuralları uygulanmadan. */
  const yontemMaliyeti = (id: string, tarih: string, yontem: MaliyetYontemiKodu): number | null => {
    const t = tarihceAl(id);
    switch (yontem) {
      case 'hareketliOrtalama': return t.hareketliOrtalama(tarih);
      case 'fifo': return t.fifo(tarih);
      case 'donemOrtalama': return t.donemOrtalama(g.baslangic);
      case 'sonAlis': return t.sonAlis(tarih);
      case 'standart': return urunler.get(id)?.standart ?? null;
    }
  };
  const bazMaliyet = (id: string, tarih: string, yontem: MaliyetYontemiKodu, derinlik = 0): { deger: number; kaynak: MaliyetKaynagi } => {
    const bs = recete.get(id);
    if (ayar.receteMaliyeti && bs?.length && derinlik < 5) {
      const deger = bs.reduce((t, b) => t + b.miktar * bazMaliyet(b.bilesenId, tarih, yontem, derinlik + 1).deger, 0);
      return { deger, kaynak: 'recete' };
    }
    const y = yontemMaliyeti(id, tarih, yontem);
    if (y !== null) return { deger: y, kaynak: yontem };
    const standart = urunler.get(id)?.standart ?? null;
    const son = tarihceAl(id).sonAlis(tarih);
    const sira: [number | null, MaliyetKaynagi][] = ayar.maliyetYoksa === 'standart' ? [[standart, 'yedekStandart'], [son, 'yedekSonAlis']]
      : ayar.maliyetYoksa === 'sonAlis' ? [[son, 'yedekSonAlis'], [standart, 'yedekStandart']] : [];
    for (const [deger, kaynak] of sira) if (deger !== null) return { deger, kaynak };
    if (urunler.get(id)?.hesapTuru === 'hizmet') return { deger: 0, kaynak: 'hizmet' }; // stoksuz hizmet: maliyeti yok sayılmaz
    return { deger: 0, kaynak: 'yok' };
  };
  const carpan = (1 + ayar.firePayi / 100) * (1 + ayar.giderPayi / 100);
  const satislar = g.satislar.filter((s) => s.tarih >= g.baslangic && s.tarih <= g.bitis && (ayar.iadeleriDus || !s.iade) && urunler.has(s.urunId));

  const hesapla = (yontem: MaliyetYontemiKodu): MaliyetSatiri[] => satislar.map((s) => {
    const u = urunler.get(s.urunId)!;
    const b = bazMaliyet(s.urunId, s.tarih, yontem);
    const isaret = s.iade ? -1 : 1;
    const miktar = isaret * s.miktar; const tutar = yuvarla(isaret * s.tutar);
    const birim = b.deger * carpan; const smm = yuvarla(miktar * birim);
    return { faturaId: s.faturaId, faturaNo: s.faturaNo, tarih: s.tarih, ay: s.tarih.slice(0, 7), cariId: s.cariId, cariAd: s.cariAd,
      urunId: u.id, kod: u.kod, ad: u.ad, kategori: u.kategori, hesapTuru: u.hesapTuru,
      miktar: yuvarla(miktar, 3), tutar, bazMaliyet: yuvarla(b.deger, 4), birimMaliyet: yuvarla(birim, 4), smm, kar: yuvarla(tutar - smm), kaynak: b.kaynak, iade: s.iade };
  });
  const toplam = (l: { tutar: number; smm: number }[]): MaliyetToplami => {
    const tutar = yuvarla(l.reduce((t, x) => t + x.tutar, 0)); const smm = yuvarla(l.reduce((t, x) => t + x.smm, 0));
    return { tutar, smm, kar: yuvarla(tutar - smm), marj: marj(tutar, tutar - smm) };
  };

  const satirlar = hesapla(ayar.yontem);
  const grup = new Map<string, MaliyetSatiri[]>();
  for (const s of satirlar) (grup.get(s.urunId) ?? grup.set(s.urunId, []).get(s.urunId)!).push(s);
  const urunOzetleri: MaliyetUrunOzeti[] = [...grup.entries()].map(([id, l]) => {
    const u = urunler.get(id)!;
    const t = toplam(l); const miktar = yuvarla(l.reduce((a, x) => a + x.miktar, 0), 3);
    const hedef = u.hedefMarj ?? ayar.hedefMarj;
    const say = new Map<MaliyetKaynagi, number>();
    for (const x of l) say.set(x.kaynak, (say.get(x.kaynak) ?? 0) + Math.abs(x.miktar));
    const kaynak = [...say.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const durum: MaliyetDurumu = l.some((x) => x.kaynak === 'yok') ? 'maliyetsiz' : t.kar < 0 ? 'zarar' : (t.marj ?? 0) < hedef ? 'hedefAlti' : 'iyi';
    const tm = tarihceAl(id);
    const bs = recete.get(id);
    return {
      urunId: id, kod: u.kod, ad: u.ad, birim: u.birim, kategori: u.kategori, hesapTuru: u.hesapTuru, miktar, ...t,
      ortFiyat: miktar ? yuvarla(t.tutar / miktar, 4) : 0,
      bazMaliyet: miktar ? yuvarla(l.reduce((a, x) => a + x.miktar * x.bazMaliyet, 0) / miktar, 4) : 0,
      birimMaliyet: miktar ? yuvarla(t.smm / miktar, 4) : 0, hedefMarj: hedef, durum, kaynak,
      dokum: {
        ...(ayar.receteMaliyeti && bs?.length
          ? Object.fromEntries(MALIYET_YONTEMLERI.map((y) => [y.kod, yuvarla(bazMaliyet(id, g.bitis, y.kod).deger, 4)])) as Record<MaliyetYontemiKodu, number>
          : { hareketliOrtalama: tm.hareketliOrtalama(g.bitis), fifo: tm.fifo(g.bitis), donemOrtalama: tm.donemOrtalama(g.baslangic),
            sonAlis: tm.sonAlis(g.bitis), standart: u.standart }),
        recete: ayar.receteMaliyeti && bs?.length ? bs.map((b) => {
          const bu = urunler.get(b.bilesenId);
          const c = bazMaliyet(b.bilesenId, g.bitis, ayar.yontem, 1);
          return { urunId: b.bilesenId, kod: bu?.kod ?? '?', ad: bu?.ad ?? 'Bilinmeyen', birim: bu?.birim ?? '', miktar: b.miktar,
            birimMaliyet: c.kaynak === 'yok' ? null : yuvarla(c.deger, 4), tutar: yuvarla(b.miktar * c.deger, 4) };
        }) : null,
        partiler: tm.partiler, alisSayisi: tm.alisSayisi,
      },
    };
  }).sort((a, b) => b.tutar - a.tutar);

  const t = toplam(satirlar);
  const bazToplam = satirlar.reduce((a, x) => a + x.miktar * x.bazMaliyet, 0);
  const fireTutari = yuvarla(bazToplam * (ayar.firePayi / 100));
  return {
    baslangic: g.baslangic, bitis: g.bitis, ayar,
    ozet: { ...t, satirSayisi: satirlar.length, urunSayisi: urunOzetleri.length,
      maliyetsiz: urunOzetleri.filter((u) => u.durum === 'maliyetsiz').length,
      zararli: urunOzetleri.filter((u) => u.durum === 'zarar').length,
      hedefAlti: urunOzetleri.filter((u) => u.durum === 'hedefAlti').length,
      iadeTutari: yuvarla(-satirlar.filter((x) => x.iade).reduce((a, x) => a + x.tutar, 0)),
      fireTutari, giderTutari: yuvarla(bazToplam * (1 + ayar.firePayi / 100) * (ayar.giderPayi / 100)) },
    yontemler: MALIYET_YONTEMLERI.map((y) => ({ yontem: y.kod, ...toplam(y.kod === ayar.yontem ? satirlar : hesapla(y.kod)) })),
    urunler: urunOzetleri,
    satirlar,
  };
}

export interface MaliyetGrupSatiri { anahtar: string; ad: string; alt?: string; miktar: number; tutar: number; smm: number; kar: number; marj: number | null; satirSayisi: number }

const AY_ADLARI = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** Satırları kategori, hesap türü, cari ya da aya göre toplar. */
export function maliyetGrupla(satirlar: MaliyetSatiri[], grup: Exclude<MaliyetGrubu, 'urun'>): MaliyetGrupSatiri[] {
  const m = new Map<string, MaliyetGrupSatiri>();
  for (const s of satirlar) {
    const [anahtar, ad] = grup === 'kategori' ? [s.kategori ?? '', s.kategori ?? 'Kategorisiz']
      : grup === 'hesapTuru' ? [s.hesapTuru ?? '', s.hesapTuru ?? 'Belirtilmemiş']
      : grup === 'cari' ? [s.cariId, s.cariAd]
      : [s.ay, `${AY_ADLARI[Number(s.ay.slice(5, 7)) - 1]} ${s.ay.slice(0, 4)}`];
    const x = m.get(anahtar) ?? { anahtar, ad, miktar: 0, tutar: 0, smm: 0, kar: 0, marj: null, satirSayisi: 0 };
    x.miktar += s.miktar; x.tutar += s.tutar; x.smm += s.smm; x.satirSayisi += 1;
    m.set(anahtar, x);
  }
  const l = [...m.values()].map((x) => ({ ...x, miktar: yuvarla(x.miktar, 3), tutar: yuvarla(x.tutar), smm: yuvarla(x.smm), kar: yuvarla(x.tutar - x.smm), marj: marj(x.tutar, x.tutar - x.smm) }));
  return grup === 'ay' ? l.sort((a, b) => a.anahtar.localeCompare(b.anahtar)) : l.sort((a, b) => b.tutar - a.tutar);
}
