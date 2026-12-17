export type FirmaTuru = 'merkez' | 'franchise' | 'bagimsiz';
export type CariTuru = 'musteri' | 'tedarikci' | 'her_ikisi';
export type BelgeTuru = 'acilis' | 'fatura' | 'tahsilat' | 'odeme' | 'iade' | 'duzeltme';
export type StokHareketTuru = 'acilis' | 'giris' | 'cikis' | 'sayim_fazlasi' | 'sayim_eksigi' | 'fire' | 'transfer' | 'sevk' | 'kabul';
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
}
export interface CariHareket {
  id: string; tarih: string; belgeTuru: BelgeTuru; belgeNo: string | null;
  aciklama: string | null; borc: number; alacak: number; bakiye?: number;
}
export type CariDetay = Cari & { hareketler: CariHareket[] };

export interface Urun {
  id: string; kod: string; ad: string; barkod: string | null; birim: Birim;
  kdvOrani: number; kritikStok: number; lotTakibi: boolean; sktTakibi: boolean;
  ortak: boolean; aktif: boolean; sahipFirmaId: string; toplamStok: number;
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
  aciklama: string | null; depoId: string; depoAdi: string; urunId: string; urunAdi: string; birim: Birim;
}

export interface CariGirdisi {
  kod: string; tur: CariTuru; unvan: string; vergiNo?: string; vergiDairesi?: string;
  telefon?: string; eposta?: string; adres?: string; riskLimiti?: number;
}
export interface CariHareketGirdisi { tarih?: string; belgeTuru: BelgeTuru; belgeNo?: string; aciklama?: string; borc: number; alacak: number }
export interface UrunGirdisi {
  kod: string; ad: string; barkod?: string; birim: Birim; kdvOrani: number;
  kritikStok: number; lotTakibi: boolean; sktTakibi: boolean; ortak: boolean;
}
export interface DepoGirdisi { kod: string; ad: string; subeId?: string }
export interface StokHareketGirdisi {
  depoId: string; urunId: string; tur: Exclude<StokHareketTuru, 'transfer' | 'sevk' | 'kabul'>; miktar: number;
  birimMaliyet?: number; lotNo?: string; skt?: string; belgeNo?: string; aciklama?: string;
}
export interface TransferGirdisi { kaynakDepoId: string; hedefDepoId: string; urunId: string; miktar: number; aciklama?: string }

import type { AktarimSonucu, AktarimTuru, HamSatir, RaporSonucu, RaporTanimi } from '@erp/ortak';
export type { AktarimSonucu, AktarimTuru, HamSatir, RaporSonucu, RaporTanimi };
export interface KayitliRapor { id: string; ad: string; tanim: RaporTanimi; paylasim: 'kisisel' | 'ag'; benim: boolean; olusturanAdi?: string }
export type { SiparisDurumu, SiparisTuru } from '@erp/ortak';
import type { SiparisDurumu, SiparisTuru } from '@erp/ortak';
export interface SiparisSatir {
  id: string; sira: number; urunId: string; urunKodu: string; urunAdi: string; birim: Birim;
  miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number; tutar: number; teslimMiktar: number;
}
export interface Siparis {
  id: string; tur: SiparisTuru; no: string; tarih: string; teslimTarihi: string | null; durum: SiparisDurumu; aciklama: string | null;
  cariId: string; cariUnvan: string; depoId: string; depoAdi: string; araToplam: number; kdvToplam: number; genelToplam: number;
  teslimOrani?: number;
}
export type SiparisDetay = Siparis & { satirlar: SiparisSatir[] };
export interface SiparisGirdisi {
  tur: SiparisTuru; cariId: string; depoId: string; tarih?: string; teslimTarihi?: string; aciklama?: string;
  satirlar: { urunId: string; miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani?: number }[];
}
export interface TeslimGirdisi { satirlar: { satirId: string; miktar: number }[]; belgeNo?: string }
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
export interface Api {
  giris(eposta: string, parola: string): Promise<void>;
  cikis(): void;
  oturumVar(): boolean;
  ben(): Promise<Ben>;
  cariler(firmaId: string, ara?: string): Promise<Cari[]>;
  cari(firmaId: string, cariId: string): Promise<CariDetay>;
  cariEkle(firmaId: string, g: CariGirdisi): Promise<Cari>;
  cariHareketEkle(firmaId: string, cariId: string, g: CariHareketGirdisi): Promise<CariHareket>;
  urunler(firmaId: string): Promise<Urun[]>;
  urunEkle(firmaId: string, g: UrunGirdisi): Promise<Urun>;
  depolar(firmaId: string): Promise<Depo[]>;
  depoEkle(firmaId: string, g: DepoGirdisi): Promise<Depo>;
  subeler(firmaId: string): Promise<Sube[]>;
  stok(firmaId: string, depoId?: string): Promise<StokBakiye[]>;
  stokHareketleri(firmaId: string, f?: { depoId?: string; urunId?: string }): Promise<StokHareket[]>;
  stokHareketEkle(firmaId: string, g: StokHareketGirdisi): Promise<unknown>;
  transfer(firmaId: string, g: TransferGirdisi): Promise<unknown>;
  aktar(firmaId: string, tur: AktarimTuru, g: AktarimIstegi): Promise<AktarimSonucu>;
  raporCalistir(tanim: RaporTanimi): Promise<RaporSonucu>;
  alanDegerleri(tanim: RaporTanimi, alan: string): Promise<string[]>;
  raporlar(): Promise<KayitliRapor[]>;
  raporKaydet(g: { ad: string; tanim: RaporTanimi; paylasim: 'kisisel' | 'ag' }): Promise<KayitliRapor>;
  raporSil(id: string): Promise<void>;
  ajanSor(mesaj: string, ajan?: AjanAdi): Promise<AjanYaniti>;
  siparisler(firmaId: string, f?: { tur?: SiparisTuru }): Promise<Siparis[]>;
  siparis(firmaId: string, id: string): Promise<SiparisDetay>;
  siparisEkle(firmaId: string, g: SiparisGirdisi): Promise<SiparisDetay>;
  siparisOnayla(firmaId: string, id: string): Promise<SiparisDetay>;
  siparisIptal(firmaId: string, id: string): Promise<SiparisDetay>;
  siparisTeslim(firmaId: string, id: string, g: TeslimGirdisi): Promise<SiparisDetay>;
}

export class ApiHatasi extends Error {
  constructor(public durum: number, public kod: string, mesaj: string) { super(mesaj); }
}
