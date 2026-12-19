/**
 * Önizleme için tarayıcıda çalışan sahte API. Sunucudaki kuralların aynısını
 * (firma görünürlüğü, ortak ürünler, eksi stok engeli) uygular. Veriler bu
 * tarayıcıda saklanır; başka kimse görmez.
 */
import { karlilikAraligi, urunKarliligi as karlilikHesapla, yonetimOzeti as ozetHesapla, type YonetimOzeti } from '@erp/ortak';
import { ALIS_HAREKETLERI, envanterHesapla, fiyatCoz, ortalamaBaslangici, type EnvanterUrunu } from '@erp/ortak';
import { irsaliyeNo, plakaDuzenle, sevkiyatNo, tcknGecerli, toplamaListesi, ublIrsaliyeXml, SEVKIYAT_DURUMLARI } from '@erp/ortak';
import { cariKartTemizle, type CariKart } from '@erp/ortak';
import { adresBirlestir, sirketBilgileriHatasi, sirketKunyeTemizle, type SirketBilgileri, type SirketKunye } from '@erp/ortak';
import { ETIKETLER, HAZIR_RAPORLAR, faturaNo, ublFaturaXml, satirTutari, siparisNo, siparisToplamlari, teslimSonrasiDurum, SIPARIS_DURUMLARI, SIPARIS_TURLERI, type SiparisTuru, aktarimPlanla, cariSatiriDogrula, raporTanimiDenetle, raporuBellekteCalistir, urunSatiriDogrula, veriSeti, type RaporTanimi } from '@erp/ortak';
import { ApiHatasi, type Arac, type SevkiyatDetay, type FaturaAyarGirdisi, type FaturaDetay, type FaturaSenaryo, type SiparisDetay, type SiparisSatir, type IrsaliyeDetay, type IrsaliyeDurumu, type EIrsaliyeDurumu, type IrsaliyeGirdisi, type AjanAdimi, type AjanYaniti, type StokUyarisi, type KayitliRapor, type Api, type Ben, type Cari, type CariHareket, type Depo, type EvrakTuru, type StokEvrak, type StokEvrakGirdisi, type FiyatAyar, type FiyatGrubu, type FirmaTuru, type StokHareket, type Sube, type Urun, type UrunDokuman, type UrunFiyat, type UrunKartGirdisi, type UrunKarti } from './tipler';
import { bosFiyatAyar, bosKart } from './urunKarti';
import { epostaGecerliMi, teklifEpostaKonusu, teklifNo } from '@erp/ortak';
import type { TeklifDetay, TeklifGirdisi, TeklifSatir, StokTanim, StokParti, FiyatListesiSatiri, TopluGuncellemeAlanlari } from './tipler';
import type { CariGirdisi, SatisTanim, SatisRaporSatiri } from './tipler';
import { EVRAK_NUMARALARI, ebelgeNo, evrakNo, evrakOnEki, ublNoDegistir, uygunSeriTurleri, type EBelgeSeriTuru, type EvrakNumaraTuru } from '@erp/ortak';
import { irsaliyeHatasi, irsaliyeTuru, type IrsaliyeTuru, type SiparissizIrsaliyeGirdisi } from '@erp/ortak';
import { alisFaturaHatasi, alisFaturaHesapla, alisFaturaTuru, alisIadeFisNo, type AlisFaturaGirdisi } from '@erp/ortak';
import { ISTISNA_KODLARI, TEVKIFAT_KODLARI, type SatisFaturaGirdisi, gibTipi, iadeFisNo, satisFaturaHatasi, satisFaturaHesapla, satisFaturaTuru } from '@erp/ortak';
import { STOK_TANIM_TURLERI, tanimEkiniDogrula, type StokTanimTuru } from '@erp/ortak';
import { VARSAYILAN_MALIYET_AYARI, maliyetAnalizi as maliyetHesapla, maliyetAyariHatasi, type MaliyetAyari } from '@erp/ortak';
import { MALI_KALEM_KODLARI, maliAnaliz as maliAnalizHesapla, belgeAyarHatasi, type BelgeAyarlari } from '@erp/ortak';
import { ORNEK_LOGO } from './demoLogo';
import { demoMuhasebe, type MuhasebeDurumu } from './demoMuhasebe';
import { ikDemo, type IkDurumu } from './ikDemo';
import { demoLojistik, type LojistikDurumu } from './lojistikDemo';
import { uretimDemo, type UretimDurumuDemo } from './uretimDemo';
import { eksikUstHesaplar, hesapSatiriDogrula } from '@erp/ortak';
import { DEMO_GUNCELLENDI } from './olaylarDemo';
import type { MaliAnalizSorgusu, MaliKalemGirdisi, FinansEvrakGirdisi, FinansEvrakDetay, FinansHareket, FinansHesap, CekSenet } from './tipler';
import { FINANS_EVRAK_TURLERI, acikKalemler, babsHesapla, cariBelgeTuru, finansEvrakHatasi, finansEvrakNo, kurus, tutarYaz, type CariSinifi, type CekDurumu, type CekTuru, type CekYonu, type FinansEvrakTuru, type FinansHesapTuru, type FinansSatirGirdisi, type SatirCozumu } from '@erp/ortak';

interface Firma { id: string; unvan: string; tur: FirmaTuru; vergiNo: string; ayar?: FaturaAyarGirdisi; kunye?: SirketKunye }
type DemoFatura = FaturaDetay & { firmaId: string; sira: number; xml: string | null };
type DemoSevkiyat = Omit<SevkiyatDetay, 'eIrsaliye' | 'satirSayisi' | 'toplamMiktar' | 'satirlar'>
  & { firmaId: string; sira: number; xml: string | null; satirlar: Omit<SevkiyatDetay['satirlar'][number], 'stok' | 'barkod' | 'rafReyon'>[] };
/** Firmaya ait kart sekmeleri (fiyat, depo, tedarikçi, alternatif). */
interface FirmaUrunVerisi { fiyatAyar?: FiyatAyar; fiyatlar: UrunFiyat[]; depolar: UrunKartGirdisi['depolar']; tedarikciler: UrunKartGirdisi['tedarikciler']; alternatifler: string[] }
type DemoUrun = Omit<UrunKartGirdisi, 'fiyatlar' | 'depolar' | 'tedarikciler' | 'alternatifler' | 'guncelleme'>
  & { id: string; sahipFirmaId: string; guncelleme: string; firmaVerisi: Record<string, FirmaUrunVerisi> };
function yeniDemoUrun(id: string, firmaId: string, ek: Partial<DemoUrun>): DemoUrun {
  const { fiyatlar: _f, depolar: _d, tedarikciler: _t, alternatifler: _a, guncelleme: _g, ...v } = bosKart();
  return { ...v, barkod: null, id, sahipFirmaId: firmaId, guncelleme: String(Date.now()), firmaVerisi: {}, ...ek };
}
const bosFirmaVerisi = (): FirmaUrunVerisi => ({ fiyatlar: [], depolar: [], tedarikciler: [], alternatifler: [] });
interface Kullanici { id: string; eposta: string; adSoyad: string; firmaId: string; izinler: string[] }
type Hareket = Omit<StokHareket, 'depoAdi' | 'urunAdi' | 'birim'> & { firmaId: string; evrakId?: string | null; siparisId?: string | null; sevkiyatId?: string | null; irsaliyeId?: string | null; uretimFisId?: string | null; zaman?: number };
interface DemoIrsSatir { id: string; sira: number; siparisSatirId: string | null; urunId: string; miktar: number; faturaMiktar: number; birimFiyat?: number; iskontoOrani?: number; kdvOrani?: number }
interface DemoIrsaliye {
  id: string; firmaId: string; yon: 'satis' | 'alis'; sira: number; no: string; tarih: string; ettn: string | null; cariId: string; siparisId: string | null;
  evrakTuru?: IrsaliyeTuru; iadeNedeniId?: string | null; personelId?: string | null; eDurum?: EIrsaliyeDurumu | null; entegratorMesaj?: string | null;
  depoId: string; sevkiyatId: string | null; belgeNo: string | null; aciklama: string | null; plaka: string | null; soforAd: string | null;
  soforTckn: string | null; teslimAdresi: string | null; xml: string | null; iptal: boolean; zaman: number; satirlar: DemoIrsSatir[]; faturaIdler: string[];
}
type FaturaKalemi = { x: SiparisSatir; miktar: number; ir?: DemoIrsaliye; irs?: DemoIrsSatir };
interface DemoEvrak { id: string; firmaId: string; tur: EvrakTuru; no: string; sira: number; tarih: string; depoId: string; hedefDepoId: string | null; belgeNo: string | null; aciklama: string | null; zaman: number }
type StokEslestirmeEksik = { urunId: string; urunKodu: string; urunAdi: string; cariId: string; cariUnvan: string; siparisSayisi: number };
type DemoTeklif = Omit<TeklifDetay, 'cariUnvan' | 'cariKodu' | 'cariEposta' | 'cariAdres' | 'cariIl' | 'depoAdi' | 'siparisNo' | 'firma' | 'suresiDoldu' | 'sonGonderim' | 'satirSayisi'>
  & { firmaId: string; sira: number };
type DemoFinansHesap = Omit<FinansHesap, 'giris' | 'cikis' | 'bakiye' | 'sonHareket' | 'bankaHesapAdi'> & { firmaId: string };
interface DemoFinansSatir { id: string; sira: number; hesapId: string | null; cariId: string | null; cekId: string | null; borc: number; alacak: number; vade: string | null; aciklama: string | null }
interface DemoFinansEvrak {
  id: string; firmaId: string; tur: FinansEvrakTuru; sira: number; no: string; tarih: string; belgeNo: string | null; aciklama: string | null;
  iptalEdilenId: string | null; iptalEdenId: string | null; olusturan: string; zaman: number; satirlar: DemoFinansSatir[];
}
interface DemoCek {
  id: string; firmaId: string; tur: CekTuru; yon: CekYonu; no: string; banka: string | null; sube: string | null; hesapNo: string | null; kesideci: string | null;
  tutar: number; vade: string; durum: CekDurumu; cariId: string | null; sonCariId: string | null; girisEvrakId: string; sonEvrakId: string;
}
interface DemoSeri { id: string; firmaId: string; tur: EBelgeSeriTuru; kod: string; aciklama: string | null; aktif: boolean; varsayilan: boolean; zaman: number }
interface Durum extends MuhasebeDurumu, IkDurumu, LojistikDurumu {
  ebelgeSeriler?: DemoSeri[];
  evrakNumaralari?: Partial<Record<EvrakNumaraTuru, string>>;
  finansHesaplar?: DemoFinansHesap[];
  finansEvraklar?: DemoFinansEvrak[];
  cekler?: DemoCek[];
  firmalar: Firma[];
  subeler: (Sube & { firmaId: string })[];
  depolar: (Omit<Depo, 'urunSayisi'> & { firmaId: string })[];
  urunler: DemoUrun[];
  hareketler: Hareket[];
  cariler: (Omit<Cari, 'bakiye'> & { firmaId: string })[];
  cariHareketler: (CariHareket & { cariId: string; zaman: number; finansEvrakId?: string | null; vade?: string | null; faturaId?: string | null })[];
  sayac: number;
  raporlar?: (KayitliRapor & { olusturan: string })[];
  siparisler: (SiparisDetay & { firmaId: string; sira: number })[];
  faturalar: DemoFatura[];
  dokumanlar?: (UrunDokuman & { firmaId: string; urunId: string; veri: string })[];
  araclar: (Arac & { firmaId: string })[];
  sevkiyatlar: DemoSevkiyat[];
  fiyatGruplari: (Omit<FiyatGrubu, 'cariSayisi' | 'urunSayisi'> & { firmaId: string })[];
  evraklar: DemoEvrak[];
  irsaliyeler?: DemoIrsaliye[];
  teklifler?: DemoTeklif[];
  stokTanimlari?: (Omit<StokTanim, 'kullanim'> & { firmaId: string })[];
  satisTanimlari?: (SatisTanim & { firmaId: string })[];
  maliKalemler?: { firmaId: string; kod: string; tutar: number; aciklama: string | null }[];
  maliyetAyarlari?: Record<string, MaliyetAyari>;
  belgeAyarlari?: Record<string, BelgeAyarlari>;
}

export const DEMO_PAROLA = 'demo';
const ANAHTAR = 'erp.demo.v9';

const OTURUM = 'erp.demo.oturum';

const KULLANICILAR: Kullanici[] = [
  { id: 'k-merkez', eposta: 'merkez@ornek.test', adSoyad: 'Merkez Yönetici', firmaId: 'f-merkez', izinler: ['*'] },
];

/**
 * ERP yalnızca merkezin ERP'sidir: franchise şubeleri ayrı firma değil, merkezde cari kart olarak tutulur.
 * Örnek veri eski çok firmalı kurgudan geldiği için merkez dışındaki firma kayıtları burada ayıklanır.
 */
const MERKEZ = 'f-merkez';
function yalnizMerkez(d: Durum): void {
  const kayit = d as unknown as Record<string, unknown>;
  for (const [ad, deger] of Object.entries(kayit)) {
    if (Array.isArray(deger)) {
      kayit[ad] = deger.filter((x) => {
        if (!x || typeof x !== 'object') return true;
        const o = x as Record<string, unknown>;
        if (ad === 'firmalar') return o.id === MERKEZ;
        if (typeof o.firmaId === 'string' && o.firmaId !== MERKEZ) return false;
        if (typeof o.sahipFirmaId === 'string' && o.sahipFirmaId !== MERKEZ) return false;
        return true;
      });
    } else if (deger && typeof deger === 'object') {
      const o = deger as Record<string, unknown>;
      for (const k of Object.keys(o)) if (k.startsWith('f-') && k !== MERKEZ) delete o[k];
    }
  }
  for (const u of d.urunler as unknown as { firmaVerisi?: Record<string, unknown> }[]) {
    if (u.firmaVerisi) for (const k of Object.keys(u.firmaVerisi)) if (k !== MERKEZ) delete u.firmaVerisi[k];
  }
}

function gunOnce(n: number): string {
  const d = new Date(); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type OrnekSatir = Omit<SiparisSatir, 'id' | 'sira' | 'tutar'>;
function ornekSiparis(id: string, firmaId: string, tur: SiparisTuru, sira: number, cariId: string, cariUnvan: string, depoId: string, depoAdi: string,
  gun: number, durum: SiparisDetay['durum'], satirlar: OrnekSatir[]): Durum['siparisler'][number] {
  const tarih = gunOnce(gun);
  const t = siparisToplamlari(satirlar);
  return { id, firmaId, sira, tur, no: siparisNo(tur, Number(tarih.slice(0, 4)), sira), tarih, teslimTarihi: null, durum, aciklama: null,
    cariId, cariUnvan, depoId, depoAdi, ...t, satirlar: satirlar.map((x, i) => ({ ...x, id: `${id}-${i + 1}`, sira: i + 1, tutar: satirTutari(x) })) };
}

function baslangic(): Durum {
  const urun = (id: string, kod: string, ad: string, birim: Urun['birim'], kdv: number, kritik: number, skt = true, ek: Partial<DemoUrun> = {}): DemoUrun => {
    const { fiyatlar: _f, depolar: _d, tedarikciler: _t, alternatifler: _a, guncelleme: _g, ...v } = bosKart(true);
    return { ...v, id, kod, ad, birim, kdvOrani: kdv, alisKdv: kdv, iadeKdv: kdv, kritikStok: kritik, sktTakibi: skt,
      sahipFirmaId: 'f-merkez', guncelleme: '1', firmaVerisi: {}, ...ek };
  };
  const h = (id: string, firmaId: string, depoId: string, urunId: string, tur: Hareket['tur'], yon: 1 | -1, miktar: number, gun: number, aciklama: string, maliyet: number | null = null): Hareket =>
    ({ id, firmaId, depoId, urunId, tur, yon, miktar, tarih: `${gunOnce(gun)}T09:00:00`, birimMaliyet: maliyet, lotNo: null, skt: null, belgeNo: null, aciklama });
  return {
    firmalar: [
      { id: 'f-merkez', unvan: 'Örnek Burger Gıda A.Ş.', tur: 'merkez', vergiNo: '1111111111', ayar: { vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB', irsaliyeOnEki: 'ORI', entegrator: { saglayici: 'test', testOrtami: true, gondericiEtiket: 'urn:mail:defaultgb@ornekburger.example' } },
        kunye: { kisaAd: 'Örnek Burger', ticaretSicilNo: '123456', mersisNo: '0111111111100015', cadde: 'Örnek Cad.', binaNo: '1', postaKodu: '34750',
          naceKodu: '56.10.01', efaturaPk: 'urn:mail:defaultpk@ornekburger.example', efaturaGb: 'urn:mail:defaultgb@ornekburger.example', hesapDoviz: 'TRY',
          sirketDurumu: 'faal', ozelAlanlar: { 'Franchise şube sayısı': '2' } } },
      { id: 'f-kadikoy', unvan: 'Kadıköy Burger Ltd. Şti.', tur: 'franchise', vergiNo: '2222222222', ayar: { vergiDairesi: 'Kadıköy', adres: 'Moda Cad. No:10', il: 'İstanbul', ilce: 'Kadıköy', faturaOnEki: 'KDK', entegrator: { saglayici: 'test', testOrtami: true } } },
      { id: 'f-cankaya', unvan: 'Çankaya Burger Ltd. Şti.', tur: 'franchise', vergiNo: '3333333333' },
    ],
    subeler: [
      { id: 's-md', firmaId: 'f-merkez', kod: 'MD', ad: 'Merkez Depo' },
      { id: 's-kdk', firmaId: 'f-kadikoy', kod: 'KDK-01', ad: 'Kadıköy Moda' },
      { id: 's-ank', firmaId: 'f-cankaya', kod: 'ANK-01', ad: 'Çankaya Tunalı' },
    ],
    depolar: [
      { id: 'd-ana', firmaId: 'f-merkez', kod: 'ANA', ad: 'Merkez Ana Depo', aktif: true, subeId: 's-md' },
      { id: 'd-soguk', firmaId: 'f-merkez', kod: 'SOGUK', ad: 'Merkez Soğuk Oda', aktif: true, subeId: 's-md' },
      { id: 'd-kdk', firmaId: 'f-kadikoy', kod: 'KDK-MUTFAK', ad: 'Kadıköy Moda Mutfak', aktif: true, subeId: 's-kdk' },
      { id: 'd-kdk-s', firmaId: 'f-kadikoy', kod: 'KDK-SOGUK', ad: 'Kadıköy Soğuk Oda', aktif: true, subeId: 's-kdk' },
      { id: 'd-ank', firmaId: 'f-cankaya', kod: 'ANK-MUTFAK', ad: 'Çankaya Mutfak', aktif: true, subeId: 's-ank' },
    ],
    urunler: [
      urun('u1', 'HAM-001', 'Burger köftesi 120 g', 'ADET', 1, 200, true, {
        kisaAd: 'Köfte 120', barkod: '8690000000012', marka: 'Anadolu Et', kategori1: 'Et ürünleri', kategori2: 'Köfte',
        hesapTuru: 'hammadde', optimumStok: 1500, tedarikGun: 2, tuketimGun: 7, rafReyon: 'S1-A-01', mensei: 'Türkiye',
        gtipNo: '1602.50.95', lotTakibi: true, iadeGun: 3, ozelAlanlar: { 'Saklama ısısı': '-18 °C', 'Gramaj': '120 g' },
        birimler: [{ birim: 'KOLI', carpan: 48 }], barkodlar: [{ barkod: '8690000000029', birim: 'KOLI' }],
        firmaVerisi: { 'f-merkez': {
          fiyatAyar: { ...bosFiyatAyar(), satisFiyati: 27, alisFiyati: 18.5, hedefKarlilik: 30 },
          fiyatlar: [
            { tur: 'satis', liste: 'Genel', fiyatGrubuId: null, birim: 'ADET', minMiktar: 1, fiyat: 26, paraBirimi: 'TRY', kdvDahil: false, ortak: true },
            { tur: 'satis', liste: 'Franchise bayi', fiyatGrubuId: 'fg1', birim: 'ADET', minMiktar: 1, fiyat: 24, paraBirimi: 'TRY', kdvDahil: false },
            { tur: 'satis', liste: 'Franchise bayi', fiyatGrubuId: 'fg1', birim: 'ADET', minMiktar: 500, fiyat: 23, paraBirimi: 'TRY', kdvDahil: false },
            { tur: 'satis', liste: 'Toptan', fiyatGrubuId: 'fg2', birim: 'KOLI', minMiktar: 1, fiyat: 1150, paraBirimi: 'TRY', kdvDahil: false },
            { tur: 'alis', liste: 'Genel', fiyatGrubuId: null, birim: 'KOLI', minMiktar: 1, fiyat: 888, paraBirimi: 'TRY', kdvDahil: false },
          ],
          depolar: [{ depoId: 'd-ana', asgari: 200, azami: 3000, raf: 'S-01' }],
          tedarikciler: [{ cariId: 'c1', tedarikciUrunKodu: 'AET-K120', tedarikGun: 2, fiyat: 18.5, varsayilan: true }],
          alternatifler: [],
        } },
      }),
      urun('u2', 'HAM-002', 'Brioche ekmek', 'ADET', 1, 150, true, { rafReyon: 'K2-B-04', barkod: '8690000000036',
        firmaVerisi: { 'f-merkez': { ...bosFirmaVerisi(), fiyatAyar: { ...bosFiyatAyar(), satisFiyati: 8.4, satisIskonto: 2.5, alisFiyati: 6.2, hedefKarlilik: 25 } } } }),
      urun('u3', 'HAM-003', 'Cheddar dilim', 'ADET', 1, 300, true, { rafReyon: 'S1-A-03', barkod: '8690000000043' }),
      urun('u4', 'HAM-004', 'Patates (dondurulmuş)', 'KG', 1, 50, true, { rafReyon: 'D1-C-02' }),
      urun('u5', 'AMB-001', 'Burger kutusu', 'ADET', 20, 500, false, { rafReyon: 'K1-A-01', barkod: '8690000000050' }),
      { ...urun('u6', 'YRL-001', 'Ev yapımı limonata', 'LT', 10, 10), ortak: false, sahipFirmaId: 'f-kadikoy' },
      urun('u7', 'MNU-001', 'Klasik burger menü', 'PORSIYON', 10, 0, false, {
        kisaAd: 'Klasik menü', kategori1: 'Menüler', hesapTuru: 'mamul', bakiyeKontrolu: false, posKodu: '101', posaGitsin: true,
        bilesenler: [{ bilesenId: 'u1', miktar: 1 }, { bilesenId: 'u2', miktar: 1 }, { bilesenId: 'u3', miktar: 2 }, { bilesenId: 'u4', miktar: 0.15 }, { bilesenId: 'u5', miktar: 1 }],
        eticaret: { yayinda: true, baslik: 'Klasik Burger Menü', url: 'klasik-burger-menu', kategoriYolu: 'Menüler > Burger', aciklama: '120 g dana köfte, brioche ekmek, çift cheddar ve patates.' },
        aciklama: 'Köfte, brioche ekmek, cheddar, patates ve içecekten oluşur.',
        firmaVerisi: { 'f-merkez': { ...bosFirmaVerisi(), fiyatlar: [{ tur: 'satis', liste: 'Restoran', birim: 'PORSIYON', fiyat: 285, paraBirimi: 'TRY', kdvDahil: true, ortak: true }] } },
      }),
    ],
    hareketler: [
      h('h1', 'f-merkez', 'd-ana', 'u1', 'acilis', 1, 2400, 14, 'Açılış stoğu', 18.5),
      h('h2', 'f-merkez', 'd-ana', 'u2', 'acilis', 1, 1800, 14, 'Açılış stoğu', 6.2),
      h('h3', 'f-merkez', 'd-ana', 'u3', 'acilis', 1, 3000, 14, 'Açılış stoğu', 2.1),
      h('h4', 'f-merkez', 'd-ana', 'u4', 'acilis', 1, 400, 14, 'Açılış stoğu', 45),
      h('h5', 'f-merkez', 'd-ana', 'u5', 'acilis', 1, 6000, 14, 'Açılış stoğu', 1.35),
      h('h6', 'f-merkez', 'd-ana', 'u1', 'cikis', -1, 960, 3, 'Şube ikmali'),
      h('h7', 'f-kadikoy', 'd-kdk', 'u1', 'acilis', 1, 240, 10, 'Açılış stoğu', 18.5),
      h('h8', 'f-kadikoy', 'd-kdk', 'u2', 'acilis', 1, 260, 10, 'Açılış stoğu', 6.2),
      h('h9', 'f-kadikoy', 'd-kdk', 'u4', 'acilis', 1, 35, 10, 'Açılış stoğu', 45),
      h('h10', 'f-kadikoy', 'd-kdk', 'u2', 'cikis', -1, 140, 1, 'Günlük satış'),
      h('h11', 'f-kadikoy', 'd-kdk', 'u6', 'giris', 1, 24, 2, 'Üretim', 12),
      h('h12', 'f-kadikoy', 'd-kdk', 'u1', 'fire', -1, 6, 1, 'Soğuk zincir kırıldı'),
      h('h13', 'f-cankaya', 'd-ank', 'u1', 'acilis', 1, 180, 9, 'Açılış stoğu', 18.5),
      { ...h('h15', 'f-merkez', 'd-ana', 'u3', 'sevk', -1, 600, 4, 'SS-2026-00002 sevkiyat SV-2026-00001'), belgeNo: 'ORI2026000000001', sevkiyatId: 'sv1', siparisId: 'sp5' },
      { ...h('h16', 'f-merkez', 'd-ana', 'u2', 'sevk', -1, 300, 0, 'SS-2026-00003 sevkiyat SV-2026-00003'), belgeNo: 'ORI2026000000002', sevkiyatId: 'sv3', siparisId: 'sp6' },
      { ...h('h14', 'f-merkez', 'd-ana', 'u2', 'kabul', 1, 600, 6, 'SA-2026-00001 mal kabul', 5.9), belgeNo: 'SA-2026-00001', siparisId: 'sp1' },
    ],
    cariler: [
      { id: 'c1', firmaId: 'f-merkez', kod: 'T-001', tur: 'tedarikci', unvan: 'Anadolu Et Ürünleri A.Ş.', vergiNo: '4440001112', vergiDairesi: 'Kozyatağı', telefon: '0216 555 01 01', eposta: null, adres: null, riskLimiti: null, aktif: true },
      { id: 'c2', firmaId: 'f-merkez', kod: 'T-002', tur: 'tedarikci', unvan: 'Fırın Usta Unlu Mamuller', vergiNo: '4440002223', vergiDairesi: 'Ümraniye', telefon: '0216 555 02 02', eposta: null, adres: null, riskLimiti: null, aktif: true },
      { id: 'c3', firmaId: 'f-merkez', kod: 'F-001', tur: 'musteri', satisFiyatGrubuId: 'fg1', unvan: 'Kadıköy Burger Ltd. Şti.', vergiNo: '2222222222', vergiDairesi: 'Kadıköy', telefon: null, eposta: 'satinalma@kadikoyburger.example', adres: 'Moda Cad. No:10', il: 'İstanbul', ilce: 'Kadıköy', riskLimiti: 250000, aktif: true, efaturaMukellefi: true, efaturaEtiket: 'urn:mail:defaultpk@kadikoyburger.example', eirsaliyeEtiket: 'urn:mail:irsaliyepk@kadikoyburger.example', kart: { kisaAd: 'Kadıköy Burger', kisiTuru: 'tuzel', bolgeKodu: 'İST-AND', satisPersoneli: 'Merve Aydın', calismaDovizi: 'TL', bakiyeKontrolu: 'uyar', satisIskonto: 2, hesapKesimGunu: 30, kategori1: 'Franchise', sektorEtiketi: 'Restoran', etiketler: ['franchise', 'haftalık ikmal'], telefonlar: [{ ad: 'Can Demir', gorev: 'Satınalma', telefon: '0532 111 22 33', eposta: 'satinalma@kadikoyburger.example' }], adresler: [{ baslik: 'Moda şube', adres: 'Moda Cad. No:12', il: 'İstanbul', ilce: 'Kadıköy', sevk: true }] } },
      { id: 'c4', firmaId: 'f-merkez', kod: 'F-002', tur: 'musteri', unvan: 'Çankaya Burger Ltd. Şti.', vergiNo: '3333333333', vergiDairesi: 'Çankaya', telefon: null, eposta: 'siparis@cankayaburger.example', adres: 'Tunalı Hilmi Cad. No:5', il: 'Ankara', ilce: 'Çankaya', riskLimiti: 200000, aktif: true },
      { id: 'c5', firmaId: 'f-kadikoy', kod: 'M-001', tur: 'musteri', unvan: 'Moda Ofis Yemek Siparişleri', vergiNo: null, vergiDairesi: null, telefon: '0216 555 11 11', eposta: null, adres: null, riskLimiti: 15000, aktif: true },
      { id: 'c6', firmaId: 'f-kadikoy', kod: 'T-001', tur: 'tedarikci', unvan: 'Örnek Burger Gıda A.Ş.', vergiNo: '1111111111', vergiDairesi: 'Kozyatağı', telefon: null, eposta: null, adres: null, riskLimiti: null, aktif: true },
    ],
    cariHareketler: [
      { id: 'ch1', cariId: 'c1', tarih: gunOnce(12), belgeTuru: 'fatura', belgeNo: 'AET2026000123', aciklama: 'Köfte alımı', borc: 0, alacak: 44400, zaman: 1 },
      { id: 'ch2', cariId: 'c1', tarih: gunOnce(5), belgeTuru: 'odeme', belgeNo: 'HVL-0045', aciklama: 'Havale', borc: 30000, alacak: 0, zaman: 2 },
      { id: 'ch3', cariId: 'c2', tarih: gunOnce(8), belgeTuru: 'fatura', belgeNo: 'FUM2026000077', aciklama: 'Ekmek alımı', borc: 0, alacak: 11160, zaman: 3 },
      { id: 'ch4', cariId: 'c3', tarih: gunOnce(3), belgeTuru: 'fatura', belgeNo: 'MRK2026000045', aciklama: 'Haftalık ikmal', borc: 18250, alacak: 0, zaman: 4 },
      { id: 'ch5', cariId: 'c3', tarih: gunOnce(3), belgeTuru: 'fatura', belgeNo: 'MRK2026000046', aciklama: 'Royalti, kasım', borc: 9600, alacak: 0, zaman: 5 },
      { id: 'ch6', cariId: 'c4', tarih: gunOnce(4), belgeTuru: 'fatura', belgeNo: 'MRK2026000044', aciklama: 'Haftalık ikmal', borc: 12400, alacak: 0, zaman: 6 },
      { id: 'ch7', cariId: 'c4', tarih: gunOnce(1), belgeTuru: 'tahsilat', belgeNo: 'TAH-0012', aciklama: 'Havale', borc: 0, alacak: 12400, zaman: 7 },
      { id: 'ch8', cariId: 'c5', tarih: gunOnce(2), belgeTuru: 'fatura', belgeNo: 'KDK2026000310', aciklama: '40 menü', borc: 9800, alacak: 0, zaman: 8 },
      { id: 'ch9', cariId: 'c6', tarih: gunOnce(3), belgeTuru: 'fatura', belgeNo: 'MRK2026000045', aciklama: 'Haftalık ikmal', borc: 0, alacak: 18250, zaman: 9 },
    ],
    siparisler: [
      ornekSiparis('sp1', 'f-merkez', 'satinalma', 1, 'c2', 'Fırın Usta Unlu Mamuller', 'd-ana', 'Merkez Ana Depo', 7, 'tamamlandi',
        [{ urunId: 'u2', urunKodu: 'HAM-002', urunAdi: 'Brioche ekmek', birim: 'ADET', miktar: 600, birimFiyat: 6.2, iskontoOrani: 5, kdvOrani: 1, teslimMiktar: 600 }]),
      ornekSiparis('sp2', 'f-merkez', 'satis', 1, 'c3', 'Kadıköy Burger Ltd. Şti.', 'd-ana', 'Merkez Ana Depo', 2, 'onaylandi',
        [{ urunId: 'u1', urunKodu: 'HAM-001', urunAdi: 'Burger köftesi 120 g', birim: 'ADET', miktar: 400, birimFiyat: 24, iskontoOrani: 0, kdvOrani: 1, teslimMiktar: 0 },
         { urunId: 'u5', urunKodu: 'AMB-001', urunAdi: 'Burger kutusu', birim: 'ADET', miktar: 1000, birimFiyat: 1.9, iskontoOrani: 0, kdvOrani: 20, teslimMiktar: 0 }]),
      ornekSiparis('sp3', 'f-merkez', 'satinalma', 2, 'c1', 'Anadolu Et Ürünleri A.Ş.', 'd-ana', 'Merkez Ana Depo', 0, 'taslak',
        [{ urunId: 'u1', urunKodu: 'HAM-001', urunAdi: 'Burger köftesi 120 g', birim: 'ADET', miktar: 1500, birimFiyat: 18.5, iskontoOrani: 3, kdvOrani: 1, teslimMiktar: 0 }]),
      ornekSiparis('sp5', 'f-merkez', 'satis', 2, 'c4', 'Çankaya Burger Ltd. Şti.', 'd-ana', 'Merkez Ana Depo', 4, 'tamamlandi',
        [{ urunId: 'u3', urunKodu: 'HAM-003', urunAdi: 'Cheddar dilim', birim: 'ADET', miktar: 600, birimFiyat: 2.6, iskontoOrani: 0, kdvOrani: 1, teslimMiktar: 600 }]),
      ornekSiparis('sp6', 'f-merkez', 'satis', 3, 'c4', 'Çankaya Burger Ltd. Şti.', 'd-ana', 'Merkez Ana Depo', 1, 'kismi',
        [{ urunId: 'u2', urunKodu: 'HAM-002', urunAdi: 'Brioche ekmek', birim: 'ADET', miktar: 300, birimFiyat: 7.4, iskontoOrani: 0, kdvOrani: 1, teslimMiktar: 300 },
         { urunId: 'u4', urunKodu: 'HAM-004', urunAdi: 'Patates (dondurulmuş)', birim: 'KG', miktar: 40, birimFiyat: 58, iskontoOrani: 0, kdvOrani: 1, teslimMiktar: 0 }]),
      ornekSiparis('sp4', 'f-kadikoy', 'satis', 1, 'c5', 'Moda Ofis Yemek Siparişleri', 'd-kdk', 'Kadıköy Moda Mutfak', 1, 'onaylandi',
        [{ urunId: 'u1', urunKodu: 'HAM-001', urunAdi: 'Burger köftesi 120 g', birim: 'ADET', miktar: 40, birimFiyat: 32, iskontoOrani: 0, kdvOrani: 1, teslimMiktar: 0 }]),
    ],
    faturalar: [],
    araclar: [
      { id: 'a1', firmaId: 'f-merkez', plaka: '34DWN101', ad: 'Soğuk zincir kamyonet', soforAd: 'Mehmet Demir', soforTckn: '10000000146', kapasiteKg: 1500, aktif: true },
      { id: 'a2', firmaId: 'f-merkez', plaka: '34DWN205', ad: 'Panelvan', soforAd: 'Hasan Yıldız', soforTckn: null, kapasiteKg: 800, aktif: true },
    ],
    evraklar: [],
    fiyatGruplari: [
      { id: 'fg1', firmaId: 'f-merkez', kod: 'BAYI', ad: 'Franchise bayi', tur: 'satis', aciklama: 'Franchise şubelere uygulanan fiyatlar', aktif: true },
      { id: 'fg2', firmaId: 'f-merkez', kod: 'TOPTAN', ad: 'Toptan', tur: 'satis', aciklama: 'Koli bazında toptan satış', aktif: true },
      { id: 'fg3', firmaId: 'f-merkez', kod: 'ANLASMALI', ad: 'Anlaşmalı tedarik', tur: 'alis', aciklama: 'Yıllık anlaşmalı tedarikçi fiyatları', aktif: true },
    ],
    sevkiyatlar: [
      ornekSevkiyat('sv1', 1, 'sp5', 'SS-2026-00002', 'c4', 'Çankaya Burger Ltd. Şti.', 4, 'teslim_edildi', 'a1', 'ORI2026000000001',
        { adres: 'Tunalı Hilmi Cad. No:5', il: 'Ankara', ilce: 'Çankaya' }, [{ satirId: 'sp5-1', urunId: 'u3', kod: 'HAM-003', ad: 'Cheddar dilim', miktar: 600, toplanan: 600 }],
        { teslimAlan: 'Burak Şen' }),
      ornekSevkiyat('sv2', 2, 'sp2', 'SS-2026-00001', 'c3', 'Kadıköy Burger Ltd. Şti.', 0, 'planlandi', 'a1', null,
        { adres: 'Moda Cad. No:10', il: 'İstanbul', ilce: 'Kadıköy' },
        [{ satirId: 'sp2-1', urunId: 'u1', kod: 'HAM-001', ad: 'Burger köftesi 120 g', miktar: 400, toplanan: null },
         { satirId: 'sp2-2', urunId: 'u5', kod: 'AMB-001', ad: 'Burger kutusu', miktar: 1000, toplanan: null }]),
      ornekSevkiyat('sv3', 3, 'sp6', 'SS-2026-00003', 'c4', 'Çankaya Burger Ltd. Şti.', 0, 'yolda', 'a2', 'ORI2026000000002',
        { adres: 'Tunalı Hilmi Cad. No:5', il: 'Ankara', ilce: 'Çankaya' }, [{ satirId: 'sp6-1', urunId: 'u2', kod: 'HAM-002', ad: 'Brioche ekmek', miktar: 300, toplanan: 300 }]),
    ],
    sayac: 100,
  };
}

function ornekSevkiyat(id: string, sira: number, siparisId: string, siparisNo: string, cariId: string, cariUnvan: string, gun: number,
  durum: DemoSevkiyat['durum'], aracId: string, irsaliyeNo: string | null, adres: { adres: string; il: string; ilce: string },
  satirlar: { satirId: string; urunId: string; kod: string; ad: string; miktar: number; toplanan: number | null }[], ek: Partial<DemoSevkiyat> = {}): DemoSevkiyat {
  const tarih = gunOnce(gun);
  const arac = aracId === 'a1' ? { plaka: '34DWN101', soforAd: 'Mehmet Demir', soforTckn: '10000000146' } : { plaka: '34DWN205', soforAd: 'Hasan Yıldız', soforTckn: null };
  const yolda = durum === 'yolda' || durum === 'teslim_edildi';
  return { id, firmaId: 'f-merkez', sira, no: sevkiyatNo(Number(tarih.slice(0, 4)), sira), irsaliyeNo, ettn: `00000000-0000-4000-8000-00000000000${sira}`,
    durum, planTarihi: tarih, siparisId, siparisNo, cariId, cariUnvan, depoId: 'd-ana', depoAdi: 'Merkez Ana Depo', aracId, ...arac,
    teslimAdresi: adres.adres, il: adres.il, ilce: adres.ilce, aciklama: null,
    sevkZamani: yolda ? `${tarih}T08:30:00` : null, teslimZamani: durum === 'teslim_edildi' ? `${tarih}T14:10:00` : null, teslimAlan: null,
    eDurum: durum === 'teslim_edildi' ? 'kabul' : null, entegrator: durum === 'teslim_edildi' ? 'test' : null,
    entegratorMesaj: durum === 'teslim_edildi' ? 'Test: alıcı irsaliyeyi aldı (sistem yanıtı başarılı)' : null,
    olusturmaZamani: `${tarih}T08:00:00`, xml: null,
    satirlar: satirlar.map((x, i) => ({ id: `${id}-${i + 1}`, sira: i + 1, siparisSatirId: x.satirId, urunId: x.urunId, urunKodu: x.kod, urunAdi: x.ad,
      birim: x.kod === 'HAM-004' ? 'KG' : 'ADET', miktar: x.miktar, toplanan: x.toplanan })), ...ek };
}

export function demoApi(): Api & { sifirla(): void } {
  let d: Durum = baslangic();
  /** Örnek veride bir e-Arşiv faturası: kesilmiş, test entegratörüyle gönderilmiş. */
  const ornekFatura = () => {
    if (d.faturalar.length) return;
    const sp = d.siparisler.find((x) => x.id === 'sp5')!;
    const fa = faturaOlustur('f-merkez', sp, siparisKalemleri(sp), { aciklama: 'Haftalık ikmal' }, gunOnce(4));
    Object.assign(fa, { durum: 'kabul', entegrator: 'test', entegratorMesaj: 'Test: e-Arşiv faturası oluşturuldu ve rapora eklendi', gonderimZamani: `${gunOnce(4)}T11:00:00` });
  };
  try { const k = localStorage.getItem(ANAHTAR); if (k) d = JSON.parse(k); } catch { /* yok say */ }
  d.araclar ??= []; d.sevkiyatlar ??= []; d.fiyatGruplari ??= []; d.evraklar ??= [];
  let oturum: Kullanici | undefined;
  queueMicrotask(() => { const yeni = !d.faturalar.length || !d.muhHesaplar?.length || !d.satisTanimlari || !d.satisTanimlari.some((x) => x.tur === 'sa_personel'); if (!d.faturalar.length) ornekFatura(); muh.kur(); satisKur(); satinalmaKur(); const irsYok = !irsaliyeListesi().some((i) => !i.siparisId); irsaliyeOrnekKur(); const mlyt = maliyetOrnekKur(); const lojistik = lj.kur(); const ikYeni = ik.kur(); const urtYeni = ur.kur(); if (yeni || irsYok || mlyt || lojistik || ikYeni || urtYeni) kaydet(); });
  try { oturum = KULLANICILAR.find((k) => k.id === localStorage.getItem(OTURUM)); } catch { /* yok say */ }

  const kaydet = () => { try { localStorage.setItem(ANAHTAR, JSON.stringify(d)); } catch { /* yok say */ } };
  // Önizleme aynı anda birden çok sekmede/pencerede açık olabilir. Biri kaydedince ötekiler bellekteki eski
  // veriyle çalışmaya devam edip sonraki kayıtta yeniyi ezmesin: başka sekmenin kaydı hemen belleğe alınır.
  try {
    addEventListener('storage', (e) => {
      if (e.key !== ANAHTAR || !e.newValue) return;
      try { d = JSON.parse(e.newValue); } catch { return; }
      d.araclar ??= []; d.sevkiyatlar ??= []; d.fiyatGruplari ??= []; d.evraklar ??= [];
      dispatchEvent(new Event(DEMO_GUNCELLENDI));
    });
  } catch { /* yok say */ }
  const yeniId = () => `x${++d.sayac}`;
  const bekle = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120));
  const hata = (durum: number, kod: string, mesaj: string) => new ApiHatasi(durum, kod, mesaj);

  const firmaIdler = () => {
    if (!oturum) throw hata(401, 'yetkisiz', 'Oturum yok.');
    const f = d.firmalar.find((x) => x.id === oturum!.firmaId)!;
    return f.tur === 'merkez' ? d.firmalar.map((x) => x.id) : [f.id];
  };
  const izin = (firmaId: string, i: string) => {
    if (!firmaIdler().includes(firmaId)) throw hata(404, 'bulunamadi', 'Firma bulunamadı.');
    if (!oturum!.izinler.includes('*') && !oturum!.izinler.includes(i)) throw hata(403, 'yasak', 'Bu işlem için yetkiniz yok.');
  };
  const merkezMi = () => d.firmalar.find((f) => f.id === oturum?.firmaId)?.tur === 'merkez';
  const muh = demoMuhasebe({ d: () => d as never, yeniId, hata, izin, bekle, kaydet, bugun: () => gunOnce(0), kullanici: () => oturum?.adSoyad ?? '' });
  const ik = ikDemo({ d: () => d as never, yeniId, hata, izin, bekle, kaydet, bugun: () => gunOnce(0),
    otomatikMuhasebe: (firmaId, id) => muh.otomatik(firmaId, 'ik', id), muhasebeFisSil: (firmaId, id) => muh.kaynakSil(firmaId, 'ik', id) });
  const ur = uretimDemo({ d: () => d as never, yeniId, hata, izin, bekle, kaydet, bugun: () => gunOnce(0), gunOnce,
    bakiye: (depoId, urunId) => bakiye(depoId, urunId),
    hareketYaz: (firmaId, h) => { hareketYaz(firmaId, h as never); },
    urunEkle: (id, firmaId, ek) => { d.urunler.push(yeniDemoUrun(id, firmaId, ek as Partial<DemoUrun>)); },
    otomatikMuhasebe: (firmaId, id) => muh.otomatik(firmaId, 'uretim', id), muhasebeFisSil: (firmaId, id) => muh.kaynakSil(firmaId, 'uretim', id),
    muhasebeFisi: (firmaId, id) => muh.kaynakFisi(firmaId, 'uretim', id) });
  let disApi: Api & { sifirla(): void };
  const lj = demoLojistik({ d: () => d as never, yeniId, hata, izin, bekle, kaydet, bugun: () => gunOnce(0), kullanici: () => oturum?.adSoyad ?? '',
    izinVar: (firmaId, i) => { try { izin(firmaId, i); return true; } catch { return false; } },
    bakiye: (depoId, urunId) => bakiye(depoId, urunId),
    sayimEvraki: (firmaId, g) => {
      const ev = evrakAc(firmaId, { tur: 'sayim', depoId: g.depoId, belgeNo: g.belgeNo, aciklama: g.aciklama });
      evrakSatirlariniYaz(firmaId, ev, { tur: 'sayim', depoId: g.depoId, belgeNo: g.belgeNo, aciklama: g.aciklama, satirlar: g.satirlar });
      muh.otomatik(firmaId, 'stok', ev.id);
      return { id: ev.id, no: ev.no };
    },
    evrakNo: (id) => d.evraklar.find((e) => e.id === id)?.no ?? null,
    api: () => disApi });
  /** Faturalanacak kalemler: sipariş satırının açık miktarı açık irsaliye satırlarına tarih sırasıyla dağıtılır. */
  const siparisKalemleri = (sp: Durum['siparisler'][number]): FaturaKalemi[] => sp.satirlar.flatMap((x) => {
    let kalan = x.teslimMiktar - (x.faturaMiktar ?? 0);
    const out: FaturaKalemi[] = [];
    for (const { ir, irs } of acikIrsaliyeSatirlari(x.id)) {
      const pay = Math.min(kalan, irs.miktar - irs.faturaMiktar);
      if (pay <= 0) continue;
      out.push({ x, miktar: pay, ir, irs }); kalan -= pay;
    }
    if (kalan > 0) out.push({ x, miktar: kalan });
    return out;
  });
  const faturaOlustur = (firmaId: string, sp: Durum['siparisler'][number], kalemler: FaturaKalemi[],
    g: { aciklama?: string; belgeNo?: string }, tarih = gunOnce(0), siparisler = [sp]): DemoFatura => {
    const firma = d.firmalar.find((f) => f.id === firmaId)!;
    const cari = d.cariler.find((c) => c.id === sp.cariId)!;
    const satis = sp.tur === 'satis';
    const yon = satis ? 'satis' : 'alis';
    const tek = siparisler.length === 1;
    const irsNolar = [...new Set(kalemler.filter((k) => k.ir).map((k) => k.ir!.no))];
    const sira = Math.max(0, ...d.faturalar.filter((x) => x.firmaId === firmaId && x.yon === yon && x.evrakTuru !== 'iade' && x.evrakTuru !== 'alis_iade').map((x) => x.sira)) + 1;
    const no = satis ? evrakNo(onEk('satis_fatura'), Number(tarih.slice(0, 4)), sira) : g.belgeNo!;
    const fs = kalemler.map(({ x, miktar }, i) => ({ id: yeniId(), sira: i + 1, urunId: x.urunId, urunKodu: x.urunKodu, urunAdi: x.urunAdi, birim: x.birim,
      miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskontoOrani, kdvOrani: x.kdvOrani,
      tutar: satirTutari({ miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskontoOrani, kdvOrani: x.kdvOrani }) }));
    const t = siparisToplamlari(fs);
    const senaryo: FaturaSenaryo = cari.efaturaMukellefi ? 'TICARIFATURA' : satis ? 'EARSIVFATURA' : 'KAGIT';
    const ettn = crypto.randomUUID();
    const n = new Date();
    const saat = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
    const notlar = [g.aciklama, `Sipariş: ${siparisler.map((x) => x.no).join(', ')}`, irsNolar.length ? `İrsaliye: ${irsNolar.join(', ')}` : null].filter(Boolean) as string[];
    const xml = satis ? ublFaturaXml({ senaryo: senaryo as 'TICARIFATURA' | 'EARSIVFATURA', tip: 'SATIS', no, ettn, tarih, saat, paraBirimi: 'TRY',
      notlar, siparis: tek ? { no: sp.no, tarih: sp.tarih } : undefined,
      satici: { vknTckn: firma.vergiNo, unvan: firma.unvan, ...firma.ayar! },
      alici: { vknTckn: cari.vergiNo ?? '', unvan: cari.unvan, vergiDairesi: cari.vergiDairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
      satirlar: fs }) : null;
    const fa: DemoFatura = { id: yeniId(), firmaId, sira, yon, senaryo, tip: 'SATIS', evrakTuru: satis ? 'toptan' : 'alis', no, ettn, tarih, saat, cariId: cari.id, cariUnvan: cari.unvan,
      cariVergiNo: cari.vergiNo, siparisId: tek ? sp.id : null, siparisNo: tek ? sp.no : null, paraBirimi: 'TRY', ...t, aciklama: g.aciklama ?? null, durum: 'kesildi',
      entegrator: null, entegratorMesaj: null, gonderimZamani: null, satirlar: fs, xml };
    d.faturalar.push(fa);
    kalemler.forEach(({ x, miktar, ir, irs }) => {
      x.faturaMiktar = (x.faturaMiktar ?? 0) + miktar;
      if (ir && irs) { irs.faturaMiktar += miktar; if (!ir.faturaIdler.includes(fa.id)) ir.faturaIdler.push(fa.id); }
    });
    const kaynak = irsNolar.length ? `${irsNolar.join(', ')} irsaliyesinin faturası` : `${siparisler.map((x) => x.no).join(', ')} siparişinin faturası`;
    d.cariHareketler.push({ id: yeniId(), cariId: cari.id, tarih, belgeTuru: 'fatura', belgeNo: no, aciklama: kaynak,
      borc: satis ? t.genelToplam : 0, alacak: satis ? 0 : t.genelToplam, zaman: Date.now(), faturaId: fa.id });
    muh.otomatik(firmaId, 'fatura', fa.id);
    return fa;
  };
  // ---------------------------------------------------------------- İrsaliyeler
  const irsaliyeListesi = () => (d.irsaliyeler ??= []);
  const acikIrsaliyeSatirlari = (siparisSatirId: string) => irsaliyeListesi().filter((i) => !i.iptal)
    .sort((a, b) => a.tarih.localeCompare(b.tarih) || a.zaman - b.zaman)
    .flatMap((ir) => ir.satirlar.filter((x) => x.siparisSatirId === siparisSatirId && x.faturaMiktar < x.miktar).map((irs) => ({ ir, irs })));
  const irsDurumu = (i: DemoIrsaliye): IrsaliyeDurumu => i.iptal ? 'iptal'
    : i.satirlar.every((x) => x.faturaMiktar >= x.miktar) ? 'faturalandi' : i.satirlar.some((x) => x.faturaMiktar > 0) ? 'kismi' : 'acik';
  const irsaliyeBul = (firmaId: string, id: string) => {
    const i = irsaliyeListesi().find((x) => x.id === id && x.firmaId === firmaId);
    if (!i) throw hata(404, 'bulunamadi', 'İrsaliye bulunamadı.');
    return i;
  };
  /** İrsaliye satırının ürün ve fiyat bilgisi: siparişliyse sipariş satırından, değilse ürün kartı ve satırda saklanan fiyattan. */
  const irsSatirBilgisi = (i: DemoIrsaliye, x: DemoIrsSatir) => {
    const ss = x.siparisSatirId ? d.siparisler.find((y) => y.id === i.siparisId)?.satirlar.find((y) => y.id === x.siparisSatirId) : undefined;
    if (ss) return { urunKodu: ss.urunKodu, urunAdi: ss.urunAdi, birim: ss.birim, birimFiyat: ss.birimFiyat, iskontoOrani: ss.iskontoOrani, kdvOrani: ss.kdvOrani };
    const u = d.urunler.find((y) => y.id === x.urunId)!;
    return { urunKodu: u.kod, urunAdi: u.ad, birim: u.birim, birimFiyat: x.birimFiyat ?? 0, iskontoOrani: x.iskontoOrani ?? 0, kdvOrani: x.kdvOrani ?? 0 };
  };
  const irsaliyeDisari = (i: DemoIrsaliye): IrsaliyeDetay => {
    const sp = i.siparisId ? d.siparisler.find((x) => x.id === i.siparisId) : undefined;
    const cari = d.cariler.find((c) => c.id === i.cariId)!;
    const sv = i.sevkiyatId ? d.sevkiyatlar.find((x) => x.id === i.sevkiyatId) : undefined;
    const satirlar = i.satirlar.map((x) => {
      const b = irsSatirBilgisi(i, x);
      return { id: x.id, sira: x.sira, siparisSatirId: x.siparisSatirId, urunId: x.urunId, urunKodu: b.urunKodu, urunAdi: b.urunAdi, birim: b.birim,
        miktar: x.miktar, faturaMiktar: x.faturaMiktar, birimFiyat: b.birimFiyat, iskontoOrani: b.iskontoOrani, kdvOrani: b.kdvOrani,
        tutar: Math.round(x.miktar * b.birimFiyat * (1 - b.iskontoOrani / 100) * 100) / 100 };
    });
    const tanimAdi = (id?: string | null) => id ? (d.satisTanimlari ?? []).find((t) => t.id === id)?.ad ?? null : null;
    return { id: i.id, yon: i.yon, no: i.no, tarih: i.tarih, ettn: i.ettn, cariId: i.cariId, cariUnvan: cari.unvan, cariKodu: cari.kod,
      siparisId: i.siparisId, siparisNo: sp?.no ?? null, evrakTuru: irsaliyeTuru(i.evrakTuru, i.yon).kod, iadeNedeni: tanimAdi(i.iadeNedeniId),
      personel: tanimAdi(i.personelId), depoId: i.depoId, depoAdi: d.depolar.find((x) => x.id === i.depoId)?.ad ?? '',
      sevkiyatId: i.sevkiyatId, sevkiyatNo: sv?.no ?? null, belgeNo: i.belgeNo, aciklama: i.aciklama, plaka: i.plaka, soforAd: i.soforAd,
      teslimAdresi: i.teslimAdresi, xmlVar: !!i.xml, iptal: i.iptal,
      eDurum: sv ? sv.eDurum ?? null : i.eDurum ?? null, entegratorMesaj: sv ? sv.entegratorMesaj ?? null : i.entegratorMesaj ?? null, satirSayisi: satirlar.length,
      toplamMiktar: satirlar.reduce((t, x) => t + x.miktar, 0), tutar: Math.round(satirlar.reduce((t, x) => t + x.tutar, 0) * 100) / 100,
      durum: irsDurumu(i), satirlar,
      faturalar: i.faturaIdler.map((fid) => d.faturalar.find((f) => f.id === fid)).filter((f): f is DemoFatura => !!f)
        .map((f) => ({ id: f.id, no: f.no, tarih: f.tarih, genelToplam: f.genelToplam, durum: f.durum })) };
  };
  // ---------------------------------------------------------------- Numaralandırma
  const onEk = (evrak: EvrakNumaraTuru) => evrakOnEki(evrak, d.evrakNumaralari);
  /** e-Belge seri grupları; ilk açılışta fatura ayarlarındaki ön eklerden ve örnek serilerden kurulur. */
  const seriler = () => {
    if (!d.ebelgeSeriler) {
      const l: DemoSeri[] = (d.ebelgeSeriler = []);
      const ekle = (firmaId: string, tur: EBelgeSeriTuru, kod: string, aciklama: string, varsayilan = false) => {
        if (!l.some((x) => x.firmaId === firmaId && x.kod === kod)) l.push({ id: yeniId(), firmaId, tur, kod, aciklama, aktif: true, varsayilan, zaman: Date.now() + l.length });
      };
      for (const f of d.firmalar) {
        if (f.ayar?.faturaOnEki) ekle(f.id, 'efatura', f.ayar.faturaOnEki, 'e-Fatura serisi', true);
        if (f.ayar?.irsaliyeOnEki) ekle(f.id, 'eirsaliye', f.ayar.irsaliyeOnEki, 'e-İrsaliye serisi', true);
      }
      if (d.firmalar.some((f) => f.id === 'f-merkez')) {
        ekle('f-merkez', 'efatura', 'ORY', 'e-Fatura yedek serisi');
        ekle('f-merkez', 'earsiv', 'ORA', 'e-Arşiv faturası', true);
        ekle('f-merkez', 'eticaret', 'ORT', 'E-ticaret e-Arşiv faturası', true);
        ekle('f-merkez', 'eihracat', 'ORX', 'İhracat faturası', true);
      }
      // Eski veride e-Belge faturalarının numarası GİB numarasıdır.
      for (const fa of d.faturalar) if (fa.yon === 'satis' && fa.senaryo !== 'KAGIT' && /^[A-Z0-9]{3}\d{13}$/.test(fa.no)) fa.ebelgeNo = fa.no;
    }
    return d.ebelgeSeriler;
  };
  const varsayilanSeri = (firmaId: string, turler: EBelgeSeriTuru[]) => seriler().filter((x) => x.firmaId === firmaId && x.aktif && turler.includes(x.tur))
    .sort((a, b) => turler.indexOf(a.tur) - turler.indexOf(b.tur) || Number(b.varsayilan) - Number(a.varsayilan) || a.zaman - b.zaman)[0];
  /** Satışta e-İrsaliye serisi varsa GİB numarası, yoksa sistem ön ekiyle (IRS-/AIR-) sıra. */
  const irsaliyeNumarasi = (firmaId: string, yon: 'satis' | 'alis', tarih: string, gib = true) => {
    const yil = tarih.slice(0, 4);
    const liste = irsaliyeListesi().filter((x) => x.firmaId === firmaId);
    const seri = gib && yon === 'satis' ? varsayilanSeri(firmaId, ['eirsaliye'])?.kod ?? d.firmalar.find((f) => f.id === firmaId)?.ayar?.irsaliyeOnEki : undefined;
    if (seri) {
      const sira = Math.max(0, ...liste.filter((x) => x.no.startsWith(seri + yil)).map((x) => x.sira)) + 1;
      return { sira, no: irsaliyeNo(seri, Number(yil), sira), gib: true };
    }
    const on = `${onEk(yon === 'satis' ? 'irsaliye_satis' : 'irsaliye_alis')}-${yil}-`;
    const sira = Math.max(0, ...liste.filter((x) => x.no.startsWith(on)).map((x) => x.sira)) + 1;
    return { sira, no: on + String(sira).padStart(5, '0'), gib: false };
  };
  /** Eski verideki sipariş sevk/kabul hareketlerinden irsaliyeleri bir kez oluşturur. */
  const irsaliyeleriKur = () => {
    if (d.irsaliyeler) return;
    const liste = irsaliyeListesi();
    const gruplar = new Map<string, Hareket[]>();
    for (const h of [...d.hareketler].sort((a, b) => a.tarih.localeCompare(b.tarih) || (a.zaman ?? 0) - (b.zaman ?? 0))) {
      if (!h.siparisId || !['sevk', 'kabul'].includes(h.tur) || h.irsaliyeId) continue;
      const k = [h.siparisId, h.sevkiyatId ?? '', h.belgeNo ?? '', h.tarih.slice(0, 10)].join('|');
      gruplar.set(k, [...(gruplar.get(k) ?? []), h]);
    }
    for (const hs of gruplar.values()) {
      const sp = d.siparisler.find((x) => x.id === hs[0].siparisId);
      if (!sp) continue;
      const yon = sp.tur === 'satis' ? 'satis' : 'alis';
      const tarih = hs[0].tarih.slice(0, 10);
      const sv = hs[0].sevkiyatId ? d.sevkiyatlar.find((x) => x.id === hs[0].sevkiyatId) : undefined;
      const nu = sv?.irsaliyeNo ? { no: sv.irsaliyeNo, sira: Number(sv.irsaliyeNo.slice(-9)) } : irsaliyeNumarasi(sp.firmaId, yon, tarih, false);
      const ir: DemoIrsaliye = { id: yeniId(), firmaId: sp.firmaId, yon, sira: nu.sira, no: nu.no, tarih, ettn: sv?.irsaliyeNo ? sv.ettn : null,
        cariId: sp.cariId, siparisId: sp.id, depoId: hs[0].depoId, sevkiyatId: sv?.id ?? null, belgeNo: yon === 'alis' ? hs[0].belgeNo : null,
        aciklama: null, plaka: sv?.plaka ?? null, soforAd: sv?.soforAd ?? null, soforTckn: sv?.soforTckn ?? null, teslimAdresi: sv?.teslimAdresi ?? null,
        xml: sv?.xml ?? null, iptal: false, zaman: hs[0].zaman ?? 0, satirlar: [], faturaIdler: [] };
      for (const h of hs) {
        const ss = sp.satirlar.find((y) => y.urunId === h.urunId);
        if (!ss) continue;
        ir.satirlar.push({ id: yeniId(), sira: ir.satirlar.length + 1, siparisSatirId: ss.id, urunId: h.urunId, miktar: h.miktar, faturaMiktar: 0 });
        h.irsaliyeId = ir.id;
      }
      if (ir.satirlar.length) liste.push(ir);
    }
    for (const sp of d.siparisler) {
      const fIdler = d.faturalar.filter((f) => f.siparisId === sp.id).map((f) => f.id);
      for (const ss of sp.satirlar) {
        let kalan = ss.faturaMiktar ?? 0;
        for (const { ir, irs } of acikIrsaliyeSatirlari(ss.id)) {
          const pay = Math.min(kalan, irs.miktar - irs.faturaMiktar);
          if (pay <= 0) continue;
          irs.faturaMiktar += pay; kalan -= pay;
          fIdler.forEach((f) => { if (!ir.faturaIdler.includes(f)) ir.faturaIdler.push(f); });
        }
      }
    }
  };
  /** Siparişten irsaliye: stok hareketi, teslim miktarı ve sipariş durumu birlikte güncellenir. */
  const irsaliyeYaz = (firmaId: string, sp: Durum['siparisler'][number], g: IrsaliyeGirdisi) => {
    if (!['onaylandi', 'kismi'].includes(sp.durum)) throw hata(409, 'gecersiz_durum', 'Bu sipariş irsaliye için uygun durumda değil.');
    const satis = sp.tur === 'satis';
    if (!satis && !g.belgeNo?.trim()) throw hata(400, 'gecersiz_girdi', 'Alış irsaliyesi için tedarikçinin irsaliye numarasını girin.');
    let plaka: string | null = null;
    if (g.plaka) { plaka = plakaDuzenle(g.plaka) ?? null; if (!plaka) throw hata(400, 'gecersiz_girdi', 'Plaka geçersiz (ör. 34 ABC 123).'); }
    if (g.soforTckn && !tcknGecerli(g.soforTckn)) throw hata(400, 'gecersiz_girdi', 'Şoförün T.C. kimlik numarası geçersiz.');
    const istenen = g.satirlar.filter((x) => x.miktar > 0);
    if (!istenen.length) throw hata(400, 'gecersiz_girdi', 'İrsaliyeye girecek miktar yazılmadı.');
    for (const t of istenen) {
      const x = sp.satirlar.find((y) => y.id === t.satirId);
      if (!x) throw hata(404, 'bulunamadi', 'Sipariş satırı bulunamadı.');
      const kalan = x.miktar - x.teslimMiktar - planli(x.id);
      if (t.miktar > kalan) throw hata(400, 'gecersiz_girdi', `${x.urunAdi} için en fazla ${kalan} yazılabilir${planli(x.id) ? ' (kalanı açık sevkiyatta)' : ''}.`);
      if (satis) {
        const u = d.urunler.find((y) => y.id === x.urunId)!;
        const mevcut = bakiye(sp.depoId, x.urunId);
        if (u.bakiyeKontrolu !== false && mevcut < t.miktar) throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${x.urunAdi} için depoda ${mevcut} var, ${t.miktar} çıkılmak isteniyor.`);
      }
    }
    const tarih = g.tarih || gunOnce(0);
    const yon = satis ? 'satis' : 'alis';
    const nu = irsaliyeNumarasi(firmaId, yon, tarih);
    const ir: DemoIrsaliye = { id: yeniId(), firmaId, yon, sira: nu.sira, no: nu.no, tarih, ettn: satis ? crypto.randomUUID() : null, cariId: sp.cariId,
      siparisId: sp.id, evrakTuru: satis ? 'toptan_satis' : 'toptan_alis', depoId: sp.depoId, sevkiyatId: null, belgeNo: satis ? g.belgeNo?.trim() || null : g.belgeNo!.trim(), aciklama: g.aciklama?.trim() || null,
      plaka, soforAd: g.soforAd?.trim() || null, soforTckn: g.soforTckn || null, teslimAdresi: g.teslimAdresi?.trim() || null, xml: null, iptal: false,
      zaman: Date.now(), satirlar: [], faturaIdler: [] };
    for (const t of istenen) {
      const x = sp.satirlar.find((y) => y.id === t.satirId)!;
      hareketYaz(firmaId, { depoId: sp.depoId, urunId: x.urunId, tur: satis ? 'sevk' : 'kabul', yon: satis ? -1 : 1, miktar: t.miktar, tarih,
        birimMaliyet: satis ? null : x.birimFiyat * (1 - x.iskontoOrani / 100), lotNo: null, skt: null, belgeNo: satis ? ir.no : ir.belgeNo,
        aciklama: `${sp.no} ${satis ? 'sevk irsaliyesi' : 'mal kabul'} ${ir.no}`, siparisId: sp.id, irsaliyeId: ir.id });
      x.teslimMiktar += t.miktar;
      ir.satirlar.push({ id: yeniId(), sira: ir.satirlar.length + 1, siparisSatirId: x.id, urunId: x.urunId, miktar: t.miktar, faturaMiktar: 0 });
    }
    sp.durum = teslimSonrasiDurum(sp.satirlar);
    const firma = d.firmalar.find((f) => f.id === firmaId)!;
    const cari = d.cariler.find((c) => c.id === sp.cariId)!;
    if (satis && firma.ayar) {
      const n = new Date();
      const saat = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
      ir.xml = ublIrsaliyeXml({ no: ir.no, ettn: ir.ettn!, tarih, saat, notlar: [ir.aciklama, `Sipariş: ${sp.no}`].filter(Boolean) as string[],
        siparis: { no: sp.no, tarih: sp.tarih }, gonderici: { vknTckn: firma.vergiNo, unvan: firma.unvan, ...firma.ayar },
        alici: { vknTckn: cari.vergiNo ?? '11111111111', unvan: cari.unvan, vergiDairesi: cari.vergiDairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
        teslimAdresi: { adres: ir.teslimAdresi ?? cari.adres, il: cari.il, ilce: cari.ilce },
        sevk: { tarih, saat, plaka: ir.plaka, sofor: ir.soforAd && ir.soforTckn ? { ad: ir.soforAd, tckn: ir.soforTckn } : null },
        satirlar: ir.satirlar.map((x, i) => {
          const ss = sp.satirlar.find((y) => y.id === x.siparisSatirId)!;
          return { sira: i + 1, urunKodu: ss.urunKodu, urunAdi: ss.urunAdi, miktar: x.miktar, birim: ss.birim, siparisSatirSira: ss.sira };
        }) });
    }
    if (ir.xml && !ir.sevkiyatId) ir.eDurum = d.cariler.find((c) => c.id === ir.cariId)?.eirsaliyeEtiket ? 'hazir' : null;
    irsaliyeListesi().push(ir);
    return ir;
  };
  const faturaBul = (firmaId: string, id: string) => {
    const f = d.faturalar.find((x) => x.id === id && x.firmaId === firmaId);
    if (!f) throw hata(404, 'bulunamadi', 'Fatura bulunamadı.');
    return f;
  };
  const faturaDisari = ({ firmaId: _f, sira: _s, xml: _x, ...f }: DemoFatura) => ({ ...f,
    irsaliyeler: irsaliyeListesi().filter((i) => i.faturaIdler.includes(f.id)).sort((a, b) => a.tarih.localeCompare(b.tarih))
      .map((i) => ({ id: i.id, no: i.no, tarih: i.tarih })) });
  /** Sipariş ve teklif satırları: fiyatı boşsa carinin fiyat grubundan bulunur (sunucudaki satirlariHazirla). */
  const fiyatliSatirlar = (firmaId: string, cariId: string, g: { tur: SiparisTuru; tarih?: string; satirlar: { urunId: string; miktar: number; birimFiyat?: number; iskontoOrani?: number; kdvOrani?: number }[] }) => {
    if (!g.satirlar.length) throw hata(400, 'gecersiz_girdi', 'En az bir satır girilmeli.');
    return g.satirlar.map((x, i) => {
      const u = gorunurUrun(firmaId, x.urunId);
      let birimFiyat = x.birimFiyat;
      let iskontoOrani = x.iskontoOrani;
      if (birimFiyat == null) {
        const { sonuc } = fiyatBul(firmaId, { urunId: u.id, cariId, tur: g.tur === 'satis' ? 'satis' : 'alis', miktar: x.miktar, tarih: g.tarih });
        if (!sonuc) throw hata(400, 'gecersiz_girdi', `${u.kod} için fiyat tanımlı değil; birim fiyatı elle girin.`);
        if (sonuc.paraBirimi !== 'TRY') throw hata(400, 'gecersiz_girdi', `${u.kod} fiyatı ${sonuc.paraBirimi} cinsinden; TL birim fiyatı elle girin.`);
        birimFiyat = sonuc.birimFiyat; iskontoOrani ??= sonuc.iskontoOrani;
      }
      if (!(x.miktar > 0) || birimFiyat < 0) throw hata(400, 'gecersiz_girdi', 'Miktar ve fiyatı kontrol edin.');
      const s = { miktar: x.miktar, birimFiyat, iskontoOrani: iskontoOrani || 0, kdvOrani: x.kdvOrani ?? u.kdvOrani };
      return { ...s, id: yeniId(), sira: i + 1, urunId: u.id, urunKodu: u.kod, urunAdi: u.ad, birim: u.birim, tutar: satirTutari(s), teslimMiktar: 0 };
    });
  };
  const siparisBul = (firmaId: string, id: string) => {
    const sp = d.siparisler.find((x) => x.id === id && x.firmaId === firmaId);
    if (!sp) throw hata(404, 'bulunamadi', 'Sipariş bulunamadı.');
    return sp;
  };
  /** Sipariş satırının açık (yola çıkmamış) sevkiyatlardaki miktarı. */
  const planli = (siparisSatirId: string, haric?: string) => d.sevkiyatlar
    .filter((sv) => sv.id !== haric && ['planlandi', 'toplandi'].includes(sv.durum))
    .reduce((t, sv) => t + sv.satirlar.filter((x) => x.siparisSatirId === siparisSatirId).reduce((a, x) => a + x.miktar, 0), 0);
  const sevkiyatBul = (firmaId: string, id: string) => {
    const sv = d.sevkiyatlar.find((x) => x.id === id && x.firmaId === firmaId);
    if (!sv) throw hata(404, 'bulunamadi', 'Sevkiyat bulunamadı.');
    return sv;
  };
  const sevkiyatDisari = (sv: DemoSevkiyat, detay = true) => {
    const { firmaId: _f, sira: _s, xml: _x, satirlar, ...ust } = sv;
    const cari = d.cariler.find((c) => c.id === sv.cariId);
    const ir = irsaliyeListesi().find((x) => x.sevkiyatId === sv.id && !x.iptal);
    return { ...ust, irsaliyeId: ir?.id ?? null, irsaliyeBelgeNo: ir?.no ?? null, eIrsaliye: !!cari?.eirsaliyeEtiket, satirSayisi: satirlar.length, toplamMiktar: satirlar.reduce((t, x) => t + x.miktar, 0),
      satirlar: detay ? satirlar.map((x) => {
        const u = d.urunler.find((y) => y.id === x.urunId);
        return { ...x, barkod: u?.barkod ?? null, rafReyon: u?.rafReyon ?? null, stok: bakiye(sv.depoId, x.urunId) };
      }) : [] } as SevkiyatDetay;
  };
  const bakiye = (depoId: string, urunId: string) =>
    d.hareketler.filter((h) => h.depoId === depoId && h.urunId === urunId).reduce((t, h) => t + h.yon * h.miktar, 0);
  const cariBakiye = (cariId: string) =>
    d.cariHareketler.filter((h) => h.cariId === cariId).reduce((t, h) => t + h.borc - h.alacak, 0);
  const gorunurUrun = (firmaId: string, urunId: string) => {
    const u = d.urunler.find((x) => x.id === urunId && (x.ortak || x.sahipFirmaId === firmaId));
    if (!u) throw hata(404, 'bulunamadi', 'Ürün bulunamadı.');
    return u;
  };
  const duzenlenebilir = (firmaId: string, u: DemoUrun) => u.sahipFirmaId === firmaId && (!u.ortak || merkezMi());
  const kartOku = (firmaId: string, u: DemoUrun): UrunKarti => {
    const { firmaVerisi, ...geri } = u;
    const fv = firmaVerisi[firmaId] ?? bosFirmaVerisi();
    return {
      ...structuredClone(geri), duzenlenebilir: duzenlenebilir(firmaId, u), muhasebeKodu: u.muhasebeKodu || null, muhBaglantiId: u.muhBaglantiId || null,
      muhasebeHesapAdi: muh.hesapAdi(u.sahipFirmaId, u.muhasebeKodu),
      fiyatlar: structuredClone(fv.fiyatlar).map((f) => ({ ...f, fiyatGrubuId: f.fiyatGrubuId ?? null, minMiktar: f.minMiktar ?? 1,
        liste: f.fiyatGrubuId ? d.fiyatGruplari.find((g) => g.id === f.fiyatGrubuId)?.ad ?? f.liste : f.liste })),
      fiyatAyar: { ...bosFiyatAyar(), ...fv.fiyatAyar },
      maliyet: maliyetOku(firmaId, u.id),
      tavsiyeFiyatlar: Object.entries(firmaVerisi).filter(([f]) => f !== firmaId).flatMap(([, v]) => v.fiyatlar.filter((x) => x.ortak)),
      depolar: d.depolar.filter((x) => x.firmaId === firmaId && x.aktif).map((x) => {
        const a = fv.depolar.find((y) => y.depoId === x.id);
        return { depoId: x.id, depoAdi: x.ad, ayarli: !!a, asgari: a?.asgari ?? 0, azami: a?.azami ?? null, raf: a?.raf ?? null, miktar: bakiye(x.id, u.id) };
      }),
      tedarikciler: fv.tedarikciler.map((t) => ({ ...t, cariAdi: d.cariler.find((c) => c.id === t.cariId)?.unvan ?? '' })),
      alternatifler: fv.alternatifler.map((a) => d.urunler.find((x) => x.id === a)).filter((x) => !!x).map((x) => ({ id: x!.id, kod: x!.kod, ad: x!.ad })),
      bilesenler: u.bilesenler.map((b) => {
        const x = d.urunler.find((y) => y.id === b.bilesenId)!;
        return { ...b, kod: x.kod, ad: x.ad, birim: x.birim, stok: d.hareketler.filter((h) => h.urunId === x.id && h.firmaId === firmaId).reduce((t, h) => t + h.yon * h.miktar, 0) };
      }),
      dokumanlar: (d.dokumanlar ?? []).filter((x) => x.urunId === u.id && (x.firmaId === firmaId || x.ortak))
        .sort((a, b) => Number(b.kapak) - Number(a.kapak) || b.zaman.localeCompare(a.zaman))
        .map(({ firmaId: f, urunId: _u, veri: _v, ...x }) => ({ ...x, bizim: f === firmaId })),
    };
  };
  const maliyetOku = (firmaId: string, urunId: string) => {
    const girisler = d.hareketler.filter((h) => h.firmaId === firmaId && h.urunId === urunId && h.yon === 1 && h.birimMaliyet != null)
      .sort((a, b) => b.tarih.localeCompare(a.tarih))
      .map((h) => ({ tarih: h.tarih.slice(0, 10), tur: h.tur, miktar: h.miktar, birimMaliyet: h.birimMaliyet!, belgeNo: h.belgeNo, depo: d.depolar.find((x) => x.id === h.depoId)?.ad ?? '' }));
    const m = girisler.reduce((t, h) => t + h.miktar, 0);
    return {
      sonAlis: girisler[0]?.birimMaliyet ?? null, sonAlisTarihi: girisler[0]?.tarih ?? null,
      ortalama: m ? Math.round(girisler.reduce((t, h) => t + h.miktar * h.birimMaliyet, 0) / m * 10000) / 10000 : null,
      girisler: girisler.slice(0, 20),
    };
  };
  const grupGorunum = (g: Durum['fiyatGruplari'][number]): FiyatGrubu => {
    const { firmaId: _f, ...r } = g;
    return { ...r,
      cariSayisi: d.cariler.filter((c) => (g.tur === 'satis' ? c.satisFiyatGrubuId : c.alisFiyatGrubuId) === g.id).length,
      urunSayisi: d.urunler.filter((u) => u.firmaVerisi[g.firmaId]?.fiyatlar.some((f) => f.fiyatGrubuId === g.id)).length };
  };
  const grupDenetle = (firmaId: string, cariTur: string, satis?: string | null, alis?: string | null) => {
    for (const [id, tur] of [[satis, 'satis'], [alis, 'alis']] as const) {
      if (!id) continue;
      const g = d.fiyatGruplari.find((x) => x.id === id && x.firmaId === firmaId);
      if (!g) throw hata(404, 'bulunamadi', 'Fiyat grubu bulunamadı.');
      if (g.tur !== tur) throw hata(400, 'gecersiz_girdi', 'Fiyat grubunun türü uyuşmuyor.');
      if (tur === 'satis' && cariTur === 'tedarikci') throw hata(400, 'gecersiz_girdi', 'Tedarikçiye satış fiyat grubu verilemez.');
      if (tur === 'alis' && cariTur === 'musteri') throw hata(400, 'gecersiz_girdi', 'Müşteriye alış fiyat grubu verilemez.');
    }
  };
  /** Sunucudaki fiyatBul ile aynı kural: carinin grubu → genel fiyat → kartın varsayılan fiyatı. */
  const fiyatBul = (firmaId: string, s: { urunId: string; cariId?: string; grupId?: string | null; tur: 'satis' | 'alis'; birim?: string; miktar?: number; tarih?: string }) => {
    const u = gorunurUrun(firmaId, s.urunId);
    let grupId: string | null = s.grupId ?? null; let grupAdi: string | null = null;
    if (s.cariId) {
      const c = d.cariler.find((x) => x.id === s.cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      const g = d.fiyatGruplari.find((x) => x.id === (s.tur === 'satis' ? c.satisFiyatGrubuId : c.alisFiyatGrubuId) && x.aktif);
      grupId = g?.id ?? null; grupAdi = g?.ad ?? null;
    }
    const fv = u.firmaVerisi[firmaId];
    const a = { ...bosFiyatAyar(), ...fv?.fiyatAyar };
    const varsayilan = s.tur === 'satis'
      ? { fiyat: a.satisFiyati, paraBirimi: a.satisDoviz, kdvDahil: a.satisKdvDahil, iskonto: a.satisIskonto }
      : { fiyat: a.alisFiyati, paraBirimi: a.alisDoviz, kdvDahil: a.alisKdvDahil, iskonto: a.alisIskonto };
    const sonuc = fiyatCoz(fv?.fiyatlar ?? [], { tur: s.tur, fiyatGrubuId: grupId, birim: s.birim ?? u.birim, miktar: s.miktar ?? 1,
      tarih: s.tarih ?? gunOnce(0), kdvOrani: s.tur === 'satis' ? u.kdvOrani : u.alisKdv }, varsayilan);
    return { sonuc, grupAdi };
  };
  const urunKisminiYaz = (u: DemoUrun, k: UrunKartGirdisi) => {
    const gecersiz = (m: string) => hata(400, 'gecersiz_girdi', m);
    const birimler = new Set<string>([k.birim]);
    for (const b of k.birimler) { if (birimler.has(b.birim)) throw gecersiz(`${b.birim} birimi birden fazla kez ya da ana birim olarak tanımlanmış.`); birimler.add(b.birim); }
    const barkodlar = [...(k.barkod ? [k.barkod] : []), ...k.barkodlar.map((b) => b.barkod)];
    if (new Set(barkodlar).size !== barkodlar.length) throw gecersiz('Bir barkod kartta birden fazla kez geçiyor.');
    for (const b of k.barkodlar) if (!birimler.has(b.birim)) throw gecersiz(`${b.barkod} barkodunun birimi (${b.birim}) kartta tanımlı değil.`);
    const cakisan = d.urunler.find((x) => x.id !== u.id && x.sahipFirmaId === u.sahipFirmaId
      && barkodlar.some((b) => b === x.barkod || x.barkodlar.some((y) => y.barkod === b)));
    if (cakisan) throw hata(409, 'cakisma', `Barkod ${cakisan.kod} kodlu üründe kullanılıyor.`);
    for (const v of k.varyantlar) {
      if (k.boyutlar.some((b) => !b.degerler.includes(v.ozellikler[b.ad]))) throw gecersiz(`${v.kod} varyantının özellikleri boyut tanımlarıyla uyuşmuyor.`);
    }
    const anahtarlar = k.varyantlar.map((v) => k.boyutlar.map((b) => v.ozellikler[b.ad]).join('|'));
    if (new Set(anahtarlar).size !== anahtarlar.length) throw gecersiz('İki varyant aynı özelliklere sahip.');
    const icerir = (kok: string, aranan: string, derinlik = 0): boolean => derinlik < 10
      && (d.urunler.find((x) => x.id === kok)?.bilesenler ?? []).some((b) => b.bilesenId === aranan || icerir(b.bilesenId, aranan, derinlik + 1));
    for (const b of k.bilesenler) {
      if (b.bilesenId === u.id || icerir(b.bilesenId, u.id)) throw gecersiz('Bileşenlerden biri zaten bu ürünü içeriyor (döngü).');
    }
    muh.kartHesabiDenetle(u.sahipFirmaId, k.muhasebeKodu); muh.baglantiDenetle(u.sahipFirmaId, k.muhBaglantiId, 'stok');
    const { fiyatlar: _f, fiyatAyar: _fa, depolar: _d, tedarikciler: _t, alternatifler: _a, guncelleme: _g, ortak: _o, muhasebeHesapAdi: _mh, ...alanlar } = structuredClone(k);
    Object.assign(u, alanlar, { barkod: k.barkod || null, guncelleme: String(Date.now()) });
  };
  const firmaKisminiYaz = (firmaId: string, u: DemoUrun, k: UrunKartGirdisi) => {
    const birimler = new Set<string>([u.birim, ...u.birimler.map((b) => b.birim)]);
    for (const f of k.fiyatlar) if (!birimler.has(f.birim)) throw hata(400, 'gecersiz_girdi', `${f.liste} fiyatının birimi (${f.birim}) kartta tanımlı değil.`);
    if (k.fiyatlar.some((f) => f.ortak) && !(merkezMi() && d.firmalar.find((f) => f.id === firmaId)?.tur === 'merkez')) {
      throw hata(403, 'yasak', 'Ağ geneline tavsiye fiyatı yalnızca merkez yayınlayabilir.');
    }
    const fiyatlar = k.fiyatlar.map((f) => {
      if (!f.fiyatGrubuId) return { ...f, fiyatGrubuId: null, minMiktar: f.minMiktar ?? 1, liste: f.liste?.trim() || 'Genel' };
      const g = d.fiyatGruplari.find((x) => x.id === f.fiyatGrubuId && x.firmaId === firmaId);
      if (!g) throw hata(404, 'bulunamadi', 'Fiyat grubu bulunamadı.');
      if (g.tur !== f.tur) throw hata(400, 'gecersiz_girdi', `${g.ad} bir ${g.tur === 'satis' ? 'satış' : 'alış'} grubudur; ${f.tur === 'satis' ? 'satış' : 'alış'} fiyatında kullanılamaz.`);
      if (f.ortak) throw hata(400, 'gecersiz_girdi', 'Fiyat grubuna ait fiyat ağa tavsiye edilemez; yalnızca genel fiyat tavsiye edilir.');
      return { ...f, minMiktar: f.minMiktar ?? 1, liste: g.ad };
    });
    for (const f of fiyatlar) {
      if (!(f.minMiktar > 0)) throw hata(400, 'gecersiz_girdi', 'Fiyat miktarı sıfırdan büyük olmalı.');
      if (f.baslangic && f.bitis && f.bitis < f.baslangic) throw hata(400, 'gecersiz_girdi', `${f.liste} fiyatında bitiş tarihi başlangıçtan önce.`);
    }
    const anahtar = (f: typeof fiyatlar[number]) => [f.tur, f.fiyatGrubuId ?? '', f.birim, f.minMiktar, f.baslangic ?? ''].join('|');
    const cift = fiyatlar.find((f, i) => fiyatlar.findIndex((x) => anahtar(x) === anahtar(f)) !== i);
    if (cift) throw hata(400, 'gecersiz_girdi', `${cift.liste} için ${cift.birim} birimi ve ${cift.minMiktar} miktarında aynı tarihten başlayan iki fiyat var.`);
    for (const x of k.depolar) firmaDeposu(firmaId, x.depoId);
    for (const t of k.tedarikciler) {
      if (!d.cariler.some((c) => c.id === t.cariId && c.firmaId === firmaId && c.tur !== 'musteri')) throw hata(400, 'gecersiz_girdi', 'Tedarikçi listesinde bu firmaya ait olmayan ya da tedarikçi olmayan cari var.');
    }
    if (k.tedarikciler.filter((t) => t.varsayilan).length > 1) throw hata(400, 'gecersiz_girdi', 'Yalnızca bir varsayılan tedarikçi seçilebilir.');
    u.firmaVerisi[firmaId] = structuredClone({ fiyatAyar: { ...bosFiyatAyar(), ...k.fiyatAyar }, fiyatlar, depolar: k.depolar, tedarikciler: k.tedarikciler,
      alternatifler: [...new Set(k.alternatifler)].filter((a) => a !== u.id) });
  };
  const firmaDeposu = (firmaId: string, depoId: string) => {
    const x = d.depolar.find((y) => y.id === depoId && y.firmaId === firmaId);
    if (!x) throw hata(404, 'bulunamadi', 'Depo bulunamadı.');
    return x;
  };
  /** Stokta miktar kalan kart pasife alınamaz; önce stok fişiyle sıfırlanmalı. */
  const pasifEngeli = (u: DemoUrun) => {
    const gorunen = firmaIdler();
    const kalan = d.depolar.filter((x) => gorunen.includes(x.firmaId)).map((x) => ({ ad: x.ad, miktar: bakiye(x.id, u.id) }))
      .filter((x) => Math.round(x.miktar * 1000) !== 0);
    if (kalan.length) {
      throw hata(409, 'stok_var', `${u.kod} stokta miktar varken pasife alınamaz (${kalan.map((x) => `${x.ad}: ${new Intl.NumberFormat('tr-TR').format(x.miktar)}`).join(', ')}). Önce çıkış ya da sayım fişiyle sıfıra çekin.`);
    }
  };
  const hareketYaz = (firmaId: string, h: Omit<Hareket, 'id' | 'firmaId' | 'tarih'> & { tarih?: string }) => {
    const once = bakiye(h.depoId, h.urunId);
    const u = d.urunler.find((x) => x.id === h.urunId)!;
    if (h.yon === -1 && u.bakiyeKontrolu !== false && once < h.miktar) {
      throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${u.ad} için depoda ${once} var, ${h.miktar} çıkılmak isteniyor.`);
    }
    const n = new Date();
    const saat = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
    const tarih = h.tarih ? `${h.tarih.slice(0, 10)}T${saat}` : `${gunOnce(0)}T${saat}`;
    d.hareketler.push({ ...h, id: yeniId(), firmaId, tarih, zaman: Date.now() });
    return once + h.yon * h.miktar;
  };
  // ---------------------------------------------------------------- Stok evrakları
  const ON_EK: Record<EvrakTuru, string> = { acilis: 'ACL', giris: 'GRS', cikis: 'CKS', fire: 'FIR', sayim: 'SAY', transfer: 'TRF' };
  const evrakAc = (firmaId: string, e: { tur: EvrakTuru; tarih?: string; depoId: string; hedefDepoId?: string | null; belgeNo?: string | null; aciklama?: string | null }) => {
    const tarih = e.tarih || gunOnce(0);
    const yil = tarih.slice(0, 4);
    const sira = Math.max(0, ...d.evraklar.filter((x) => x.firmaId === firmaId && x.tur === e.tur && x.tarih.startsWith(yil)).map((x) => x.sira)) + 1;
    const ev: DemoEvrak = { id: yeniId(), firmaId, tur: e.tur, no: `${ON_EK[e.tur]}-${yil}-${String(sira).padStart(5, '0')}`, sira, tarih,
      depoId: e.depoId, hedefDepoId: e.hedefDepoId ?? null, belgeNo: e.belgeNo || null, aciklama: e.aciklama || null, zaman: Date.now() };
    d.evraklar.push(ev);
    return ev;
  };
  /** Eski/örnek veride evraksız elle girilmiş hareketleri evraka bağlar (sunucudaki migration'ın karşılığı). */
  const hareketleriEvrakla = () => {
    const bos = d.hareketler.filter((x) => !x.evrakId && !x.siparisId && !x.sevkiyatId && !['sevk', 'kabul'].includes(x.tur))
      .sort((a, b) => a.tarih.localeCompare(b.tarih));
    for (const x of bos) {
      if (x.evrakId) continue;
      const tur: EvrakTuru = x.tur === 'transfer' ? 'transfer' : x.tur.startsWith('sayim') ? 'sayim' : x.tur as EvrakTuru;
      const es = tur === 'transfer' ? bos.find((y) => y !== x && !y.evrakId && y.tur === 'transfer' && y.urunId === x.urunId && y.miktar === x.miktar && y.yon === -x.yon && y.tarih === x.tarih) : undefined;
      const cikis = es && x.yon === 1 ? es : x;
      const ev = evrakAc(x.firmaId, { tur, tarih: x.tarih.slice(0, 10), depoId: cikis.depoId, hedefDepoId: es ? (cikis === x ? es.depoId : x.depoId) : null, belgeNo: x.belgeNo, aciklama: x.aciklama });
      x.evrakId = ev.id; if (es) es.evrakId = ev.id;
    }
  };
  // ---------------------------------------------------------------- Satış teklifleri
  const teklifSatirlari = (firmaId: string, cariId: string, satirlar: TeklifGirdisi['satirlar'], tarih?: string): TeklifSatir[] =>
    fiyatliSatirlar(firmaId, cariId, { tur: 'satis', tarih, satirlar }).map(({ teslimMiktar: _t, ...x }) => ({ ...x, kdvOrani: x.kdvOrani as TeklifSatir['kdvOrani'] }));
  /** Örnek teklifler: eski tarayıcı verisine de bir kez eklenir. */
  const teklifleriKur = () => {
    if (d.teklifler) return;
    d.teklifler = [];
    const c3 = d.cariler.find((c) => c.id === 'c3'); const c4 = d.cariler.find((c) => c.id === 'c4');
    if (c3 && !c3.eposta) c3.eposta = 'satinalma@kadikoyburger.example';
    if (c4 && !c4.eposta) c4.eposta = 'siparis@cankayaburger.example';
    const ornek = (id: string, cariId: string, gun: number, gecerlilik: number, durum: TeklifDetay['durum'], satirlar: TeklifGirdisi['satirlar'], ek: Partial<DemoTeklif> = {}) => {
      if (!d.cariler.some((c) => c.id === cariId) || satirlar.some((x) => !d.urunler.some((u) => u.id === x.urunId))) return;
      const tarih = gunOnce(gun);
      const sira = d.teklifler!.length + 1;
      let ss: TeklifSatir[];
      try { ss = teklifSatirlari('f-merkez', cariId, satirlar, tarih); } catch { return; }
      d.teklifler!.push({ id, firmaId: 'f-merkez', sira, no: teklifNo(Number(tarih.slice(0, 4)), sira), tarih, gecerlilikTarihi: gunOnce(gun - gecerlilik),
        teslimTarihi: null, durum, aciklama: 'Fiyatlara İstanbul içi nakliye dahildir. Ödeme 30 gün vadelidir.', redNedeni: null, cariId, depoId: 'd-ana',
        siparisId: null, ...siparisToplamlari(ss), olusturmaZamani: `${tarih}T10:00:00`, sonucZamani: null, satirlar: ss, epostalar: [], ...ek });
    };
    const gonderim = (gun: number, alici: string) => [{ id: yeniId(), alici, bilgi: null, konu: '', zaman: `${gunOnce(gun)}T11:20:00`, gonderen: 'Merkez Yönetici' }];
    ornek('tk1', 'c4', 9, 15, 'onaylandi', [{ urunId: 'u3', miktar: 600, birimFiyat: 2.6 }],
      { siparisId: d.siparisler.some((x) => x.id === 'sp5') ? 'sp5' : null, sonucZamani: `${gunOnce(4)}T09:30:00`, epostalar: gonderim(8, 'siparis@cankayaburger.example') });
    ornek('tk2', 'c3', 6, 10, 'reddedildi', [{ urunId: 'u4', miktar: 120, birimFiyat: 61 }], { redNedeni: 'Fiyat yüksek bulundu', sonucZamani: `${gunOnce(3)}T15:00:00`, epostalar: gonderim(6, 'satinalma@kadikoyburger.example') });
    ornek('tk3', 'c4', 3, 15, 'gonderildi', [{ urunId: 'u1', miktar: 800, birimFiyat: 25.5 }, { urunId: 'u2', miktar: 800, birimFiyat: 7.2, iskontoOrani: 5 }, { urunId: 'u5', miktar: 800 , birimFiyat: 1.95 }],
      { epostalar: gonderim(3, 'siparis@cankayaburger.example') });
    ornek('tk4', 'c3', 0, 15, 'taslak', [{ urunId: 'u1', miktar: 500, birimFiyat: 24 }, { urunId: 'u3', miktar: 500, birimFiyat: 2.55 }]);
    for (const t of d.teklifler) for (const e of t.epostalar) e.konu = teklifEpostaKonusu(t, { unvan: 'Örnek Burger Gıda A.Ş.' });
  };
  const teklifBul = (firmaId: string, id: string) => {
    const t = d.teklifler?.find((x) => x.id === id && x.firmaId === firmaId);
    if (!t) throw hata(404, 'bulunamadi', 'Teklif bulunamadı.');
    return t;
  };
  const teklifDisari = ({ firmaId, sira: _s, ...t }: DemoTeklif): TeklifDetay => {
    const c = d.cariler.find((x) => x.id === t.cariId)!;
    const f = d.firmalar.find((x) => x.id === firmaId)!;
    return { ...t, cariUnvan: c.unvan, cariKodu: c.kod, cariEposta: c.eposta, cariAdres: c.adres, cariIl: (c as { il?: string | null }).il ?? null,
      depoAdi: d.depolar.find((x) => x.id === t.depoId)?.ad ?? '', siparisNo: t.siparisId ? d.siparisler.find((x) => x.id === t.siparisId)?.no ?? null : null,
      firma: { unvan: f.unvan, adres: f.ayar?.adres ?? null, il: f.ayar?.il ?? null, vergiDairesi: f.ayar?.vergiDairesi ?? null, vergiNo: f.vergiNo, ...belgeAyari(firmaId) },
      suresiDoldu: !!t.gecerlilikTarihi && t.gecerlilikTarihi < gunOnce(0), sonGonderim: t.epostalar[0]?.zaman ?? null, satirSayisi: t.satirlar.length,
      epostaBenzetim: true };
  };
  const teklifAcik = (t: DemoTeklif, islem: string) => {
    if (t.durum !== 'taslak' && t.durum !== 'gonderildi') throw hata(409, 'gecersiz_durum', `Bu teklif ${islem} için uygun durumda değil.`);
  };
  const teklifDenetle = (firmaId: string, g: TeklifGirdisi) => {
    const cari = d.cariler.find((c) => c.id === g.cariId && c.firmaId === firmaId && c.aktif);
    if (!cari) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
    if (cari.tur === 'tedarikci') throw hata(400, 'gecersiz_girdi', 'Satış teklifi için müşteri seçilmeli.');
    if (cari.kart?.satisDurumuPasif) throw hata(409, 'satis_pasif', `${cari.kod} carinin satış durumu pasif; teklif ve satış siparişi açılamaz.`);
    firmaDeposu(firmaId, g.depoId);
    if (g.gecerlilikTarihi && g.gecerlilikTarihi < (g.tarih || gunOnce(0))) throw hata(400, 'gecersiz_girdi', 'Geçerlilik tarihi teklif tarihinden önce olamaz.');
    return teklifSatirlari(firmaId, cari.id, g.satirlar, g.tarih);
  };
  /** Stok tanım listelerine örnekler ve bazı giriş hareketlerine lot/SKT (parti listesi boş kalmasın). */
  const belgeAyari = (firmaId: string): BelgeAyarlari => d.belgeAyarlari?.[firmaId]
    ?? { logo: null, telefon: null, eposta: null, web: null, belgeRengi: null, teklifKosullari: null, iban: null };
  const sirketBilgisi = (firmaId: string): SirketBilgileri => {
    const f = d.firmalar.find((x) => x.id === firmaId)!;
    const b = belgeAyari(firmaId);
    return { tur: f.tur, unvan: f.unvan, vergiNo: f.vergiNo, vergiDairesi: f.ayar?.vergiDairesi || null, il: f.ayar?.il || null, ilce: f.ayar?.ilce || null,
      adres: f.ayar?.adres || null, telefon: b.telefon, eposta: b.eposta, web: b.web, iban: b.iban, logo: b.logo, kunye: JSON.parse(JSON.stringify(f.kunye ?? {})) };
  };
  /** Örnek firma kimliği: logo, iletişim ve teklif koşulları. */
  const belgeAyarlariKur = () => {
    if (d.belgeAyarlari) return;
    d.belgeAyarlari = { 'f-merkez': { logo: ORNEK_LOGO, telefon: '0212 555 10 20', eposta: 'satis@ornekburger.example', web: 'www.ornekburger.example',
      belgeRengi: '#e8730c', iban: 'TR12 0006 4000 0011 2345 6789 01',
      teklifKosullari: 'Ödeme: teslimden itibaren 30 gün vadeli.\nTeslimat: İstanbul içi ücretsiz, diğer iller için nakliye alıcıya aittir.\nSoğuk zincir ürünleri +4 °C altında teslim edilir.' } };
  };
  /** Mali analiz raporu için örnek elle girilen kalemler (kasa, banka, SGK...). */
  const maliKalemleriKur = () => {
    if (d.maliKalemler) return;
    const k = (firmaId: string, kod: string, tutar: number, aciklama: string | null = null) => ({ firmaId, kod, tutar, aciklama });
    d.maliKalemler = [
      k('f-merkez', 'kasa', 48250, 'Merkez kasa gün sonu'), k('f-merkez', 'banka', 412800, 'İş Bankası + Garanti'),
      k('f-merkez', 'banka_pos', 36400, 'Hesaba geçmemiş POS'), k('f-merkez', 'portfoy_cek', 85000),
      k('f-merkez', 'verilen_depozito', 60000, 'Depo kira depozitosu'), k('f-merkez', 'is_avans', 7500),
      k('f-merkez', 'kredi_karti', 23900), k('f-merkez', 'personel_borc', 142000, 'Aralık maaşları'),
      k('f-merkez', 'sgk_borc', 51300), k('f-merkez', 'kendi_cek', 120000, '3 adet, Ocak vadeli'),
      k('f-merkez', 'finansal_kiralama', 186000, 'Soğuk zincir kamyonet'),
      k('f-kadikoy', 'kasa', 9800), k('f-kadikoy', 'banka', 64200), k('f-kadikoy', 'personel_borc', 38000),
    ];
  };

  const stokTanimlariKur = () => {
    if (d.stokTanimlari) return;
    d.stokTanimlari = [];
    const ornek: [StokTanimTuru, string, string, Record<string, string | number>?, string?][] = [
      ['sezon', 'YAZ', 'Yaz sezonu', { baslangic: 'Mayıs', bitis: 'Eylül' }], ['sezon', 'KIS', 'Kış sezonu', { baslangic: 'Ekim', bitis: 'Nisan' }],
      ['gider_grubu', 'MUT', 'Mutfak sarf', { hesapKodu: '770.01' }], ['gider_grubu', 'TEM', 'Temizlik', { hesapKodu: '770.05' }],
      ['otv_grubu', 'OTV0', 'ÖTV yok', { oran: 0 }], ['otv_grubu', 'GAZ', 'Gazlı içecek', { oran: 10 }],
      ['indirim_grubu', 'BAYI5', 'Bayi indirimi', { oran: 5 }], ['indirim_grubu', 'KAMP10', 'Kampanya', { oran: 10 }],
      ['fiyat_sablonu', 'STD', 'Standart kâr', { karOrani: 35, yuvarlama: 0.5 }], ['fiyat_sablonu', 'TOP', 'Toptan', { karOrani: 18, yuvarlama: 0.1 }],
      ['ek_hizmet', 'NAK', 'Nakliye', { fiyat: 250, kdv: 20 }], ['ek_hizmet', 'PAK', 'Özel paketleme', { fiyat: 40, kdv: 20 }],
      ['boyut', 'PRS', 'Porsiyon', { degerler: 'Küçük, Orta, Büyük' }], ['boyut', 'GRM', 'Gramaj', { degerler: '120 g, 150 g, 180 g' }],
      ['boyut_grubu', 'BURGER', 'Burger boyutları', { boyutlar: 'Porsiyon, Gramaj' }], ['asorti', 'KOLI6', '6\'lı koli', { dagilim: 'Küçük:2 Orta:2 Büyük:2' }],
      ['sevk_rutu', 'R1', 'Anadolu yakası', { bolge: 'Kadıköy, Ataşehir, Üsküdar', gunler: 'Pzt, Çrş, Cum' }],
      ['sevk_rutu', 'R2', 'Ankara', { bolge: 'Çankaya, Yenimahalle', gunler: 'Sal, Prş' }],
      ['sevk_grubu', 'SOG', 'Soğuk zincir'], ['sevk_grubu', 'KURU', 'Kuru gıda'],
      ['sevk_firmasi', 'OZ', 'Öz Lojistik', { telefon: '0216 555 10 10' }], ['sevk_firmasi', 'HIZ', 'Hızlı Kargo', { telefon: '444 0 444', takipAdresi: 'hizlikargo.example' }],
      ['sayim_sablonu', 'HAFTA', 'Haftalık hammadde sayımı', { kapsam: 'Hesap türü: Hammadde', periyot: 'Haftalık' }],
      ['sayim_sablonu', 'AY', 'Ay sonu genel sayım', { kapsam: 'Tüm stoklar', periyot: 'Aylık' }],
      ['nitelik', 'ALR', 'Alerjen', { degerler: 'Gluten, Süt, Susam' }], ['nitelik', 'SRT', 'Sertifika', { degerler: 'Helal, Vegan' }],
    ];
    for (const f of d.firmalar) {
      for (const [tur, kod, ad, ek, aciklama] of ornek) d.stokTanimlari.push({ id: yeniId(), firmaId: f.id, tur, kod, ad, aciklama: aciklama ?? null, ek: ek ?? {}, aktif: true });
      // Kartlarda kullanılan marka ve kategoriler listeye alınır.
      for (const tur of ['marka', 'kategori1', 'kategori2', 'kategori3'] as const) {
        const adlar = [...new Set(d.urunler.filter((u) => u.ortak || u.sahipFirmaId === f.id).map((u) => (u as unknown as Record<string, string | null>)[tur]).filter((x): x is string => !!x))];
        adlar.forEach((ad, i) => d.stokTanimlari!.push({ id: yeniId(), firmaId: f.id, tur, kod: String(i + 1).padStart(3, '0'), ad, aciklama: null, ek: {}, aktif: true }));
      }
    }
    // Hizmet ve seri takipli örnek kartlar (Hizmet / Serili malzeme hesapları boş görünmesin).
    if (!d.urunler.some((u) => u.kod === 'HZM-001')) {
      d.urunler.push(yeniDemoUrun('u-hzm1', 'f-merkez', { kod: 'HZM-001', ad: 'Paket servis hizmeti', birim: 'ADET', hesapTuru: 'hizmet', kdvOrani: 20, alisKdv: 20, kategori1: 'Hizmet', aktif: true, ortak: false }));
      d.urunler.push(yeniDemoUrun('u-hzm2', 'f-merkez', { kod: 'HZM-002', ad: 'Organizasyon / catering', birim: 'PORSIYON', hesapTuru: 'hizmet', kdvOrani: 10, alisKdv: 10, kategori1: 'Hizmet', aktif: true, ortak: false }));
      d.urunler.push(yeniDemoUrun('u-dmb1', 'f-merkez', { kod: 'DMB-001', ad: 'POS kasa terminali', birim: 'ADET', hesapTuru: 'demirbas', seriTakibi: true, kategori1: 'Demirbaş', marka: 'Ingenico', aktif: true, ortak: false }));
    }
    let n = 0;
    for (const h of d.hareketler) {
      if (h.yon !== 1 || h.lotNo || !['acilis', 'giris', 'kabul'].includes(h.tur)) continue;
      const u = d.urunler.find((x) => x.id === h.urunId);
      if (!u || !u.kod.startsWith('HAM')) continue;
      n += 1;
      h.lotNo = `L${h.tarih.slice(2, 4)}${h.tarih.slice(5, 7)}-${String(n).padStart(3, '0')}`;
      const t = new Date(`${h.tarih.slice(0, 10)}T12:00:00`); t.setDate(t.getDate() + 20 + n * 9);
      h.skt = t.toISOString().slice(0, 10);
    }
  };

  // ---------------------------------------------------------------- Finans
  const hesapBakiye = (id: string) => kurus((d.finansEvraklar ?? []).flatMap((e) => e.satirlar).filter((s) => s.hesapId === id).reduce((t, s) => t + s.borc - s.alacak, 0));
  const satirAdi = (s: DemoFinansSatir) => {
    if (s.cariId) return d.cariler.find((c) => c.id === s.cariId)?.unvan ?? '';
    if (s.hesapId) return d.finansHesaplar!.find((h) => h.id === s.hesapId)?.ad ?? '';
    const c = d.cekler!.find((x) => x.id === s.cekId);
    return c ? `${c.tur === 'senet' ? 'Senet' : 'Çek'} ${c.no}` : '';
  };
  const finansDetay = (e: DemoFinansEvrak): FinansEvrakDetay => ({
    id: e.id, tur: e.tur, no: e.no, tarih: e.tarih, belgeNo: e.belgeNo, aciklama: e.aciklama, olusturmaZamani: new Date(e.zaman).toISOString(), olusturan: e.olusturan,
    iptalEdilenId: e.iptalEdilenId, iptalEdilenNo: d.finansEvraklar!.find((x) => x.id === e.iptalEdilenId)?.no ?? null,
    iptalEdenId: e.iptalEdenId, iptalEdenNo: d.finansEvraklar!.find((x) => x.id === e.iptalEdenId)?.no ?? null,
    tutar: kurus(e.satirlar.reduce((t, s) => t + s.borc, 0)),
    satirlar: e.satirlar.map((s) => {
      const h = d.finansHesaplar!.find((x) => x.id === s.hesapId); const c = d.cariler.find((x) => x.id === s.cariId); const cek = d.cekler!.find((x) => x.id === s.cekId);
      return { ...s, ad: satirAdi(s), kod: c?.kod ?? h?.kod ?? cek?.banka ?? null, satirTuru: h ? h.tur : c ? 'cari' : cek!.tur, cekVade: cek?.vade ?? null };
    }),
  });
  /** Sunucudaki evrakIsle ile aynı: denetler, numaralar, cari hareketlerini ve çek durumlarını yazar. */
  const finansIsle = (firmaId: string, g: FinansEvrakGirdisi, olusturan: string, iptalEdilenId?: string): DemoFinansEvrak => {
    d.finansHesaplar ??= []; d.finansEvraklar ??= []; d.cekler ??= [];
    const coz = (s: FinansSatirGirdisi): SatirCozumu | undefined => {
      if (s.hesapId) { const h = d.finansHesaplar!.find((x) => x.id === s.hesapId && x.firmaId === firmaId); return h && { hesap: { tur: h.tur, ad: h.ad, aktif: h.aktif } }; }
      if (s.cariId) { const c = d.cariler.find((x) => x.id === s.cariId && x.firmaId === firmaId); return c && { cari: { ad: c.unvan, aktif: c.aktif, aday: c.sinif === 'aday' } }; }
      if (s.cekId) { const c = d.cekler!.find((x) => x.id === s.cekId && x.firmaId === firmaId); return c && { cek: { no: c.no, yon: c.yon, durum: c.durum, tutar: c.tutar } }; }
      return {};
    };
    const satirlar = g.satirlar.map((s) => ({ ...s, borc: Number(s.borc) || 0, alacak: Number(s.alacak) || 0 }));
    const m = iptalEdilenId ? null : finansEvrakHatasi(g.tur, satirlar, coz);
    if (m) throw hata(400, 'gecersiz_girdi', m);
    const tarih = g.tarih || gunOnce(0);
    // Kasa eksiye düşemez.
    for (const s of satirlar) {
      const h = s.hesapId ? d.finansHesaplar.find((x) => x.id === s.hesapId) : undefined;
      if (h?.tur !== 'kasa' || !(s.alacak > 0)) continue;
      const sonra = kurus(hesapBakiye(h.id) + satirlar.filter((x) => x.hesapId === h.id).reduce((t, x) => t + x.borc - x.alacak, 0));
      if (sonra < 0) throw hata(409, 'kasa_eksi', `${h.ad} bakiyesi yetersiz; bu işlemle ${tutarYaz(Math.abs(sonra))} eksiye düşer.`);
    }
    const sira = Math.max(0, ...d.finansEvraklar.filter((x) => x.firmaId === firmaId && x.tur === g.tur).map((x) => x.sira)) + 1;
    const e: DemoFinansEvrak = { id: yeniId(), firmaId, tur: g.tur, sira, no: finansEvrakNo(g.tur, Number(tarih.slice(0, 4)), sira), tarih, belgeNo: g.belgeNo || null,
      aciklama: g.aciklama || null, iptalEdilenId: iptalEdilenId ?? null, iptalEdenId: null, olusturan, zaman: Date.now() + d.sayac, satirlar: [] };
    const karsiCari = satirlar.find((s) => s.cariId)?.cariId ?? null;
    const cekSayisi = satirlar.filter((x) => x.yeniCek || x.cekId).length;
    satirlar.forEach((s, i) => {
      let cekId = s.cekId ?? null;
      if (s.yeniCek) {
        const c = s.yeniCek;
        cekId = yeniId();
        d.cekler!.push({ id: cekId, firmaId, tur: c.tur, yon: g.tur === 'cek_giris' ? 'alinan' : 'verilen', no: c.no.trim(), banka: c.banka || null, sube: c.sube || null,
          hesapNo: c.hesapNo || null, kesideci: c.kesideci || null, tutar: s.borc + s.alacak, vade: c.vade, durum: 'portfoy', cariId: karsiCari, sonCariId: karsiCari, girisEvrakId: e.id, sonEvrakId: e.id });
      } else if (cekId && !iptalEdilenId) {
        const c = d.cekler!.find((x) => x.id === cekId)!;
        c.durum = g.tur === 'cek_tahsil' ? 'tahsil' : g.tur === 'cek_cikis' ? 'ciro' : 'odendi'; c.sonEvrakId = e.id;
        if (g.tur === 'cek_cikis') c.sonCariId = karsiCari;
      }
      const vade = s.vade || s.yeniCek?.vade || null;
      e.satirlar.push({ id: yeniId(), sira: i + 1, hesapId: s.hesapId || null, cariId: s.cariId || null, cekId, borc: s.borc, alacak: s.alacak, vade, aciklama: s.aciklama || null });
      if (s.cariId) {
        d.cariHareketler.push({ id: yeniId(), cariId: s.cariId, tarih, belgeTuru: iptalEdilenId ? 'duzeltme' : cariBelgeTuru(g.tur, s.borc), belgeNo: e.no,
          aciklama: s.aciklama || g.aciklama || (cekSayisi ? `${FINANS_EVRAK_TURLERI[g.tur].kisa} (${cekSayisi} adet)` : FINANS_EVRAK_TURLERI[g.tur].ad),
          borc: s.borc, alacak: s.alacak, vade, finansEvrakId: e.id, zaman: e.zaman });
      }
    });
    d.finansEvraklar.push(e);
    muh.otomatik(firmaId, 'finans', e.id);
    return e;
  };
  const finansKur = () => {
    if (d.finansHesaplar) return;
    d.finansHesaplar = []; d.finansEvraklar = []; d.cekler = [];
    const hesap = (h: Partial<DemoFinansHesap> & Pick<DemoFinansHesap, 'id' | 'firmaId' | 'tur' | 'kod' | 'ad'>) => d.finansHesaplar!.push({
      paraBirimi: 'TRY', bankaAdi: null, sube: null, hesapNo: null, iban: null, bankaHesapId: null, komisyonOrani: null, aciklama: null, aktif: true, ...h });
    hesap({ id: 'fh-kasa', firmaId: 'f-merkez', tur: 'kasa', kod: 'KASA-01', ad: 'Merkez kasa' });
    hesap({ id: 'fh-kasa2', firmaId: 'f-merkez', tur: 'kasa', kod: 'KASA-02', ad: 'Mutfak avans kasası', aciklama: 'Günlük küçük alımlar' });
    hesap({ id: 'fh-zir', firmaId: 'f-merkez', tur: 'banka', kod: 'BNK-01', ad: 'Ziraat Bankası TL', bankaAdi: 'Ziraat Bankası', sube: 'Ataşehir', hesapNo: '12345678-5001', iban: 'TR330001000000000000000001' });
    hesap({ id: 'fh-is', firmaId: 'f-merkez', tur: 'banka', kod: 'BNK-02', ad: 'İş Bankası TL', bankaAdi: 'Türkiye İş Bankası', sube: 'Kozyatağı', hesapNo: '1042-0334455', iban: 'TR640006400000112345678901' });
    hesap({ id: 'fh-pos', firmaId: 'f-merkez', tur: 'pos', kod: 'POS-01', ad: 'Ziraat sanal POS', bankaAdi: 'Ziraat Bankası', bankaHesapId: 'fh-zir', komisyonOrani: 1.6 });
    hesap({ id: 'fh-kdk-kasa', firmaId: 'f-kadikoy', tur: 'kasa', kod: 'KASA-01', ad: 'Moda kasa' });
    hesap({ id: 'fh-kdk-pos', firmaId: 'f-kadikoy', tur: 'pos', kod: 'POS-01', ad: 'Moda restoran POS', bankaAdi: 'Garanti BBVA', komisyonOrani: 1.9 });
    if (!d.cariler.some((c) => c.id === 'c-per')) {
      const ek = { vergiDairesi: null, eposta: null, adres: null, riskLimiti: null, aktif: true };
      d.cariler.push({ id: 'c-per', firmaId: 'f-merkez', kod: 'P-001', tur: 'musteri', unvan: 'Perakende satışlar', vergiNo: null, telefon: null, sinif: 'perakende', ...ek });
      d.cariler.push({ id: 'c-per2', firmaId: 'f-merkez', kod: 'P-002', tur: 'musteri', unvan: 'Ayşe Kaya (catering)', vergiNo: '10000000146', telefon: '0532 111 22 33', sinif: 'perakende', ...ek });
      d.cariler.push({ id: 'c-aday', firmaId: 'f-merkez', kod: 'A-001', tur: 'musteri', unvan: 'Beşiktaş Burger (franchise adayı)', vergiNo: null, telefon: '0212 555 44 33', il: 'İstanbul', ilce: 'Beşiktaş', sinif: 'aday', ...ek });
      d.cariler.push({ id: 'c-aday2', firmaId: 'f-merkez', kod: 'A-002', tur: 'tedarikci', unvan: 'Ege Zeytinyağı (tedarikçi adayı)', vergiNo: null, telefon: '0232 444 10 10', il: 'İzmir', sinif: 'aday', ...ek });
      d.cariHareketler.push({ id: 'ch-per', cariId: 'c-per2', tarih: gunOnce(6), belgeTuru: 'fatura', belgeNo: 'ORB2026000052', aciklama: 'Catering, 60 kişilik', borc: 3200, alacak: 0, vade: gunOnce(6), zaman: 10 });
      d.cariHareketler.push({ id: 'ch-eski', cariId: 'c-per2', tarih: gunOnce(70), belgeTuru: 'fatura', belgeNo: 'ORB2026000031', aciklama: 'Toplantı ikramı', borc: 6400, alacak: 0, vade: gunOnce(40), zaman: 0 });
    }
    for (const h of d.cariHareketler) if (h.belgeTuru === 'fatura' && h.vade === undefined) {
      const t = new Date(`${h.tarih}T12:00:00`); t.setDate(t.getDate() + 30); h.vade = t.toISOString().slice(0, 10);
    }
    const isle = (gun: number, tur: FinansEvrakTuru, satirlar: FinansSatirGirdisi[], aciklama?: string, belgeNo?: string, firmaId = 'f-merkez') =>
      finansIsle(firmaId, { tur, tarih: gunOnce(gun), aciklama, belgeNo, satirlar }, firmaId === 'f-merkez' ? 'Merkez Yönetici' : 'Kadıköy Franchise Sahibi');
    const vade = (n: number) => gunOnce(-n);
    isle(9, 'banka_gelen', [{ hesapId: 'fh-zir', borc: 15000, alacak: 0 }, { cariId: 'c3', borc: 0, alacak: 15000 }], 'Kadıköy Burger havale', 'EFT-88231');
    isle(8, 'virman', [{ hesapId: 'fh-kasa', borc: 6000, alacak: 0 }, { hesapId: 'fh-zir', borc: 0, alacak: 6000 }], 'Kasaya nakit çekim');
    isle(7, 'kasa_odeme', [{ cariId: 'c2', borc: 2000, alacak: 0 }, { hesapId: 'fh-kasa', borc: 0, alacak: 2000 }], 'Fırın Usta nakit ödeme');
    isle(6, 'banka_giden', [{ cariId: 'c1', borc: 5000, alacak: 0 }, { hesapId: 'fh-zir', borc: 0, alacak: 5000 }], 'Anadolu Et havale');
    isle(5, 'pos_tahsilat', [{ hesapId: 'fh-pos', borc: 3200, alacak: 0 }, { cariId: 'c-per2', borc: 0, alacak: 3200 }], 'Kredi kartı ile tahsilat');
    isle(4, 'cek_giris', [
      { yeniCek: { tur: 'cek', no: '0045871', banka: 'Garanti BBVA', sube: 'Moda', kesideci: 'Kadıköy Burger Ltd. Şti.', vade: vade(25) }, borc: 8000, alacak: 0 },
      { yeniCek: { tur: 'senet', no: 'S-2026-014', kesideci: 'Kadıköy Burger Ltd. Şti.', vade: vade(55) }, borc: 4850, alacak: 0 },
      { cariId: 'c3', borc: 0, alacak: 12850 }], 'Kasım bakiyesi için çek ve senet');
    isle(3, 'cek_cikis', [{ cariId: 'c2', borc: 5000, alacak: 0 },
      { yeniCek: { tur: 'cek', no: 'ZRT-000112', banka: 'Ziraat Bankası', hesapNo: '12345678-5001', vade: vade(20) }, borc: 0, alacak: 5000 }], 'Fırın Usta firma çeki');
    isle(2, 'kasa_tahsilat', [{ hesapId: 'fh-kasa', borc: 1500, alacak: 0 }, { cariId: 'c4', borc: 0, alacak: 1500 }], 'Elden tahsilat');
    isle(1, 'kasa_tahsilat', [{ hesapId: 'fh-kdk-kasa', borc: 9800, alacak: 0 }, { cariId: 'c5', borc: 0, alacak: 9800 }], 'Ofis siparişi nakit', undefined, 'f-kadikoy');
  };
  hareketleriEvrakla();
  irsaliyeleriKur();
  teklifleriKur();
  stokTanimlariKur();
  maliKalemleriKur();
  belgeAyarlariKur();
  finansKur();
  yalnizMerkez(d);
  const evrakTuruHareket = (tur: EvrakTuru, yon?: 1 | -1): { tur: Hareket['tur']; yon: 1 | -1 } =>
    tur === 'acilis' || tur === 'giris' ? { tur, yon: 1 } : tur === 'cikis' || tur === 'fire' ? { tur, yon: -1 }
      : tur === 'sayim' ? (yon === -1 ? { tur: 'sayim_eksigi', yon: -1 } : { tur: 'sayim_fazlasi', yon: 1 }) : { tur: 'transfer', yon: -1 };
  const evrakDenetle = (firmaId: string, g: StokEvrakGirdisi) => {
    const gecersiz = (m: string) => hata(400, 'gecersiz_girdi', m);
    firmaDeposu(firmaId, g.depoId);
    if (g.tur === 'transfer') {
      if (!g.hedefDepoId) throw gecersiz('Transferde hedef depo seçilmeli.');
      if (g.hedefDepoId === g.depoId) throw gecersiz('Kaynak ve hedef depo aynı olamaz.');
      firmaDeposu(firmaId, g.hedefDepoId);
    } else if (g.hedefDepoId) throw gecersiz('Hedef depo yalnızca transferde seçilir.');
    if (!g.satirlar.length) throw gecersiz('En az bir satır girilmeli.');
    if (g.tarih && g.tarih > gunOnce(0)) throw gecersiz('Evrak tarihi ileri bir gün olamaz.');
    for (const x of g.satirlar) {
      gorunurUrun(firmaId, x.urunId);
      if (!(x.miktar > 0)) throw gecersiz('Satırlarda miktar sıfırdan büyük olmalı.');
      if (g.tur === 'sayim' && !x.yon) throw gecersiz('Sayım satırında fazla ya da eksik seçilmeli.');
    }
  };
  const evrakSatirlariniYaz = (firmaId: string, ev: DemoEvrak, g: StokEvrakGirdisi) => {
    for (const x of g.satirlar) {
      const { tur, yon } = evrakTuruHareket(g.tur, x.yon);
      const ortak = { urunId: x.urunId, tur, miktar: x.miktar, birimMaliyet: x.birimMaliyet ?? null, lotNo: x.lotNo || null, skt: x.skt || null,
        belgeNo: g.belgeNo || null, aciklama: x.aciklama || g.aciklama || null, evrakId: ev.id, tarih: ev.tarih };
      if (g.tur === 'transfer') {
        hareketYaz(firmaId, { ...ortak, depoId: g.depoId, yon: -1 });
        hareketYaz(firmaId, { ...ortak, depoId: g.hedefDepoId!, yon: 1 });
      } else hareketYaz(firmaId, { ...ortak, depoId: g.depoId, yon });
    }
  };
  const eksiStokDenetle = (ciftler: { depoId: string; urunId: string }[]) => {
    for (const c of ciftler) {
      const u = d.urunler.find((x) => x.id === c.urunId);
      const m = bakiye(c.depoId, c.urunId);
      if (u && u.bakiyeKontrolu !== false && m < -1e-9) {
        throw hata(409, 'yetersiz_stok', `Bu değişiklikle ${d.depolar.find((x) => x.id === c.depoId)?.ad} deposunda ${u.ad} stoğu eksiye düşer (${m}). Önce çıkışları düzeltin.`);
      }
    }
  };
  const evrakOku = (firmaId: string, id: string): StokEvrak => {
    const e = d.evraklar.find((x) => x.id === id && x.firmaId === firmaId);
    if (!e) throw hata(404, 'bulunamadi', 'Evrak bulunamadı.');
    const depoAd = (i: string | null) => (i ? d.depolar.find((x) => x.id === i)?.ad ?? '' : null);
    return { id: e.id, tur: e.tur, no: e.no, tarih: e.tarih, depoId: e.depoId, depoAdi: depoAd(e.depoId)!, hedefDepoId: e.hedefDepoId, hedefDepoAdi: depoAd(e.hedefDepoId),
      belgeNo: e.belgeNo, aciklama: e.aciklama, duzenlenebilir: true,
      satirlar: d.hareketler.filter((x) => x.evrakId === id && (e.tur !== 'transfer' || x.yon === -1)).map((x) => {
        const u = d.urunler.find((y) => y.id === x.urunId)!;
        return { id: x.id, urunId: x.urunId, urunKodu: u.kod, urunAdi: u.ad, birim: u.birim, miktar: x.miktar, yon: x.yon, tur: x.tur,
          birimMaliyet: x.birimMaliyet, lotNo: x.lotNo, skt: x.skt, aciklama: x.aciklama };
      }) };
  };
  /** Ya hep ya hiç: hata olursa durum geri yüklenir. */
  const islem = <T,>(fn: () => T): T => {
    const yedek = JSON.stringify({ hareketler: d.hareketler, evraklar: d.evraklar, urunler: d.urunler });
    try { return fn(); } catch (e) { Object.assign(d, JSON.parse(yedek)); throw e; }
  };
  /** Rapor motoru için veri setinin düz kayıtları; yalnızca kullanıcının görebildiği firmalar. */
  const raporKayitlari = (t: RaporTanimi): Record<string, unknown>[] => {
    const vs = veriSeti(t.veriSeti)!;
    const izinli = firmaIdler().filter((f) => oturum!.izinler.includes('*') || oturum!.izinler.includes(vs.izin));
    const kapsam = t.firmaIdler?.length ? t.firmaIdler.filter((f) => izinli.includes(f)) : izinli;
    if (!kapsam.length) throw hata(403, 'yasak', 'Bu işlem için yetkiniz yok.');
    const unvan = (id: string) => d.firmalar.find((f) => f.id === id)!.unvan;
    const urun = (id: string) => d.urunler.find((u) => u.id === id)!;
    const depo = (id: string) => d.depolar.find((x) => x.id === id)!;
    if (t.veriSeti === 'stok_hareketleri') {
      return d.hareketler.filter((h) => kapsam.includes(h.firmaId)).map((h) => {
        const u = urun(h.urunId);
        return { firma: unvan(h.firmaId), depo: depo(h.depoId).ad, urun: u.ad, urunKodu: u.kod, tur: ETIKETLER.tur[h.tur],
          yon: h.yon === 1 ? 'Giriş' : 'Çıkış', birim: u.birim, gun: h.tarih.slice(0, 10), ay: h.tarih.slice(0, 7),
          netMiktar: h.yon * h.miktar, giris: h.yon === 1 ? h.miktar : 0, cikis: h.yon === -1 ? h.miktar : 0,
          fire: h.tur === 'fire' ? h.miktar : 0, girisTutari: h.yon === 1 ? h.miktar * (h.birimMaliyet ?? 0) : 0 };
      });
    }
    if (t.veriSeti === 'anlik_stok') {
      return d.depolar.filter((x) => kapsam.includes(x.firmaId)).flatMap((x) => d.urunler.map((u) => {
        const miktar = bakiye(x.id, u.id);
        return miktar === 0 ? null : { firma: unvan(x.firmaId), depo: x.ad, urun: u.ad, urunKodu: u.kod, birim: u.birim,
          durum: u.kritikStok > 0 && miktar <= u.kritikStok ? 'Kritik' : 'Normal', miktar };
      }).filter((k) => k !== null));
    }
    if (t.veriSeti === 'faturalar') {
      return d.faturalar.filter((f) => kapsam.includes(f.firmaId) && f.durum !== 'iptal').flatMap((f) => f.satirlar.map((x) => ({
        firma: unvan(f.firmaId), faturaYonu: f.yon === 'satis' ? 'Satış' : 'Alış', belgeTuru: f.senaryo === 'EARSIVFATURA' ? 'e-Arşiv' : f.senaryo === 'KAGIT' ? 'Kâğıt' : 'e-Fatura',
        faturaNo: f.no, cari: f.cariUnvan, urun: x.urunAdi, urunKodu: x.urunKodu, gun: f.tarih, ay: f.tarih.slice(0, 7), miktar: x.miktar,
        tutar: x.tutar, kdv: Math.round(x.tutar * x.kdvOrani) / 100, kdvliTutar: Math.round(x.tutar * (100 + x.kdvOrani)) / 100 })));
    }
    if (t.veriSeti === 'sevkiyatlar') {
      return d.sevkiyatlar.filter((sv) => kapsam.includes(sv.firmaId)).flatMap((sv) => sv.satirlar.map((x) => ({
        firma: unvan(sv.firmaId), sevkiyatNo: sv.no, irsaliyeNo: sv.irsaliyeNo ?? '-', siparisNo: sv.siparisNo, cari: sv.cariUnvan, depo: sv.depoAdi,
        urun: x.urunAdi, urunKodu: x.urunKodu, durum: SEVKIYAT_DURUMLARI[sv.durum], plaka: sv.plaka ?? '-', sofor: sv.soforAd ?? '-', il: sv.il ?? '-',
        gun: sv.planTarihi, ay: sv.planTarihi.slice(0, 7), miktar: x.miktar, toplanan: x.toplanan ?? 0,
        sevkEdilen: ['yolda', 'teslim_edildi'].includes(sv.durum) ? x.toplanan ?? x.miktar : 0 })));
    }
    if (t.veriSeti === 'siparisler') {
      return d.siparisler.filter((sp) => kapsam.includes(sp.firmaId)).flatMap((sp) => sp.satirlar.map((x) => ({
        firma: unvan(sp.firmaId), siparisTuru: SIPARIS_TURLERI[sp.tur], siparisNo: sp.no, cari: sp.cariUnvan, urun: x.urunAdi, urunKodu: x.urunKodu,
        durum: SIPARIS_DURUMLARI[sp.durum], gun: sp.tarih, ay: sp.tarih.slice(0, 7), miktar: x.miktar, teslimMiktar: x.teslimMiktar,
        kalanMiktar: x.miktar - x.teslimMiktar, tutar: x.tutar, kdvliTutar: Math.round(x.tutar * (100 + x.kdvOrani)) / 100 })));
    }
    return d.cariHareketler.flatMap((h) => {
      const c = d.cariler.find((x) => x.id === h.cariId)!;
      if (!kapsam.includes(c.firmaId)) return [];
      return [{ firma: unvan(c.firmaId), cari: c.unvan, cariKodu: c.kod, cariTuru: ETIKETLER.cariTuru[c.tur],
        belgeTuru: ETIKETLER.belgeTuru[h.belgeTuru], gun: h.tarih, ay: h.tarih.slice(0, 7), borc: h.borc, alacak: h.alacak, bakiye: h.borc - h.alacak }];
    });
  };
  const finansHesapGorunum = (h: DemoFinansHesap): FinansHesap => {
    const { firmaId: _f, ...r } = h;
    const ss = (d.finansEvraklar ?? []).flatMap((e) => e.satirlar.filter((s) => s.hesapId === h.id).map((s) => ({ s, e })));
    return { ...r, bankaHesapAdi: d.finansHesaplar!.find((x) => x.id === h.bankaHesapId)?.ad ?? null,
      giris: kurus(ss.reduce((t, x) => t + x.s.borc, 0)), cikis: kurus(ss.reduce((t, x) => t + x.s.alacak, 0)), bakiye: hesapBakiye(h.id),
      sonHareket: ss.map((x) => x.e.tarih).sort().at(-1) ?? null };
  };
  const finansHareketSatirlari = (firmaId: string): FinansHareket[] => (d.finansEvraklar ?? []).filter((e) => e.firmaId === firmaId)
    .sort((x, y) => y.tarih.localeCompare(x.tarih) || y.zaman - x.zaman)
    .flatMap((e) => [...e.satirlar].reverse().filter((s) => s.hesapId).map((s) => {
      const h = d.finansHesaplar!.find((x) => x.id === s.hesapId)!;
      const karsi = e.satirlar.filter((k) => k.id !== s.id && (k.borc > 0) !== (s.borc > 0)).map(satirAdi).join(', ') || null;
      return { id: s.id, tarih: e.tarih, evrakId: e.id, evrakNo: e.no, evrakTuru: e.tur, belgeNo: e.belgeNo, aciklama: s.aciklama ?? e.aciklama,
        hesapId: h.id, hesapKodu: h.kod, hesapAdi: h.ad, hesapTuru: h.tur, giris: s.borc, cikis: s.alacak, iptal: !!(e.iptalEdenId || e.iptalEdilenId), karsi };
    }));
  const cariAlanlari = (_firmaId: string, g: CariGirdisi) => {
    let kart: CariKart;
    try { kart = cariKartTemizle(g.kart); } catch (e) { throw hata(400, 'gecersiz_girdi', (e as Error).message); }
    return { kod: g.kod, tur: g.tur, unvan: g.unvan, vergiNo: g.vergiNo || null, vergiDairesi: g.vergiDairesi || null,
      telefon: g.telefon || null, eposta: g.eposta || null, adres: g.adres || null, riskLimiti: g.riskLimiti ?? null,
      il: g.il || null, ilce: g.ilce || null, efaturaMukellefi: !!g.efaturaMukellefi, efaturaEtiket: g.efaturaEtiket || null, eirsaliyeEtiket: g.eirsaliyeEtiket || null,
      satisFiyatGrubuId: g.satisFiyatGrubuId || null, alisFiyatGrubuId: g.alisFiyatGrubuId || null,
      muhasebeKodu: g.muhasebeKodu || null, muhBaglantiId: g.muhBaglantiId || null, kart };
  };
  const cariGorunum = (c: Durum['cariler'][number]): Cari => {
    const { firmaId: _f, ...r } = c;
    const ad = (id?: string | null) => (id ? d.fiyatGruplari.find((g) => g.id === id)?.ad ?? null : null);
    return { ...r, satisFiyatGrubuId: c.satisFiyatGrubuId ?? null, alisFiyatGrubuId: c.alisFiyatGrubuId ?? null,
      satisFiyatGrubu: ad(c.satisFiyatGrubuId), alisFiyatGrubu: ad(c.alisFiyatGrubuId), sinif: c.sinif ?? 'normal', bakiye: cariBakiye(c.id),
      muhasebeKodu: c.muhasebeKodu ?? null, muhBaglantiId: c.muhBaglantiId ?? null, muhasebeHesapAdi: muh.hesapAdi(c.firmaId, c.muhasebeKodu), muhBaglanti: muh.baglantiAdi(c.muhBaglantiId), kart: c.kart ?? {} };
  };

  /** Doğrudan satış faturası / iade fişi: stok, cari ve muhasebe etkileriyle (kayıt ve yetki çağıranda). */
  const satisKes = (firmaId: string, g: SatisFaturaGirdisi, stoksuz = false): DemoFatura => {
    const h = satisFaturaHatasi(g);
    if (h) throw hata(400, 'gecersiz_girdi', h);
    const tur = satisFaturaTuru(g.evrakTuru);
    const iade = tur.kod === 'iade';
    const firma = d.firmalar.find((x) => x.id === firmaId)!;
    const cari = d.cariler.find((c) => c.id === g.cariId && c.firmaId === firmaId && c.aktif);
    if (!cari) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
    if (cari.sinif === 'aday') throw hata(400, 'gecersiz_girdi', 'Cari adayına fatura kesilemez; önce cari karta dönüştürün.');
    if (tur.cari === 'musteri' && cari.tur === 'tedarikci') throw hata(400, 'gecersiz_girdi', `${tur.ad} müşteriye kesilir; tedarikçi seçildi.`);
    if (tur.cari === 'tedarikci' && cari.tur === 'musteri') throw hata(400, 'gecersiz_girdi', `${tur.ad} tedarikçiye kesilir; müşteri seçildi.`);
    if (!iade && tur.cari === 'musteri' && cari.kart?.satisDurumuPasif) throw hata(409, 'satis_pasif', `${cari.kod} carinin satış durumu pasif.`);
    if (tur.eBelge) {
      if (!firma.ayar?.faturaOnEki) throw hata(409, 'fatura_ayari_yok', 'Önce Fatura ayarlarından fatura ön ekini girin.');
      if (!cari.vergiNo) throw hata(400, 'gecersiz_girdi', 'Carinin vergi ya da TC kimlik numarası eksik.');
    }
    const depo = g.depoId ? firmaDeposu(firmaId, g.depoId) : undefined;
    const tanim = (id: string | null | undefined, t: string, ad: string) => {
      if (!id) return undefined;
      const x = (d.satisTanimlari ?? []).find((y) => y.id === id && y.firmaId === firmaId && y.tur === t && y.aktif);
      if (!x) throw hata(400, 'gecersiz_girdi', `${ad} bulunamadı.`);
      return x;
    };
    const personel = tanim(g.satisPersoneliId, 'personel', 'Satış personeli');
    const neden = tanim(g.iadeNedeniId, 'iade_nedeni', 'İade nedeni');
    const urunler = g.satirlar.map((x) => gorunurUrun(firmaId, x.urunId));
    const hesap = satisFaturaHesapla(g.evrakTuru, g.satirlar, g.tevkifatKodu);
    const stoklu = (i: number) => !['hizmet', 'demirbas'].includes(urunler[i].hesapTuru ?? '');
    if (tur.stok === 'cikis' && depo && !stoksuz) {
      const ihtiyac = new Map<string, number>();
      hesap.satirlar.forEach((x, i) => { if (stoklu(i) && urunler[i].bakiyeKontrolu !== false) ihtiyac.set(urunler[i].id, (ihtiyac.get(urunler[i].id) ?? 0) + x.miktar); });
      for (const [uid, m] of ihtiyac) {
        const var_ = bakiye(depo.id, uid);
        if (var_ < m) throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${urunler.find((u) => u.id === uid)!.ad} için depoda ${var_} var, ${m} çıkılmak isteniyor.`);
      }
    }
    const tarih = g.tarih || gunOnce(0);
    const n = new Date();
    const saat = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
    const tip = gibTipi(g.evrakTuru, g.istisnaKodu);
    const istisnaKodu = tur.kdvSifir ? (tur.istisnaKodu ?? g.istisnaKodu ?? null) : null;
    const senaryo: FaturaSenaryo = iade ? 'KAGIT' : cari.efaturaMukellefi ? 'TICARIFATURA' : 'EARSIVFATURA';
    const sira = Math.max(0, ...d.faturalar.filter((x) => x.firmaId === firmaId && x.yon === 'satis' && (x.evrakTuru === 'iade') === iade).map((x) => x.sira)) + 1;
    const no = evrakNo(onEk(iade ? 'satis_iade' : 'satis_fatura'), Number(tarih.slice(0, 4)), sira);
    const ettn = crypto.randomUUID();
    const fs = hesap.satirlar.map((x, i) => ({ id: yeniId(), sira: i + 1, urunId: urunler[i].id, urunKodu: urunler[i].kod, urunAdi: urunler[i].ad, birim: urunler[i].birim,
      miktar: x.miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskontoOrani, kdvOrani: x.kdvOrani, tutar: x.tutar, aciklama: g.satirlar[i].aciklama ?? null }));
    const tev = TEVKIFAT_KODLARI.find((k) => k.kod === g.tevkifatKodu);
    const xml = tur.eBelge ? ublFaturaXml({ senaryo: senaryo as 'TICARIFATURA' | 'EARSIVFATURA', tip, no, ettn, tarih, saat, paraBirimi: 'TRY',
      notlar: [g.aciklama, `Evrak türü: ${tur.ad}`].filter(Boolean) as string[],
      istisna: istisnaKodu ? { kod: istisnaKodu, ad: ISTISNA_KODLARI.find(([k]) => k === istisnaKodu)?.[1] ?? '' } : undefined,
      tevkifat: tur.kod === 'tevkifatli' && tev ? { kod: tev.kod, ad: tev.ad, oran: tev.pay / 10 } : undefined,
      satici: { vknTckn: firma.vergiNo, unvan: firma.unvan, ...firma.ayar! },
      alici: { vknTckn: cari.vergiNo ?? '', unvan: cari.unvan, vergiDairesi: cari.vergiDairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
      satirlar: fs }) : null;
    const fa: DemoFatura = { id: yeniId(), firmaId, sira, yon: 'satis', senaryo, tip, evrakTuru: tur.kod, no, ettn, tarih, saat, cariId: cari.id, cariUnvan: cari.unvan,
      cariKodu: cari.kod, cariVergiNo: cari.vergiNo, siparisId: null, siparisNo: null, paraBirimi: 'TRY',
      araToplam: hesap.araToplam, kdvToplam: hesap.kdvToplam, genelToplam: hesap.genelToplam, aciklama: g.aciklama || null, durum: 'kesildi',
      entegrator: null, entegratorMesaj: null, gonderimZamani: null, satirlar: fs, xml,
      depoId: depo?.id ?? null, depoAdi: depo?.ad ?? null, satisPersoneliId: personel?.id ?? null, satisPersoneli: personel?.ad ?? null,
      iadeNedeniId: iade ? neden?.id ?? null : null, iadeNedeni: iade ? neden?.ad ?? null : null, istisnaKodu,
      tevkifatKodu: tur.kod === 'tevkifatli' ? g.tevkifatKodu ?? null : null, tevkifatOrani: hesap.tevkifatOrani, tevkifatTutari: hesap.tevkifatTutari,
      iadeFaturaNo: iade ? g.iadeFaturaNo || g.belgeNo || null : null, iadeFaturaTarihi: iade ? g.iadeFaturaTarihi || null : null, irsaliyeler: [] };
    d.faturalar.push(fa);
    if (tur.stok && depo && !stoksuz) {
      fs.forEach((x, i) => {
        if (!stoklu(i)) return;
        d.hareketler.push({ id: yeniId(), firmaId, depoId: depo.id, urunId: x.urunId, tur: iade ? 'iade' : 'sevk', yon: iade ? 1 : -1, miktar: x.miktar,
          tarih: `${tarih}T${saat}`, birimMaliyet: null, lotNo: null, skt: null, belgeNo: no, aciklama: `${tur.ad} ${no} · ${cari.unvan}`, zaman: Date.now() });
      });
    }
    d.cariHareketler.push({ id: yeniId(), cariId: cari.id, tarih, belgeTuru: iade ? 'iade' : 'fatura', belgeNo: no, aciklama: g.aciklama || tur.ad,
      borc: iade ? 0 : hesap.genelToplam, alacak: iade ? hesap.genelToplam : 0, zaman: Date.now(), faturaId: fa.id });
    muh.otomatik(firmaId, 'fatura', fa.id);
    return fa;
  };

  /** Siparişsiz alış faturası / satınalma iade fişi: stok, cari ve muhasebe etkileriyle (kayıt ve yetki çağıranda). */
  const alisKaydet = (firmaId: string, g: AlisFaturaGirdisi, stoksuz = false): DemoFatura => {
    const h = alisFaturaHatasi(g);
    if (h) throw hata(400, 'gecersiz_girdi', h);
    const tur = alisFaturaTuru(g.evrakTuru);
    const iade = tur.kod === 'alis_iade';
    const cari = d.cariler.find((c) => c.id === g.cariId && c.firmaId === firmaId && c.aktif);
    if (!cari) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
    if (cari.sinif === 'aday') throw hata(400, 'gecersiz_girdi', 'Cari adayından fatura alınamaz; önce cari karta dönüştürün.');
    if (tur.cari === 'tedarikci' && cari.tur === 'musteri') throw hata(400, 'gecersiz_girdi', `${tur.ad} tedarikçiden alınır; müşteri seçildi.`);
    if (tur.cari === 'musteri' && cari.tur === 'tedarikci') throw hata(400, 'gecersiz_girdi', `${tur.ad} müşteriden gelir; tedarikçi seçildi.`);
    const depo = g.depoId && tur.stok ? firmaDeposu(firmaId, g.depoId) : undefined;
    const tanim = (id: string | null | undefined, t: string, ad: string) => {
      if (!id) return undefined;
      const x = (d.satisTanimlari ?? []).find((y) => y.id === id && y.firmaId === firmaId && y.tur === t && y.aktif);
      if (!x) throw hata(400, 'gecersiz_girdi', `${ad} bulunamadı.`);
      return x;
    };
    const personel = tanim(g.personelId, 'sa_personel', 'Satınalma personeli');
    const neden = tanim(g.iadeNedeniId, 'sa_iade_nedeni', 'İade nedeni');
    const urunler = g.satirlar.map((x) => gorunurUrun(firmaId, x.urunId));
    const hesap = alisFaturaHesapla(g.evrakTuru, g.satirlar, g.tevkifatKodu);
    const stoklu = (i: number) => !['hizmet', 'demirbas'].includes(urunler[i].hesapTuru ?? '');
    if (iade && depo && !stoksuz) {
      const ihtiyac = new Map<string, number>();
      hesap.satirlar.forEach((x, i) => { if (stoklu(i) && urunler[i].bakiyeKontrolu !== false) ihtiyac.set(urunler[i].id, (ihtiyac.get(urunler[i].id) ?? 0) + x.miktar); });
      for (const [uid, m] of ihtiyac) {
        const var_ = bakiye(depo.id, uid);
        if (var_ < m) throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${urunler.find((u) => u.id === uid)!.ad} için depoda ${var_} var, ${m} iade edilmek isteniyor.`);
      }
    }
    const tarih = g.tarih || gunOnce(0);
    const n = new Date();
    const saat = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
    const sira = Math.max(0, ...d.faturalar.filter((x) => x.firmaId === firmaId && x.yon === 'alis' && (x.evrakTuru === 'alis_iade') === iade).map((x) => x.sira)) + 1;
    const no = iade ? evrakNo(onEk('alis_iade'), Number(tarih.slice(0, 4)), sira) : g.belgeNo!.trim();
    if (d.faturalar.some((x) => x.firmaId === firmaId && x.yon === 'alis' && x.no === no)) throw hata(409, 'belge_no_kullaniliyor', `${no} numaralı alış faturası zaten kayıtlı.`);
    const fs = hesap.satirlar.map((x, i) => ({ id: yeniId(), sira: i + 1, urunId: urunler[i].id, urunKodu: urunler[i].kod, urunAdi: urunler[i].ad, birim: urunler[i].birim,
      miktar: x.miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskontoOrani, kdvOrani: x.kdvOrani, tutar: x.tutar, aciklama: g.satirlar[i].aciklama ?? null }));
    const fa: DemoFatura = { id: yeniId(), firmaId, sira, yon: 'alis', senaryo: !iade && cari.efaturaMukellefi ? 'TICARIFATURA' : 'KAGIT', tip: tur.tip, evrakTuru: tur.kod, no,
      ettn: crypto.randomUUID(), tarih, saat, cariId: cari.id, cariUnvan: cari.unvan, cariKodu: cari.kod, cariVergiNo: cari.vergiNo, siparisId: null, siparisNo: null, paraBirimi: 'TRY',
      araToplam: hesap.araToplam, kdvToplam: hesap.kdvToplam, genelToplam: hesap.genelToplam, aciklama: g.aciklama || null, durum: 'kesildi',
      entegrator: null, entegratorMesaj: null, gonderimZamani: null, satirlar: fs, xml: null,
      depoId: depo?.id ?? null, depoAdi: depo?.ad ?? null, satisPersoneliId: personel?.id ?? null, satisPersoneli: personel?.ad ?? null,
      iadeNedeniId: iade ? neden?.id ?? null : null, iadeNedeni: iade ? neden?.ad ?? null : null, istisnaKodu: null,
      tevkifatKodu: tur.kod === 'alis_tevkifatli' ? g.tevkifatKodu ?? null : null, tevkifatOrani: hesap.tevkifatOrani, tevkifatTutari: hesap.tevkifatTutari,
      iadeFaturaNo: iade ? g.iadeFaturaNo || null : null, iadeFaturaTarihi: iade ? g.iadeFaturaTarihi || null : null, irsaliyeler: [] };
    d.faturalar.push(fa);
    if (tur.stok && depo && !stoksuz) {
      fs.forEach((x, i) => {
        if (!stoklu(i)) return;
        d.hareketler.push({ id: yeniId(), firmaId, depoId: depo.id, urunId: x.urunId, tur: iade ? 'iade' : 'kabul', yon: iade ? -1 : 1, miktar: x.miktar,
          tarih: `${tarih}T${saat}`, birimMaliyet: iade ? null : Math.round((x.tutar / x.miktar) * 10000) / 10000, lotNo: null, skt: null, belgeNo: no,
          aciklama: `${tur.ad} ${no} · ${cari.unvan}`, zaman: Date.now() });
      });
    }
    d.cariHareketler.push({ id: yeniId(), cariId: cari.id, tarih, belgeTuru: iade ? 'iade' : 'fatura', belgeNo: no, aciklama: g.aciklama || tur.ad,
      borc: iade ? hesap.genelToplam : 0, alacak: iade ? 0 : hesap.genelToplam, zaman: Date.now(), faturaId: fa.id });
    muh.otomatik(firmaId, 'fatura', fa.id);
    return fa;
  };

  /** Siparişsiz irsaliyelerin faturası: stok irsaliyede hareket ettiği için fatura stoğa dokunmaz. */
  const siparissizIrsaliyeFaturasi = (firmaId: string, irs: DemoIrsaliye[], g: { aciklama?: string; belgeNo?: string; tarih?: string }): DemoFatura => {
    const turler = irs.map((i) => irsaliyeTuru(i.evrakTuru, i.yon));
    if (new Set(turler.map((t) => t.iade)).size > 1) throw hata(400, 'gecersiz_girdi', 'İade irsaliyeleri normal irsaliyelerle aynı faturada birleşmez.');
    const kalemler = irs.flatMap((ir) => ir.satirlar.filter((x) => x.miktar > x.faturaMiktar).map((x) => ({ ir, x, miktar: x.miktar - x.faturaMiktar })));
    if (!kalemler.length) throw hata(409, 'gecersiz_durum', 'Seçilen irsaliyeler zaten faturalanmış.');
    const satirlar = kalemler.map(({ ir, x, miktar }) => {
      const b = irsSatirBilgisi(ir, x);
      return { urunId: x.urunId, miktar, birimFiyat: b.birimFiyat, iskontoOrani: b.iskontoOrani, kdvOrani: b.kdvOrani };
    });
    const ilk = irs[0]; const t = turler[0];
    const aciklama = g.aciklama || `İrsaliye: ${irs.map((i) => i.no).join(', ')}`;
    const ortak = { cariId: ilk.cariId, depoId: ilk.depoId, tarih: g.tarih || undefined, aciklama, satirlar };
    const fa = ilk.yon === 'satis'
      ? satisKes(firmaId, { ...ortak, evrakTuru: t.iade ? 'iade' : turler.every((x) => x.kod === 'perakende_satis') ? 'perakende' : 'toptan',
        satisPersoneliId: ilk.personelId ?? undefined, iadeNedeniId: t.iade ? ilk.iadeNedeniId ?? undefined : undefined,
        iadeFaturaNo: t.iade ? ilk.belgeNo ?? undefined : undefined } as SatisFaturaGirdisi, true)
      : alisKaydet(firmaId, { ...ortak, evrakTuru: t.iade ? 'alis_iade' : 'alis', belgeNo: t.iade ? undefined : g.belgeNo,
        personelId: ilk.personelId ?? undefined, iadeNedeniId: t.iade ? ilk.iadeNedeniId ?? undefined : undefined } as AlisFaturaGirdisi, true);
    for (const { ir, x, miktar } of kalemler) {
      x.faturaMiktar += miktar;
      if (!ir.faturaIdler.includes(fa.id)) ir.faturaIdler.push(fa.id);
    }
    return fa;
  };
  /** Siparişsiz irsaliye: türüne göre stok girer ya da çıkar; fiyatlar satırda saklanır, fatura sonradan kesilir. */
  const siparissizIrsaliyeYaz = (firmaId: string, g: SiparissizIrsaliyeGirdisi): DemoIrsaliye => {
    const h = irsaliyeHatasi(g, gunOnce(0));
    if (h) throw hata(400, 'gecersiz_girdi', h);
    const t = irsaliyeTuru(g.evrakTuru);
    const cari = d.cariler.find((c) => c.id === g.cariId && c.firmaId === firmaId && c.aktif);
    if (!cari) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
    if (cari.sinif === 'aday') throw hata(400, 'gecersiz_girdi', 'Cari adayına irsaliye düzenlenemez; önce cari karta dönüştürün.');
    if (t.cari === 'musteri' && cari.tur === 'tedarikci') throw hata(400, 'gecersiz_girdi', `${t.ad} müşteri için düzenlenir; tedarikçi seçildi.`);
    if (t.cari === 'tedarikci' && cari.tur === 'musteri') throw hata(400, 'gecersiz_girdi', `${t.ad} tedarikçi için düzenlenir; müşteri seçildi.`);
    const depo = firmaDeposu(firmaId, g.depoId);
    const tanim = (id: string | null | undefined, tur: string, ad: string) => {
      if (!id) return undefined;
      const x = (d.satisTanimlari ?? []).find((y) => y.id === id && y.firmaId === firmaId && y.tur === tur && y.aktif);
      if (!x) throw hata(400, 'gecersiz_girdi', `${ad} bulunamadı.`);
      return x;
    };
    const neden = t.iade ? tanim(g.iadeNedeniId, t.yon === 'satis' ? 'iade_nedeni' : 'sa_iade_nedeni', 'İade nedeni') : undefined;
    const personel = tanim(g.personelId, t.yon === 'satis' ? 'personel' : 'sa_personel', 'Personel');
    const urunler = g.satirlar.map((x) => gorunurUrun(firmaId, x.urunId));
    urunler.forEach((u) => { if (['hizmet', 'demirbas'].includes(u.hesapTuru ?? '')) throw hata(400, 'gecersiz_girdi', `${u.ad} stoklu bir mal değil; irsaliyeye yazılamaz.`); });
    if (t.stok === 'cikis') {
      const ihtiyac = new Map<string, number>();
      g.satirlar.forEach((x, i) => { if (urunler[i].bakiyeKontrolu !== false) ihtiyac.set(x.urunId, (ihtiyac.get(x.urunId) ?? 0) + x.miktar); });
      for (const [uid, m] of ihtiyac) {
        const v = bakiye(depo.id, uid);
        if (v < m) throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${urunler.find((u) => u.id === uid)!.ad} için depoda ${v} var, ${m} çıkılmak isteniyor.`);
      }
    }
    let plaka: string | null = null;
    if (g.plaka) plaka = plakaDuzenle(g.plaka) ?? null;
    const tarih = g.tarih || gunOnce(0);
    const cikis = t.stok === 'cikis';
    const nu = irsaliyeNumarasi(firmaId, cikis ? 'satis' : 'alis', tarih);
    const ir: DemoIrsaliye = { id: yeniId(), firmaId, yon: t.yon, evrakTuru: t.kod, sira: nu.sira, no: nu.no, tarih, ettn: nu.gib ? crypto.randomUUID() : null,
      cariId: cari.id, siparisId: null, depoId: depo.id, sevkiyatId: null, belgeNo: g.belgeNo?.trim() || null, aciklama: g.aciklama?.trim() || null,
      plaka, soforAd: g.soforAd?.trim() || null, soforTckn: g.soforTckn || null, teslimAdresi: g.teslimAdresi?.trim() || null, xml: null, iptal: false,
      iadeNedeniId: neden?.id ?? null, personelId: personel?.id ?? null, zaman: Date.now(), satirlar: [], faturaIdler: [] };
    g.satirlar.forEach((x, i) => {
      const net = x.birimFiyat * (1 - x.iskontoOrani / 100);
      hareketYaz(firmaId, { depoId: depo.id, urunId: x.urunId, tur: t.iade ? 'iade' : cikis ? 'sevk' : 'kabul', yon: cikis ? -1 : 1, miktar: x.miktar, tarih,
        birimMaliyet: cikis ? null : net, lotNo: null, skt: null, belgeNo: ir.belgeNo ?? ir.no, aciklama: `${t.ad} ${ir.no} · ${cari.unvan}`, irsaliyeId: ir.id });
      ir.satirlar.push({ id: yeniId(), sira: i + 1, siparisSatirId: null, urunId: urunler[i].id, miktar: x.miktar, faturaMiktar: 0,
        birimFiyat: x.birimFiyat, iskontoOrani: x.iskontoOrani, kdvOrani: x.kdvOrani });
    });
    const firma = d.firmalar.find((f) => f.id === firmaId)!;
    if (nu.gib && firma.ayar) {
      const n = new Date();
      const saat = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
      ir.xml = ublIrsaliyeXml({ no: ir.no, ettn: ir.ettn!, tarih, saat, notlar: [ir.aciklama, t.ad].filter(Boolean) as string[],
        gonderici: { vknTckn: firma.vergiNo, unvan: firma.unvan, ...firma.ayar },
        alici: { vknTckn: cari.vergiNo ?? '11111111111', unvan: cari.unvan, vergiDairesi: cari.vergiDairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
        teslimAdresi: { adres: ir.teslimAdresi ?? cari.adres, il: cari.il, ilce: cari.ilce },
        sevk: { tarih, saat, plaka: ir.plaka, sofor: ir.soforAd && ir.soforTckn ? { ad: ir.soforAd, tckn: ir.soforTckn } : null },
        satirlar: ir.satirlar.map((x, i) => ({ sira: i + 1, urunKodu: urunler[i].kod, urunAdi: urunler[i].ad, miktar: x.miktar, birim: urunler[i].birim })) });
    }
    if (ir.xml && !ir.sevkiyatId) ir.eDurum = d.cariler.find((c) => c.id === ir.cariId)?.eirsaliyeEtiket ? 'hazir' : null;
    irsaliyeListesi().push(ir);
    return ir;
  };

  /** Örnek siparişsiz irsaliyeler: her türden birer tane, faturalanmayı bekliyor. */
  const irsaliyeOrnekKur = () => {
    if (irsaliyeListesi().some((i) => !i.siparisId)) return;
    const ornekler: SiparissizIrsaliyeGirdisi[] = [
      { evrakTuru: 'toptan_satis', cariId: 'c4', depoId: 'd-ana', tarih: gunOnce(1), personelId: 'sp-p2', plaka: '34 ABC 123', soforAd: 'Ali Kaya', aciklama: 'Haftalık ikmal',
        satirlar: [{ urunId: 'u5', miktar: 60, birimFiyat: 2.4, iskontoOrani: 0, kdvOrani: 20 }] },
      { evrakTuru: 'satis_iade', cariId: 'c3', depoId: 'd-ana', tarih: gunOnce(1), belgeNo: 'KDB-IRS-000071', iadeNedeniId: 'sp-n1', aciklama: 'Ezik gelen ekmekler',
        satirlar: [{ urunId: 'u2', miktar: 12, birimFiyat: 6.2, iskontoOrani: 0, kdvOrani: 1 }] },
      { evrakTuru: 'toptan_alis', cariId: 'c2', depoId: 'd-ana', tarih: gunOnce(0), belgeNo: 'FRN-IRS-2026-0451', personelId: 'sa-p1', aciklama: 'Sabah teslimatı',
        satirlar: [{ urunId: 'u2', miktar: 150, birimFiyat: 6.1, iskontoOrani: 2, kdvOrani: 1 }] },
      { evrakTuru: 'alis_iade', cariId: 'c2', depoId: 'd-ana', tarih: gunOnce(0), iadeNedeniId: 'sa-n1', personelId: 'sa-p1', aciklama: 'Yanık gelen ekmekler',
        satirlar: [{ urunId: 'u2', miktar: 8, birimFiyat: 6.1, iskontoOrani: 2, kdvOrani: 1 }] },
    ];
    for (const g of ornekler) { try { siparissizIrsaliyeYaz('f-merkez', g); } catch { /* örnek veri eksikse atla */ } }
  };
  /** Örnek satınalma tanımları ve birkaç alış evrakı (toptan alış, alınan hizmet, tevkifatlı, iade). */
  const satinalmaKur = () => {
    if ((d.satisTanimlari ?? []).some((x) => x.tur.startsWith('sa_') || x.tur.startsWith('tedarikci_'))) return;
    const t = (id: string, tur: SatisTanim['tur'], kod: string, ad: string, telefon: string | null = null) => ({ id, firmaId: 'f-merkez', tur, kod, ad, telefon, eposta: null, aktif: true });
    (d.satisTanimlari ??= []).push(
      t('sa-p1', 'sa_personel', 'S01', 'Burak Yılmaz', '0532 000 00 11'), t('sa-p2', 'sa_personel', 'S02', 'Elif Şahin', '0532 000 00 12'),
      t('sa-n1', 'sa_iade_nedeni', 'SN01', 'Bozuk / hasarlı geldi'), t('sa-n2', 'sa_iade_nedeni', 'SN02', 'Sipariş dışı ürün'), t('sa-n3', 'sa_iade_nedeni', 'SN03', 'Soğuk zincir kırılmış'),
      t('sa-k1', 'sa_iade_kesinti_nedeni', 'SK01', 'Nakliye bedeli kesintisi'),
      t('sa-t1', 'tedarikci_turu', 'URT', 'Üretici'), t('sa-t2', 'tedarikci_turu', 'DST', 'Distribütör'), t('sa-t3', 'tedarikci_turu', 'HZM', 'Hizmet sağlayıcı'),
      t('sa-d1', 'tedarikci_dosya_turu', 'VL', 'Vergi levhası'), t('sa-d2', 'tedarikci_dosya_turu', 'IS', 'İmza sirküleri'), t('sa-d3', 'tedarikci_dosya_turu', 'GSB', 'Gıda sicil / işletme kayıt belgesi'),
    );
    const ornekler: AlisFaturaGirdisi[] = [
      { evrakTuru: 'alis', cariId: 'c2', tarih: gunOnce(3), depoId: 'd-ana', personelId: 'sa-p1', belgeNo: 'FRN2026000000412', aciklama: 'Haftalık ekmek alımı',
        satirlar: [{ urunId: 'u2', miktar: 300, birimFiyat: 6.1, iskontoOrani: 2, kdvOrani: 1 }] },
      { evrakTuru: 'alis_hizmet', cariId: 'c2', tarih: gunOnce(2), personelId: 'sa-p2', belgeNo: 'FRN2026000000088', aciklama: 'Soğuk oda bakımı',
        satirlar: [{ urunId: 'u-hzm1', miktar: 1, birimFiyat: 3500, iskontoOrani: 0, kdvOrani: 20 }] },
      { evrakTuru: 'alis_tevkifatli', cariId: 'c2', tarih: gunOnce(2), depoId: 'd-ana', personelId: 'sa-p2', belgeNo: 'FRN2026000000091', tevkifatKodu: '604', aciklama: 'Personel yemeği',
        satirlar: [{ urunId: 'u-hzm2', miktar: 40, birimFiyat: 120, iskontoOrani: 0, kdvOrani: 10 }] },
      { evrakTuru: 'alis_iade', cariId: 'c2', tarih: gunOnce(1), depoId: 'd-ana', iadeNedeniId: 'sa-n1', iadeFaturaNo: 'FRN2026000000412', aciklama: 'Ezik gelen ekmekler',
        satirlar: [{ urunId: 'u2', miktar: 20, birimFiyat: 6.1, iskontoOrani: 2, kdvOrani: 1 }] },
    ];
    for (const g of ornekler) { try { alisKaydet('f-merkez', g); } catch { /* örnek veri eksikse atla */ } }
  };

  /** Örnek satış tanımları ve birkaç farklı türde satış evrakı (hizmet, tevkifatlı, toptan, iade). */
  const satisKur = () => {
    if (d.satisTanimlari) return;
    const t = (id: string, tur: SatisTanim['tur'], kod: string, ad: string, telefon: string | null = null) => ({ id, firmaId: 'f-merkez', tur, kod, ad, telefon, eposta: null, aktif: true });
    d.satisTanimlari = [
      t('sp-p1', 'personel', 'P01', 'Merve Aydın', '0532 000 00 01'), t('sp-p2', 'personel', 'P02', 'Emre Koç', '0532 000 00 02'),
      t('sp-n1', 'iade_nedeni', 'IN01', 'Hasarlı ürün'), t('sp-n2', 'iade_nedeni', 'IN02', 'Yanlış ürün sevki'), t('sp-n3', 'iade_nedeni', 'IN03', 'Son kullanma tarihi yakın'),
      t('sp-k1', 'iade_kesinti_nedeni', 'IK01', 'Nakliye bedeli kesintisi'), t('sp-k2', 'iade_kesinti_nedeni', 'IK02', 'Açılmış ambalaj kesintisi'),
    ];
    const ilk = d.faturalar.find((f) => f.firmaId === 'f-merkez' && f.yon === 'satis');
    const ornekler: SatisFaturaGirdisi[] = [
      { evrakTuru: 'hizmet', cariId: 'c3', tarih: gunOnce(3), satisPersoneliId: 'sp-p1', aciklama: 'Açılış organizasyonu',
        satirlar: [{ urunId: 'u-hzm2', miktar: 120, birimFiyat: 85, iskontoOrani: 0, kdvOrani: 10 }] },
      { evrakTuru: 'tevkifatli', cariId: 'c4', tarih: gunOnce(2), depoId: 'd-ana', satisPersoneliId: 'sp-p2', tevkifatKodu: '604', aciklama: 'Personel yemeği servisi',
        satirlar: [{ urunId: 'u-hzm1', miktar: 20, birimFiyat: 450, iskontoOrani: 0, kdvOrani: 20 }] },
      { evrakTuru: 'toptan', cariId: 'c4', tarih: gunOnce(1), depoId: 'd-ana', satisPersoneliId: 'sp-p2',
        satirlar: [{ urunId: 'u5', miktar: 200, birimFiyat: 2.4, iskontoOrani: 0, kdvOrani: 20 }] },
      { evrakTuru: 'iade', cariId: 'c3', tarih: gunOnce(1), depoId: 'd-ana', iadeNedeniId: 'sp-n1', iadeFaturaNo: ilk?.no ?? null, iadeFaturaTarihi: ilk?.tarih ?? null,
        aciklama: 'Ezik gelen ekmekler', satirlar: [{ urunId: 'u2', miktar: 40, birimFiyat: 6.2, iskontoOrani: 5, kdvOrani: 1 }] },
    ];
    for (const g of ornekler) { try { satisKes('f-merkez', g); } catch { /* örnek veri eksikse atla */ } }
  };

  /** Maliyet analizinde reçeteli menünün görünmesi için örnek restoran satışı (bir kez). */
  const maliyetOrnekKur = () => {
    if (!d.cariler.some((c) => c.id === 'c4') || d.faturalar.some((f) => f.firmaId === 'f-merkez' && f.satirlar.some((x) => x.urunId === 'u7'))) return false;
    try {
      // Menü mutfakta reçeteden hazırlanır: satılan kadar giriş, sonra satış (menü stoğu sıfırda kalır).
      d.hareketler.push({ id: yeniId(), firmaId: 'f-merkez', depoId: 'd-ana', urunId: 'u7', tur: 'giris', yon: 1, miktar: 60, tarih: `${gunOnce(1)}T08:00:00`,
        birimMaliyet: null, lotNo: null, skt: null, belgeNo: null, aciklama: 'Mutfak üretimi (reçeteden)' });
      satisKes('f-merkez', { evrakTuru: 'toptan', cariId: 'c4', tarih: gunOnce(1), depoId: 'd-ana', aciklama: 'Kurumsal burger menü siparişi',
        satirlar: [{ urunId: 'u7', miktar: 60, birimFiyat: 259.09, iskontoOrani: 0, kdvOrani: 10 }] });
      return true;
    } catch { return false; }
  };

  return (disApi = {
    ...lj.api,
    ...ik.api,
    ...ur.api,
    async giris(eposta, parola) {
      const k = KULLANICILAR.find((x) => x.eposta === eposta.trim().toLowerCase());
      if (!k || parola !== DEMO_PAROLA) throw hata(401, 'giris_hatali', 'E-posta veya parola hatalı.');
      oturum = k;
      try { localStorage.setItem(OTURUM, k.id); } catch { /* yok say */ }
      await bekle(null);
    },
    cikis() { oturum = undefined; try { localStorage.removeItem(OTURUM); } catch { /* yok say */ } },
    oturumVar: () => !!oturum,
    sifirla() { d = baslangic(); hareketleriEvrakla(); irsaliyeleriKur(); teklifleriKur(); stokTanimlariKur(); maliKalemleriKur(); belgeAyarlariKur(); finansKur(); yalnizMerkez(d); ornekFatura(); muh.kur(); satisKur(); satinalmaKur(); irsaliyeOrnekKur(); maliyetOrnekKur(); lj.kur(); ik.kur(); ur.kur(); kaydet(); },
    async ben(): Promise<Ben> {
      const ids = firmaIdler();
      return bekle({
        kullaniciId: oturum!.id, adSoyad: oturum!.adSoyad, eposta: oturum!.eposta, merkezYetkili: merkezMi(),
        firmalar: d.firmalar.filter((f) => ids.includes(f.id)).map((f) => ({ ...f, izinler: oturum!.izinler })),
      });
    },
    async cariler(firmaId, ara, sinif) {
      izin(firmaId, 'cari.oku');
      const a = ara?.toLocaleLowerCase('tr');
      return bekle(d.cariler
        .filter((c) => c.firmaId === firmaId && (!sinif || (c.sinif ?? 'normal') === sinif) && (!a || c.unvan.toLocaleLowerCase('tr').includes(a) || c.kod.toLocaleLowerCase('tr').includes(a) || c.vergiNo === ara))
        .sort((x, y) => x.kod.localeCompare(y.kod)).map(cariGorunum));
    },
    async cari(firmaId, cariId) {
      izin(firmaId, 'cari.oku');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      const sirali = d.cariHareketler.filter((h) => h.cariId === cariId)
        .sort((x, y) => x.tarih.localeCompare(y.tarih) || x.zaman - y.zaman);
      let t = 0;
      const hareketler = sirali.map(({ cariId: _c, zaman: _z, ...h }) => ({ ...h, bakiye: (t += h.borc - h.alacak) })).reverse();
      return bekle({ ...cariGorunum(c), hareketler });
    },
    async cariEkle(firmaId, g) {
      izin(firmaId, 'cari.yaz');
      if (d.cariler.some((c) => c.firmaId === firmaId && c.kod === g.kod)) throw hata(409, 'cakisma', 'Bu kayıt zaten var.');
      if (g.vergiNo && !/^[0-9]{10,11}$/.test(g.vergiNo)) throw hata(400, 'gecersiz_girdi', 'Vergi no 10, TC kimlik no 11 haneli olmalı.');
      grupDenetle(firmaId, g.tur, g.satisFiyatGrubuId, g.alisFiyatGrubuId);
      muh.kartHesabiDenetle(firmaId, g.muhasebeKodu); muh.baglantiDenetle(firmaId, g.muhBaglantiId, 'cari');
      const c = { id: yeniId(), firmaId, aktif: true, sinif: g.sinif ?? 'normal', ...cariAlanlari(firmaId, g) } as Durum['cariler'][number];
      d.cariler.push(c); kaydet();
      return bekle(cariGorunum(c));
    },
    async cariGuncelle(firmaId, cariId, g) {
      izin(firmaId, 'cari.yaz');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      if (g.kod !== c.kod && d.cariler.some((x) => x.firmaId === firmaId && x.kod === g.kod)) throw hata(409, 'kod_kullaniliyor', `${g.kod} kodlu başka bir cari var.`);
      if (g.vergiNo && !/^[0-9]{10,11}$/.test(g.vergiNo)) throw hata(400, 'gecersiz_girdi', 'Vergi no 10, TC kimlik no 11 haneli olmalı.');
      grupDenetle(firmaId, g.tur, g.satisFiyatGrubuId, g.alisFiyatGrubuId);
      muh.kartHesabiDenetle(firmaId, g.muhasebeKodu); muh.baglantiDenetle(firmaId, g.muhBaglantiId, 'cari');
      const yeni = cariAlanlari(firmaId, g);
      const bagli = yeni.kart.bagliCariId;
      if (bagli === cariId) throw hata(400, 'gecersiz_girdi', 'Cari kendisine bağlanamaz.');
      if (bagli && !d.cariler.some((x) => x.id === bagli && x.firmaId === firmaId)) throw hata(400, 'gecersiz_girdi', 'Bağlı olduğu cari bulunamadı.');
      Object.assign(c, yeni); kaydet();
      return bekle(cariGorunum(c));
    },
    async cariHareketEkle(firmaId, cariId, g) {
      izin(firmaId, 'cari.yaz');
      const cr = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!cr) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      if (!cr.aktif) throw hata(409, 'pasif', 'Pasif cariye hareket girilemez. Önce cariyi aktif edin.');
      if (cr.sinif === 'aday') throw hata(409, 'aday', 'Cari adayına hareket girilemez. Önce cari hesaba dönüştürün.');
      if ((g.borc > 0) === (g.alacak > 0)) throw hata(400, 'gecersiz_girdi', 'Borç veya alacaktan yalnızca biri girilmeli.');
      const h = { id: yeniId(), cariId, tarih: g.tarih || gunOnce(0), belgeTuru: g.belgeTuru, belgeNo: g.belgeNo || null,
        aciklama: g.aciklama || null, borc: g.borc, alacak: g.alacak, vade: g.vade || null, zaman: Date.now() };
      d.cariHareketler.push(h);
      muh.otomatik(firmaId, 'cari', h.id);
      kaydet();
      const { cariId: _c, zaman: _z, ...r } = h;
      return bekle(r);
    },
    async cariAktiflik(firmaId, cariId, aktif) {
      izin(firmaId, 'cari.yaz');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      if (c.aktif !== aktif && !aktif) {
        const b = cariBakiye(cariId);
        if (Math.round(b * 100) !== 0) {
          const tutar = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(b));
          throw hata(409, 'bakiye_var', `${c.kod} carinin ${tutar} TL ${b > 0 ? 'borç' : 'alacak'} bakiyesi var; pasife alınamaz. Önce tahsilat, ödeme ya da düzeltme fişiyle sıfıra çekin.`);
        }
        const acik = d.siparisler.filter((x) => x.cariId === cariId && ['taslak', 'onaylandi', 'kismi'].includes(x.durum));
        if (acik.length) throw hata(409, 'acik_siparis', `${c.kod} carinin ${acik.length} açık siparişi var (${acik[0].no}${acik.length > 1 ? ' ve diğerleri' : ''}); önce tamamlayın ya da iptal edin.`);
      }
      c.aktif = aktif; kaydet();
      return bekle({ id: cariId, aktif });
    },
    async urunler(firmaId) {
      izin(firmaId, 'stok.oku');
      return bekle(d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId)
        .sort((x, y) => x.kod.localeCompare(y.kod))
        .map(({ firmaVerisi: fv, ...u }) => {
          const hs = d.hareketler.filter((h) => h.urunId === u.id && h.firmaId === firmaId);
          const a = fv[firmaId]?.fiyatAyar;
          return { ...u, barkod: u.barkod || null, toplamStok: hs.reduce((t, h) => t + h.yon * h.miktar, 0), hareketVar: hs.length > 0,
            satisFiyati: a?.satisFiyati ?? null, alisFiyati: a?.alisFiyati ?? null };
        }));
    },
    async urun(firmaId, id) {
      izin(firmaId, 'stok.oku');
      return bekle(kartOku(firmaId, gorunurUrun(firmaId, id)));
    },
    async urunEkle(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      const k = { ...bosKart(), ...g };
      if (k.ortak && (!merkezMi() || d.firmalar.find((f) => f.id === firmaId)?.tur !== 'merkez')) {
        throw hata(403, 'yasak', 'Ortak ürünü yalnızca merkez, merkez firmasında tanımlar.');
      }
      if (d.urunler.some((u) => u.sahipFirmaId === firmaId && u.kod === k.kod)) throw hata(409, 'cakisma', 'Bu kayıt zaten var.');
      const u = yeniDemoUrun(yeniId(), firmaId, { ortak: k.ortak });
      urunKisminiYaz(u, k);
      firmaKisminiYaz(firmaId, u, k);
      d.urunler.push(u); kaydet();
      return bekle(kartOku(firmaId, u));
    },
    async dokumanYukle(firmaId, urunId, g) {
      izin(firmaId, 'stok.yaz');
      gorunurUrun(firmaId, urunId);
      const boyut = Math.floor(g.icerik.length * 3 / 4);
      if (boyut > 1024 * 1024) throw hata(400, 'gecersiz_girdi', 'Önizlemede dosya en fazla 1 MB olabilir (tarayıcıda saklanıyor).');
      if (g.ortak && !(merkezMi() && d.firmalar.find((f) => f.id === firmaId)?.tur === 'merkez')) throw hata(403, 'yasak', 'Bu işlem için yetkiniz yok.');
      d.dokumanlar ??= [];
      if (g.kapak) for (const x of d.dokumanlar) if (x.urunId === urunId && x.firmaId === firmaId) x.kapak = false;
      const n = new Date();
      const x = { id: yeniId(), firmaId, urunId, ad: g.ad, tur: g.tur, boyut, kapak: !!g.kapak, ortak: !!g.ortak, bizim: true,
        zaman: `${gunOnce(0)}T${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`, veri: g.icerik };
      d.dokumanlar.push(x);
      try { localStorage.setItem(ANAHTAR, JSON.stringify(d)); } catch {
        d.dokumanlar.pop();
        throw hata(400, 'gecersiz_girdi', 'Tarayıcı depolama alanı doldu; daha küçük bir dosya deneyin.');
      }
      const { firmaId: _f, urunId: _u, veri: _v, ...donus } = x;
      return bekle(donus);
    },
    async dokumanIndir(firmaId, urunId, dokId) {
      izin(firmaId, 'stok.oku');
      const x = (d.dokumanlar ?? []).find((y) => y.id === dokId && y.urunId === urunId && (y.firmaId === firmaId || y.ortak));
      if (!x) throw hata(404, 'bulunamadi', 'Döküman bulunamadı.');
      const ham = atob(x.veri);
      return new Blob([Uint8Array.from(ham, (c) => c.charCodeAt(0))], { type: x.tur });
    },
    async dokumanSil(firmaId, urunId, dokId) {
      izin(firmaId, 'stok.yaz');
      const i = (d.dokumanlar ?? []).findIndex((y) => y.id === dokId && y.urunId === urunId && y.firmaId === firmaId);
      if (i < 0) throw hata(404, 'bulunamadi', 'Döküman bulunamadı.');
      d.dokumanlar!.splice(i, 1); kaydet();
      return bekle(undefined);
    },
    async urunGuncelle(firmaId, id, g) {
      izin(firmaId, 'stok.yaz');
      const u = gorunurUrun(firmaId, id);
      if (g.guncelleme && g.guncelleme !== u.guncelleme) {
        throw hata(409, 'eski_surum', 'Kart siz açtıktan sonra başka biri tarafından değiştirildi. Yenileyip tekrar deneyin.');
      }
      const yedek = structuredClone(u);
      try {
        if (duzenlenebilir(firmaId, u)) {
          if (d.urunler.some((x) => x.id !== id && x.sahipFirmaId === u.sahipFirmaId && x.kod === g.kod)) throw hata(409, 'cakisma', 'Bu kayıt zaten var.');
          if (u.aktif && !g.aktif) pasifEngeli(u);
          urunKisminiYaz(u, g);
        }
        firmaKisminiYaz(firmaId, u, g);
      } catch (e) {
        // Sunucudaki işlem gibi ya hep ya hiç: yarım kalan değişiklik geri alınır.
        Object.assign(u, yedek);
        throw e;
      }
      kaydet();
      return bekle(kartOku(firmaId, u));
    },
    async depolar(firmaId) {
      izin(firmaId, 'stok.oku');
      return bekle(d.depolar.filter((x) => x.firmaId === firmaId).sort((x, y) => x.kod.localeCompare(y.kod)).map(({ firmaId: _f, ...x }) => ({
        ...x, subeAdi: d.subeler.find((s) => s.id === x.subeId)?.ad ?? null,
        urunSayisi: d.urunler.filter((u) => bakiye(x.id, u.id) > 0).length,
      })));
    },
    async depoEkle(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      if (d.depolar.some((x) => x.firmaId === firmaId && x.kod === g.kod)) throw hata(409, 'cakisma', 'Bu kayıt zaten var.');
      const x = { id: yeniId(), firmaId, kod: g.kod, ad: g.ad, aktif: true, subeId: g.subeId || null };
      d.depolar.push(x); kaydet();
      return bekle({ ...x, urunSayisi: 0 });
    },
    async subeler(firmaId) {
      izin(firmaId, 'sube.oku');
      return bekle(d.subeler.filter((s) => s.firmaId === firmaId).map(({ firmaId: _f, ...s }) => s));
    },
    async stok(firmaId, depoId) {
      izin(firmaId, 'stok.oku');
      const sonuc = d.depolar.filter((x) => x.firmaId === firmaId && (!depoId || x.id === depoId)).flatMap((x) =>
        d.urunler.filter((u) => d.hareketler.some((h) => h.depoId === x.id && h.urunId === u.id)).map((u) => {
          const miktar = bakiye(x.id, u.id);
          return { depoId: x.id, depoAdi: x.ad, urunId: u.id, urunKodu: u.kod, urunAdi: u.ad, birim: u.birim,
            miktar, kritikStok: u.kritikStok, kritik: u.kritikStok > 0 && miktar <= u.kritikStok };
        }));
      return bekle(sonuc);
    },
    async stokHareketleri(firmaId, f) {
      izin(firmaId, 'stok.oku');
      return bekle(d.hareketler
        .filter((h) => h.firmaId === firmaId && (!f?.depoId || h.depoId === f.depoId) && (!f?.urunId || h.urunId === f.urunId)
          && (!f?.baslangic || h.tarih.slice(0, 10) >= f.baslangic) && (!f?.bitis || h.tarih.slice(0, 10) <= f.bitis) && (f?.lotlu !== '1' || !!h.lotNo))
        .sort((x, y) => y.tarih.localeCompare(x.tarih)).slice(0, Number(f?.limit ?? 200))
        .map(({ firmaId: _f, evrakId: _e, siparisId: _s, sevkiyatId: _v, irsaliyeId: _i, zaman: _z, ...h }) => {
          const u = d.urunler.find((x) => x.id === h.urunId)!;
          return { ...h, depoAdi: d.depolar.find((x) => x.id === h.depoId)!.ad, urunAdi: u.ad, urunKodu: u.kod, birim: u.birim };
        }));
    },
    async stokTanimlari(firmaId, tur) {
      izin(firmaId, 'stok.oku');
      const alan = (STOK_TANIM_TURLERI[tur] as { urunAlani?: string }).urunAlani;
      const urunler = d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId);
      const deger = (u: DemoUrun) => (alan ? ((u as unknown as Record<string, string | null>)[alan] ?? '') : '');
      const kayitlar = (d.stokTanimlari ?? []).filter((t) => t.firmaId === firmaId && t.tur === tur)
        .sort((a, b) => Number(b.aktif) - Number(a.aktif) || a.kod.localeCompare(b.kod))
        .map(({ firmaId: _f, ...t }) => ({ ...t, kullanim: alan ? urunler.filter((u) => deger(u).toLocaleLowerCase('tr') === t.ad.toLocaleLowerCase('tr')).length : null }));
      const tanimli = new Set(kayitlar.map((t) => t.ad.toLocaleLowerCase('tr')));
      const say = new Map<string, number>();
      if (alan) for (const u of urunler) { const v = deger(u); if (v && !tanimli.has(v.toLocaleLowerCase('tr'))) say.set(v, (say.get(v) ?? 0) + 1); }
      return bekle({ kayitlar, tanimsiz: [...say].map(([ad, sayi]) => ({ ad, sayi })).sort((a, b) => a.ad.localeCompare(b.ad, 'tr')) });
    },
    async stokTanimKaydet(firmaId, g, id) {
      izin(firmaId, 'stok.yaz');
      const kod = g.kod.trim(); const ad = g.ad.trim();
      if (!kod || !ad) throw hata(400, 'gecersiz_girdi', 'Kod ve ad girilmeli.');
      if (kod.length > 20 || ad.length > 100) throw hata(400, 'gecersiz_girdi', 'Kod en çok 20, ad en çok 100 karakter olabilir.');
      const { ek, hata: ekHata } = tanimEkiniDogrula(g.tur, g.ek ?? undefined);
      if (ekHata) throw hata(400, 'gecersiz', ekHata);
      d.stokTanimlari ??= [];
      const k = (x: string) => x.toLocaleLowerCase('tr');
      const cakisan = d.stokTanimlari.find((x) => x.firmaId === firmaId && x.tur === g.tur && x.id !== id && (k(x.kod) === k(kod) || k(x.ad) === k(ad)));
      if (cakisan) throw hata(409, 'cakisma', `${cakisan.kod} kodlu "${cakisan.ad}" zaten var.`);
      let t = id ? d.stokTanimlari.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !t) throw hata(404, 'bulunamadi', 'Tanım bulunamadı.');
      const alan = (STOK_TANIM_TURLERI[g.tur] as { urunAlani?: string }).urunAlani;
      if (t && alan && t.ad !== ad) {
        for (const u of d.urunler) {
          const r = u as unknown as Record<string, string | null>;
          if (u.sahipFirmaId === firmaId && duzenlenebilir(firmaId, u) && r[alan] && k(r[alan]!) === k(t.ad)) r[alan] = ad;
        }
      }
      if (!t) { t = { id: yeniId(), firmaId, tur: g.tur, kod, ad, aciklama: g.aciklama?.trim() || null, ek, aktif: g.aktif }; d.stokTanimlari.push(t); }
      else Object.assign(t, { kod, ad, aciklama: g.aciklama?.trim() || null, ek, aktif: g.aktif });
      kaydet();
      const { firmaId: _f, ...v } = t;
      return bekle({ ...v, kullanim: null });
    },
    async stokTanimSil(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      const i = (d.stokTanimlari ?? []).findIndex((x) => x.id === id && x.firmaId === firmaId);
      if (i < 0) throw hata(404, 'bulunamadi', 'Tanım bulunamadı.');
      const t = d.stokTanimlari![i];
      const alan = (STOK_TANIM_TURLERI[t.tur] as { urunAlani?: string }).urunAlani;
      if (alan) {
        const n = d.urunler.filter((u) => (u.ortak || u.sahipFirmaId === firmaId)
          && ((u as unknown as Record<string, string | null>)[alan] ?? '').toLocaleLowerCase('tr') === t.ad.toLocaleLowerCase('tr')).length;
        if (n) throw hata(409, 'kullanimda', `"${t.ad}" ${n} stok kartında kullanılıyor; önce kartlardan kaldırın ya da pasife alın.`);
      }
      d.stokTanimlari!.splice(i, 1); kaydet();
      await bekle(null);
    },
    async stokTanimAktar(firmaId, tur) {
      izin(firmaId, 'stok.yaz');
      const l = await this.stokTanimlari(firmaId, tur);
      let sira = l.kayitlar.length;
      for (const x of l.tanimsiz) {
        let kod = '';
        do { sira += 1; kod = String(sira).padStart(3, '0'); } while (d.stokTanimlari!.some((t) => t.firmaId === firmaId && t.tur === tur && t.kod === kod));
        d.stokTanimlari!.push({ id: yeniId(), firmaId, tur, kod, ad: x.ad, aciklama: null, ek: {}, aktif: true });
      }
      kaydet();
      return bekle({ eklenen: l.tanimsiz.length });
    },
    async partiler(firmaId, f) {
      izin(firmaId, 'stok.oku');
      const m = new Map<string, StokParti>();
      const bugun = gunOnce(0);
      for (const h of d.hareketler) {
        if (h.firmaId !== firmaId || !h.lotNo || (f?.depoId && h.depoId !== f.depoId) || (f?.urunId && h.urunId !== f.urunId)) continue;
        const a = `${h.depoId}|${h.urunId}|${h.lotNo}|${h.skt ?? ''}`;
        let p = m.get(a);
        if (!p) {
          const u = d.urunler.find((x) => x.id === h.urunId)!;
          p = { urunId: u.id, urunKodu: u.kod, urunAdi: u.ad, birim: u.birim, depoId: h.depoId, depoAdi: d.depolar.find((x) => x.id === h.depoId)!.ad,
            lotNo: h.lotNo, skt: h.skt, miktar: 0, ilkTarih: h.tarih, sonTarih: h.tarih, hareketSayisi: 0,
            kalanGun: h.skt ? Math.round((Date.parse(h.skt) - Date.parse(bugun)) / 864e5) : null };
          m.set(a, p);
        }
        p.miktar += h.yon * h.miktar; p.hareketSayisi += 1;
        if (h.tarih < p.ilkTarih) p.ilkTarih = h.tarih;
        if (h.tarih > p.sonTarih) p.sonTarih = h.tarih;
      }
      return bekle([...m.values()].filter((p) => f?.bitenler === '1' || Math.abs(p.miktar) > 1e-9)
        .sort((a, b) => (a.skt ?? '9999').localeCompare(b.skt ?? '9999') || a.urunKodu.localeCompare(b.urunKodu)));
    },
    async fiyatListesi(firmaId, tur) {
      izin(firmaId, 'stok.oku');
      return bekle(d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId).sort((a, b) => a.kod.localeCompare(b.kod)).map((u): FiyatListesiSatiri => {
        const fv = u.firmaVerisi[firmaId];
        const a = fv?.fiyatAyar;
        return {
          urunId: u.id, urunKodu: u.kod, urunAdi: u.ad, birim: u.birim, aktif: u.aktif, kdvOrani: tur === 'satis' ? u.kdvOrani : (u.alisKdv ?? u.kdvOrani),
          kategori1: u.kategori1 ?? null, marka: u.marka ?? null,
          fiyat: (tur === 'satis' ? a?.satisFiyati : a?.alisFiyati) ?? null, paraBirimi: (tur === 'satis' ? a?.satisDoviz : a?.alisDoviz) ?? 'TRY',
          kdvDahil: (tur === 'satis' ? a?.satisKdvDahil : a?.alisKdvDahil) ?? false, iskonto: (tur === 'satis' ? a?.satisIskonto : a?.alisIskonto) ?? 0,
          grupFiyatlari: (fv?.fiyatlar ?? []).filter((x) => x.tur === tur).map((x) => ({
            grup: x.fiyatGrubuId ? d.fiyatGruplari.find((g) => g.id === x.fiyatGrubuId)?.ad ?? x.liste : 'Genel', birim: x.birim, minMiktar: x.minMiktar ?? 1,
            fiyat: x.fiyat, paraBirimi: x.paraBirimi, baslangic: x.baslangic ?? null, bitis: x.bitis ?? null })),
        };
      }));
    },
    async stokEslestirme(firmaId) {
      izin(firmaId, 'stok.oku');
      const eslesmeler = d.urunler.flatMap((u) => (u.firmaVerisi[firmaId]?.tedarikciler ?? []).map((t, i) => {
        const c = d.cariler.find((x) => x.id === t.cariId);
        return { id: `${u.id}-${i}`, urunId: u.id, urunKodu: u.kod, urunAdi: u.ad, cariId: t.cariId, cariKodu: c?.kod ?? '', cariUnvan: c?.unvan ?? '',
          tedarikciKodu: t.tedarikciUrunKodu ?? null, fiyat: t.fiyat ?? null, tedarikGun: t.tedarikGun, varsayilan: t.varsayilan };
      })).sort((a, b) => a.cariUnvan.localeCompare(b.cariUnvan, 'tr') || a.urunKodu.localeCompare(b.urunKodu));
      const say = new Map<string, StokEslestirmeEksik>();
      for (const s of d.siparisler) {
        if (s.firmaId !== firmaId || s.tur !== 'satinalma' || s.durum === 'iptal') continue;
        for (const x of s.satirlar) {
          if (eslesmeler.some((e) => e.urunId === x.urunId && e.cariId === s.cariId && e.tedarikciKodu)) continue;
          const a = `${x.urunId}|${s.cariId}`;
          const v = say.get(a) ?? { urunId: x.urunId, urunKodu: x.urunKodu, urunAdi: x.urunAdi, cariId: s.cariId, cariUnvan: s.cariUnvan, siparisSayisi: 0 };
          v.siparisSayisi += 1; say.set(a, v);
        }
      }
      return bekle({ eslesmeler, eksikler: [...say.values()].sort((a, b) => b.siparisSayisi - a.siparisSayisi) });
    },
    async maliAnaliz(firmaId, q: MaliAnalizSorgusu) {
      izin(firmaId, 'cari.oku');
      const tarih = q.tarih || gunOnce(0);
      const cariler = d.cariler.filter((c) => c.firmaId === firmaId);
      const stokIzni = oturum!.izinler.includes('*') || oturum!.izinler.includes('stok.oku');
      let stok = null;
      if (stokIzni) {
        const env = await this.stokEnvanteri(firmaId, { tarih, maliyet: q.maliyet ?? 'ortalama', aktiflik: 'tumu' });
        stok = env.satirlar.map((x) => ({ hesapTuru: x.hesapTuru, kategori: x.kategori,
          tutar: (q.maliyet === 'sonAlis' ? x.sonAlisTutar : x.ortalamaTutar) ?? 0 }));
      }
      return bekle(maliAnalizHesapla({
        tarih,
        cariler: cariler.map((c) => ({ id: c.id, kod: c.kod, unvan: c.unvan, tur: c.tur })),
        cariHareketler: d.cariHareketler.filter((h) => cariler.some((c) => c.id === h.cariId)).map((h) => ({ cariId: h.cariId, tarih: h.tarih, borc: h.borc, alacak: h.alacak })),
        faturalar: d.faturalar.filter((f) => f.firmaId === firmaId).map((f) => ({ yon: f.yon, tip: f.tip, tarih: f.tarih, kdvToplam: f.kdvToplam, durum: f.durum })),
        stok,
        elle: (d.maliKalemler ?? []).filter((x) => x.firmaId === firmaId),
        cariBas: q.cariBas, cariBit: q.cariBit,
      }));
    },
    async maliyetAyari(firmaId) {
      izin(firmaId, 'stok.oku');
      return bekle({ ...VARSAYILAN_MALIYET_AYARI, ...d.maliyetAyarlari?.[firmaId] });
    },
    async maliyetAyariKaydet(firmaId, a) {
      izin(firmaId, 'stok.yaz');
      const h = maliyetAyariHatasi(a);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      d.maliyetAyarlari = { ...d.maliyetAyarlari, [firmaId]: { ...a } };
      kaydet();
      return bekle({ ...a });
    },
    async maliyetAnalizi(firmaId, q) {
      izin(firmaId, 'stok.oku');
      const bitis = q.bitis || gunOnce(0);
      const baslangic = q.baslangic || `${bitis.slice(0, 7)}-01`;
      if (baslangic > bitis) throw hata(400, 'gecersiz_girdi', 'Başlangıç tarihi bitişten sonra olamaz.');
      const ayar = { ...VARSAYILAN_MALIYET_AYARI, ...d.maliyetAyarlari?.[firmaId], ...(q.yontem ? { yontem: q.yontem } : {}) };
      const urunler = d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId);
      const gorunen = new Set(urunler.map((u) => u.id));
      return bekle(maliyetHesapla({
        baslangic, bitis, ayar,
        urunler: urunler.map((u) => {
          const a = { ...bosFiyatAyar(), ...u.firmaVerisi[firmaId]?.fiyatAyar };
          return { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, kategori: u.kategori1 ?? null, hesapTuru: u.hesapTuru ?? null,
            standart: a.alisDoviz === 'TRY' ? a.alisFiyati ?? null : null, hedefMarj: a.hedefKarlilik ?? null };
        }),
        hareketler: d.hareketler.filter((h) => h.firmaId === firmaId && h.tur !== 'transfer' && gorunen.has(h.urunId)).map((h, i) => ({
          urunId: h.urunId, tarih: h.tarih.slice(0, 10), sira: h.zaman ?? i, yon: h.yon, miktar: h.miktar, birimMaliyet: h.birimMaliyet ?? null,
          alis: h.yon === 1 && (ALIS_HAREKETLERI as readonly string[]).includes(h.tur) })),
        satislar: d.faturalar.filter((f) => f.firmaId === firmaId && f.yon === 'satis' && f.durum !== 'iptal' && f.tarih >= baslangic && f.tarih <= bitis)
          .flatMap((f) => f.satirlar.map((x) => {
            const u = d.urunler.find((y) => y.id === x.urunId);
            const carpan = u && x.birim !== u.birim ? u.birimler?.find((b) => b.birim === x.birim)?.carpan ?? 1 : 1;
            return { faturaId: f.id, faturaNo: f.no, tarih: f.tarih, cariId: f.cariId, cariAd: f.cariUnvan, urunId: x.urunId,
              miktar: x.miktar * carpan, tutar: x.tutar, iade: f.tip === 'IADE' };
          })),
        bilesenler: urunler.flatMap((u) => u.bilesenler.map((b) => ({ urunId: u.id, bilesenId: b.bilesenId, miktar: b.miktar }))),
      }));
    },
    async maliKalemleriKaydet(firmaId, kalemler: MaliKalemGirdisi[]) {
      izin(firmaId, 'cari.yaz');
      if (kalemler.some((k) => !MALI_KALEM_KODLARI.includes(k.kod) || !Number.isFinite(k.tutar))) throw hata(400, 'gecersiz_girdi', 'Geçersiz kalem.');
      d.maliKalemler ??= [];
      for (const k of kalemler) {
        d.maliKalemler = d.maliKalemler.filter((x) => !(x.firmaId === firmaId && x.kod === k.kod));
        if (k.tutar !== 0) d.maliKalemler.push({ firmaId, kod: k.kod, tutar: Math.round(k.tutar * 100) / 100, aciklama: k.aciklama?.trim() || null });
      }
      kaydet();
      await bekle(undefined);
    },
    async urunTopluGuncelle(firmaId, urunIdler, alanlar: TopluGuncellemeAlanlari) {
      izin(firmaId, 'stok.yaz');
      const tanimli = Object.entries(alanlar).filter(([, v]) => v !== undefined);
      if (!tanimli.length) throw hata(400, 'gecersiz_girdi', 'Değiştirilecek en az bir alan seçin.');
      let guncellenen = 0;
      for (const id of urunIdler) {
        const u = d.urunler.find((x) => x.id === id);
        if (!u || u.sahipFirmaId !== firmaId || !duzenlenebilir(firmaId, u)) continue;
        for (const [k, v] of tanimli) (u as unknown as Record<string, unknown>)[k] = v === '' ? null : v;
        u.guncelleme = String(Date.now());
        guncellenen += 1;
      }
      kaydet();
      return bekle({ guncellenen, atlanan: urunIdler.length - guncellenen });
    },
    async stokHareketEkle(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      firmaDeposu(firmaId, g.depoId); gorunurUrun(firmaId, g.urunId);
      if (!(g.miktar > 0)) throw hata(400, 'gecersiz_girdi', 'Miktar sıfırdan büyük olmalı.');
      const yon = ['acilis', 'giris', 'sayim_fazlasi'].includes(g.tur) ? 1 : -1;
      const sonuc = islem(() => {
        const ev = evrakAc(firmaId, { tur: g.tur.startsWith('sayim') ? 'sayim' : g.tur as EvrakTuru, depoId: g.depoId, belgeNo: g.belgeNo, aciklama: g.aciklama });
        const bakiyeSonra = hareketYaz(firmaId, { depoId: g.depoId, urunId: g.urunId, tur: g.tur, yon, miktar: g.miktar, evrakId: ev.id,
          birimMaliyet: g.birimMaliyet ?? null, lotNo: g.lotNo || null, skt: g.skt || null, belgeNo: g.belgeNo || null, aciklama: g.aciklama || null });
        return { bakiye: bakiyeSonra, evrakId: ev.id, evrakNo: ev.no };
      });
      kaydet();
      return bekle(sonuc);
    },
    async transfer(firmaId, g) {
      izin(firmaId, 'stok.yaz');
      firmaDeposu(firmaId, g.kaynakDepoId); firmaDeposu(firmaId, g.hedefDepoId); gorunurUrun(firmaId, g.urunId);
      if (g.kaynakDepoId === g.hedefDepoId) throw hata(400, 'gecersiz_girdi', 'Kaynak ve hedef depo aynı olamaz.');
      const sonuc = islem(() => {
        const ev = evrakAc(firmaId, { tur: 'transfer', depoId: g.kaynakDepoId, hedefDepoId: g.hedefDepoId, aciklama: g.aciklama });
        const ortak = { urunId: g.urunId, tur: 'transfer' as const, miktar: g.miktar, birimMaliyet: null, lotNo: null, skt: null, belgeNo: null, aciklama: g.aciklama || null, evrakId: ev.id };
        hareketYaz(firmaId, { ...ortak, depoId: g.kaynakDepoId, yon: -1 });
        hareketYaz(firmaId, { ...ortak, depoId: g.hedefDepoId, yon: 1 });
        return { evrakId: ev.id, evrakNo: ev.no };
      });
      kaydet();
      return bekle(sonuc);
    },
    async raporCalistir(t) {
      const h = raporTanimiDenetle(t);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      return bekle(raporuBellekteCalistir(t, raporKayitlari(t)));
    },
    async alanDegerleri(t, alan) {
      const kayitlar = raporKayitlari(t);
      return bekle([...new Set(kayitlar.map((k) => k[alan]).filter((v) => v != null).map(String))].sort((a, b) => a.localeCompare(b, 'tr')).slice(0, 200));
    },
    async raporlar() {
      firmaIdler();
      return bekle((d.raporlar ?? []).filter((r) => r.olusturan === oturum!.id || r.paylasim === 'ag')
        .map(({ olusturan, ...r }) => ({ ...r, benim: olusturan === oturum!.id })).sort((a, b) => a.ad.localeCompare(b.ad, 'tr')));
    },
    async raporKaydet(g) {
      firmaIdler();
      if (g.paylasim === 'ag' && !merkezMi()) throw hata(403, 'yasak', 'Ağ geneline yalnızca merkez paylaşabilir.');
      const { firmaIdler: _f, ...tanim } = g.tanim;
      const r = { id: yeniId(), ad: g.ad, tanim: tanim as RaporTanimi, paylasim: g.paylasim, benim: true, olusturan: oturum!.id, olusturanAdi: oturum!.adSoyad };
      d.raporlar = [...(d.raporlar ?? []), r]; kaydet();
      const { olusturan: _o, ...don } = r;
      return bekle(don);
    },
    async raporSil(id) {
      const r = d.raporlar?.find((x) => x.id === id && x.olusturan === oturum?.id);
      if (!r) throw hata(404, 'bulunamadi', 'Rapor bulunamadı.');
      d.raporlar = d.raporlar!.filter((x) => x !== r); kaydet();
      await bekle(null);
    },
    /**
     * Önizlemede model çağrılmaz: istek anahtar kelimelerle hazır raporlardan
     * birine ya da kritik stok listesine eşlenir ve yanıt bunu açıkça söyler.
     */
    async ajanSor(mesaj) {
      firmaIdler();
      const m = mesaj.toLocaleLowerCase('tr');
      const var_ = (...k: string[]) => k.some((x) => m.includes(x));
      const hazir = (ad: string) => HAZIR_RAPORLAR.find((h) => h.ad === ad)!;
      const adimlar: AjanAdimi[] = [];
      let yanit: string;
      let raporOnerisi: AjanYaniti['raporOnerisi'];
      let stokUyarilari: StokUyarisi[] | undefined;
      if (var_('kritik', 'azal', 'bit', 'sipariş', 'eksik')) {
        stokUyarilari = raporKayitlari({ veriSeti: 'anlik_stok', satirlar: [], sutunlar: [], degerler: ['miktar'], filtreler: [], gorunum: 'tablo' })
          .filter((k) => k.durum === 'Kritik')
          .map((k) => ({ firma: k.firma, depo: k.depo, urunKodu: k.urunKodu, urun: k.urun, birim: k.birim, miktar: k.miktar,
            kritikStok: d.urunler.find((u) => u.kod === k.urunKodu)!.kritikStok }) as StokUyarisi);
        adimlar.push({ ajan: 'stok', tur: 'arac', ad: 'kritik_stoklar', ozet: `${stokUyarilari.length} kalem` });
        yanit = stokUyarilari.length
          ? `Kritik seviyede ${stokUyarilari.length} kalem var:\n${stokUyarilari.map((u) => `• ${u.urun} (${u.depo}): ${u.miktar} ${u.birim}, kritik seviye ${u.kritikStok}`).join('\n')}`
          : 'Kritik seviyede ürün yok.';
      } else {
        const sec = var_('fire', 'zayi') ? 'Ürün bazında fire'
          : var_('cari', 'bakiye', 'borç', 'alacak', 'müşteri', 'tedarikçi') ? 'Cari bakiyeleri'
          : var_('günlük', 'tüketim', 'çıkış', 'trend') ? 'Günlük stok çıkışı'
          : var_('firma', 'şube', 'franchise', 'karşılaştır') && merkezMi() ? 'Firmalara göre stok (merkez)'
          : var_('stok', 'depo', 'ürün', 'rapor') ? 'Depo bazında anlık stok' : undefined;
        if (sec) {
          const h = hazir(sec);
          raporOnerisi = { baslik: h.ad, aciklama: 'Önizlemede hazır şablonlardan seçildi.', tanim: h.tanim };
          adimlar.push({ ajan: 'raporlama', tur: 'arac', ad: 'rapor_onerisi_sun', ozet: h.ad });
          yanit = `"${h.ad}" raporunu hazırladım. Tasarımcıda açıp alanları sürükleyerek değiştirebilirsiniz.`;
        } else {
          yanit = 'Size raporlar hazırlayabilir, kritik stokları ve sipariş ihtiyacını söyleyebilirim. Örneğin "ürün bazında fire raporu" ya da "hangi ürünler kritik seviyede?" diye sorun.';
        }
      }
      adimlar.push({ ajan: 'orkestrator', tur: 'yanit', ozet: yanit.slice(0, 200) });
      await new Promise((r) => setTimeout(r, 500));
      return bekle({ calismaId: yeniId(), yanit, raporOnerisi, stokUyarilari, adimlar, kullanim: { giris: 0, cikis: 0 }, onizleme: true });
    },
    async teklifler(firmaId, f) {
      izin(firmaId, 'siparis.oku');
      return bekle((d.teklifler ?? []).filter((x) => x.firmaId === firmaId && (!f?.durum || x.durum === f.durum) && (!f?.cariId || x.cariId === f.cariId))
        .sort((a, b) => b.tarih.localeCompare(a.tarih) || b.sira - a.sira)
        .map((x) => { const { satirlar: _s, epostalar: _e, ...r } = teklifDisari(x); return r; }));
    },
    async belgeAyarlari(firmaId) {
      izin(firmaId, 'siparis.oku');
      return bekle({ ...belgeAyari(firmaId) });
    },
    async belgeAyarlariKaydet(firmaId, a: BelgeAyarlari) {
      izin(firmaId, 'fatura.yaz');
      const t = (v: string | null) => (v && v.trim() ? v.trim() : null);
      const g: BelgeAyarlari = { logo: a.logo || null, telefon: t(a.telefon), eposta: t(a.eposta), web: t(a.web), belgeRengi: t(a.belgeRengi),
        teklifKosullari: t(a.teklifKosullari), iban: t(a.iban)?.toUpperCase() ?? null };
      const h = belgeAyarHatasi(g);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      d.belgeAyarlari = { ...d.belgeAyarlari, [firmaId]: g };
      kaydet();
      return bekle(g);
    },
    async teklif(firmaId, id) {
      izin(firmaId, 'siparis.oku');
      return bekle(teklifDisari(teklifBul(firmaId, id)));
    },
    async teklifEkle(firmaId, g) {
      izin(firmaId, 'siparis.yaz');
      const satirlar = teklifDenetle(firmaId, g);
      const tarih = g.tarih || gunOnce(0);
      const sira = Math.max(0, ...(d.teklifler ?? []).filter((x) => x.firmaId === firmaId).map((x) => x.sira)) + 1;
      const t: DemoTeklif = { id: yeniId(), firmaId, sira, no: teklifNo(Number(tarih.slice(0, 4)), sira), tarih, gecerlilikTarihi: g.gecerlilikTarihi || null,
        teslimTarihi: g.teslimTarihi || null, durum: 'taslak', aciklama: g.aciklama || null, redNedeni: null, cariId: g.cariId, depoId: g.depoId,
        siparisId: null, ...siparisToplamlari(satirlar), olusturmaZamani: new Date().toISOString(), sonucZamani: null, satirlar, epostalar: [] };
      (d.teklifler ??= []).push(t); kaydet();
      return bekle(teklifDisari(t));
    },
    async teklifGuncelle(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz');
      const t = teklifBul(firmaId, id);
      teklifAcik(t, 'düzenleme');
      const satirlar = teklifDenetle(firmaId, g);
      Object.assign(t, { cariId: g.cariId, depoId: g.depoId, tarih: g.tarih || t.tarih, gecerlilikTarihi: g.gecerlilikTarihi || null,
        teslimTarihi: g.teslimTarihi || null, aciklama: g.aciklama || null, satirlar, ...siparisToplamlari(satirlar) });
      kaydet();
      return bekle(teklifDisari(t));
    },
    async teklifGonder(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz');
      const t = teklifBul(firmaId, id);
      if (t.durum === 'iptal' || t.durum === 'reddedildi') throw hata(409, 'gecersiz_durum', 'İptal edilmiş ya da reddedilmiş teklif gönderilemez.');
      if (!epostaGecerliMi(g.kime)) throw hata(400, 'gecersiz_girdi', 'Geçerli bir e-posta adresi girin.');
      if (g.bilgi && !epostaGecerliMi(g.bilgi)) throw hata(400, 'gecersiz_girdi', 'Bilgi adresi geçersiz.');
      const f = d.firmalar.find((x) => x.id === firmaId)!;
      // Önizlemede e-posta gerçekten gönderilmez; gönderim kaydı tutulur.
      t.epostalar.unshift({ id: yeniId(), alici: g.kime.trim(), bilgi: g.bilgi?.trim() || null, konu: teklifEpostaKonusu(t, f), zaman: new Date().toISOString(), gonderen: oturum!.adSoyad });
      if (t.durum === 'taslak') t.durum = 'gonderildi';
      kaydet();
      return bekle(teklifDisari(t));
    },
    async teklifOnayla(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const t = teklifBul(firmaId, id);
      teklifAcik(t, 'onay');
      const sp = await this.siparisEkle(firmaId, {
        tur: 'satis', cariId: t.cariId, depoId: t.depoId, teslimTarihi: t.teslimTarihi ?? undefined,
        aciklama: `${t.no} numaralı tekliften${t.aciklama ? ` · ${t.aciklama}` : ''}`.slice(0, 500),
        satirlar: t.satirlar.map((x) => ({ urunId: x.urunId, miktar: x.miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskontoOrani, kdvOrani: x.kdvOrani })),
      });
      siparisBul(firmaId, sp.id).durum = 'onaylandi';
      Object.assign(t, { durum: 'onaylandi', siparisId: sp.id, sonucZamani: new Date().toISOString() });
      kaydet();
      return bekle(teklifDisari(t));
    },
    async teklifReddet(firmaId, id, neden) {
      izin(firmaId, 'siparis.yaz');
      const t = teklifBul(firmaId, id);
      teklifAcik(t, 'ret');
      Object.assign(t, { durum: 'reddedildi', redNedeni: neden?.trim() || null, sonucZamani: new Date().toISOString() });
      kaydet();
      return bekle(teklifDisari(t));
    },
    async teklifIptal(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const t = teklifBul(firmaId, id);
      teklifAcik(t, 'iptal');
      Object.assign(t, { durum: 'iptal', sonucZamani: new Date().toISOString() });
      kaydet();
      return bekle(teklifDisari(t));
    },
    async siparisler(firmaId, f) {
      izin(firmaId, 'siparis.oku');
      return bekle(d.siparisler.filter((x) => x.firmaId === firmaId && (!f?.tur || x.tur === f.tur))
        .sort((a, b) => b.tarih.localeCompare(a.tarih) || b.sira - a.sira)
        .map(({ satirlar, firmaId: _f, sira: _s, ...x }) => ({ ...x,
          teslimOrani: satirlar.reduce((t, y) => t + y.teslimMiktar, 0) / (satirlar.reduce((t, y) => t + y.miktar, 0) || 1) })));
    },
    async siparis(firmaId, id) {
      izin(firmaId, 'siparis.oku');
      const { firmaId: _f, sira: _s, ...x } = siparisBul(firmaId, id);
      const irsaliyeler = irsaliyeListesi().filter((i) => i.siparisId === id).sort((a, b) => a.tarih.localeCompare(b.tarih) || a.zaman - b.zaman)
        .map((i) => { const { satirlar: _a, faturalar: _b, ...r } = irsaliyeDisari(i); return r; });
      const tk = d.teklifler?.find((t) => t.siparisId === id);
      return bekle({ ...x, irsaliyeler, teklif: tk ? { id: tk.id, no: tk.no } : null });
    },
    async siparisEkle(firmaId, g) {
      izin(firmaId, 'siparis.yaz');
      const cari = d.cariler.find((c) => c.id === g.cariId && c.firmaId === firmaId);
      if (!cari) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      if (!(g.tur === 'satis' ? ['musteri', 'her_ikisi'] : ['tedarikci', 'her_ikisi']).includes(cari.tur)) {
        throw hata(400, 'gecersiz_girdi', g.tur === 'satis' ? 'Satış siparişi için müşteri seçilmeli.' : 'Satınalma siparişi için tedarikçi seçilmeli.');
      }
      if (g.tur === 'satis' && cari.kart?.satisDurumuPasif) throw hata(409, 'satis_pasif', `${cari.kod} carinin satış durumu pasif; teklif ve satış siparişi açılamaz.`);
      const depo = firmaDeposu(firmaId, g.depoId);
      const satirlar = fiyatliSatirlar(firmaId, cari.id, g);
      const tarih = g.tarih || gunOnce(0);
      const sira = Math.max(0, ...d.siparisler.filter((x) => x.firmaId === firmaId && x.tur === g.tur).map((x) => x.sira)) + 1;
      const sp = { id: yeniId(), firmaId, sira, tur: g.tur, no: siparisNo(g.tur, Number(tarih.slice(0, 4)), sira), tarih,
        teslimTarihi: g.teslimTarihi || null, durum: 'taslak' as const, aciklama: g.aciklama || null, cariId: cari.id, cariUnvan: cari.unvan,
        depoId: depo.id, depoAdi: depo.ad, ...siparisToplamlari(satirlar), satirlar };
      d.siparisler.push(sp); kaydet();
      const { firmaId: _f, sira: _s, ...x } = sp;
      return bekle(x);
    },
    async siparisOnayla(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const sp = siparisBul(firmaId, id);
      if (sp.durum !== 'taslak') throw hata(409, 'gecersiz_durum', 'Bu sipariş onay için uygun durumda değil.');
      sp.durum = 'onaylandi'; kaydet();
      return this.siparis(firmaId, id);
    },
    async siparisIptal(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const sp = siparisBul(firmaId, id);
      if (!['taslak', 'onaylandi'].includes(sp.durum)) throw hata(409, 'gecersiz_durum', 'Bu sipariş iptal için uygun durumda değil.');
      const acik = d.sevkiyatlar.find((x) => x.siparisId === id && ['planlandi', 'toplandi'].includes(x.durum));
      if (acik) throw hata(409, 'gecersiz_durum', `Önce ${acik.no} sevkiyatını iptal edin.`);
      sp.durum = 'iptal'; kaydet();
      return this.siparis(firmaId, id);
    },
    async siparisTeslim(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz'); izin(firmaId, 'stok.yaz');
      const sp = siparisBul(firmaId, id);
      irsaliyeYaz(firmaId, sp, { satirlar: g.satirlar, belgeNo: g.belgeNo || (sp.tur === 'satis' ? undefined : sp.no) });
      kaydet();
      return this.siparis(firmaId, id);
    },
    async siparistenIrsaliye(firmaId, siparisId, g) {
      izin(firmaId, 'siparis.yaz'); izin(firmaId, 'stok.yaz');
      const ir = irsaliyeYaz(firmaId, siparisBul(firmaId, siparisId), g);
      kaydet();
      return bekle(irsaliyeDisari(ir));
    },
    async siparissizIrsaliye(firmaId, g) {
      izin(firmaId, 'siparis.yaz'); izin(firmaId, 'stok.yaz');
      const ir = siparissizIrsaliyeYaz(firmaId, g);
      kaydet();
      return bekle(irsaliyeDisari(ir));
    },
    async irsaliyeler(firmaId, f) {
      izin(firmaId, 'siparis.oku');
      const ara = f?.ara?.trim().toLocaleLowerCase('tr');
      return bekle(irsaliyeListesi().filter((i) => i.firmaId === firmaId && (!f?.yon || i.yon === f.yon) && (!f?.evrakTuru || irsaliyeTuru(i.evrakTuru, i.yon).kod === f.evrakTuru) && (!f?.cariId || i.cariId === f.cariId)
        && (!f?.siparisId || i.siparisId === f.siparisId) && (!f?.baslangic || i.tarih >= f.baslangic) && (!f?.bitis || i.tarih <= f.bitis))
        .sort((a, b) => b.tarih.localeCompare(a.tarih) || b.zaman - a.zaman)
        .map((i) => { const { satirlar: _s, faturalar: _f, ...x } = irsaliyeDisari(i); return x; })
        .filter((x) => !f?.durum || (f.durum === 'faturalanmamis' ? x.durum === 'acik' || x.durum === 'kismi' : x.durum === f.durum))
        .filter((x) => !ara || [x.no, x.cariUnvan, x.cariKodu, x.siparisNo ?? '', x.belgeNo ?? '', x.plaka ?? ''].some((v) => v.toLocaleLowerCase('tr').includes(ara))));
    },
    async irsaliye(firmaId, id) {
      izin(firmaId, 'siparis.oku');
      return bekle(irsaliyeDisari(irsaliyeBul(firmaId, id)));
    },
    async irsaliyeIptal(firmaId, id) {
      izin(firmaId, 'siparis.yaz'); izin(firmaId, 'stok.yaz');
      const ir = irsaliyeBul(firmaId, id);
      if (ir.iptal) throw hata(409, 'gecersiz_durum', 'İrsaliye zaten iptal edilmiş.');
      if (ir.sevkiyatId) throw hata(409, 'gecersiz_durum', 'Sevkiyattan doğan irsaliye buradan iptal edilemez.');
      lj.irsaliyeIptalEngeli(ir.id);
      if (ir.satirlar.some((x) => x.faturaMiktar > 0)) throw hata(409, 'gecersiz_durum', 'Faturalanmış irsaliye iptal edilemez. Önce faturayı iade edin.');
      const sp = ir.siparisId ? siparisBul(firmaId, ir.siparisId) : undefined;
      if (irsaliyeTuru(ir.evrakTuru, ir.yon).stok === 'giris') {
        for (const x of ir.satirlar) {
          if (bakiye(ir.depoId, x.urunId) < x.miktar) throw hata(409, 'yetersiz_stok', 'Bu malın bir kısmı çıkmış; iptal stoğu eksiye düşürür.');
        }
      }
      d.hareketler = d.hareketler.filter((h) => h.irsaliyeId !== ir.id);
      if (sp) {
        for (const x of ir.satirlar) {
          const ss = sp.satirlar.find((y) => y.id === x.siparisSatirId);
          if (ss) ss.teslimMiktar = Math.max(0, ss.teslimMiktar - x.miktar);
        }
        if (sp.durum !== 'iptal') sp.durum = teslimSonrasiDurum(sp.satirlar);
      }
      ir.iptal = true;
      kaydet();
      return bekle(irsaliyeDisari(ir));
    },
    async irsaliyeBelgeXml(firmaId, id) {
      izin(firmaId, 'siparis.oku');
      const ir = irsaliyeBul(firmaId, id);
      if (!ir.xml) throw hata(404, 'bulunamadi', 'Bu irsaliyenin e-İrsaliye XML\'i yok.');
      return bekle(ir.xml);
    },
    async irsaliyelerdenFatura(firmaId, g) {
      izin(firmaId, 'fatura.yaz');
      const irs = [...new Set(g.irsaliyeIdler)].map((id) => irsaliyeBul(firmaId, id)).sort((a, b) => a.tarih.localeCompare(b.tarih) || a.zaman - b.zaman);
      if (!irs.length) throw hata(400, 'gecersiz_girdi', 'En az bir irsaliye seçin.');
      if (irs.some((i) => i.iptal)) throw hata(409, 'gecersiz_durum', 'İptal edilmiş irsaliye faturalanamaz.');
      if (new Set(irs.map((i) => i.cariId)).size > 1 || new Set(irs.map((i) => i.yon)).size > 1) {
        throw hata(400, 'gecersiz_girdi', 'Tek faturada yalnızca aynı carinin aynı yöndeki irsaliyeleri birleşir.');
      }
      const firma = d.firmalar.find((f) => f.id === firmaId)!;
      if (irs[0].yon === 'satis' && !firma.ayar) throw hata(409, 'fatura_ayari_yok', 'Önce Fatura ayarlarından adres, vergi dairesi ve fatura ön ekini girin.');
      const siparissiz = irs.filter((i) => !i.siparisId).length;
      if (siparissiz && siparissiz < irs.length) throw hata(400, 'gecersiz_girdi', 'Siparişli ve siparişsiz irsaliyeler aynı faturada birleşmez.');
      if (siparissiz) {
        const fa = siparissizIrsaliyeFaturasi(firmaId, irs, g);
        kaydet();
        return bekle(faturaDisari(fa));
      }
      if (irs[0].yon === 'alis' && !g.belgeNo) throw hata(400, 'gecersiz_girdi', 'Alış faturası için tedarikçinin fatura numarasını girin.');
      const siparisler = [...new Set(irs.map((i) => i.siparisId!))].map((sid) => siparisBul(firmaId, sid));
      const kalemler: FaturaKalemi[] = irs.flatMap((ir) => {
        const sp = siparisler.find((x) => x.id === ir.siparisId)!;
        return ir.satirlar.filter((x) => x.miktar > x.faturaMiktar)
          .map((irsS) => ({ x: sp.satirlar.find((y) => y.id === irsS.siparisSatirId)!, miktar: irsS.miktar - irsS.faturaMiktar, ir, irs: irsS }));
      });
      if (!kalemler.length) throw hata(409, 'gecersiz_durum', 'Seçilen irsaliyeler zaten faturalanmış.');
      const fa = faturaOlustur(firmaId, siparisler[0], kalemler, g, g.tarih || undefined, siparisler);
      kaydet();
      return bekle(faturaDisari(fa));
    },
    async siparisFaturala(firmaId, id, g) {
      izin(firmaId, 'fatura.yaz');
      const sp = siparisBul(firmaId, id);
      if (sp.durum === 'iptal' || sp.durum === 'taslak') throw hata(409, 'gecersiz_durum', 'Önce sipariş onaylanıp teslim edilmeli.');
      const satirlar = sp.satirlar.map((x) => ({ x, miktar: x.teslimMiktar - (x.faturaMiktar ?? 0) })).filter((y) => y.miktar > 0);
      if (!satirlar.length) throw hata(409, 'gecersiz_durum', 'Faturalanacak teslimat yok. Önce sevk ya da mal kabul yapın.');
      const firma = d.firmalar.find((f) => f.id === firmaId)!;
      if (sp.tur === 'satis' && !firma.ayar) throw hata(409, 'fatura_ayari_yok', 'Önce Fatura ayarlarından adres, vergi dairesi ve fatura ön ekini girin.');
      if (sp.tur === 'satinalma' && !g.belgeNo) throw hata(400, 'gecersiz_girdi', 'Alış faturası için tedarikçinin fatura numarasını girin.');
      const fa = faturaOlustur(firmaId, sp, siparisKalemleri(sp), g, g.tarih || undefined);
      kaydet();
      return bekle(faturaDisari(fa));
    },
    async satisFaturasiKes(firmaId, g) {
      izin(firmaId, 'fatura.yaz');
      const fa = satisKes(firmaId, g);
      kaydet();
      return bekle(faturaDisari(fa));
    },
    async alisFaturasiKaydet(firmaId, g) {
      izin(firmaId, 'fatura.yaz');
      const fa = alisKaydet(firmaId, g);
      kaydet();
      return bekle(faturaDisari(fa));
    },
    async satisTanimlari(firmaId, tur) {
      izin(firmaId, 'fatura.oku');
      return bekle((d.satisTanimlari ?? []).filter((x) => x.firmaId === firmaId && (!tur || x.tur === tur))
        .sort((a, b) => a.tur.localeCompare(b.tur) || Number(b.aktif) - Number(a.aktif) || a.kod.localeCompare(b.kod, 'tr'))
        .map(({ firmaId: _f, ...x }) => x));
    },
    async satisTanimKaydet(firmaId, g, id) {
      izin(firmaId, 'fatura.yaz');
      const kod = (g.kod ?? '').trim(); const ad = (g.ad ?? '').trim();
      if (!kod || kod.length > 20) throw hata(400, 'gecersiz_girdi', 'Kod 1-20 karakter olmalı.');
      if (ad.length < 2) throw hata(400, 'gecersiz_girdi', 'Ad en az 2 karakter olmalı.');
      if (g.eposta && !epostaGecerliMi(g.eposta)) throw hata(400, 'gecersiz_girdi', 'E-posta geçersiz.');
      const liste = (d.satisTanimlari ??= []);
      const once = id ? liste.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !once) throw hata(404, 'bulunamadi', 'Tanım bulunamadı.');
      const tur = once?.tur ?? g.tur;
      if (liste.some((x) => x.firmaId === firmaId && x.tur === tur && x.kod === kod && x.id !== id)) throw hata(409, 'kod_kullaniliyor', `${kod} kodu kullanılıyor.`);
      const x = { id: id ?? yeniId(), firmaId, tur, kod, ad, telefon: g.telefon || null, eposta: g.eposta || null, aktif: g.aktif ?? true };
      if (once) Object.assign(once, x); else liste.push(x);
      kaydet();
      const { firmaId: _f, ...disari } = x;
      return bekle(disari);
    },
    async satisRaporu(firmaId, q) {
      izin(firmaId, 'fatura.oku');
      const m = new Map<string, SatisRaporSatiri & { evraklar: Set<string> }>();
      for (const f of d.faturalar) {
        if (f.firmaId !== firmaId || f.yon !== (q.yon ?? 'satis') || f.durum === 'iptal') continue;
        if (q.baslangic && f.tarih < q.baslangic) continue;
        if (q.bitis && f.tarih > q.bitis) continue;
        const tur = f.evrakTuru ?? (f.yon === 'alis' ? 'alis' : 'toptan');
        if (q.evrakTuru && tur !== q.evrakTuru) continue;
        const iade = tur === 'iade' || tur === 'alis_iade';
        const cari = d.cariler.find((c) => c.id === f.cariId);
        for (const s of f.satirlar) {
          const anahtar = q.grup === 'tur' ? (f.yon === 'alis' ? alisFaturaTuru(tur).ad : satisFaturaTuru(tur).ad) : q.grup === 'cari' ? `${cari?.kod ?? ''} · ${f.cariUnvan}` : q.grup === 'urun' ? `${s.urunKodu} · ${s.urunAdi}`
            : q.grup === 'personel' ? f.satisPersoneli || '(Personel seçilmemiş)' : q.grup === 'ay' ? f.tarih.slice(0, 7) : f.tarih;
          const r = m.get(anahtar) ?? { anahtar, evrakSayisi: 0, miktar: 0, satis: 0, iade: 0, net: 0, kdv: 0, evraklar: new Set<string>() };
          r.evraklar.add(f.id);
          const i = iade ? -1 : 1;
          r.miktar += i * s.miktar; r.net += i * s.tutar; r.kdv += i * Math.round(s.tutar * s.kdvOrani) / 100;
          if (iade) r.iade += s.tutar; else r.satis += s.tutar;
          m.set(anahtar, r);
        }
      }
      const l = [...m.values()].map(({ evraklar, ...r }) => ({ ...r, evrakSayisi: evraklar.size,
        satis: Math.round(r.satis * 100) / 100, iade: Math.round(r.iade * 100) / 100, net: Math.round(r.net * 100) / 100, kdv: Math.round(r.kdv * 100) / 100 }));
      return bekle(q.grup === 'ay' || q.grup === 'gun' ? l.sort((a, b) => a.anahtar.localeCompare(b.anahtar)) : l.sort((a, b) => b.net - a.net));
    },
    async faturalar(firmaId, f) {
      izin(firmaId, 'fatura.oku');
      return bekle(d.faturalar.filter((x) => x.firmaId === firmaId && (!f?.yon || x.yon === f.yon)
          && (!f?.evrakTuru || (x.evrakTuru ?? (x.yon === 'alis' ? 'alis' : 'toptan')) === f.evrakTuru)
          && (!f?.haric || (x.evrakTuru ?? (x.yon === 'alis' ? 'alis' : 'toptan')) !== f.haric))
        .sort((a, b) => b.tarih.localeCompare(a.tarih) || b.sira - a.sira).map(({ satirlar: _s, ...x }) => faturaDisari({ ...x, satirlar: [] })));
    },
    async fatura(firmaId, id) {
      izin(firmaId, 'fatura.oku');
      return bekle(faturaDisari(faturaBul(firmaId, id)));
    },
    async faturaXml(firmaId, id) {
      izin(firmaId, 'fatura.oku');
      const f = faturaBul(firmaId, id);
      if (!f.xml) throw hata(404, 'bulunamadi', 'Fatura XML bulunamadı.');
      return bekle(f.xml);
    },
    async faturaGonder(firmaId, id, seriId) {
      izin(firmaId, 'fatura.yaz');
      const f = faturaBul(firmaId, id);
      if (f.yon !== 'satis' || f.senaryo === 'KAGIT') throw hata(409, 'gecersiz_durum', 'Yalnızca e-Fatura ve e-Arşiv satış faturaları gönderilir.');
      if (!['kesildi', 'hata'].includes(f.durum)) throw hata(409, 'gecersiz_durum', 'Bu fatura zaten gönderildi.');
      // GİB numarası ilk gönderimde seçilen seriden verilir.
      if (!f.ebelgeNo) {
        const turler = uygunSeriTurleri(f.senaryo, f.evrakTuru);
        const seri = seriId ? seriler().find((x) => x.id === seriId && x.firmaId === firmaId && x.aktif && turler.includes(x.tur))
          : varsayilanSeri(firmaId, turler) ?? (f.senaryo === 'EARSIVFATURA' ? varsayilanSeri(firmaId, ['efatura']) : undefined);
        if (seriId && !seri) throw hata(400, 'gecersiz_girdi', 'Seçilen seri bu fatura için kullanılamaz.');
        if (!seri) throw hata(409, 'seri_yok', 'Önce E-Devlet › Seri tanımlarından bu belge türü için seri ekleyin.');
        const yil = Number(f.tarih.slice(0, 4));
        const sira = Math.max(0, ...d.faturalar.filter((x) => x.firmaId === firmaId && x.ebelgeNo?.startsWith(`${seri.kod}${yil}`)).map((x) => Number(x.ebelgeNo!.slice(7)))) + 1;
        f.ebelgeNo = ebelgeNo(seri.kod, yil, sira);
        f.ebelgeSeri = seri.kod;
        if (f.xml) f.xml = ublNoDegistir(f.xml, f.no, f.ebelgeNo);
      }
      const earsiv = f.senaryo === 'EARSIVFATURA';
      Object.assign(f, { durum: earsiv ? 'kabul' : 'gonderildi', entegrator: 'test', gonderimZamani: new Date().toISOString(),
        entegratorMesaj: earsiv ? 'Test: e-Arşiv faturası oluşturuldu ve rapora eklendi' : 'Test: fatura alıcının posta kutusuna iletildi' });
      kaydet();
      await new Promise((r) => setTimeout(r, 500));
      return bekle(faturaDisari(f));
    },
    async ebelgeSeriler(firmaId) {
      izin(firmaId, 'fatura.oku');
      const son = (kod: string) => {
        const m = new Map<number, { yil: number; sira: number; tarih: string }>();
        const nolar = [...d.faturalar.filter((x) => x.firmaId === firmaId && x.ebelgeNo).map((x) => ({ no: x.ebelgeNo!, tarih: x.tarih })),
          ...irsaliyeListesi().filter((x) => x.firmaId === firmaId).map((x) => ({ no: x.no, tarih: x.tarih }))];
        for (const { no, tarih } of nolar) {
          if (!no.startsWith(kod) || !/^[A-Z0-9]{3}\d{13}$/.test(no)) continue;
          const yil = Number(no.slice(3, 7)); const sira = Number(no.slice(7));
          const o = m.get(yil);
          m.set(yil, { yil, sira: Math.max(o?.sira ?? 0, sira), tarih: o && o.tarih > tarih ? o.tarih : tarih });
        }
        return [...m.values()].sort((a, b) => b.yil - a.yil);
      };
      return bekle(seriler().filter((x) => x.firmaId === firmaId).sort((a, b) => a.tur.localeCompare(b.tur) || a.kod.localeCompare(b.kod))
        .map(({ firmaId: _f, zaman: _z, ...x }) => ({ ...x, sonNumaralar: son(x.kod) })));
    },
    async ebelgeSeriKaydet(firmaId, g, id) {
      izin(firmaId, 'fatura.yaz');
      const kod = (g.kod ?? '').trim().toUpperCase();
      if (!/^[A-Z0-9]{3}$/.test(kod)) throw hata(400, 'gecersiz_girdi', 'Seri tam 3 harf ya da rakam olmalı (ör. AYM).');
      const l = seriler();
      if (l.some((x) => x.firmaId === firmaId && x.kod === kod && x.id !== id)) throw hata(409, 'kod_kullaniliyor', `${kod} serisi zaten tanımlı.`);
      const once = id ? l.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !once) throw hata(404, 'bulunamadi', 'Seri bulunamadı.');
      if (once && (once.kod !== kod || once.tur !== g.tur) && d.faturalar.some((x) => x.firmaId === firmaId && x.ebelgeNo?.startsWith(once.kod))) {
        throw hata(409, 'cakisma', 'Bu seriyle belge gönderildi; kodu ve türü değiştirilemez. Pasife alıp yeni seri ekleyin.');
      }
      const aktif = g.aktif ?? true; const varsayilan = !!g.varsayilan && aktif;
      if (varsayilan) l.forEach((x) => { if (x.firmaId === firmaId && x.tur === g.tur) x.varsayilan = false; });
      const x: DemoSeri = { id: id ?? yeniId(), firmaId, tur: g.tur, kod, aciklama: g.aciklama?.trim() || null, aktif, varsayilan, zaman: once?.zaman ?? Date.now() };
      if (once) Object.assign(once, x); else l.push(x);
      kaydet();
      const { firmaId: _f, zaman: _z, ...disari } = x;
      return bekle(disari);
    },
    async evrakNumaralari(firmaId) {
      izin(firmaId, 'fatura.oku');
      return bekle(EVRAK_NUMARALARI.map((e) => ({ evrak: e.evrak, onEk: onEk(e.evrak) })));
    },
    async evrakNumaraKaydet(firmaId, g) {
      izin(firmaId, 'fatura.yaz');
      const l = g.map((x) => ({ evrak: x.evrak, onEk: x.onEk.trim().toUpperCase() }));
      if (l.some((x) => !/^[A-Z]{2,4}$/.test(x.onEk))) throw hata(400, 'gecersiz_girdi', 'Ön ek 2-4 büyük harf olmalı (ör. SF).');
      if (new Set(l.map((x) => x.onEk)).size !== l.length) throw hata(400, 'gecersiz_girdi', 'Her evrak türünün ön eki farklı olmalı.');
      d.evrakNumaralari = { ...d.evrakNumaralari, ...Object.fromEntries(l.map((x) => [x.evrak, x.onEk])) };
      kaydet();
      return bekle({ tamam: true });
    },
    async faturaDurum(firmaId, id) {
      izin(firmaId, 'fatura.yaz');
      const f = faturaBul(firmaId, id);
      if (f.durum !== 'gonderildi') throw hata(409, 'gecersiz_durum', 'Durumu sorgulanacak bir gönderim yok.');
      Object.assign(f, { durum: 'kabul', entegratorMesaj: 'Test: alıcı faturayı kabul etti' });
      kaydet();
      return bekle(faturaDisari(f));
    },
    async faturaAyarlari(firmaId) {
      izin(firmaId, 'fatura.oku');
      const f = d.firmalar.find((x) => x.id === firmaId)!;
      const a = f.ayar;
      return bekle({ firma: { unvan: f.unvan, vergiNo: f.vergiNo, vergiDairesi: a?.vergiDairesi ?? null, adres: a?.adres ?? null, il: a?.il ?? null, ilce: a?.ilce ?? null, faturaOnEki: a?.faturaOnEki ?? null, irsaliyeOnEki: a?.irsaliyeOnEki ?? null },
        entegrator: a ? { saglayici: a.entegrator.saglayici, kullanici: a.entegrator.kullanici ?? null, testOrtami: a.entegrator.testOrtami,
          gondericiEtiket: a.entegrator.gondericiEtiket ?? null, parolaKayitli: false } : null, sifrelemeHazir: false });
    },
    async sirketBilgileri(firmaId) {
      izin(firmaId, 'firma.oku');
      return bekle(sirketBilgisi(firmaId));
    },
    async sirketBilgileriKaydet(firmaId, g) {
      izin(firmaId, 'firma.yaz');
      const f = d.firmalar.find((x) => x.id === firmaId)!;
      if (f.tur === 'franchise') throw hata(403, 'yalniz_merkez', 'Şirket bilgilerini yalnızca merkez düzenler.');
      const t = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
      let kunye: SirketKunye;
      try { kunye = sirketKunyeTemizle(g.kunye); } catch (e) { throw hata(400, 'gecersiz_girdi', (e as Error).message); }
      const temiz = { ...g, unvan: (g.unvan ?? '').trim(), vergiNo: (g.vergiNo ?? '').trim(), vergiDairesi: t(g.vergiDairesi), il: t(g.il), ilce: t(g.ilce),
        telefon: t(g.telefon), eposta: t(g.eposta), web: t(g.web), iban: t(g.iban)?.toUpperCase() ?? null, logo: g.logo || null, kunye };
      const h = sirketBilgileriHatasi(temiz, f.vergiNo);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      f.unvan = temiz.unvan; f.vergiNo = temiz.vergiNo; f.kunye = kunye;
      const adres = adresBirlestir(kunye) ?? f.ayar?.adres ?? '';
      f.ayar = { ...(f.ayar ?? { faturaOnEki: '', entegrator: { saglayici: 'test', testOrtami: true } }),
        vergiDairesi: temiz.vergiDairesi ?? '', il: temiz.il ?? '', ilce: temiz.ilce ?? '', adres } as FaturaAyarGirdisi;
      const b = belgeAyari(firmaId);
      d.belgeAyarlari = { ...d.belgeAyarlari, [firmaId]: { ...b, telefon: temiz.telefon, eposta: temiz.eposta, web: temiz.web, iban: temiz.iban, logo: temiz.logo } };
      kaydet();
      return bekle(sirketBilgisi(firmaId));
    },
    async faturaAyarKaydet(firmaId, g) {
      izin(firmaId, 'fatura.yaz');
      if (!/^[A-Z0-9]{3}$/.test(g.faturaOnEki)) throw hata(400, 'gecersiz_girdi', 'Ön ek 3 harf ya da rakam olmalı.');
      if (g.entegrator.parola) throw hata(503, 'sifreleme_yok', 'Önizlemede entegratör parolası kaydedilmez.');
      if (g.irsaliyeOnEki && !/^[A-Z0-9]{3}$/.test(g.irsaliyeOnEki)) throw hata(400, 'gecersiz_girdi', 'İrsaliye ön eki 3 harf ya da rakam olmalı.');
      if (g.irsaliyeOnEki && g.irsaliyeOnEki === g.faturaOnEki) throw hata(400, 'gecersiz_girdi', 'İrsaliye ön eki fatura ön ekinden farklı olmalı.');
      const f = d.firmalar.find((x) => x.id === firmaId)!;
      f.ayar = { ...g, entegrator: { ...g.entegrator, parola: undefined } };
      kaydet();
      return bekle({ tamam: true });
    },
    async araclar(firmaId) {
      izin(firmaId, 'siparis.oku');
      return bekle(d.araclar.filter((a) => a.firmaId === firmaId).sort((a, b) => Number(b.aktif) - Number(a.aktif) || a.plaka.localeCompare(b.plaka))
        .map(({ firmaId: _f, ...a }) => ({ ...a, yoldaSevkiyat: d.sevkiyatlar.filter((s) => s.aracId === a.id && s.durum === 'yolda').length })));
    },
    async aracKaydet(firmaId, g, id) {
      izin(firmaId, 'siparis.yaz');
      const plaka = plakaDuzenle(g.plaka ?? '');
      if (!plaka) throw hata(400, 'gecersiz_girdi', 'Plaka geçersiz (ör. 34 ABC 123).');
      if (g.soforTckn && !tcknGecerli(g.soforTckn)) throw hata(400, 'gecersiz_girdi', "Şoförün T.C. kimlik numarası geçersiz.");
      if (d.araclar.some((a) => a.firmaId === firmaId && a.plaka === plaka && a.id !== id)) throw hata(409, 'cakisma', 'Bu plaka zaten kayıtlı.');
      const v = { plaka, ad: g.ad || null, soforAd: g.soforAd || null, soforTckn: g.soforTckn || null, kapasiteKg: g.kapasiteKg || null, aktif: g.aktif ?? true };
      let a = id ? d.araclar.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !a) throw hata(404, 'bulunamadi', 'Araç bulunamadı.');
      if (a) Object.assign(a, v); else { a = { id: yeniId(), firmaId, ...v }; d.araclar.push(a); }
      kaydet();
      const { firmaId: _f, ...x } = a;
      return bekle(x);
    },
    async sevkiyatlar(firmaId, f) {
      izin(firmaId, 'siparis.oku');
      const durumlar = f?.durum?.split(',');
      return bekle(d.sevkiyatlar.filter((x) => x.firmaId === firmaId && (!durumlar || durumlar.includes(x.durum)) && (!f?.siparisId || x.siparisId === f.siparisId))
        .sort((a, b) => b.planTarihi.localeCompare(a.planTarihi) || b.sira - a.sira).map((x) => sevkiyatDisari(x, false)));
    },
    async sevkiyat(firmaId, id) {
      izin(firmaId, 'siparis.oku');
      return bekle(sevkiyatDisari(sevkiyatBul(firmaId, id)));
    },
    async sevkiyatPlanla(firmaId, siparisId, g) {
      izin(firmaId, 'siparis.yaz');
      const sp = siparisBul(firmaId, siparisId);
      if (sp.tur !== 'satis') throw hata(400, 'gecersiz_girdi', 'Sevkiyat yalnızca satış siparişinden planlanır.');
      if (!['onaylandi', 'kismi'].includes(sp.durum)) throw hata(409, 'gecersiz_durum', 'Sevkiyat için sipariş onaylı olmalı.');
      const kalan = (x: SiparisSatir) => Math.round((x.miktar - x.teslimMiktar - planli(x.id)) * 1000) / 1000;
      const istenen = (g.satirlar ?? sp.satirlar.map((x) => ({ satirId: x.id, miktar: kalan(x) }))).filter((x) => x.miktar > 0);
      if (!istenen.length) throw hata(409, 'gecersiz_durum', 'Sevk edilecek kalan miktar yok.');
      const satirlar = istenen.map((t, i) => {
        const x = sp.satirlar.find((y) => y.id === t.satirId);
        if (!x) throw hata(404, 'bulunamadi', 'Sipariş satırı bulunamadı.');
        if (t.miktar > kalan(x)) throw hata(400, 'gecersiz_girdi', `${x.urunAdi} için en fazla ${kalan(x)} planlanabilir.`);
        return { id: yeniId(), sira: i + 1, siparisSatirId: x.id, urunId: x.urunId, urunKodu: x.urunKodu, urunAdi: x.urunAdi, birim: x.birim, miktar: t.miktar, toplanan: null };
      });
      const arac = g.aracId ? d.araclar.find((a) => a.id === g.aracId && a.firmaId === firmaId && a.aktif) : undefined;
      if (g.aracId && !arac) throw hata(404, 'bulunamadi', 'Araç bulunamadı.');
      const cari = d.cariler.find((c) => c.id === sp.cariId)!;
      const tarih = g.planTarihi || gunOnce(0);
      const sira = Math.max(0, ...d.sevkiyatlar.filter((x) => x.firmaId === firmaId).map((x) => x.sira)) + 1;
      const sv: DemoSevkiyat = { id: yeniId(), firmaId, sira, no: sevkiyatNo(Number(tarih.slice(0, 4)), sira), irsaliyeNo: null, ettn: crypto.randomUUID(),
        durum: 'planlandi', planTarihi: tarih, siparisId: sp.id, siparisNo: sp.no, cariId: cari.id, cariUnvan: cari.unvan, depoId: sp.depoId, depoAdi: sp.depoAdi,
        aracId: arac?.id ?? null, plaka: arac?.plaka ?? null, soforAd: arac?.soforAd ?? null, soforTckn: arac?.soforTckn ?? null,
        teslimAdresi: g.teslimAdresi || cari.adres || null, il: g.il || cari.il || null, ilce: g.ilce || cari.ilce || null, aciklama: g.aciklama || null,
        sevkZamani: null, teslimZamani: null, teslimAlan: null, eDurum: null, entegrator: null, entegratorMesaj: null,
        olusturmaZamani: new Date().toISOString(), xml: null, satirlar };
      d.sevkiyatlar.push(sv); kaydet();
      return bekle(sevkiyatDisari(sv));
    },
    async toplamaListesi(firmaId, depoId) {
      izin(firmaId, 'siparis.oku');
      return bekle(toplamaListesi(d.sevkiyatlar.filter((sv) => sv.firmaId === firmaId && sv.durum === 'planlandi' && (!depoId || sv.depoId === depoId))
        .flatMap((sv) => sv.satirlar.map((x) => {
          const u = d.urunler.find((y) => y.id === x.urunId);
          return { urunId: x.urunId, urunKodu: x.urunKodu, urunAdi: x.urunAdi, birim: x.birim, rafReyon: u?.rafReyon ?? null, miktar: x.miktar, sevkiyatNo: sv.no, cari: sv.cariUnvan };
        }))));
    },
    async sevkiyatTopla(firmaId, id, satirlar) {
      izin(firmaId, 'siparis.yaz');
      const sv = sevkiyatBul(firmaId, id);
      if (!['planlandi', 'toplandi'].includes(sv.durum)) throw hata(409, 'gecersiz_durum', 'Bu sevkiyat toplama için uygun durumda değil.');
      lj.toplamaEngeli(id);
      for (const t of satirlar) {
        const x = sv.satirlar.find((y) => y.id === t.satirId);
        if (!x) throw hata(404, 'bulunamadi', 'Sevkiyat satırı bulunamadı.');
        if (!(t.toplanan >= 0) || t.toplanan > x.miktar) throw hata(400, 'gecersiz_girdi', `${x.urunAdi} için en fazla ${x.miktar} toplanabilir.`);
      }
      const yeni = sv.satirlar.map((x) => satirlar.find((t) => t.satirId === x.id)?.toplanan ?? x.toplanan ?? 0);
      if (!yeni.some((m) => m > 0)) throw hata(400, 'gecersiz_girdi', 'Hiç ürün toplanmadı.');
      for (const t of satirlar) sv.satirlar.find((y) => y.id === t.satirId)!.toplanan = t.toplanan;
      sv.durum = 'toplandi'; kaydet();
      return bekle(sevkiyatDisari(sv));
    },
    async sevkiyatYolaCikar(firmaId, id, g) {
      izin(firmaId, 'siparis.yaz'); izin(firmaId, 'stok.yaz');
      const sv = sevkiyatBul(firmaId, id);
      lj.seferEngeli(id, 'yola çıkarın');
      if (sv.durum !== 'toplandi') throw hata(409, 'gecersiz_durum', 'Bu sevkiyat yola çıkış için uygun durumda değil.');
      const sp = siparisBul(firmaId, sv.siparisId);
      if (!['onaylandi', 'kismi'].includes(sp.durum)) throw hata(409, 'gecersiz_durum', 'Sipariş artık sevk edilebilir durumda değil.');
      let arac = { aracId: sv.aracId, plaka: sv.plaka, soforAd: sv.soforAd, soforTckn: sv.soforTckn };
      if (g.aracId) {
        const a = d.araclar.find((x) => x.id === g.aracId && x.firmaId === firmaId && x.aktif);
        if (!a) throw hata(404, 'bulunamadi', 'Araç bulunamadı.');
        arac = { aracId: a.id, plaka: a.plaka, soforAd: a.soforAd, soforTckn: a.soforTckn };
      }
      if (g.plaka) {
        const p = plakaDuzenle(g.plaka);
        if (!p) throw hata(400, 'gecersiz_girdi', 'Plaka geçersiz (ör. 34 ABC 123).');
        arac.plaka = p;
      }
      if (g.soforAd) arac.soforAd = g.soforAd;
      if (g.soforTckn) {
        if (!tcknGecerli(g.soforTckn)) throw hata(400, 'gecersiz_girdi', "Şoförün T.C. kimlik numarası geçersiz.");
        arac.soforTckn = g.soforTckn;
      }
      if (!arac.plaka) throw hata(400, 'gecersiz_girdi', 'Yola çıkış için araç ya da plaka girin.');
      const firma = d.firmalar.find((f) => f.id === firmaId)!;
      const cari = d.cariler.find((c) => c.id === sv.cariId)!;
      const onEk = firma.ayar?.irsaliyeOnEki;
      const eIrsaliye = !!(onEk && cari.eirsaliyeEtiket);
      if (eIrsaliye && (!arac.soforAd || !arac.soforTckn)) throw hata(400, 'gecersiz_girdi', 'e-İrsaliye için şoförün adı ve T.C. kimlik numarası gerekir.');
      const sevk = sv.satirlar.map((x) => ({ x, adet: x.toplanan ?? x.miktar })).filter((y) => y.adet > 0);
      if (!sevk.length) throw hata(400, 'gecersiz_girdi', 'Sevk edilecek toplanmış ürün yok.');
      for (const { x, adet } of sevk) {
        const u = d.urunler.find((y) => y.id === x.urunId)!;
        const mevcut = bakiye(sv.depoId, x.urunId);
        if (u.bakiyeKontrolu !== false && mevcut < adet) throw hata(409, 'yetersiz_stok', `Yetersiz stok: ${x.urunAdi} için depoda ${mevcut} var, ${adet} çıkılmak isteniyor.`);
      }
      const tarih = gunOnce(0);
      // Her yola çıkış bir satış irsaliyesi olur; e-İrsaliye ön eki varsa GİB numarası alır.
      const nu = irsaliyeNumarasi(firmaId, 'satis', tarih);
      const no: string | null = nu.gib ? nu.no : null;
      const ir: DemoIrsaliye = { id: yeniId(), firmaId, yon: 'satis', sira: nu.sira, no: nu.no, tarih, ettn: no ? sv.ettn : null, cariId: sv.cariId,
        siparisId: sp.id, depoId: sv.depoId, sevkiyatId: sv.id, belgeNo: null, aciklama: sv.aciklama, plaka: arac.plaka, soforAd: arac.soforAd,
        soforTckn: arac.soforTckn, teslimAdresi: sv.teslimAdresi, xml: null, iptal: false, zaman: Date.now(), satirlar: [], faturaIdler: [] };
      irsaliyeListesi().push(ir);
      for (const { x, adet } of sevk) {
        hareketYaz(firmaId, { depoId: sv.depoId, urunId: x.urunId, tur: 'sevk', yon: -1, miktar: adet, birimMaliyet: null, lotNo: null, skt: null,
          belgeNo: ir.no, aciklama: `${sp.no} sevkiyat ${sv.no}`, sevkiyatId: sv.id, siparisId: sp.id, irsaliyeId: ir.id });
        const ss = sp.satirlar.find((y) => y.id === x.siparisSatirId)!;
        ss.teslimMiktar += adet;
        ir.satirlar.push({ id: yeniId(), sira: ir.satirlar.length + 1, siparisSatirId: ss.id, urunId: x.urunId, miktar: adet, faturaMiktar: 0 });
      }
      sp.durum = teslimSonrasiDurum(sp.satirlar);
      const n = new Date();
      const saat = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}:00`;
      const xml = no ? ublIrsaliyeXml({ no, ettn: sv.ettn, tarih, saat, notlar: [sv.aciklama, `Sevkiyat: ${sv.no}`].filter(Boolean) as string[],
        siparis: { no: sp.no, tarih: sp.tarih },
        gonderici: { vknTckn: firma.vergiNo, unvan: firma.unvan, ...firma.ayar! },
        alici: { vknTckn: cari.vergiNo ?? '11111111111', unvan: cari.unvan, vergiDairesi: cari.vergiDairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
        teslimAdresi: { adres: sv.teslimAdresi, il: sv.il, ilce: sv.ilce },
        sevk: { tarih, saat, plaka: arac.plaka, sofor: arac.soforAd && arac.soforTckn ? { ad: arac.soforAd, tckn: arac.soforTckn } : null },
        satirlar: sevk.map(({ x, adet }, i) => ({ sira: i + 1, urunKodu: x.urunKodu, urunAdi: x.urunAdi, miktar: adet, birim: x.birim,
          siparisSatirSira: sp.satirlar.find((y) => y.id === x.siparisSatirId)?.sira })) }) : null;
      Object.assign(sv, { durum: 'yolda', sevkZamani: n.toISOString(), ...arac, irsaliyeNo: no, xml, eDurum: eIrsaliye ? 'hazir' : null });
      ir.xml = xml;
      lj.sevkCikisi(firmaId, sv.id);
      kaydet();
      return bekle(sevkiyatDisari(sv));
    },
    async sevkiyatTeslim(firmaId, id, teslimAlan) {
      izin(firmaId, 'siparis.yaz');
      const sv = sevkiyatBul(firmaId, id);
      lj.seferEngeli(id, 'teslimini kaydedin');
      if (sv.durum !== 'yolda') throw hata(409, 'gecersiz_durum', 'Bu sevkiyat teslim için uygun durumda değil.');
      if (!teslimAlan || teslimAlan.trim().length < 2) throw hata(400, 'gecersiz_girdi', 'Teslim alan kişiyi yazın.');
      Object.assign(sv, { durum: 'teslim_edildi', teslimZamani: new Date().toISOString(), teslimAlan: teslimAlan.trim() });
      kaydet();
      return bekle(sevkiyatDisari(sv));
    },
    async sevkiyatIptal(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const sv = sevkiyatBul(firmaId, id);
      if (!['planlandi', 'toplandi'].includes(sv.durum)) throw hata(409, 'gecersiz_durum', 'Bu sevkiyat iptal için uygun durumda değil.');
      lj.seferEngeli(id, 'çıkarın ya da seferi iptal edin');
      lj.sevkIptali(firmaId, id);
      sv.durum = 'iptal'; kaydet();
      return bekle(sevkiyatDisari(sv));
    },
    async irsaliyeXml(firmaId, id) {
      izin(firmaId, 'siparis.oku');
      const sv = sevkiyatBul(firmaId, id);
      if (!sv.xml) throw hata(404, 'bulunamadi', 'İrsaliye XML bulunamadı.');
      return bekle(sv.xml);
    },
    async irsaliyeGonder(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const sv = sevkiyatBul(firmaId, id);
      if (!sv.xml || !sv.eDurum) throw hata(409, 'gecersiz_durum', 'Bu sevkiyatın gönderilecek e-İrsaliyesi yok.');
      if (!['hazir', 'hata'].includes(sv.eDurum)) throw hata(409, 'gecersiz_durum', 'Bu irsaliye zaten gönderildi.');
      Object.assign(sv, { eDurum: 'gonderildi', entegrator: 'test', entegratorMesaj: 'Test: irsaliye alıcının posta kutusuna iletildi' });
      kaydet();
      await new Promise((r) => setTimeout(r, 500));
      return bekle(sevkiyatDisari(sv));
    },
    async irsaliyeEGonder(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const ir = irsaliyeBul(firmaId, id);
      if (ir.sevkiyatId) throw hata(409, 'gecersiz_durum', 'Sevkiyattan doğan irsaliye sevkiyat ekranından gönderilir.');
      if (!ir.xml || !ir.eDurum) throw hata(409, 'gecersiz_durum', 'Bu irsaliyenin gönderilecek e-İrsaliyesi yok.');
      if (!['hazir', 'hata'].includes(ir.eDurum)) throw hata(409, 'gecersiz_durum', 'Bu irsaliye zaten gönderildi.');
      Object.assign(ir, { eDurum: 'gonderildi', entegratorMesaj: 'Test: irsaliye alıcının posta kutusuna iletildi' });
      kaydet();
      return bekle(irsaliyeDisari(ir));
    },
    async irsaliyeEDurum(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const ir = irsaliyeBul(firmaId, id);
      if (ir.eDurum !== 'gonderildi') throw hata(409, 'gecersiz_durum', 'Durumu sorgulanacak bir gönderim yok.');
      Object.assign(ir, { eDurum: 'kabul', entegratorMesaj: 'Test: alıcı irsaliyeyi aldı (sistem yanıtı başarılı)' });
      kaydet();
      return bekle(irsaliyeDisari(ir));
    },
    async irsaliyeDurum(firmaId, id) {
      izin(firmaId, 'siparis.yaz');
      const sv = sevkiyatBul(firmaId, id);
      if (sv.eDurum !== 'gonderildi') throw hata(409, 'gecersiz_durum', 'Durumu sorgulanacak bir gönderim yok.');
      Object.assign(sv, { eDurum: 'kabul', entegratorMesaj: 'Test: alıcı irsaliyeyi aldı (sistem yanıtı başarılı)' });
      kaydet();
      return bekle(sevkiyatDisari(sv));
    },
    async aktar(firmaId, tur, g) {
      izin(firmaId, tur === 'cari' ? 'cari.yaz' : tur === 'hesap' ? 'muhasebe.yaz' : 'stok.yaz');
      if (g.satirlar.length > 5000) throw hata(400, 'gecersiz_girdi', 'Tek seferde en fazla 5000 satır aktarılabilir.');
      if (tur === 'hesap') {
        const mevcutKodlar = muh.hesaplar(firmaId).map((h) => h.kod);
        const { gecerli, sonuc } = aktarimPlanla(g.satirlar, hesapSatiriDogrula, new Set(mevcutKodlar.map((k) => k.toLocaleUpperCase('tr'))));
        const eksik = eksikUstHesaplar(new Set([...mevcutKodlar, ...gecerli.map((x) => x.veri.kod)]));
        const uygun = gecerli.filter((x) => {
          const yok = eksik.find((u) => x.veri.kod.startsWith(u + '.'));
          if (yok) sonuc.hatalar.push({ satir: x.satir, mesajlar: [`Üst hesap ${yok} dosyada ve planda yok`] });
          return !yok;
        });
        sonuc.hatali = sonuc.hatalar.length; sonuc.eklenecek = uygun.length;
        sonuc.hatalar.sort((a, b) => a.satir - b.satir);
        if (!g.kaydet || !uygun.length) return bekle({ ...sonuc, kaydedildi: false });
        for (const { veri: v } of uygun) (d.muhHesaplar ??= []).push({ id: yeniId(), firmaId, kod: v.kod, ad: v.ad, bakiyeTuru: v.bakiyeTuru, aktif: v.aktif, aciklama: v.aciklama ?? null });
        kaydet();
        return bekle({ ...sonuc, kaydedildi: true });
      }
      if (tur === 'cari') {
        const mevcut = new Set(d.cariler.filter((c) => c.firmaId === firmaId).map((c) => c.kod.toLocaleUpperCase('tr')));
        const { gecerli, sonuc } = aktarimPlanla(g.satirlar, cariSatiriDogrula, mevcut);
        if (!g.kaydet || !gecerli.length) return bekle({ ...sonuc, kaydedildi: false });
        for (const { veri: v } of gecerli) {
          const id = yeniId();
          d.cariler.push({ id, firmaId, kod: v.kod, tur: v.tur, unvan: v.unvan, vergiNo: v.vergiNo ?? null, vergiDairesi: v.vergiDairesi ?? null,
            telefon: v.telefon ?? null, eposta: v.eposta ?? null, adres: v.adres ?? null, riskLimiti: v.riskLimiti ?? null, aktif: true });
          if (v.bakiye) {
            const hid = yeniId();
            d.cariHareketler.push({ id: hid, cariId: id, tarih: gunOnce(0), belgeTuru: 'acilis', belgeNo: null,
              aciklama: 'Aktarım açılış bakiyesi', borc: Math.max(v.bakiye, 0), alacak: Math.max(-v.bakiye, 0), zaman: Date.now() });
            muh.otomatik(firmaId, 'cari', hid);
          }
        }
        kaydet();
        return bekle({ ...sonuc, kaydedildi: true });
      }
      const mevcut = new Set(d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId).map((u) => u.kod.toLocaleUpperCase('tr')));
      const { gecerli, sonuc } = aktarimPlanla(g.satirlar, urunSatiriDogrula, mevcut);
      if (!g.kaydet || !gecerli.length) return bekle({ ...sonuc, kaydedildi: false });
      if (gecerli.some((x) => x.veri.miktar)) {
        if (!g.depoId) throw hata(400, 'gecersiz_girdi', 'Açılış stoğu için bir depo seçilmeli.');
        firmaDeposu(firmaId, g.depoId);
      }
      const acilisEvraki = gecerli.some((x) => x.veri.miktar) ? evrakAc(firmaId, { tur: 'acilis', depoId: g.depoId!, aciklama: 'Aktarım açılış stoğu' }) : undefined;
      for (const { veri: v } of gecerli) {
        const id = yeniId();
        d.urunler.push(yeniDemoUrun(id, firmaId, { kod: v.kod, ad: v.ad, barkod: v.barkod ?? null, birim: v.birim, kdvOrani: v.kdvOrani, kritikStok: v.kritikStok }));
        if (v.miktar) hareketYaz(firmaId, { depoId: g.depoId!, urunId: id, tur: 'acilis', yon: 1, miktar: v.miktar,
          birimMaliyet: v.birimMaliyet ?? null, lotNo: null, skt: null, belgeNo: null, aciklama: 'Aktarım açılış stoğu', evrakId: acilisEvraki?.id });
      }
      if (acilisEvraki) muh.otomatik(firmaId, 'stok', acilisEvraki.id);
      kaydet();
      return bekle({ ...sonuc, kaydedildi: true });
    },
    async urunAktiflik(firmaId, id, aktif) {
      izin(firmaId, 'stok.yaz');
      const u = gorunurUrun(firmaId, id);
      if (u.sahipFirmaId !== firmaId || (u.ortak && !merkezMi())) throw hata(403, 'yasak', 'Merkezin ortak kartını yalnızca merkez pasife alabilir.');
      if (u.aktif !== aktif) {
        if (!aktif) pasifEngeli(u);
        u.aktif = aktif; kaydet();
      }
      return bekle({ id, aktif });
    },
    async urunSil(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      const u = gorunurUrun(firmaId, id);
      if (u.sahipFirmaId !== firmaId || (u.ortak && !merkezMi())) throw hata(403, 'yasak', 'Merkezin ortak kartını yalnızca merkez silebilir.');
      const n = d.hareketler.filter((h) => h.urunId === id).length;
      if (n) throw hata(409, 'kullaniliyor', `${u.kod} kartında ${n} stok hareketi var; silinemez. Kartı pasife alabilirsiniz.`);
      if (d.siparisler.some((s) => s.satirlar.some((x) => x.urunId === id))) throw hata(409, 'kullaniliyor', `${u.kod} siparişlerde geçtiği için silinemez. Kartı pasife alabilirsiniz.`);
      if (d.urunler.some((x) => x.bilesenler.some((b) => b.bilesenId === id))) throw hata(409, 'kullaniliyor', `${u.kod} başka bir kartın reçetesinde (karma koli) kullanılıyor; önce oradan çıkarın.`);
      d.urunler = d.urunler.filter((x) => x.id !== id);
      for (const x of d.urunler) for (const fv of Object.values(x.firmaVerisi)) fv.alternatifler = fv.alternatifler.filter((a) => a !== id);
      kaydet();
      await bekle(null);
    },
    async evraklar(firmaId, f = {}) {
      izin(firmaId, 'stok.oku');
      const depoAd = (i: string | null) => (i ? d.depolar.find((x) => x.id === i)?.ad ?? '' : null);
      const evraklar = d.evraklar.filter((e) => e.firmaId === firmaId).map((e) => {
        const hs = d.hareketler.filter((x) => x.evrakId === e.id && (e.tur !== 'transfer' || x.yon === -1));
        return { kaynak: 'evrak' as const, id: e.id, kaynakId: e.id, tur: e.tur, no: e.no, tarih: e.tarih, depoId: e.depoId, depoAdi: depoAd(e.depoId)!,
          hedefDepoId: e.hedefDepoId, hedefDepoAdi: depoAd(e.hedefDepoId), belgeNo: e.belgeNo, aciklama: e.aciklama, satirSayisi: hs.length,
          toplamMiktar: hs.reduce((t, x) => t + x.miktar, 0), duzenlenebilir: true, zaman: e.zaman, urunler: hs.map((x) => x.urunId) };
      });
      const gruplar = new Map<string, Hareket[]>();
      for (const x of d.hareketler.filter((y) => y.firmaId === firmaId && !y.evrakId && (y.siparisId || y.sevkiyatId))) {
        const k = [x.sevkiyatId ? 'sevkiyat' : 'siparis', x.sevkiyatId ?? x.siparisId, x.tarih.slice(0, 10), x.depoId, x.belgeNo ?? ''].join('|');
        gruplar.set(k, [...(gruplar.get(k) ?? []), x]);
      }
      const sistem = [...gruplar.entries()].map(([k, hs]) => {
        const [kaynak, kaynakId, tarih, depoId] = k.split('|');
        const no = kaynak === 'sevkiyat' ? (() => { const sv = d.sevkiyatlar.find((x) => x.id === kaynakId); return sv?.irsaliyeNo ?? sv?.no ?? ''; })()
          : d.siparisler.find((x) => x.id === kaynakId)?.no ?? '';
        return { kaynak: kaynak as 'siparis' | 'sevkiyat', id: `s-${k}`, kaynakId, tur: hs[0].tur, no, tarih, depoId, depoAdi: depoAd(depoId)!, hedefDepoId: null,
          hedefDepoAdi: null, belgeNo: hs[0].belgeNo, aciklama: null, satirSayisi: hs.length, toplamMiktar: hs.reduce((t, x) => t + x.miktar, 0),
          duzenlenebilir: false, zaman: Math.max(...hs.map((x) => x.zaman ?? 0)), urunler: hs.map((x) => x.urunId) };
      });
      const a = f.ara?.toLocaleLowerCase('tr');
      return bekle([...evraklar, ...sistem]
        .filter((e) => (!f.tur || e.tur === f.tur) && (!f.depoId || e.depoId === f.depoId || e.hedefDepoId === f.depoId)
          && (!f.urunId || e.urunler.includes(f.urunId)) && (!f.baslangic || e.tarih >= f.baslangic) && (!f.bitis || e.tarih <= f.bitis)
          && (!a || [e.no, e.belgeNo, e.aciklama].some((x) => x?.toLocaleLowerCase('tr').includes(a))))
        .sort((x, y) => y.tarih.localeCompare(x.tarih) || y.zaman - x.zaman)
        .map(({ zaman: _z, urunler: _u, ...e }) => e));
    },
    async evrak(firmaId, id) {
      izin(firmaId, 'stok.oku');
      return bekle(evrakOku(firmaId, id));
    },
    async evrakKaydet(firmaId, g, id) {
      izin(firmaId, 'stok.yaz');
      const sonuc = islem(() => {
        evrakDenetle(firmaId, g);
        if (!id) {
          const ev = evrakAc(firmaId, g);
          evrakSatirlariniYaz(firmaId, ev, g);
          muh.otomatik(firmaId, 'stok', ev.id);
          return evrakOku(firmaId, ev.id);
        }
        const ev = d.evraklar.find((x) => x.id === id && x.firmaId === firmaId);
        if (!ev) throw hata(404, 'bulunamadi', 'Evrak bulunamadı.');
        if (ev.tur !== g.tur) throw hata(400, 'gecersiz_girdi', 'Evrak türü değiştirilemez; yeni evrak açın.');
        const eski = d.hareketler.filter((x) => x.evrakId === id).map((x) => ({ depoId: x.depoId, urunId: x.urunId }));
        d.hareketler = d.hareketler.filter((x) => x.evrakId !== id);
        Object.assign(ev, { tarih: g.tarih || ev.tarih, depoId: g.depoId, hedefDepoId: g.hedefDepoId ?? null, belgeNo: g.belgeNo || null, aciklama: g.aciklama || null, zaman: Date.now() });
        evrakSatirlariniYaz(firmaId, ev, g);
        eksiStokDenetle(eski);
        muh.kaynakSil(firmaId, 'stok', id);
        muh.otomatik(firmaId, 'stok', id);
        return evrakOku(firmaId, id);
      });
      kaydet();
      return bekle(sonuc);
    },
    async evrakSil(firmaId, id) {
      izin(firmaId, 'stok.yaz');
      islem(() => {
        evrakOku(firmaId, id);
        const eski = d.hareketler.filter((x) => x.evrakId === id).map((x) => ({ depoId: x.depoId, urunId: x.urunId }));
        d.hareketler = d.hareketler.filter((x) => x.evrakId !== id);
        d.evraklar = d.evraklar.filter((x) => x.id !== id);
        eksiStokDenetle(eski);
        muh.kaynakSil(firmaId, 'stok', id);
      });
      kaydet();
      await bekle(null);
    },
    async urunKarliligi(firmaId, q) {
      izin(firmaId, 'stok.oku');
      const bugun = gunOnce(0);
      const { baslangic, bitis } = karlilikAraligi(bugun, q.donem);
      const satislar = d.faturalar.filter((f) => f.firmaId === firmaId && f.yon === 'satis' && f.durum !== 'iptal' && f.tarih >= baslangic && f.tarih <= bitis
        && (!q.depoId || d.siparisler.find((x) => x.id === f.siparisId)?.depoId === q.depoId))
        .flatMap((f) => f.satirlar.map((x) => {
          const u = d.urunler.find((y) => y.id === x.urunId);
          const carpan = u && x.birim !== u.birim ? u.birimler?.find((b) => b.birim === x.birim)?.carpan ?? 1 : 1;
          const isaret = f.tip === 'IADE' ? -1 : 1;
          return { urunId: x.urunId, miktar: isaret * x.miktar * carpan, tutar: isaret * x.tutar };
        }));
      const env = await this.stokEnvanteri(firmaId, { tarih: bitis, maliyet: 'ortalama', aktiflik: 'tumu', depoId: q.depoId });
      const urunler = env.satirlar.map((x) => ({ id: x.urunId, kod: x.kod, ad: x.ad, birim: x.birim, kategori: x.kategori, birimMaliyet: x.ortalama, stok: x.miktar }));
      return bekle(karlilikHesapla({ bugun, donem: q.donem, satislar, urunler }));
    },
    async yonetimOzeti(firmaId) {
      izin(firmaId, 'cari.oku');
      const bugun = gunOnce(0);
      const stokIzni = oturum!.izinler.includes('*') || oturum!.izinler.includes('stok.oku');
      const hesapla = async (fid: string): Promise<YonetimOzeti> => {
        let stok = null;
        if (stokIzni) {
          const env = await this.stokEnvanteri(fid, { tarih: bugun, maliyet: 'ortalama' });
          const st = await this.stok(fid);
          stok = { deger: env.toplam.ortalamaTutar, kalem: env.satirlar.filter((x) => x.miktar !== 0).length,
            kritik: st.filter((x) => x.kritik).length, eksi: st.filter((x) => x.miktar < 0).length };
        }
        const cariler = d.cariler.filter((c) => c.firmaId === fid);
        const hs = d.cariHareketler.filter((h) => cariler.some((c) => c.id === h.cariId));
        return ozetHesapla({
          bugun,
          cariler: cariler.map((c) => {
            const l = hs.filter((h) => h.cariId === c.id);
            return { id: c.id, kod: c.kod, unvan: c.unvan, tur: c.tur, riskLimiti: c.riskLimiti ?? null,
              borc: l.reduce((t, h) => t + h.borc, 0), alacak: l.reduce((t, h) => t + h.alacak, 0) };
          }),
          cariHareketler: hs.map((h) => ({ cariId: h.cariId, tarih: h.tarih, belgeTuru: h.belgeTuru, borc: h.borc, alacak: h.alacak })),
          faturalar: d.faturalar.filter((f) => f.firmaId === fid).map((f) => ({ yon: f.yon, tip: f.tip, tarih: f.tarih, araToplam: f.araToplam, durum: f.durum })),
          siparisSatirlari: d.siparisler.filter((x) => x.firmaId === fid).flatMap((x) => x.satirlar.map((ss) => ({
            siparisId: x.id, tur: x.tur, durum: x.durum, teslimTarihi: x.teslimTarihi, tutar: ss.tutar, miktar: ss.miktar, teslimMiktar: ss.teslimMiktar }))),
          sevkiyatDurumlari: d.sevkiyatlar.filter((x) => x.firmaId === fid).map((x) => x.durum),
          stok,
        });
      };
      const ozet = await hesapla(firmaId);
      const ids = firmaIdler();
      const ag = [];
      if (ids.length > 1) {
        for (const f of d.firmalar.filter((x) => ids.includes(x.id))) {
          const o = f.id === firmaId ? ozet : await hesapla(f.id);
          ag.push({ firmaId: f.id, unvan: f.unvan, alacak: o.alacaklar.toplam, borc: o.borclar.toplam, fark: o.fark,
            stokDegeri: o.stok?.deger ?? null, buAySatis: o.donem.buAy.satis, netDurum: o.netDurum });
        }
      }
      return bekle({ ...ozet, ag });
    },
    async stokEnvanteri(firmaId, q) {
      izin(firmaId, 'stok.oku');
      const tarih = q.tarih ?? gunOnce(0);
      const ortBas = ortalamaBaslangici(tarih, q.ortalamaDonemi ?? '1y');
      let fiyatGrubuAdi: string | null = null;
      if (q.fiyatGrubu && q.fiyatGrubu !== 'genel') {
        const g = d.fiyatGruplari.find((x) => x.id === q.fiyatGrubu && x.firmaId === firmaId && x.tur === 'satis');
        if (!g) throw hata(404, 'bulunamadi', 'Fiyat grubu bulunamadı.');
        fiyatGrubuAdi = g.ad;
      } else if (q.fiyatGrubu) fiyatGrubuAdi = 'Genel fiyat';
      const gun = (x: { tarih: string }) => x.tarih.slice(0, 10);
      const hs = d.hareketler.filter((x) => x.firmaId === firmaId && gun(x) <= tarih);
      const miktar = new Map<string, { urunId: string; depoId: string | null; miktar: number }>();
      for (const h of hs) {
        if ((q.depoId && h.depoId !== q.depoId) || (q.haricDepoId && h.depoId === q.haricDepoId)) continue;
        const depoId = q.depoGruplu ? h.depoId : null;
        const a = `${h.urunId}|${depoId}`;
        const m = miktar.get(a) ?? { urunId: h.urunId, depoId, miktar: 0 };
        m.miktar += h.yon * h.miktar; miktar.set(a, m);
      }
      const maliyet = new Map<string, { urunId: string; girisMiktar: number; girisTutar: number; sonAlis: number | null; son: string }>();
      for (const h of hs) {
        if (h.yon !== 1 || h.birimMaliyet == null || !(ALIS_HAREKETLERI as readonly string[]).includes(h.tur)) continue;
        const m = maliyet.get(h.urunId) ?? { urunId: h.urunId, girisMiktar: 0, girisTutar: 0, sonAlis: null, son: '' };
        if (!ortBas || gun(h) >= ortBas) { m.girisMiktar += h.miktar; m.girisTutar += h.miktar * h.birimMaliyet; }
        const anahtar = `${h.tarih}|${String(h.zaman ?? 0).padStart(15, '0')}`;
        if (anahtar >= m.son) { m.son = anahtar; m.sonAlis = h.birimMaliyet; }
        maliyet.set(h.urunId, m);
      }
      const urunler: EnvanterUrunu[] = d.urunler.filter((u) => u.ortak || u.sahipFirmaId === firmaId).map((u) => ({
        id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, aktif: u.aktif, hesapTuru: u.hesapTuru ?? null, kategori: u.kategori1 ?? null, marka: u.marka ?? null,
        satisFiyati: q.fiyatGrubu ? (() => {
          const { sonuc } = fiyatBul(firmaId, { urunId: u.id, grupId: q.fiyatGrubu === 'genel' ? null : q.fiyatGrubu, tur: 'satis', tarih });
          return sonuc && sonuc.paraBirimi === 'TRY' ? Math.round(sonuc.birimFiyat * (1 - sonuc.iskontoOrani / 100) * 10000) / 10000 : null;
        })() : undefined,
      }));
      const sonuc = envanterHesapla({ urunler, miktarlar: [...miktar.values()], maliyetler: [...maliyet.values()],
        depoAdlari: Object.fromEntries(d.depolar.filter((x) => x.firmaId === firmaId).map((x) => [x.id, x.ad])), secenekler: { ...q, tarih } });
      return bekle({ tarih, ortalamaBaslangici: ortBas, fiyatGrubuAdi, ...sonuc });
    },
    async stokEkstresi(firmaId, urunId, q = {}) {
      izin(firmaId, 'stok.oku');
      const u = gorunurUrun(firmaId, urunId);
      const hs = d.hareketler.filter((x) => x.firmaId === firmaId && x.urunId === urunId && (!q.depoId || x.depoId === q.depoId))
        .sort((a, b) => a.tarih.localeCompare(b.tarih) || (a.zaman ?? 0) - (b.zaman ?? 0));
      const r3 = (n: number) => Math.round(n * 1000) / 1000;
      const devir = r3(hs.filter((x) => q.baslangic && x.tarih.slice(0, 10) < q.baslangic).reduce((t, x) => t + x.yon * x.miktar, 0));
      let bakiye = devir; let toplamGiris = 0; let toplamCikis = 0;
      const satirlar = hs.filter((x) => (!q.baslangic || x.tarih.slice(0, 10) >= q.baslangic) && (!q.bitis || x.tarih.slice(0, 10) <= q.bitis)).map((x) => {
        const giris = x.yon === 1 ? x.miktar : 0; const cikis = x.yon === -1 ? x.miktar : 0;
        toplamGiris += giris; toplamCikis += cikis; bakiye = r3(bakiye + giris - cikis);
        const sv = x.sevkiyatId ? d.sevkiyatlar.find((y) => y.id === x.sevkiyatId) : undefined;
        return { id: x.id, tarih: x.tarih.slice(0, 10), tur: x.tur, yon: x.yon, miktar: x.miktar, giris, cikis, bakiye, birimMaliyet: x.birimMaliyet,
          belgeNo: x.belgeNo, aciklama: x.aciklama, depoId: x.depoId, depoAdi: d.depolar.find((y) => y.id === x.depoId)?.ad ?? '',
          evrakId: x.evrakId ?? null, evrakNo: d.evraklar.find((y) => y.id === x.evrakId)?.no ?? null,
          siparisId: x.siparisId ?? null, siparisNo: d.siparisler.find((y) => y.id === x.siparisId)?.no ?? null,
          sevkiyatId: x.sevkiyatId ?? null, sevkiyatNo: sv ? sv.irsaliyeNo ?? sv.no : null };
      });
      return bekle({ urun: { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim }, devir, satirlar, toplamGiris: r3(toplamGiris), toplamCikis: r3(toplamCikis), sonBakiye: bakiye });
    },
    async cariEkstresi(firmaId, cariId, q = {}) {
      izin(firmaId, 'cari.oku');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      const hs = d.cariHareketler.filter((x) => x.cariId === cariId).sort((a, b) => a.tarih.localeCompare(b.tarih) || a.zaman - b.zaman);
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const devir = r2(hs.filter((x) => q.baslangic && x.tarih < q.baslangic).reduce((t, x) => t + x.borc - x.alacak, 0));
      let bakiye = devir; let toplamBorc = 0; let toplamAlacak = 0;
      const satirlar = hs.filter((x) => (!q.baslangic || x.tarih >= q.baslangic) && (!q.bitis || x.tarih <= q.bitis)).map(({ cariId: _c, zaman: _z, ...x }) => {
        toplamBorc += x.borc; toplamAlacak += x.alacak; bakiye = r2(bakiye + x.borc - x.alacak);
        return { ...x, bakiye, faturaId: d.faturalar.find((f) => f.no === x.belgeNo && f.cariId === cariId)?.id ?? null };
      });
      return bekle({ cari: { id: c.id, kod: c.kod, unvan: c.unvan, tur: c.tur, vergiNo: c.vergiNo, vergiDairesi: c.vergiDairesi, adres: c.adres, il: c.il ?? null, ilce: c.ilce ?? null, telefon: c.telefon },
        devir, satirlar, toplamBorc: r2(toplamBorc), toplamAlacak: r2(toplamAlacak), sonBakiye: bakiye });
    },
    async cariHareketleri(firmaId, f = {}) {
      izin(firmaId, 'cari.oku');
      const a = f.ara?.toLocaleLowerCase('tr');
      return bekle(d.cariHareketler.flatMap(({ cariId, zaman, ...x }) => {
        const c = d.cariler.find((y) => y.id === cariId && y.firmaId === firmaId);
        return c ? [{ ...x, zaman, cariId, cariKod: c.kod, cariUnvan: c.unvan, faturaId: d.faturalar.find((fa) => fa.no === x.belgeNo && fa.cariId === cariId)?.id ?? null }] : [];
      }).filter((x) => (!f.cariId || x.cariId === f.cariId) && (!f.belgeTuru || x.belgeTuru === f.belgeTuru)
        && (!f.baslangic || x.tarih >= f.baslangic) && (!f.bitis || x.tarih <= f.bitis)
        && (!a || [x.cariUnvan, x.belgeNo, x.aciklama].some((y) => y?.toLocaleLowerCase('tr').includes(a))))
        .sort((x, y) => y.tarih.localeCompare(x.tarih) || y.zaman - x.zaman).map(({ zaman: _z, ...x }) => x));
    },
    async fiyatGruplari(firmaId) {
      izin(firmaId, 'stok.oku');
      return bekle(d.fiyatGruplari.filter((g) => g.firmaId === firmaId)
        .sort((a, b) => b.tur.localeCompare(a.tur) || Number(b.aktif) - Number(a.aktif) || a.kod.localeCompare(b.kod)).map(grupGorunum));
    },
    async fiyatGrubuKaydet(firmaId, g, id) {
      izin(firmaId, 'stok.yaz');
      const kod = g.kod.trim(); const ad = g.ad.trim();
      if (!kod || !ad) throw hata(400, 'gecersiz_girdi', 'Kod ve ad girilmeli.');
      const cakisan = d.fiyatGruplari.find((x) => x.firmaId === firmaId && x.id !== id
        && (x.kod.toLowerCase() === kod.toLowerCase() || x.ad.toLowerCase() === ad.toLowerCase()));
      if (cakisan) throw hata(409, 'cakisma', `${cakisan.kod} kodlu "${cakisan.ad}" grubu zaten var.`);
      let kayit = id ? d.fiyatGruplari.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !kayit) throw hata(404, 'bulunamadi', 'Fiyat grubu bulunamadı.');
      if (kayit && kayit.tur !== g.tur) {
        const gv = grupGorunum(kayit);
        if (gv.cariSayisi || gv.urunSayisi) throw hata(409, 'cakisma', 'Fiyatı ya da carisi olan grubun türü değiştirilemez.');
      }
      if (!kayit) { kayit = { id: yeniId(), firmaId, kod, ad, tur: g.tur, aciklama: g.aciklama || null, aktif: g.aktif }; d.fiyatGruplari.push(kayit); }
      else Object.assign(kayit, { kod, ad, tur: g.tur, aciklama: g.aciklama || null, aktif: g.aktif });
      kaydet();
      return bekle(grupGorunum(kayit));
    },
    async fiyatGrubuCarileri(firmaId, id, cariIdler) {
      izin(firmaId, 'cari.yaz');
      const g = d.fiyatGruplari.find((x) => x.id === id && x.firmaId === firmaId);
      if (!g) throw hata(404, 'bulunamadi', 'Fiyat grubu bulunamadı.');
      const alan = g.tur === 'satis' ? 'satisFiyatGrubuId' : 'alisFiyatGrubuId';
      const uygun = g.tur === 'satis' ? ['musteri', 'her_ikisi'] : ['tedarikci', 'her_ikisi'];
      const idler = new Set(cariIdler);
      for (const cid of idler) {
        if (!d.cariler.some((c) => c.id === cid && c.firmaId === firmaId && uygun.includes(c.tur))) {
          throw hata(400, 'gecersiz_girdi', g.tur === 'satis' ? 'Satış fiyat grubu yalnızca müşterilere uygulanır.' : 'Alış fiyat grubu yalnızca tedarikçilere uygulanır.');
        }
      }
      let eklenen = 0; let cikarilan = 0;
      for (const c of d.cariler.filter((x) => x.firmaId === firmaId)) {
        if (c[alan] === id && !idler.has(c.id)) { c[alan] = null; cikarilan++; }
        else if (idler.has(c.id) && c[alan] !== id) { c[alan] = id; eklenen++; }
      }
      kaydet();
      return bekle({ eklenen, cikarilan, toplam: idler.size });
    },
    async cariFiyatGrubuKaydet(firmaId, cariId, g) {
      izin(firmaId, 'cari.yaz');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      grupDenetle(firmaId, c.tur, g.satisFiyatGrubuId, g.alisFiyatGrubuId);
      c.satisFiyatGrubuId = g.satisFiyatGrubuId || null; c.alisFiyatGrubuId = g.alisFiyatGrubuId || null;
      kaydet();
      return bekle(g);
    },
    async fiyat(firmaId, s) {
      izin(firmaId, 'stok.oku');
      const { sonuc, grupAdi } = fiyatBul(firmaId, { ...s, tur: s.tur ?? 'satis' });
      return bekle({ ...(sonuc ?? { birimFiyat: null }), grupAdi });
    },
    async cariSinif(firmaId, cariId, sinif) {
      izin(firmaId, 'cari.yaz');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      if (sinif === 'aday' && c.sinif !== 'aday' && d.cariHareketler.some((h) => h.cariId === cariId)) throw hata(409, 'hareket_var', `${c.kod} carinin hareketi var; cari adayına çevrilemez.`);
      c.sinif = sinif; kaydet();
      return bekle({ id: cariId, sinif });
    },
    async finansHesaplari(firmaId, tur) {
      izin(firmaId, 'cari.oku');
      const sira: FinansHesapTuru[] = ['kasa', 'banka', 'pos'];
      return bekle((d.finansHesaplar ?? []).filter((h) => h.firmaId === firmaId && (!tur || h.tur === tur))
        .sort((a, b) => sira.indexOf(a.tur) - sira.indexOf(b.tur) || a.kod.localeCompare(b.kod)).map(finansHesapGorunum));
    },
    async finansHesapKaydet(firmaId, g, id) {
      izin(firmaId, 'cari.yaz');
      d.finansHesaplar ??= [];
      const kod = g.kod.trim(); const ad = g.ad.trim();
      if (!kod || ad.length < 2) throw hata(400, 'gecersiz_girdi', 'Kod ve ad girilmeli.');
      const iban = g.iban?.replace(/\s/g, '').toUpperCase() || null;
      if (iban && !/^TR[0-9]{24}$/.test(iban)) throw hata(400, 'gecersiz_girdi', 'IBAN TR ile başlayan 26 karakter olmalı.');
      if (d.finansHesaplar.some((h) => h.firmaId === firmaId && h.kod === kod && h.id !== id)) throw hata(409, 'cakisma', 'Bu kodla bir hesap zaten var.');
      const onceki = id ? d.finansHesaplar.find((h) => h.id === id && h.firmaId === firmaId) : undefined;
      if (id && !onceki) throw hata(404, 'bulunamadi', 'Hesap bulunamadı.');
      if (onceki && onceki.tur !== g.tur) throw hata(409, 'tur_degismez', 'Hesabın türü değiştirilemez.');
      const aktif = g.aktif ?? true;
      if (onceki?.aktif && !aktif && Math.round(hesapBakiye(onceki.id) * 100) !== 0) throw hata(409, 'bakiye_var', `${onceki.ad} hesabının bakiyesi sıfır değil; pasife almadan önce virmanla boşaltın.`);
      if (g.tur === 'pos' && g.bankaHesapId && d.finansHesaplar.find((h) => h.id === g.bankaHesapId)?.tur !== 'banka') throw hata(400, 'gecersiz_girdi', 'POS hesabının bağlı olduğu hesap bir banka hesabı olmalı.');
      const v: DemoFinansHesap = { id: id ?? yeniId(), firmaId, tur: g.tur, kod, ad, paraBirimi: g.paraBirimi || 'TRY', bankaAdi: g.tur === 'kasa' ? null : g.bankaAdi || null,
        sube: g.sube || null, hesapNo: g.hesapNo || null, iban: g.tur === 'banka' ? iban : null, bankaHesapId: g.tur === 'pos' ? g.bankaHesapId || null : null,
        komisyonOrani: g.tur === 'pos' && g.komisyonOrani != null ? Number(g.komisyonOrani) : null, aciklama: g.aciklama || null, aktif,
        muhasebeKodu: g.muhasebeKodu || null };
      muh.kartHesabiDenetle(firmaId, g.muhasebeKodu);
      if (onceki) Object.assign(onceki, v); else d.finansHesaplar.push(v);
      kaydet();
      return bekle(finansHesapGorunum(onceki ?? v));
    },
    async finansEkstresi(firmaId, id, q = {}) {
      izin(firmaId, 'cari.oku');
      const h = (d.finansHesaplar ?? []).find((x) => x.id === id && x.firmaId === firmaId);
      if (!h) throw hata(404, 'bulunamadi', 'Hesap bulunamadı.');
      const hepsi = finansHareketSatirlari(firmaId).filter((x) => x.hesapId === id).reverse();
      const devir = kurus(hepsi.filter((x) => q.baslangic && x.tarih < q.baslangic).reduce((t, x) => t + x.giris - x.cikis, 0));
      let bakiye = devir; let toplamGiris = 0; let toplamCikis = 0;
      const satirlar = hepsi.filter((x) => (!q.baslangic || x.tarih >= q.baslangic) && (!q.bitis || x.tarih <= q.bitis))
        .map((x) => { toplamGiris += x.giris; toplamCikis += x.cikis; bakiye = kurus(bakiye + x.giris - x.cikis); return { ...x, bakiye }; });
      return bekle({ hesap: finansHesapGorunum(h), devir, satirlar, toplamGiris: kurus(toplamGiris), toplamCikis: kurus(toplamCikis), sonBakiye: bakiye });
    },
    async finansHareketleri(firmaId, f = {}) {
      izin(firmaId, 'cari.oku');
      const a = f.ara?.toLocaleLowerCase('tr');
      return bekle(finansHareketSatirlari(firmaId).filter((x) => (!f.tur || x.hesapTuru === f.tur) && (!f.hesapId || x.hesapId === f.hesapId)
        && (!f.baslangic || x.tarih >= f.baslangic) && (!f.bitis || x.tarih <= f.bitis)
        && (!a || [x.evrakNo, x.aciklama, x.belgeNo].some((y) => y?.toLocaleLowerCase('tr').includes(a)))));
    },
    async finansEvraklari(firmaId, f = {}) {
      izin(firmaId, 'cari.oku');
      const a = f.ara?.toLocaleLowerCase('tr');
      return bekle((d.finansEvraklar ?? []).filter((e) => e.firmaId === firmaId).map((e) => {
        const cariler = [...new Set(e.satirlar.filter((s) => s.cariId).map(satirAdi))];
        const hesaplar = [...new Set(e.satirlar.filter((s) => s.hesapId).map(satirAdi))];
        return { e, o: { id: e.id, tur: e.tur, no: e.no, tarih: e.tarih, belgeNo: e.belgeNo, aciklama: e.aciklama, tutar: kurus(e.satirlar.reduce((t, s) => t + s.borc, 0)),
          satirSayisi: e.satirlar.length, cariler: cariler.join(', ') || null, hesaplar: hesaplar.join(', ') || null, cekSayisi: e.satirlar.filter((s) => s.cekId).length,
          iptal: !!e.iptalEdenId, ters: !!e.iptalEdilenId, olusturan: e.olusturan } };
      }).filter(({ e, o }) => (!f.grup || (f.grup === 'cari' ? e.satirlar.some((s) => s.cariId) : FINANS_EVRAK_TURLERI[e.tur].grup === f.grup))
        && (!f.tur || e.tur === f.tur) && (!f.cariId || e.satirlar.some((s) => s.cariId === f.cariId))
        && (!f.baslangic || e.tarih >= f.baslangic) && (!f.bitis || e.tarih <= f.bitis)
        && (!a || [o.no, o.aciklama, o.belgeNo, o.cariler].some((y) => y?.toLocaleLowerCase('tr').includes(a))))
        .sort((x, y) => y.e.tarih.localeCompare(x.e.tarih) || y.e.zaman - x.e.zaman).map(({ o }) => o));
    },
    async finansEvraki(firmaId, id) {
      izin(firmaId, 'cari.oku');
      const e = (d.finansEvraklar ?? []).find((x) => x.id === id && x.firmaId === firmaId);
      if (!e) throw hata(404, 'bulunamadi', 'Evrak bulunamadı.');
      return bekle(finansDetay(e));
    },
    async finansEvrakEkle(firmaId, g) {
      izin(firmaId, 'cari.yaz');
      const e = finansIsle(firmaId, g, oturum!.adSoyad);
      kaydet();
      return bekle(finansDetay(e));
    },
    async finansEvrakIptal(firmaId, id) {
      izin(firmaId, 'cari.yaz');
      const e = (d.finansEvraklar ?? []).find((x) => x.id === id && x.firmaId === firmaId);
      if (!e) throw hata(404, 'bulunamadi', 'Evrak bulunamadı.');
      if (e.iptalEdenId) throw hata(409, 'iptal_edilmis', `${e.no} zaten ${d.finansEvraklar!.find((x) => x.id === e.iptalEdenId)?.no} ile iptal edildi.`);
      if (e.iptalEdilenId) throw hata(409, 'iptal_evraki', `${e.no} bir iptal evrakı; iptal edilemez.`);
      if (FINANS_EVRAK_TURLERI[e.tur].grup === 'bordro') throw hata(409, 'bordro_iptal', 'Çek/senet bordroları iptal edilemez; çekin durumunu ters bordroyla (ör. çıkış, tahsil) düzeltin.');
      const ters = finansIsle(firmaId, { tur: e.tur, tarih: gunOnce(0), belgeNo: e.no, aciklama: `${e.no} iptali`,
        satirlar: e.satirlar.map((s) => ({ hesapId: s.hesapId ?? undefined, cariId: s.cariId ?? undefined, borc: s.alacak, alacak: s.borc, vade: s.vade ?? undefined, aciklama: `${e.no} iptali` })) }, oturum!.adSoyad, e.id);
      e.iptalEdenId = ters.id; kaydet();
      return bekle(finansDetay(e));
    },
    async cekler(firmaId, f = {}) {
      izin(firmaId, 'cari.oku');
      const ev = (id: string) => d.finansEvraklar!.find((x) => x.id === id)!;
      const unvan = (id: string | null) => (id ? d.cariler.find((c) => c.id === id)?.unvan ?? null : null);
      return bekle((d.cekler ?? []).filter((c) => c.firmaId === firmaId && (!f.acik || c.durum === 'portfoy') && (!f.yon || c.yon === f.yon))
        .sort((a, b) => a.vade.localeCompare(b.vade) || a.no.localeCompare(b.no))
        .map((c): CekSenet => { const { firmaId: _f, ...r } = c; return { ...r, cariUnvan: unvan(c.cariId), sonCariUnvan: unvan(c.sonCariId),
          girisEvrakNo: ev(c.girisEvrakId).no, girisTarihi: ev(c.girisEvrakId).tarih, sonEvrakNo: ev(c.sonEvrakId).no }; }));
    },
    async vadeliHareketler(firmaId, cariId) {
      izin(firmaId, 'cari.oku');
      const cariler = new Map(d.cariler.filter((c) => c.firmaId === firmaId && (!cariId || c.id === cariId)).map((c) => [c.id, c]));
      const hs = d.cariHareketler.filter((h) => cariler.has(h.cariId));
      return bekle(acikKalemler(hs.map((h) => ({ id: h.id, cariId: h.cariId, tarih: h.tarih, vade: h.vade ?? null, borc: h.borc, alacak: h.alacak })), gunOnce(0)).map((k) => {
        const h = hs.find((x) => x.id === k.id)!; const c = cariler.get(k.cariId)!;
        return { ...k, cariKod: c.kod, cariUnvan: c.unvan, belgeTuru: h.belgeTuru, belgeNo: h.belgeNo, aciklama: h.aciklama };
      }));
    },
    ...muh.api,
    async cariMuhasebeKaydet(firmaId, cariId, g) {
      izin(firmaId, 'cari.yaz');
      const c = d.cariler.find((x) => x.id === cariId && x.firmaId === firmaId);
      if (!c) throw hata(404, 'bulunamadi', 'Cari bulunamadı.');
      muh.kartHesabiDenetle(firmaId, g.muhasebeKodu); muh.baglantiDenetle(firmaId, g.muhBaglantiId, 'cari');
      c.muhasebeKodu = g.muhasebeKodu || null; c.muhBaglantiId = g.muhBaglantiId || null;
      kaydet();
      return bekle(cariGorunum(c));
    },
    async babs(firmaId, ay, esik) {
      izin(firmaId, 'cari.oku');
      const r = babsHesapla(d.faturalar.filter((f) => f.firmaId === firmaId).map((f) => ({ cariId: f.cariId, yon: f.yon, tarih: f.tarih, matrah: f.araToplam, iptal: f.durum === 'iptal' })), ay, esik);
      return bekle(r.filter((s) => !d.cariler.find((x) => x.id === s.cariId)?.kart?.babsMuaf)
        .map((s) => { const c = d.cariler.find((x) => x.id === s.cariId); return { ...s, cariKod: c?.kod ?? '', cariUnvan: c?.unvan ?? '', vergiNo: c?.vergiNo ?? null, eposta: (c?.kart?.mutabakatEposta as string | undefined) ?? c?.eposta ?? null }; }));
    },
  });
}
