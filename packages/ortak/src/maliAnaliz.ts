/**
 * Mali analiz raporu: firmanın borçları ve varlıkları tek tabloda.
 *
 * Bazı kalemler programdaki kayıtlardan kendiliğinden hesaplanır (cari bakiyeler, KDV, stok değerleri);
 * kasa, banka, çek/senet, vergi ve SGK gibi henüz modülü olmayan kalemler elle girilir.
 * Otomatik hesaplanan bir kaleme elle girilen tutar düzeltme olarak eklenir.
 *
 * İşaret kuralı: cari bakiye = borç - alacak. Artı bakiye cari bize borçlu (alacağımız), eksi bakiye biz borçluyuz.
 */

export type MaliTaraf = 'borc' | 'varlik';
export type MaliKaynak = 'cari_tedarikci' | 'cari_musteri_avans' | 'cari_musteri' | 'cari_tedarikci_avans'
  | 'kdv_odenecek' | 'kdv_devreden' | 'stok_hammadde' | 'stok_mamul' | 'stok_ticari' | 'stok_demirbas';

export interface MaliKalemTanimi { kod: string; taraf: MaliTaraf; ad: string; aciklama: string; kaynak?: MaliKaynak }

export const MALI_ANALIZ_KALEMLERI: MaliKalemTanimi[] = [
  { kod: 'finansal_kiralama', taraf: 'borc', ad: 'Finansal kiralama borçları', aciklama: 'Leasing sözleşmelerinden kalan borç' },
  { kod: 'kredi_karti', taraf: 'borc', ad: 'Kredi kartları (309)', aciklama: 'Şirket kredi kartlarının dönem borcu' },
  { kod: 'ortaklara_borc', taraf: 'borc', ad: 'Ortaklara borçlar', aciklama: 'Ortakların şirkete verdiği borçlar' },
  { kod: 'kendi_cek', taraf: 'borc', ad: 'Ödenmemiş kendi çeklerimiz', aciklama: 'Verilen, vadesi gelmemiş çekler' },
  { kod: 'kendi_senet', taraf: 'borc', ad: 'Ödenmemiş kendi senetlerimiz', aciklama: 'Verilen, ödenmemiş senetler' },
  { kod: 'personel_borc', taraf: 'borc', ad: 'Personele olan borçlar (335)', aciklama: 'Ödenmemiş ücret ve primler' },
  { kod: 'saticilar', taraf: 'borc', ad: 'Satıcılar ve diğer borçlar', aciklama: 'Borçlu olduğumuz cari bakiyeleri', kaynak: 'cari_tedarikci' },
  { kod: 'sermaye_taahhut', taraf: 'borc', ad: 'Sermaye taahhütleri', aciklama: 'Ödenmemiş sermaye taahhüdü' },
  { kod: 'alinan_avans', taraf: 'borc', ad: 'Alınan sipariş avansları', aciklama: 'Müşterilerden peşin alınan tutarlar', kaynak: 'cari_musteri_avans' },
  { kod: 'sgk_borc', taraf: 'borc', ad: 'SGK\'ya borçlar', aciklama: 'Ödenmemiş SGK primleri' },
  { kod: 'vergi_karsilik', taraf: 'borc', ad: 'Vergi borçları karşılığı', aciklama: 'Dönem kârı vergi karşılığı' },
  { kod: 'taksitli_borc', taraf: 'borc', ad: 'Vergi dairesi ve SGK taksitli borçlar', aciklama: 'Yapılandırılmış borçlar' },
  { kod: 'vergi_dairesi', taraf: 'borc', ad: 'Vergi dairesine borçlar', aciklama: 'Bu ayın ödenecek KDV\'si ve diğer vergiler', kaynak: 'kdv_odenecek' },

  { kod: 'kasa', taraf: 'varlik', ad: 'Kasa durumu', aciklama: 'Kasalardaki nakit' },
  { kod: 'banka', taraf: 'varlik', ad: 'Banka durumu', aciklama: 'Vadesiz ve vadeli hesaplar' },
  { kod: 'banka_pos', taraf: 'varlik', ad: 'Banka POS durumu', aciklama: 'Hesaba geçmemiş POS tahsilatları' },
  { kod: 'portfoy_cek', taraf: 'varlik', ad: 'Portföydeki çekler', aciklama: 'Müşterilerden alınan çekler' },
  { kod: 'portfoy_senet', taraf: 'varlik', ad: 'Portföydeki senetler', aciklama: 'Müşterilerden alınan senetler' },
  { kod: 'diger_hazir', taraf: 'varlik', ad: 'Diğer hazır değerler', aciklama: 'Yemek kartları, döviz vb.' },
  { kod: 'musteriler', taraf: 'varlik', ad: 'Müşteri hesapları', aciklama: 'Bize borçlu cari bakiyeleri', kaynak: 'cari_musteri' },
  { kod: 'verilen_depozito', taraf: 'varlik', ad: 'Verilen depozitolar', aciklama: 'Kira ve abonelik depozitoları' },
  { kod: 'supheli_alacak', taraf: 'varlik', ad: 'Şüpheli alacaklar', aciklama: 'Tahsili şüpheli alacaklar' },
  { kod: 'vergi_alacak', taraf: 'varlik', ad: 'Vergi dairesinden alacaklar', aciklama: 'İade alınacak vergiler' },
  { kod: 'diger_alacak', taraf: 'varlik', ad: 'Diğer alacaklar', aciklama: 'Diğer çeşitli alacaklar' },
  { kod: 'devreden_kdv', taraf: 'varlik', ad: 'Devreden KDV', aciklama: 'Bu ayın indirilecek KDV fazlası', kaynak: 'kdv_devreden' },
  { kod: 'is_avans', taraf: 'varlik', ad: 'İş ve maaş avansları', aciklama: 'Personele verilen avanslar' },
  { kod: 'verilen_avans', taraf: 'varlik', ad: 'Verilen sipariş avansları', aciklama: 'Tedarikçilere peşin ödenenler', kaynak: 'cari_tedarikci_avans' },
  { kod: 'istirak', taraf: 'varlik', ad: 'İştiraklerden alacaklar', aciklama: 'Bağlı şirketlerden alacaklar' },
  { kod: 'hammadde', taraf: 'varlik', ad: 'Hammadde stok değeri', aciklama: 'Hammadde ve sarf malzemeleri', kaynak: 'stok_hammadde' },
  { kod: 'mamul', taraf: 'varlik', ad: 'Mamullerin stok değeri', aciklama: 'Mamul ve yarı mamuller', kaynak: 'stok_mamul' },
  { kod: 'ticari_mal', taraf: 'varlik', ad: 'Ticari mallar stok değeri', aciklama: 'Alınıp satılan mallar', kaynak: 'stok_ticari' },
  { kod: 'demirbas', taraf: 'varlik', ad: 'Demirbaş kartları', aciklama: 'Demirbaş türündeki stok kartları', kaynak: 'stok_demirbas' },
];

export const MALI_KALEM_KODLARI = MALI_ANALIZ_KALEMLERI.map((k) => k.kod);
export const maliKalemKoduMu = (k: string): boolean => MALI_KALEM_KODLARI.includes(k);

export interface MaliCari { id: string; kod: string; unvan: string; tur: 'musteri' | 'tedarikci' | 'her_ikisi' }
export interface MaliCariHareketi { cariId: string; tarih: string; borc: number; alacak: number }
export interface MaliFaturasi { yon: 'satis' | 'alis'; tip: 'SATIS' | 'IADE'; tarih: string; kdvToplam: number; durum: string }
export interface MaliStokSatiri { hesapTuru: string | null; kategori: string | null; tutar: number }
export interface MaliElleKalem { kod: string; tutar: number; aciklama?: string | null }

export interface MaliAnalizGirdisi {
  /** Rapor (son hareket) tarihi; bu tarihten sonraki hareketler sayılmaz. */
  tarih: string;
  cariler: MaliCari[];
  cariHareketler: MaliCariHareketi[];
  faturalar: MaliFaturasi[];
  /** Stok okuma izni yoksa null: stok kalemleri boş kalır. */
  stok: MaliStokSatiri[] | null;
  elle: MaliElleKalem[];
  cariBas?: string;
  cariBit?: string;
}

export interface MaliDetay { ad: string; kod?: string; tutar: number }
export interface MaliKalem {
  kod: string; ad: string; aciklama: string;
  /** Kayıtlardan hesaplanan tutar; kalem elle girilen türdense null. */
  otomatik: number | null;
  elle: number;
  elleAciklama: string | null;
  bakiye: number;
  detay: MaliDetay[];
}
export interface MaliAnaliz {
  tarih: string;
  borclar: MaliKalem[];
  varliklar: MaliKalem[];
  toplamBorc: number;
  toplamVarlik: number;
  /** Varlıklar - borçlar. */
  net: number;
  kdv: { donem: string; hesaplanan: number; indirilecek: number };
  stokIzni: boolean;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Kod aralığı süzgeci (büyük/küçük harf duyarsız, Türkçe sıralama). */
export function kodAraligindaMi(kod: string, bas?: string, bit?: string): boolean {
  const k = kod.toLocaleUpperCase('tr');
  if (bas && k.localeCompare(bas.toLocaleUpperCase('tr'), 'tr') < 0) return false;
  if (bit && k.localeCompare(bit.toLocaleUpperCase('tr'), 'tr') > 0 && !k.startsWith(bit.toLocaleUpperCase('tr'))) return false;
  return true;
}

const STOK_KAYNAK: Record<string, MaliKaynak> = {
  hammadde: 'stok_hammadde', sarf: 'stok_hammadde', mamul: 'stok_mamul', yari_mamul: 'stok_mamul',
  ticari_mal: 'stok_ticari', demirbas: 'stok_demirbas',
};

export function maliAnaliz(g: MaliAnalizGirdisi): MaliAnaliz {
  const kaynaklar = new Map<MaliKaynak, { tutar: number; detay: MaliDetay[] }>();
  const ekle = (k: MaliKaynak, d: MaliDetay) => {
    const x = kaynaklar.get(k) ?? { tutar: 0, detay: [] };
    x.tutar = r2(x.tutar + d.tutar); x.detay.push(d); kaynaklar.set(k, x);
  };

  // Cari bakiyeleri rapor tarihine göre
  const bakiye = new Map<string, number>();
  for (const h of g.cariHareketler) {
    if (h.tarih > g.tarih) continue;
    bakiye.set(h.cariId, (bakiye.get(h.cariId) ?? 0) + h.borc - h.alacak);
  }
  for (const c of g.cariler) {
    if (!kodAraligindaMi(c.kod, g.cariBas, g.cariBit)) continue;
    const b = r2(bakiye.get(c.id) ?? 0);
    if (Math.abs(b) < 0.005) continue;
    const d = { ad: c.unvan, kod: c.kod, tutar: Math.abs(b) };
    if (b > 0) ekle(c.tur === 'tedarikci' ? 'cari_tedarikci_avans' : 'cari_musteri', d);
    else ekle(c.tur === 'musteri' ? 'cari_musteri_avans' : 'cari_tedarikci', d);
  }

  // KDV: rapor ayının başından rapor tarihine kadar
  const donem = g.tarih.slice(0, 7);
  let hesaplanan = 0; let indirilecek = 0;
  for (const f of g.faturalar) {
    if (f.durum === 'iptal' || !f.tarih.startsWith(donem) || f.tarih > g.tarih) continue;
    const t = (f.tip === 'IADE' ? -1 : 1) * f.kdvToplam;
    if (f.yon === 'satis') hesaplanan += t; else indirilecek += t;
  }
  hesaplanan = r2(hesaplanan); indirilecek = r2(indirilecek);
  const kdvFarki = r2(hesaplanan - indirilecek);
  const kdvDetay = [{ ad: 'Hesaplanan KDV (satış)', tutar: hesaplanan }, { ad: 'İndirilecek KDV (alış)', tutar: indirilecek }];
  kaynaklar.set('kdv_odenecek', { tutar: Math.max(0, kdvFarki), detay: kdvFarki > 0 ? kdvDetay : [] });
  kaynaklar.set('kdv_devreden', { tutar: Math.max(0, -kdvFarki), detay: kdvFarki < 0 ? kdvDetay : [] });

  // Stok değerleri: hesap türü, kategori kırılımında
  if (g.stok) {
    const gruplar = new Map<string, number>();
    for (const s of g.stok) {
      const k = STOK_KAYNAK[s.hesapTuru ?? 'ticari_mal'];
      if (!k || !s.tutar) continue;
      const anahtar = `${k}|${s.kategori || 'Kategorisiz'}`;
      gruplar.set(anahtar, (gruplar.get(anahtar) ?? 0) + s.tutar);
    }
    for (const [a, t] of gruplar) {
      const [k, ad] = a.split('|') as [MaliKaynak, string];
      ekle(k, { ad, tutar: r2(t) });
    }
  }
  for (const x of kaynaklar.values()) x.detay.sort((a, b) => b.tutar - a.tutar);

  const elle = new Map(g.elle.map((e) => [e.kod, e]));
  const kalem = (t: MaliKalemTanimi): MaliKalem => {
    const stokKaynagi = t.kaynak?.startsWith('stok_');
    const k = t.kaynak && !(stokKaynagi && !g.stok) ? kaynaklar.get(t.kaynak) ?? { tutar: 0, detay: [] } : null;
    const e = elle.get(t.kod);
    const elleTutar = r2(e?.tutar ?? 0);
    return {
      kod: t.kod, ad: t.ad, aciklama: t.aciklama,
      otomatik: k ? k.tutar : null,
      elle: elleTutar, elleAciklama: e?.aciklama ?? null,
      bakiye: r2((k?.tutar ?? 0) + elleTutar),
      detay: k?.detay ?? [],
    };
  };
  const borclar = MALI_ANALIZ_KALEMLERI.filter((t) => t.taraf === 'borc').map(kalem);
  const varliklar = MALI_ANALIZ_KALEMLERI.filter((t) => t.taraf === 'varlik').map(kalem);
  const toplamBorc = r2(borclar.reduce((a, k) => a + k.bakiye, 0));
  const toplamVarlik = r2(varliklar.reduce((a, k) => a + k.bakiye, 0));
  return {
    tarih: g.tarih, borclar, varliklar, toplamBorc, toplamVarlik, net: r2(toplamVarlik - toplamBorc),
    kdv: { donem, hesaplanan, indirilecek }, stokIzni: !!g.stok,
  };
}
