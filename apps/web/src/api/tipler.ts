import type { IkApi } from './ikTipler';
import type { LojistikApi } from './lojistikTipler';
import type { UretimApi } from './uretimTipler';
import type { EBelgeSeriTuru, EvrakNumaraTuru } from '@erp/ortak';
export type FirmaTuru = 'merkez' | 'franchise' | 'bagimsiz';
export type CariTuru = 'musteri' | 'tedarikci' | 'her_ikisi';
export type BelgeTuru = 'acilis' | 'fatura' | 'tahsilat' | 'odeme' | 'iade' | 'duzeltme' | 'cek' | 'mahsup';
import type { CariSinifi, CekDurumu, CekTuru, CekYonu, FinansEvrakTuru, FinansHesapTuru, FinansSatirGirdisi } from '@erp/ortak';
import type { CariKart } from '@erp/ortak';
import type { BakiyeTuru, BaglantiTuru, MizanSatiri, MuhFisTuru, MuhKaynakTuru, MuhasebeAyari } from '@erp/ortak';
export type StokHareketTuru = 'acilis' | 'giris' | 'cikis' | 'sayim_fazlasi' | 'sayim_eksigi' | 'fire' | 'transfer' | 'sevk' | 'kabul' | 'iade' | 'uretim_giris' | 'uretim_cikis';
export type Birim = 'ADET' | 'KG' | 'GR' | 'LT' | 'ML' | 'PAKET' | 'KOLI' | 'PORSIYON';

export interface Ben {
  kullaniciId: string;
  adSoyad: string;
  eposta: string;
  merkezYetkili: boolean;
  firmalar: { id: string; unvan: string; tur: FirmaTuru; izinler: string[] }[];
}

export interface Cari {
  id: string; kod: string; tur: CariTuru; unvan: string;
  vergiNo: string | null; vergiDairesi: string | null; telefon: string | null;
  eposta: string | null; adres: string | null; riskLimiti: number | null;
  aktif: boolean; bakiye: number;
  il?: string | null; ilce?: string | null; efaturaMukellefi?: boolean; efaturaEtiket?: string | null; eirsaliyeEtiket?: string | null;
  satisFiyatGrubuId?: string | null; alisFiyatGrubuId?: string | null; satisFiyatGrubu?: string | null; alisFiyatGrubu?: string | null;
  sinif?: CariSinifi;
  muhasebeKodu?: string | null; muhBaglantiId?: string | null; muhasebeHesapAdi?: string | null; muhBaglanti?: string | null;
  kart?: CariKart;
}
export interface CariHareket {
  id: string; tarih: string; belgeTuru: BelgeTuru; belgeNo: string | null;
  aciklama: string | null; borc: number; alacak: number; bakiye?: number; vade?: string | null; finansEvrakId?: string | null;
}

// ---------------------------------------------------------------- Finans
export interface FinansHesap {
  id: string; tur: FinansHesapTuru; kod: string; ad: string; paraBirimi: string; bankaAdi: string | null; sube: string | null; hesapNo: string | null;
  iban: string | null; bankaHesapId: string | null; bankaHesapAdi: string | null; komisyonOrani: number | null; aciklama: string | null; aktif: boolean;
  giris: number; cikis: number; bakiye: number; sonHareket: string | null; muhasebeKodu?: string | null;
}
export interface FinansHesapGirdisi {
  tur: FinansHesapTuru; kod: string; ad: string; paraBirimi?: string; bankaAdi?: string; sube?: string; hesapNo?: string; iban?: string;
  bankaHesapId?: string; komisyonOrani?: number; aciklama?: string; aktif?: boolean; muhasebeKodu?: string;
}
export interface FinansHareket {
  id: string; tarih: string; evrakId: string; evrakNo: string; evrakTuru: FinansEvrakTuru; belgeNo: string | null; aciklama: string | null;
  hesapId: string; hesapKodu: string; hesapAdi: string; hesapTuru: FinansHesapTuru; giris: number; cikis: number; iptal: boolean; karsi: string | null; bakiye?: number;
}
export interface FinansEkstresi { hesap: FinansHesap; devir: number; satirlar: (FinansHareket & { bakiye: number })[]; toplamGiris: number; toplamCikis: number; sonBakiye: number }
export interface FinansEvrakOzeti {
  id: string; tur: FinansEvrakTuru; no: string; tarih: string; belgeNo: string | null; aciklama: string | null; tutar: number; satirSayisi: number;
  cariler: string | null; hesaplar: string | null; cekSayisi: number; iptal: boolean; ters: boolean; olusturan: string | null;
}
export interface FinansEvrakSatiri {
  id: string; sira: number; hesapId: string | null; cariId: string | null; cekId: string | null; borc: number; alacak: number; vade: string | null;
  aciklama: string | null; ad: string; kod: string | null; satirTuru: FinansHesapTuru | 'cari' | CekTuru; cekVade: string | null;
}
export interface FinansEvrakDetay {
  id: string; tur: FinansEvrakTuru; no: string; tarih: string; belgeNo: string | null; aciklama: string | null; olusturmaZamani: string; olusturan: string | null;
  iptalEdilenId: string | null; iptalEdilenNo: string | null; iptalEdenId: string | null; iptalEdenNo: string | null; tutar: number; satirlar: FinansEvrakSatiri[];
}
export interface FinansEvrakGirdisi { tur: FinansEvrakTuru; tarih?: string; belgeNo?: string; aciklama?: string; satirlar: FinansSatirGirdisi[] }
export interface CekSenet {
  id: string; tur: CekTuru; yon: CekYonu; no: string; banka: string | null; sube: string | null; hesapNo: string | null; kesideci: string | null;
  tutar: number; vade: string; durum: CekDurumu; cariId: string | null; cariUnvan: string | null; sonCariId: string | null; sonCariUnvan: string | null;
  girisEvrakId: string; girisEvrakNo: string; girisTarihi: string; sonEvrakId: string; sonEvrakNo: string;
}
export interface VadeliKalem {
  id: string; cariId: string; cariKod: string; cariUnvan: string; tarih: string; vade: string; yon: 'borc' | 'alacak'; tutar: number; kalan: number; gun: number;
  belgeTuru: BelgeTuru; belgeNo: string | null; aciklama: string | null;
}
export interface BabsSatiri { cariId: string; cariKod: string; cariUnvan: string; vergiNo: string | null; eposta: string | null; form: 'Ba' | 'Bs'; belgeSayisi: number; matrah: number; esikUstu: boolean }
export interface FinansEvrakFiltresi { grup?: 'kasa' | 'banka' | 'bordro' | 'mahsup' | 'cari'; tur?: FinansEvrakTuru; cariId?: string; baslangic?: string; bitis?: string; ara?: string }
export interface FinansHareketFiltresi { tur?: FinansHesapTuru; hesapId?: string; baslangic?: string; bitis?: string; ara?: string }
export type CariDetay = Cari & { hareketler: CariHareket[] };

export interface Urun {
  id: string; kod: string; ad: string; barkod: string | null; birim: Birim;
  kdvOrani: number; kritikStok: number; lotTakibi: boolean; sktTakibi: boolean;
  ortak: boolean; aktif: boolean; sahipFirmaId: string; toplamStok: number;
  marka?: string | null; kategori1?: string | null; hesapTuru?: HesapTuru;
  alisKdv?: number; kategori2?: string | null; rafReyon?: string | null;
  satisFiyati?: number | null; alisFiyati?: number | null;
  seriTakibi?: boolean; kategori3?: string | null;
  /** Firmada stok hareketi var mı? Hareketi olmayan kart silinebilir. */
  hareketVar?: boolean;
}

export type HesapTuru = 'ticari_mal' | 'hammadde' | 'yari_mamul' | 'mamul' | 'sarf' | 'hizmet' | 'demirbas';
export type ParaBirimi = 'TRY' | 'USD' | 'EUR';
export interface UrunFiyat {
  tur: 'satis' | 'alis'; liste: string; birim: Birim; fiyat: number; paraBirimi: ParaBirimi; kdvDahil: boolean;
  baslangic?: string | null; bitis?: string | null; ortak?: boolean;
  /** Boşsa genel (grupsuz) fiyattır. */
  fiyatGrubuId?: string | null;
  /** Kademeli fiyat: bu miktar ve üstü için geçerli. */
  minMiktar?: number;
}
/** Kartın üst kısmındaki varsayılan satış/alış fiyatı (Desen ERP'deki Fiyat Bilgileri başlığı). */
export interface FiyatAyar {
  satisFiyati: number | null; satisDoviz: ParaBirimi; satisKdvDahil: boolean; satisIskonto: number;
  alisFiyati: number | null; alisDoviz: ParaBirimi; alisKdvDahil: boolean; alisIskonto: number;
  hedefKarlilik: number | null;
}
export interface UrunMaliyet {
  sonAlis: number | null; sonAlisTarihi: string | null; ortalama: number | null;
  girisler: { tarih: string; tur: string; miktar: number; birimMaliyet: number; belgeNo: string | null; depo: string }[];
}
export interface FiyatGrubu { id: string; kod: string; ad: string; tur: 'satis' | 'alis'; aciklama: string | null; aktif: boolean; cariSayisi: number; urunSayisi: number }
export interface FiyatGrubuGirdisi { kod: string; ad: string; tur: 'satis' | 'alis'; aciklama?: string; aktif: boolean }
export interface FiyatYaniti {
  birimFiyat: number | null; fiyat?: number; paraBirimi?: ParaBirimi; kdvDahil?: boolean; iskontoOrani?: number;
  kaynak?: 'grup' | 'genel' | 'varsayilan'; minMiktar?: number; grupAdi: string | null;
}
/** Stok kartının kaydedilen hali (POST/PUT gövdesi). */
export interface UrunKartGirdisi {
  kod: string; ad: string; muhasebeKodu?: string | null; muhBaglantiId?: string | null; muhasebeHesapAdi?: string | null; kisaAd?: string | null; digerAd?: string | null; barkod?: string | null; birim: Birim;
  kdvOrani: number; alisKdv: number; iadeKdv: number; otvOrani: number;
  kritikStok: number; optimumStok: number; tedarikGun: number; tuketimGun: number;
  marka?: string | null; model?: string | null; kategori1?: string | null; kategori2?: string | null; kategori3?: string | null;
  hesapTuru: HesapTuru; gtipNo?: string | null; mensei?: string | null; rafReyon?: string | null;
  lotTakibi: boolean; sktTakibi: boolean; seriTakibi: boolean; bakiyeKontrolu: boolean;
  iadeGun: number; iadeEdilemez: boolean;
  posKodu?: string | null; posaGitsin: boolean; teraziUrunu: boolean; teraziCarpani: number;
  aciklama?: string | null; ekAciklama?: string | null; ozelAlanlar: Record<string, string>;
  aktif: boolean; ortak: boolean;
  birimler: { birim: Birim; carpan: number }[];
  barkodlar: { barkod: string; birim: Birim }[];
  fiyatlar: UrunFiyat[];
  fiyatAyar?: FiyatAyar;
  depolar: { depoId: string; asgari: number; azami?: number | null; raf?: string | null }[];
  tedarikciler: { cariId: string; tedarikciUrunKodu?: string | null; tedarikGun: number; fiyat?: number | null; varsayilan: boolean }[];
  alternatifler: string[];
  boyutlar: { ad: string; degerler: string[] }[];
  varyantlar: UrunVaryant[];
  bilesenler: { bilesenId: string; miktar: number }[];
  eticaret: UrunEticaret;
  guncelleme?: string;
}
export interface UrunVaryant { kod: string; ozellikler: Record<string, string>; barkod?: string | null; fiyatFarki: number; aktif: boolean }
export interface UrunEticaret {
  yayinda?: boolean; baslik?: string | null; aciklama?: string | null; url?: string | null; kategoriYolu?: string | null;
  anahtarKelimeler?: string | null; agirlikKg?: number | null; enCm?: number | null; boyCm?: number | null; yukseklikCm?: number | null;
}
export interface UrunDokuman { id: string; ad: string; tur: string; boyut: number; kapak: boolean; ortak: boolean; bizim: boolean; zaman: string }
export interface DokumanGirdisi { ad: string; tur: string; icerik: string; kapak?: boolean; ortak?: boolean }
export interface UrunKarti extends Omit<UrunKartGirdisi, 'depolar' | 'tedarikciler' | 'alternatifler' | 'bilesenler'> {
  bilesenler: { bilesenId: string; kod: string; ad: string; birim: Birim; miktar: number; stok: number }[];
  dokumanlar: UrunDokuman[];
  id: string; sahipFirmaId: string; duzenlenebilir: boolean; guncelleme: string;
  tavsiyeFiyatlar: UrunFiyat[];
  maliyet?: UrunMaliyet;
  depolar: { depoId: string; depoAdi: string; ayarli: boolean; asgari: number; azami: number | null; raf: string | null; miktar: number }[];
  tedarikciler: (UrunKartGirdisi['tedarikciler'][number] & { cariAdi: string })[];
  alternatifler: { id: string; kod: string; ad: string }[];
}
export interface Depo { id: string; kod: string; ad: string; aktif: boolean; subeId: string | null; subeAdi?: string | null; urunSayisi: number }
export interface Sube { id: string; kod: string; ad: string }

export interface StokBakiye {
  depoId: string; depoAdi: string; urunId: string; urunKodu: string; urunAdi: string;
  birim: Birim; miktar: number; kritikStok: number; kritik: boolean;
}
export interface StokHareket {
  id: string; tarih: string; tur: StokHareketTuru; yon: 1 | -1; miktar: number;
  birimMaliyet: number | null; lotNo: string | null; skt: string | null; belgeNo: string | null;
  aciklama: string | null; depoId: string; depoAdi: string; urunId: string; urunAdi: string; birim: Birim; urunKodu?: string;
}
export interface StokHareketSorgusu { depoId?: string; urunId?: string; baslangic?: string; bitis?: string; lotlu?: '1'; limit?: string }

import type { StokTanimTuru } from '@erp/ortak';
export interface StokTanim { id: string; tur: StokTanimTuru; kod: string; ad: string; aciklama: string | null; ek: Record<string, string | number>; aktif: boolean; kullanim: number | null }
export interface StokTanimGirdisi { tur: StokTanimTuru; kod: string; ad: string; aciklama?: string; ek?: Record<string, string | number | null>; aktif: boolean }
export interface StokTanimListesi { kayitlar: StokTanim[]; tanimsiz: { ad: string; sayi: number }[] }
export interface StokParti {
  urunId: string; urunKodu: string; urunAdi: string; birim: Birim; depoId: string; depoAdi: string; lotNo: string; skt: string | null;
  miktar: number; ilkTarih: string; sonTarih: string; hareketSayisi: number; kalanGun: number | null;
}
export interface FiyatListesiSatiri {
  urunId: string; urunKodu: string; urunAdi: string; birim: Birim; aktif: boolean; kdvOrani: number; kategori1: string | null; marka: string | null;
  fiyat: number | null; paraBirimi: ParaBirimi; kdvDahil: boolean; iskonto: number;
  grupFiyatlari: { grup: string; birim: string; minMiktar: number; fiyat: number; paraBirimi: ParaBirimi; baslangic: string | null; bitis: string | null }[];
}
export interface StokEslestirme {
  eslesmeler: { id: string; urunId: string; urunKodu: string; urunAdi: string; cariId: string; cariKodu: string; cariUnvan: string; tedarikciKodu: string | null; fiyat: number | null; tedarikGun: number; varsayilan: boolean }[];
  eksikler: { urunId: string; urunKodu: string; urunAdi: string; cariId: string; cariUnvan: string; siparisSayisi: number }[];
}
export interface MaliAnalizSorgusu { tarih?: string; maliyet?: 'ortalama' | 'sonAlis'; cariBas?: string; cariBit?: string }
export interface MaliKalemGirdisi { kod: string; tutar: number; aciklama?: string }
export interface TopluGuncellemeAlanlari {
  marka?: string | null; kategori1?: string | null; kategori2?: string | null; kategori3?: string | null; rafReyon?: string | null;
  hesapTuru?: HesapTuru; kdvOrani?: 0 | 1 | 10 | 20; alisKdv?: 0 | 1 | 10 | 20; kritikStok?: number; aktif?: boolean;
}

export interface CariGirdisi {
  kod: string; tur: CariTuru; unvan: string; vergiNo?: string; vergiDairesi?: string;
  telefon?: string; eposta?: string; adres?: string; riskLimiti?: number;
  il?: string; ilce?: string; efaturaMukellefi?: boolean; efaturaEtiket?: string; eirsaliyeEtiket?: string;
  satisFiyatGrubuId?: string | null; alisFiyatGrubuId?: string | null; sinif?: CariSinifi;
  muhasebeKodu?: string | null; muhBaglantiId?: string | null;
  kart?: CariKart;
}
export interface CariHareketGirdisi { tarih?: string; belgeTuru: BelgeTuru; belgeNo?: string; aciklama?: string; borc: number; alacak: number; vade?: string }
export interface DepoGirdisi { kod: string; ad: string; subeId?: string }
export interface StokHareketGirdisi {
  depoId: string; urunId: string; tur: Exclude<StokHareketTuru, 'transfer' | 'sevk' | 'kabul' | 'iade'>; miktar: number;
  birimMaliyet?: number; lotNo?: string; skt?: string; belgeNo?: string; aciklama?: string;
}
export type EvrakTuru = 'acilis' | 'giris' | 'cikis' | 'fire' | 'sayim' | 'transfer';
/** Evrak listesinde hem elle girilen evraklar hem sipariş/sevkiyattan doğan hareket grupları bulunur. */
export interface StokEvrakOzeti {
  kaynak: 'evrak' | 'siparis' | 'sevkiyat'; id: string; kaynakId: string; tur: string; no: string; tarih: string;
  depoId: string; depoAdi: string; hedefDepoId: string | null; hedefDepoAdi: string | null;
  belgeNo: string | null; aciklama: string | null; satirSayisi: number; toplamMiktar: number; duzenlenebilir: boolean;
}
export interface StokEvrakSatiri {
  id?: string; urunId: string; urunKodu?: string; urunAdi?: string; birim?: Birim; miktar: number; yon?: 1 | -1; tur?: string;
  birimMaliyet?: number | null; lotNo?: string | null; skt?: string | null; aciklama?: string | null;
}
export interface StokEvrak {
  id: string; tur: EvrakTuru; no: string; tarih: string; depoId: string; depoAdi: string; hedefDepoId: string | null; hedefDepoAdi: string | null;
  belgeNo: string | null; aciklama: string | null; duzenlenebilir: boolean; satirlar: StokEvrakSatiri[];
}
export interface StokEvrakGirdisi {
  tur: EvrakTuru; tarih?: string; depoId: string; hedefDepoId?: string; belgeNo?: string; aciklama?: string;
  satirlar: { urunId: string; miktar: number; yon?: 1 | -1; birimMaliyet?: number; lotNo?: string; skt?: string; aciklama?: string }[];
}
export interface EkstreSorgusu { baslangic?: string; bitis?: string; depoId?: string }
export interface EnvanterSorgusu {
  tarih?: string; depoId?: string; haricDepoId?: string; depoGruplu?: boolean;
  maliyet?: MaliyetYontemi; ortalamaDonemi?: OrtalamaDonemi; ortalamaYoksaSonAlis?: boolean;
  /** 'genel' ya da satış fiyat grubu id'si; boşsa fiyat sütunu gelmez. */
  fiyatGrubu?: string;
  bakiye?: BakiyeDurumu; aktiflik?: Aktiflik; kodBas?: string; kodBit?: string;
  hesapTuru?: string; kategori?: string; marka?: string; ara?: string; siralama?: EnvanterSiralamasi;
}
export interface AgOzetSatiri { firmaId: string; unvan: string; alacak: number; borc: number; fark: number; stokDegeri: number | null; buAySatis: number; netDurum: number }
export type YonetimRaporu = YonetimOzeti & { ag: AgOzetSatiri[] };
export interface StokEnvanteri { tarih: string; ortalamaBaslangici: string | null; fiyatGrubuAdi: string | null; satirlar: EnvanterSatiri[]; toplam: EnvanterToplami }
export interface StokEkstresi {
  urun: { id: string; kod: string; ad: string; birim: Birim }; devir: number; toplamGiris: number; toplamCikis: number; sonBakiye: number;
  satirlar: { id: string; tarih: string; tur: StokHareketTuru; yon: 1 | -1; miktar: number; giris: number; cikis: number; bakiye: number;
    birimMaliyet: number | null; belgeNo: string | null; aciklama: string | null; depoAdi: string; depoId: string;
    evrakId: string | null; evrakNo: string | null; siparisId: string | null; siparisNo: string | null; sevkiyatId: string | null; sevkiyatNo: string | null }[];
}
export interface CariEkstresi {
  cari: { id: string; kod: string; unvan: string; tur: CariTuru; vergiNo: string | null; vergiDairesi: string | null; adres: string | null; il: string | null; ilce: string | null; telefon: string | null };
  devir: number; toplamBorc: number; toplamAlacak: number; sonBakiye: number;
  satirlar: (CariHareket & { bakiye: number; faturaId: string | null })[];
}
export type CariHareketSatiri = CariHareket & { faturaId: string | null; cariId: string; cariKod: string; cariUnvan: string };
export interface TransferGirdisi { kaynakDepoId: string; hedefDepoId: string; urunId: string; miktar: number; aciklama?: string }

import type { MaliyetAnalizi, MaliyetAyari, MaliyetYontemiKodu } from '@erp/ortak';
import type { BelgeAyarlari, KarlilikDonemi, MaliAnaliz, TeklifFirmasi, UrunKarliligi, YonetimOzeti } from '@erp/ortak';
import type { Aktiflik, BakiyeDurumu, EnvanterSatiri, EnvanterSiralamasi, EnvanterToplami, MaliyetYontemi, OrtalamaDonemi } from '@erp/ortak';
import type { AktarimSonucu, AktarimTuru, HamSatir, RaporSonucu, RaporTanimi } from '@erp/ortak';
export type { AktarimSonucu, AktarimTuru, HamSatir, RaporSonucu, RaporTanimi };
export interface KayitliRapor { id: string; ad: string; tanim: RaporTanimi; paylasim: 'kisisel' | 'ag'; benim: boolean; olusturanAdi?: string }
export type { SiparisDurumu, SiparisTuru } from '@erp/ortak';
import type { SiparisDurumu, SiparisTuru } from '@erp/ortak';
export interface SiparisSatir {
  id: string; sira: number; urunId: string; urunKodu: string; urunAdi: string; birim: Birim;
  miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number; tutar: number; teslimMiktar: number;
  faturaMiktar?: number;
}
export interface Siparis {
  id: string; tur: SiparisTuru; no: string; tarih: string; teslimTarihi: string | null; durum: SiparisDurumu; aciklama: string | null;
  cariId: string; cariUnvan: string; depoId: string; depoAdi: string; araToplam: number; kdvToplam: number; genelToplam: number;
  teslimOrani?: number;
}
export type SiparisDetay = Siparis & { satirlar: SiparisSatir[]; irsaliyeler?: Irsaliye[]; teklif?: { id: string; no: string } | null };
export type TeklifDurumu = 'taslak' | 'gonderildi' | 'onaylandi' | 'reddedildi' | 'iptal';
export interface Teklif {
  id: string; no: string; tarih: string; gecerlilikTarihi: string | null; teslimTarihi: string | null; durum: TeklifDurumu;
  aciklama: string | null; redNedeni: string | null; cariId: string; cariUnvan: string; cariKodu: string; cariEposta: string | null;
  depoId: string; depoAdi: string; siparisId: string | null; siparisNo: string | null;
  araToplam: number; kdvToplam: number; genelToplam: number; olusturmaZamani: string; sonucZamani: string | null; sonGonderim: string | null;
  satirSayisi?: number;
}
export interface TeklifSatir {
  id: string; sira: number; urunId: string; urunKodu: string; urunAdi: string; birim: Birim;
  miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: 0 | 1 | 10 | 20; tutar: number;
}
export interface TeklifEposta { id: string; alici: string; bilgi: string | null; konu: string; zaman: string; gonderen: string | null }
export type TeklifDetay = Teklif & {
  satirlar: TeklifSatir[]; epostalar: TeklifEposta[]; suresiDoldu: boolean; cariAdres: string | null; cariIl: string | null;
  /** Önizleme sürümü: e-posta gerçekten gönderilmez, yalnızca kaydedilir. */
  epostaBenzetim?: boolean;
  firma: TeklifFirmasi;
};
export interface TeklifGirdisi {
  cariId: string; depoId: string; tarih?: string; gecerlilikTarihi?: string; teslimTarihi?: string; aciklama?: string;
  satirlar: { urunId: string; miktar: number; birimFiyat?: number; iskontoOrani?: number }[];
}
export interface TeklifGonderGirdisi { kime: string; bilgi?: string; not?: string }
export type IrsaliyeDurumu = 'acik' | 'kismi' | 'faturalandi' | 'iptal';
export interface Irsaliye {
  id: string; yon: 'satis' | 'alis'; no: string; tarih: string; ettn: string | null; cariId: string; cariUnvan: string; cariKodu: string;
  siparisId: string | null; siparisNo: string | null; depoId: string; depoAdi: string; sevkiyatId: string | null; sevkiyatNo: string | null;
  evrakTuru?: IrsaliyeTuru; iadeNedeni?: string | null; personel?: string | null;
  belgeNo: string | null; aciklama: string | null; plaka: string | null; soforAd: string | null; teslimAdresi: string | null;
  xmlVar: boolean; iptal: boolean; satirSayisi: number; toplamMiktar: number; tutar: number; durum: IrsaliyeDurumu;
  /** e-İrsaliye gönderim durumu; sevkiyattan doğanlarda sevkiyatınki. Alıcı e-İrsaliye mükellefi değilse boş. */
  eDurum?: EIrsaliyeDurumu | null; entegratorMesaj?: string | null;
}
export interface IrsaliyeSatir {
  id: string; sira: number; siparisSatirId: string | null; urunId: string; urunKodu: string; urunAdi: string; birim: Birim;
  miktar: number; faturaMiktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number; tutar: number;
}
export type IrsaliyeDetay = Irsaliye & {
  satirlar: IrsaliyeSatir[]; faturalar: { id: string; no: string; tarih: string; genelToplam: number; durum: string }[];
};
export interface IrsaliyeFiltresi {
  yon?: 'satis' | 'alis'; evrakTuru?: IrsaliyeTuru; durum?: IrsaliyeDurumu | 'faturalanmamis'; cariId?: string; siparisId?: string; baslangic?: string; bitis?: string; ara?: string;
}
export interface IrsaliyeGirdisi {
  satirlar: { satirId: string; miktar: number }[]; tarih?: string; belgeNo?: string; aciklama?: string;
  plaka?: string; soforAd?: string; soforTckn?: string; teslimAdresi?: string;
}
export interface SiparisGirdisi {
  tur: SiparisTuru; cariId: string; depoId: string; tarih?: string; teslimTarihi?: string; aciklama?: string;
  /** Birim fiyat boşsa sunucu carinin fiyat grubundan bulur. */
  satirlar: { urunId: string; miktar: number; birimFiyat?: number; iskontoOrani?: number; kdvOrani?: number }[];
}
export interface TeslimGirdisi { satirlar: { satirId: string; miktar: number }[]; belgeNo?: string }
export type FaturaDurumu = 'kesildi' | 'gonderiliyor' | 'gonderildi' | 'kabul' | 'red' | 'hata' | 'iptal';
export type FaturaSenaryo = 'TEMELFATURA' | 'TICARIFATURA' | 'EARSIVFATURA' | 'KAGIT';
export interface Fatura {
  id: string; yon: 'satis' | 'alis'; senaryo: FaturaSenaryo; tip: GibFaturaTipi; no: string; ettn: string; tarih: string; saat: string;
  cariId: string; cariUnvan: string; cariVergiNo: string | null; siparisId: string | null; siparisNo: string | null; paraBirimi: string;
  araToplam: number; kdvToplam: number; genelToplam: number; aciklama: string | null; durum: FaturaDurumu;
  entegrator: string | null; entegratorMesaj: string | null; gonderimZamani: string | null;
  /** Satış fatura türü (toptan, ihracat, iade…); alış faturalarında 'alis'. */
  evrakTuru?: SatisFaturaTuru | AlisFaturaTuru; cariKodu?: string | null; depoId?: string | null; depoAdi?: string | null;
  satisPersoneliId?: string | null; satisPersoneli?: string | null; iadeNedeniId?: string | null; iadeNedeni?: string | null;
  istisnaKodu?: string | null; tevkifatKodu?: string | null; tevkifatOrani?: number; tevkifatTutari?: number;
  iadeFaturaNo?: string | null; iadeFaturaTarihi?: string | null;
  /** GİB (e-Fatura / e-Arşiv) numarası: gönderimde seçilen seriden verilir; `no` sistem içi evrak numarasıdır. */
  ebelgeNo?: string | null; ebelgeSeri?: string | null;
}
export interface EBelgeSeri {
  id: string; tur: EBelgeSeriTuru; kod: string; aciklama: string | null; aktif: boolean; varsayilan: boolean;
  sonNumaralar?: { yil: number; sira: number; tarih: string }[];
}
export interface EBelgeSeriGirdisi { tur: EBelgeSeriTuru; kod: string; aciklama?: string | null; aktif?: boolean; varsayilan?: boolean }
export interface FaturaSatir { id: string; sira: number; urunId: string; urunKodu: string; urunAdi: string; birim: string; miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number; tutar: number; aciklama?: string | null }
export interface SatisTanim { id: string; tur: SatisTanimTuru; kod: string; ad: string; telefon: string | null; eposta: string | null; aktif: boolean }
export interface SatisRaporSatiri { anahtar: string; evrakSayisi: number; miktar: number; satis: number; iade: number; net: number; kdv: number }
export type FaturaDetay = Fatura & { satirlar: FaturaSatir[]; irsaliyeler?: { id: string; no: string; tarih: string }[] };
export interface FaturaAyarlari {
  firma: { unvan: string; vergiNo: string; vergiDairesi: string | null; adres: string | null; il: string | null; ilce: string | null; faturaOnEki: string | null; irsaliyeOnEki?: string | null };
  entegrator: { saglayici: 'test' | 'edm' | 'izibiz'; kullanici: string | null; testOrtami: boolean; gondericiEtiket: string | null; parolaKayitli: boolean } | null;
  sifrelemeHazir: boolean;
}
export interface FaturaAyarGirdisi {
  vergiDairesi: string; adres: string; il: string; ilce: string; faturaOnEki: string; irsaliyeOnEki?: string;
  entegrator: { saglayici: 'test' | 'edm' | 'izibiz'; kullanici?: string; parola?: string; testOrtami: boolean; gondericiEtiket?: string };
}
export type { SevkiyatDurumu, ToplamaSatiri } from '@erp/ortak';
export type { SirketBilgileri, SirketBilgileriGirdisi, SirketKunye } from '@erp/ortak';
import type { SirketBilgileri, SirketBilgileriGirdisi } from '@erp/ortak';
import type { IrsaliyeTuru, SiparissizIrsaliyeGirdisi, AlisFaturaGirdisi, AlisFaturaTuru, GibFaturaTipi, SatisFaturaGirdisi, SatisFaturaTuru, SatisRaporGrubu, SatisTanimTuru } from '@erp/ortak';
import type { SevkiyatDurumu, ToplamaSatiri } from '@erp/ortak';
export type EIrsaliyeDurumu = 'hazir' | 'gonderiliyor' | 'gonderildi' | 'kabul' | 'red' | 'hata';
export interface Arac {
  id: string; plaka: string; ad: string | null; soforAd: string | null; soforTckn: string | null; kapasiteKg: number | null;
  aktif: boolean; yoldaSevkiyat?: number;
}
export interface AracGirdisi { plaka: string; ad?: string; soforAd?: string; soforTckn?: string; kapasiteKg?: number; aktif?: boolean }
export interface Sevkiyat {
  id: string; no: string; irsaliyeNo: string | null; ettn: string; durum: SevkiyatDurumu; planTarihi: string;
  irsaliyeId?: string | null; irsaliyeBelgeNo?: string | null;
  siparisId: string; siparisNo: string; cariId: string; cariUnvan: string; depoId: string; depoAdi: string;
  aracId: string | null; plaka: string | null; soforAd: string | null; soforTckn: string | null;
  teslimAdresi: string | null; il: string | null; ilce: string | null; aciklama: string | null;
  sevkZamani: string | null; teslimZamani: string | null; teslimAlan: string | null;
  eDurum: EIrsaliyeDurumu | null; entegrator: string | null; entegratorMesaj: string | null;
  eIrsaliye: boolean; satirSayisi: number; toplamMiktar: number; olusturmaZamani: string;
}
export interface SevkiyatSatir {
  id: string; sira: number; siparisSatirId: string | null; urunId: string; urunKodu: string; urunAdi: string; birim: Birim;
  barkod: string | null; rafReyon: string | null; miktar: number; toplanan: number | null; stok: number;
}
export type SevkiyatDetay = Sevkiyat & { satirlar: SevkiyatSatir[] };
export interface SevkiyatPlanGirdisi {
  planTarihi?: string; aracId?: string; teslimAdresi?: string; il?: string; ilce?: string; aciklama?: string;
  satirlar?: { satirId: string; miktar: number }[];
}
export interface YolaCikisGirdisi { aracId?: string; plaka?: string; soforAd?: string; soforTckn?: string }
export type AjanAdi = 'orkestrator' | 'raporlama' | 'stok';
export interface AjanAdimi { ajan: string; tur: 'arac' | 'alt_ajan' | 'yanit'; ad?: string; ozet: string; hata?: boolean }
export interface StokUyarisi { firma: string; depo: string; urunKodu: string; urun: string; birim: string; miktar: number; kritikStok: number }
export interface AjanYaniti {
  calismaId: string;
  yanit: string;
  raporOnerisi?: { baslik: string; aciklama: string; tanim: RaporTanimi };
  stokUyarilari?: StokUyarisi[];
  adimlar: AjanAdimi[];
  kullanim: { giris: number; cikis: number };
  /** Önizlemede gerçek ajan yerine basit anahtar kelime eşleştirmesi çalışır. */
  onizleme?: boolean;
}
export interface AktarimIstegi { satirlar: HamSatir[]; kaydet: boolean; depoId?: string; kaynak?: string }

/** Arayüzün ihtiyaç duyduğu tüm sunucu işlemleri. Gerçek API ve demo aynı arayüzü uygular. */
export interface Api extends IkApi, LojistikApi, UretimApi {
  giris(eposta: string, parola: string): Promise<void>;
  cikis(): void;
  oturumVar(): boolean;
  ben(): Promise<Ben>;
  cariler(firmaId: string, ara?: string, sinif?: CariSinifi): Promise<Cari[]>;
  cariSinif(firmaId: string, cariId: string, sinif: CariSinifi): Promise<{ id: string; sinif: CariSinifi }>;
  cari(firmaId: string, cariId: string): Promise<CariDetay>;
  cariEkle(firmaId: string, g: CariGirdisi): Promise<Cari>;
  cariGuncelle(firmaId: string, cariId: string, g: CariGirdisi): Promise<Cari>;
  cariHareketEkle(firmaId: string, cariId: string, g: CariHareketGirdisi): Promise<CariHareket>;
  cariAktiflik(firmaId: string, cariId: string, aktif: boolean): Promise<{ id: string; aktif: boolean }>;
  urunler(firmaId: string): Promise<Urun[]>;
  urun(firmaId: string, id: string): Promise<UrunKarti>;
  urunEkle(firmaId: string, g: Partial<UrunKartGirdisi> & Pick<UrunKartGirdisi, 'kod' | 'ad'>): Promise<UrunKarti>;
  urunGuncelle(firmaId: string, id: string, g: UrunKartGirdisi): Promise<UrunKarti>;
  dokumanYukle(firmaId: string, urunId: string, g: DokumanGirdisi): Promise<UrunDokuman>;
  dokumanIndir(firmaId: string, urunId: string, dokId: string): Promise<Blob>;
  dokumanSil(firmaId: string, urunId: string, dokId: string): Promise<void>;
  depolar(firmaId: string): Promise<Depo[]>;
  depoEkle(firmaId: string, g: DepoGirdisi): Promise<Depo>;
  subeler(firmaId: string): Promise<Sube[]>;
  stok(firmaId: string, depoId?: string): Promise<StokBakiye[]>;
  stokHareketleri(firmaId: string, f?: StokHareketSorgusu): Promise<StokHareket[]>;
  stokTanimlari(firmaId: string, tur: StokTanimTuru): Promise<StokTanimListesi>;
  stokTanimKaydet(firmaId: string, g: StokTanimGirdisi, id?: string): Promise<StokTanim>;
  stokTanimSil(firmaId: string, id: string): Promise<void>;
  stokTanimAktar(firmaId: string, tur: StokTanimTuru): Promise<{ eklenen: number }>;
  partiler(firmaId: string, f?: { depoId?: string; urunId?: string; bitenler?: '1' }): Promise<StokParti[]>;
  fiyatListesi(firmaId: string, tur: 'satis' | 'alis'): Promise<FiyatListesiSatiri[]>;
  stokEslestirme(firmaId: string): Promise<StokEslestirme>;
  urunTopluGuncelle(firmaId: string, urunIdler: string[], alanlar: TopluGuncellemeAlanlari): Promise<{ guncellenen: number; atlanan: number }>;
  maliAnaliz(firmaId: string, q: MaliAnalizSorgusu): Promise<MaliAnaliz>;
  maliKalemleriKaydet(firmaId: string, kalemler: MaliKalemGirdisi[]): Promise<void>;
  maliyetAyari(firmaId: string): Promise<MaliyetAyari>;
  maliyetAyariKaydet(firmaId: string, a: MaliyetAyari): Promise<MaliyetAyari>;
  maliyetAnalizi(firmaId: string, q: { baslangic?: string; bitis?: string; yontem?: MaliyetYontemiKodu }): Promise<MaliyetAnalizi>;
  stokHareketEkle(firmaId: string, g: StokHareketGirdisi): Promise<unknown>;
  transfer(firmaId: string, g: TransferGirdisi): Promise<unknown>;
  aktar(firmaId: string, tur: AktarimTuru, g: AktarimIstegi): Promise<AktarimSonucu>;
  raporCalistir(tanim: RaporTanimi): Promise<RaporSonucu>;
  alanDegerleri(tanim: RaporTanimi, alan: string): Promise<string[]>;
  raporlar(): Promise<KayitliRapor[]>;
  raporKaydet(g: { ad: string; tanim: RaporTanimi; paylasim: 'kisisel' | 'ag' }): Promise<KayitliRapor>;
  raporSil(id: string): Promise<void>;
  ajanSor(mesaj: string, ajan?: AjanAdi): Promise<AjanYaniti>;
  teklifler(firmaId: string, f?: { durum?: TeklifDurumu; cariId?: string }): Promise<Teklif[]>;
  teklif(firmaId: string, id: string): Promise<TeklifDetay>;
  belgeAyarlari(firmaId: string): Promise<BelgeAyarlari>;
  belgeAyarlariKaydet(firmaId: string, a: BelgeAyarlari): Promise<unknown>;
  teklifEkle(firmaId: string, g: TeklifGirdisi): Promise<TeklifDetay>;
  teklifGuncelle(firmaId: string, id: string, g: TeklifGirdisi): Promise<TeklifDetay>;
  teklifGonder(firmaId: string, id: string, g: TeklifGonderGirdisi): Promise<TeklifDetay>;
  teklifOnayla(firmaId: string, id: string): Promise<TeklifDetay>;
  teklifReddet(firmaId: string, id: string, neden?: string): Promise<TeklifDetay>;
  teklifIptal(firmaId: string, id: string): Promise<TeklifDetay>;
  siparisler(firmaId: string, f?: { tur?: SiparisTuru }): Promise<Siparis[]>;
  siparis(firmaId: string, id: string): Promise<SiparisDetay>;
  siparisEkle(firmaId: string, g: SiparisGirdisi): Promise<SiparisDetay>;
  siparisOnayla(firmaId: string, id: string): Promise<SiparisDetay>;
  siparisIptal(firmaId: string, id: string): Promise<SiparisDetay>;
  siparisTeslim(firmaId: string, id: string, g: TeslimGirdisi): Promise<SiparisDetay>;
  siparisFaturala(firmaId: string, id: string, g: { tarih?: string; aciklama?: string; belgeNo?: string }): Promise<FaturaDetay>;
  irsaliyeler(firmaId: string, f?: IrsaliyeFiltresi): Promise<Irsaliye[]>;
  irsaliye(firmaId: string, id: string): Promise<IrsaliyeDetay>;
  siparistenIrsaliye(firmaId: string, siparisId: string, g: IrsaliyeGirdisi): Promise<IrsaliyeDetay>;
  siparissizIrsaliye(firmaId: string, g: SiparissizIrsaliyeGirdisi): Promise<IrsaliyeDetay>;
  irsaliyeIptal(firmaId: string, id: string): Promise<IrsaliyeDetay>;
  irsaliyeBelgeXml(firmaId: string, id: string): Promise<string>;
  irsaliyelerdenFatura(firmaId: string, g: { irsaliyeIdler: string[]; tarih?: string; aciklama?: string; belgeNo?: string }): Promise<FaturaDetay>;
  faturalar(firmaId: string, f?: { yon?: 'satis' | 'alis'; evrakTuru?: string; haric?: string }): Promise<Fatura[]>;
  satisFaturasiKes(firmaId: string, g: SatisFaturaGirdisi): Promise<FaturaDetay>;
  alisFaturasiKaydet(firmaId: string, g: AlisFaturaGirdisi): Promise<FaturaDetay>;
  satisTanimlari(firmaId: string, tur?: SatisTanimTuru): Promise<SatisTanim[]>;
  satisTanimKaydet(firmaId: string, g: { tur: SatisTanimTuru; kod: string; ad: string; telefon?: string | null; eposta?: string | null; aktif?: boolean }, id?: string): Promise<SatisTanim>;
  satisRaporu(firmaId: string, q: { grup: SatisRaporGrubu; baslangic?: string; bitis?: string; evrakTuru?: string; yon?: 'satis' | 'alis' }): Promise<SatisRaporSatiri[]>;
  araclar(firmaId: string): Promise<Arac[]>;
  aracKaydet(firmaId: string, g: AracGirdisi, id?: string): Promise<Arac>;
  sevkiyatlar(firmaId: string, f?: { durum?: string; siparisId?: string }): Promise<Sevkiyat[]>;
  sevkiyat(firmaId: string, id: string): Promise<SevkiyatDetay>;
  sevkiyatPlanla(firmaId: string, siparisId: string, g: SevkiyatPlanGirdisi): Promise<SevkiyatDetay>;
  toplamaListesi(firmaId: string, depoId?: string): Promise<ToplamaSatiri[]>;
  sevkiyatTopla(firmaId: string, id: string, satirlar: { satirId: string; toplanan: number }[]): Promise<SevkiyatDetay>;
  sevkiyatYolaCikar(firmaId: string, id: string, g: YolaCikisGirdisi): Promise<SevkiyatDetay>;
  sevkiyatTeslim(firmaId: string, id: string, teslimAlan: string): Promise<SevkiyatDetay>;
  sevkiyatIptal(firmaId: string, id: string): Promise<SevkiyatDetay>;
  irsaliyeXml(firmaId: string, id: string): Promise<string>;
  irsaliyeGonder(firmaId: string, id: string): Promise<SevkiyatDetay>;
  irsaliyeDurum(firmaId: string, id: string): Promise<SevkiyatDetay>;
  /** Sevkiyatsız irsaliyenin e-İrsaliyesini gönderir / durumunu sorgular. */
  irsaliyeEGonder(firmaId: string, id: string): Promise<IrsaliyeDetay>;
  irsaliyeEDurum(firmaId: string, id: string): Promise<IrsaliyeDetay>;
  fatura(firmaId: string, id: string): Promise<FaturaDetay>;
  faturaXml(firmaId: string, id: string): Promise<string>;
  /** seriId verilmezse türün varsayılan serisi kullanılır. */
  faturaGonder(firmaId: string, id: string, seriId?: string): Promise<FaturaDetay>;
  ebelgeSeriler(firmaId: string): Promise<EBelgeSeri[]>;
  ebelgeSeriKaydet(firmaId: string, g: EBelgeSeriGirdisi, id?: string): Promise<EBelgeSeri>;
  evrakNumaralari(firmaId: string): Promise<{ evrak: EvrakNumaraTuru; onEk: string }[]>;
  evrakNumaraKaydet(firmaId: string, g: { evrak: EvrakNumaraTuru; onEk: string }[]): Promise<unknown>;
  faturaDurum(firmaId: string, id: string): Promise<FaturaDetay>;
  faturaAyarlari(firmaId: string): Promise<FaturaAyarlari>;
  faturaAyarKaydet(firmaId: string, g: FaturaAyarGirdisi): Promise<unknown>;
  sirketBilgileri(firmaId: string): Promise<SirketBilgileri>;
  sirketBilgileriKaydet(firmaId: string, g: SirketBilgileriGirdisi): Promise<SirketBilgileri>;
  urunSil(firmaId: string, id: string): Promise<void>;
  urunAktiflik(firmaId: string, id: string, aktif: boolean): Promise<{ id: string; aktif: boolean }>;
  evraklar(firmaId: string, f?: { tur?: string; depoId?: string; urunId?: string; baslangic?: string; bitis?: string; ara?: string }): Promise<StokEvrakOzeti[]>;
  evrak(firmaId: string, id: string): Promise<StokEvrak>;
  evrakKaydet(firmaId: string, g: StokEvrakGirdisi, id?: string): Promise<StokEvrak>;
  evrakSil(firmaId: string, id: string): Promise<void>;
  stokEkstresi(firmaId: string, urunId: string, q?: EkstreSorgusu): Promise<StokEkstresi>;
  stokEnvanteri(firmaId: string, q: EnvanterSorgusu): Promise<StokEnvanteri>;
  yonetimOzeti(firmaId: string): Promise<YonetimRaporu>;
  urunKarliligi(firmaId: string, q: { donem: KarlilikDonemi; depoId?: string }): Promise<UrunKarliligi>;
  cariEkstresi(firmaId: string, cariId: string, q?: EkstreSorgusu): Promise<CariEkstresi>;
  cariHareketleri(firmaId: string, f?: { cariId?: string; belgeTuru?: string; baslangic?: string; bitis?: string; ara?: string }): Promise<CariHareketSatiri[]>;
  fiyatGruplari(firmaId: string): Promise<FiyatGrubu[]>;
  fiyatGrubuKaydet(firmaId: string, g: FiyatGrubuGirdisi, id?: string): Promise<FiyatGrubu>;
  fiyatGrubuCarileri(firmaId: string, id: string, cariIdler: string[]): Promise<{ eklenen: number; cikarilan: number; toplam: number }>;
  cariFiyatGrubuKaydet(firmaId: string, cariId: string, g: { satisFiyatGrubuId: string | null; alisFiyatGrubuId: string | null }): Promise<unknown>;
  fiyat(firmaId: string, s: { urunId: string; cariId?: string; tur?: 'satis' | 'alis'; birim?: string; miktar?: number; tarih?: string }): Promise<FiyatYaniti>;
  finansHesaplari(firmaId: string, tur?: FinansHesapTuru): Promise<FinansHesap[]>;
  finansHesapKaydet(firmaId: string, g: FinansHesapGirdisi, id?: string): Promise<FinansHesap>;
  finansEkstresi(firmaId: string, id: string, q?: EkstreSorgusu): Promise<FinansEkstresi>;
  finansHareketleri(firmaId: string, f?: FinansHareketFiltresi): Promise<FinansHareket[]>;
  finansEvraklari(firmaId: string, f?: FinansEvrakFiltresi): Promise<FinansEvrakOzeti[]>;
  finansEvraki(firmaId: string, id: string): Promise<FinansEvrakDetay>;
  finansEvrakEkle(firmaId: string, g: FinansEvrakGirdisi): Promise<FinansEvrakDetay>;
  finansEvrakIptal(firmaId: string, id: string): Promise<FinansEvrakDetay>;
  cekler(firmaId: string, f?: { acik?: boolean; yon?: CekYonu }): Promise<CekSenet[]>;
  vadeliHareketler(firmaId: string, cariId?: string): Promise<VadeliKalem[]>;
  babs(firmaId: string, ay: string, esik?: number): Promise<BabsSatiri[]>;
  muhasebeHesaplari(firmaId: string): Promise<MuhasebeHesabi[]>;
  muhasebeHesapKaydet(firmaId: string, g: MuhasebeHesapGirdisi, id?: string): Promise<unknown>;
  muhasebeHesapSil(firmaId: string, id: string): Promise<void>;
  standartHesapPlani(firmaId: string): Promise<{ eklenen: number }>;
  muhasebeHareketleri(firmaId: string, f: MuhasebeFiltresi & { kod?: string }): Promise<{ devir: number; satirlar: MuhasebeHareketi[] }>;
  mizan(firmaId: string, f: MuhasebeFiltresi & { seviye?: number; hareketsiz?: boolean }): Promise<MizanSatiri[]>;
  muhasebeFisleri(firmaId: string, f?: MuhasebeFiltresi & { tur?: MuhFisTuru; kaynakTur?: MuhKaynakTuru | 'elle' }): Promise<MuhasebeFisOzeti[]>;
  muhasebeFisi(firmaId: string, id: string): Promise<MuhasebeFisi>;
  muhasebeFisEkle(firmaId: string, g: MuhasebeFisGirdisi): Promise<MuhasebeFisi>;
  muhasebeFisSil(firmaId: string, id: string): Promise<void>;
  muhasebeBekleyenler(firmaId: string, f?: MuhasebeFiltresi & { tur?: MuhKaynakTuru }): Promise<MuhasebeBekleyen[]>;
  muhasebelestir(firmaId: string, kaynaklar?: { tur: MuhKaynakTuru; id: string }[]): Promise<{ olusan: number; fisler: string[]; hatali: { tur: string; id: string; hatalar: string[] }[] }>;
  muhasebeKaynak(firmaId: string, tur: MuhKaynakTuru, id: string): Promise<{ fisId: string | null; fisNo: string | null; gerekmez?: boolean; hatalar: string[] }>;
  muhasebeBaglantilari(firmaId: string, tur?: BaglantiTuru): Promise<MuhasebeBaglantisi[]>;
  muhasebeBaglantiKaydet(firmaId: string, g: Omit<MuhasebeBaglantisi, 'id' | 'kullanim'>, id?: string): Promise<MuhasebeBaglantisi>;
  muhasebeBaglantiSil(firmaId: string, id: string): Promise<void>;
  muhasebeAyari(firmaId: string): Promise<MuhasebeAyari>;
  muhasebeAyarKaydet(firmaId: string, g: MuhasebeAyari): Promise<MuhasebeAyari>;
  cariMuhasebeKaydet(firmaId: string, cariId: string, g: { muhasebeKodu: string | null; muhBaglantiId: string | null }): Promise<Cari>;
}

// ---------------------------------------------------------------- Muhasebe
export interface MuhasebeHesabi {
  id: string; kod: string; ad: string; bakiyeTuru: BakiyeTuru; aktif: boolean; aciklama: string | null;
  seviye: number; altVar: boolean; borc: number; alacak: number; bakiye: number;
}
export interface MuhasebeHesapGirdisi { kod: string; ad: string; bakiyeTuru: BakiyeTuru; aktif?: boolean; aciklama?: string }
export interface MuhasebeFisOzeti {
  id: string; tur: MuhFisTuru; no: string; tarih: string; aciklama: string | null; kaynakTur: MuhKaynakTuru | null; kaynakId: string | null;
  kaynakNo: string | null; tutar: number; olusturmaZamani: string; olusturan: string | null;
}
export interface MuhasebeFisSatiri { sira: number; hesapKodu: string; hesapAdi: string; aciklama: string | null; borc: number; alacak: number }
export interface MuhasebeFisi extends MuhasebeFisOzeti { satirlar: MuhasebeFisSatiri[] }
export interface MuhasebeFisGirdisi { tur: MuhFisTuru; tarih?: string; aciklama?: string; satirlar: { hesapKodu: string; aciklama?: string; borc: number; alacak: number }[] }
export interface MuhasebeHareketi {
  id: string; fisId: string; fisNo: string; fisTuru: MuhFisTuru; tarih: string; hesapKodu: string; hesapAdi: string; aciklama: string | null;
  borc: number; alacak: number; bakiye: number; kaynakTur: MuhKaynakTuru | null; kaynakId: string | null; kaynakNo: string | null;
}
export interface MuhasebeBekleyen {
  kaynakTur: MuhKaynakTuru; kaynakId: string; no: string; tarih: string; aciklama: string; tutar: number; fisTuru: MuhFisTuru;
  hatalar: string[]; satirlar: { hesapKodu: string; aciklama?: string; borc: number; alacak: number }[]; yeniHesaplar: string[];
}
export interface MuhasebeBaglantisi { id: string; tur: BaglantiTuru; kod: string; ad: string; hesaplar: Record<string, string>; aktif: boolean; kullanim?: number }
export interface MuhasebeFiltresi { baslangic?: string; bitis?: string; ara?: string }

export class ApiHatasi extends Error {
  constructor(public durum: number, public kod: string, mesaj: string) { super(mesaj); }
}
