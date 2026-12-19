/** Depo yönetimi (WMS) ve taşıma yönetimi (TMS) uçlarının tipleri. */
import type {
  BelgeUyarisi, DagitimYontemi, DurakDurumu, LokasyonTipi, MasrafTuru, SeferDurumu, SeferOlayTuru, WmsGorevDurumu, WmsGorevTuru, WmsHareketTuru,
} from '@erp/ortak';
import type { SevkiyatDurumu } from './tipler';

// ================================================================ WMS
export interface Lokasyon {
  id: string; depoId: string; depoAdi: string; kod: string; bolge: string; koridor: string | null; raf: string | null; seviye: string | null; goz: string | null;
  tip: LokasyonTipi; kapasite: number | null; karisikUrun: boolean; toplamaSirasi: number | null; aktif: boolean; miktar: number; urunSayisi: number;
  sabitUrunId: string | null; sabitUrunKodu: string | null; sabitUrunAdi: string | null; sabitAsgari: number | null; sabitAzami: number | null;
}
export interface LokasyonGirdisi {
  depoId: string; kod?: string; bolge: string; koridor?: string; raf?: string; seviye?: string; goz?: string; tip: LokasyonTipi;
  kapasite?: number; karisikUrun: boolean; toplamaSirasi?: number; aktif: boolean;
}
export interface TopluLokasyonIstegi {
  depoId: string; bolge: string; koridor: [number, number]; raf: [number, number]; seviye?: [number, number]; goz?: [number, number]; hane?: number;
  tip: LokasyonTipi; kapasite?: number; karisikUrun: boolean;
}
export interface LokasyonStogu {
  depoId: string; depoAdi: string; lokasyonId: string; lokasyonKodu: string; lokasyonTipi: LokasyonTipi; urunId: string; urunKodu: string; urunAdi: string;
  birim: string; lotNo: string | null; skt: string | null; seriNo: string | null; miktar: number; sevkiyatId: string | null;
}
export interface MutabakatSatiri { urunId: string; urunKodu: string; urunAdi: string; birim: string; rafReyon: string | null; depoMiktari: number; lokasyonMiktari: number; fark: number }
export interface WmsHareket {
  id: string; zaman: string; tur: WmsHareketTuru; depoId: string; lokasyonKodu: string; urunId: string; urunKodu: string; urunAdi: string; lotNo: string | null;
  skt: string | null; seriNo: string | null; miktar: number; gorevNo: string | null; sevkiyatNo: string | null; irsaliyeNo: string | null; aciklama: string | null; kullanici: string | null;
}
export type BarkodSonucu =
  | { tur: 'lokasyon'; lokasyon: { id: string; kod: string; tip: LokasyonTipi; aktif: boolean } }
  | { tur: 'urun'; urun: { id: string; kod: string; ad: string; birim: string; lotTakibi: boolean; sktTakibi: boolean; seriTakibi: boolean }; lotNo: string | null; skt: string | null; seriNo: string | null; miktar: number | null }
  | { tur: 'seri'; seriNo: string; urunId: string; urunKodu: string; urunAdi: string; lokasyonId: string; lokasyonKodu: string; lotNo: string | null; skt: string | null };
export interface MalKabulIrsaliyesi {
  id: string; no: string; yon: 'alis' | 'satis'; evrakTuru: string; tarih: string; belgeNo: string | null; depoId: string; depoAdi: string; cariUnvan: string;
  satirSayisi: number; toplamMiktar: number; gorevId: string | null; gorevNo: string | null; gorevDurumu: WmsGorevDurumu | null;
}
export interface MalKabulDetay {
  id: string; no: string; tarih: string; depoId: string; depoAdi: string; cariUnvan: string; belgeNo: string | null;
  satirlar: { urunId: string; urunKodu: string; urunAdi: string; birim: string; barkod: string | null; lotTakibi: boolean; sktTakibi: boolean; seriTakibi: boolean; miktar: number }[];
}
export interface WmsKalem { urunId: string; miktar: number; lotNo?: string; skt?: string; seriNo?: string }
export interface WmsGorevOzeti {
  id: string; no: string; tur: WmsGorevTuru; durum: WmsGorevDurumu; depoId: string; depoAdi: string; oncelik: number; atanan: string | null; aciklama: string | null;
  irsaliyeNo: string | null; olusturmaZamani: string; tamamlanmaZamani: string | null; satirSayisi: number; tamamSatir: number; miktar: number; sevkiyatlar: string | null;
}
export interface WmsGorevSatiri {
  id: string; sira: number; urunId: string; urunKodu: string; urunAdi: string; birim: string; barkod: string | null; lotNo: string | null; skt: string | null; seriNo: string | null;
  kaynakLokasyonId: string | null; kaynakKod: string | null; hedefLokasyonId: string | null; hedefKod: string | null; toplamaSirasi: number | null;
  miktar: number; gerceklesen: number; sistemMiktar: number | null; sayilan: number | null; sevkiyatSatirId: string | null; sevkiyatNo: string | null;
  cariUnvan: string | null; durum: 'bekliyor' | 'tamam' | 'eksik'; islemZamani: string | null;
}
export interface WmsGorevDetay extends Omit<WmsGorevOzeti, 'satirSayisi' | 'tamamSatir' | 'miktar' | 'sevkiyatlar'> {
  irsaliyeId: string | null; irsaliyeCari: string | null; korSayim: boolean; stogaYansit: boolean; stokEvrakId: string | null; stokEvrakNo: string | null;
  baslamaZamani: string | null; satirlar: WmsGorevSatiri[]; sevkiyatlar: { id: string; no: string; durum: SevkiyatDurumu; cariUnvan: string }[];
  ozet: { satir: number; tamam: number; miktar: number; gerceklesen: number };
  kabulFarklari?: { urunId: string; beklenen: number; sayilan: number }[];
}
export interface ToplanacakSevkiyat { id: string; no: string; planTarihi: string; depoId: string; depoAdi: string; cariUnvan: string; siparisNo: string; satirSayisi: number; toplamMiktar: number }
export interface IkmalOnerisiSatiri {
  hedefLokasyonId: string; hedefKod: string; urunId: string; urunKodu: string; urunAdi: string; miktar: number; mevcut: number; asgari: number; azami: number; eksik: number;
  kaynaklar: { lokasyonId: string; kod: string; lotNo: string | null; skt: string | null; seriNo: string | null; miktar: number }[];
}
export interface WmsOzet {
  doluluk: { gozSayisi: number; bosGoz: number; doluGoz: number; dolulukYuzde: number | null };
  acikGorev: Partial<Record<WmsGorevTuru, number>>; sktGecen: number; sktYaklasan: number; yerlesmemisUrun: number; fazlaKayit: number;
  bekleyenKabul: number; toplanacakSevkiyat: number;
}
export interface SayimGirdisi { depoId: string; lokasyonIdler?: string[]; bolge?: string; urunId?: string; korSayim: boolean; stogaYansit: boolean; atanan?: string }
export interface SayimSatirGirdisi { satirId?: string; lokasyonId?: string; urunId?: string; lotNo?: string; skt?: string; seriNo?: string; sayilan: number }

// ================================================================ TMS
export interface TmsAyari {
  yakitFiyati: number; yolKatsayisi: number; ortalamaHiz: number; durakSuresi: number; dagitimYontemi: DagitimYontemi; depoyaDonus: boolean; kapasiteAsimiEngelle: boolean;
}
export interface TmsDepo { id: string; kod: string; ad: string; enlem: number | null; boylam: number | null; il: string | null }
export interface Sofor {
  id: string; adSoyad: string; tckn: string | null; telefon: string | null; ehliyetSinifi: string | null; ehliyetNo: string | null; ehliyetBitis: string | null;
  srcBitis: string | null; psikoteknikBitis: string | null; gunlukHarcirah: number; aktif: boolean; aktifSefer?: string | null; seferSayisi?: number; uyarilar?: BelgeUyarisi[];
}
export type SoforGirdisi = Omit<Sofor, 'id' | 'aktifSefer' | 'seferSayisi' | 'uyarilar'>;
export interface TmsArac {
  id: string; plaka: string; ad: string | null; tip: string | null; sahiplik: 'oz' | 'kiralik' | 'taseron'; taseronCariId: string | null; taseronUnvan?: string | null;
  kapasiteKg: number | null; kapasiteM3: number | null; kapasitePalet: number | null; yakitTuketimi: number | null; km: number;
  muayeneBitis: string | null; sigortaBitis: string | null; kaskoBitis: string | null; sogutmali: boolean; soforId: string | null; soforAdi?: string | null; aktif: boolean;
  aktifSefer?: string | null; seferSayisi?: number; uyarilar?: BelgeUyarisi[];
}
export type TmsAracGirdisi = Omit<TmsArac, 'id' | 'taseronUnvan' | 'soforAdi' | 'aktifSefer' | 'seferSayisi' | 'uyarilar'>;
export interface NavlunTarifeKaydi {
  id: string; ad: string; taseronCariId: string | null; taseronUnvan?: string | null; sabitUcret: number; kmUcreti: number; kgUcreti: number; desiUcreti: number;
  durakUcreti: number; asgariUcret: number; aktif: boolean;
}
export type NavlunTarifeGirdisi = Omit<NavlunTarifeKaydi, 'id' | 'taseronUnvan'>;
export interface PlanlanacakSevkiyat {
  id: string; no: string; durum: SevkiyatDurumu; planTarihi: string; depoId: string; depoAdi: string; cariUnvan: string; adres: string | null; il: string | null; ilce: string | null;
  enlem: number | null; boylam: number | null; siparisNo: string; satirSayisi: number; agirlikKg: number; hacimM3: number; desi: number; olcusuzKalem: number;
}
export interface SeferOzeti {
  id: string; no: string; tarih: string; durum: SeferDurumu; depoId: string; depoAdi: string; aracId: string; plaka: string; sahiplik: string; soforAdi: string | null;
  planlananKm: number | null; planlananSure: number | null; gercekKm: number | null; cikisZamani: string | null; donusZamani: string | null; maliyetToplami: number | null;
  navlunTutari: number | null; durakSayisi: number; teslimSayisi: number; edilemediSayisi: number; agirlikKg: number; kapasiteKg: number | null;
}
export interface SeferDuragi {
  id: string; sira: number; sevkiyatId: string; sevkiyatNo: string; sevkiyatDurumu: SevkiyatDurumu; irsaliyeNo: string | null; irsaliyeBelgeNo: string | null;
  siparisNo: string; cariId: string; cariUnvan: string; cariTelefon: string | null; adres: string | null; il: string | null; ilce: string | null; enlem: number | null; boylam: number | null;
  durum: DurakDurumu; mesafeKm: number | null; planlananVaris: string | null; varisZamani: string | null; teslimZamani: string | null; teslimAlan: string | null;
  neden: string | null; notlar: string | null; agirlikKg: number; hacimM3: number; desi: number; maliyetPayi: number | null; satirSayisi: number;
}
export interface SeferMasrafi { id: string; tur: MasrafTuru; tarih: string; tutar: number; kdvOrani: number; litre: number | null; belgeNo: string | null; aciklama: string | null }
export interface SeferOlayi { id: string; tur: SeferOlayTuru; zaman: string; enlem: number | null; boylam: number | null; aciklama: string | null; durakId: string | null; kullanici: string | null }
export interface SeferDetay {
  id: string; no: string; tarih: string; planlananCikis: string | null; durum: SeferDurumu; depoId: string; depoAdi: string; depoEnlem: number | null; depoBoylam: number | null; depoIl: string | null;
  aracId: string; plaka: string; aracTipi: string | null; sahiplik: string; kapasiteKg: number | null; kapasiteM3: number | null; kapasitePalet: number | null; yakitTuketimi: number | null;
  soforId: string | null; soforAdi: string | null; soforTelefon: string | null; tarifeId: string | null; tarifeAdi: string | null;
  baslangicKm: number | null; bitisKm: number | null; planlananKm: number | null; planlananSure: number | null; cikisZamani: string | null; donusZamani: string | null;
  navlunTutari: number | null; maliyetToplami: number | null; navlunBelgeNo: string | null; aciklama: string | null; olusturmaZamani: string;
  duraklar: SeferDuragi[]; masraflar: SeferMasrafi[]; olaylar: SeferOlayi[];
  yukleme: { kg: number; m3: number; desi: number; palet: number; kgOran: number | null; m3Oran: number | null; paletOran: number | null; asimlar: string[]; yuklemeSirasi: string[] };
  navlun: { kalemler: Record<string, number>; araToplam: number; asgariUygulandi: boolean; tutar: number } | null;
  maliyet: { kalemler: Record<MasrafTuru, number>; toplam: number; yakitTahmini: boolean; kmBasina: number | null; gercekTuketim: number | null };
  kmGercek: number | null;
  ilerleme: { durak: number; teslim: number; edilemedi: number; sapmalar: (number | null)[] };
  sonKonum: { enlem: number; boylam: number; zaman: string } | null;
}
export interface SeferGirdisi {
  tarih?: string; planlananCikis?: string; depoId: string; aracId: string; soforId?: string; tarifeId?: string; aciklama?: string; sevkiyatIdler: string[]; optimize?: boolean;
}
export interface SeferGuncelleme { tarih?: string; planlananCikis?: string; aracId?: string; soforId?: string; tarifeId?: string; aciklama?: string; sevkiyatIdler?: string[]; sira?: string[] }
export interface TakipSatiri {
  id: string; no: string; durum: SeferDurumu; plaka: string; soforAdi: string | null; soforTelefon: string | null; cikisZamani: string | null; planlananKm: number | null;
  durakSayisi: number; kapananDurak: number; siradakiDurak: { cari: string; il: string | null; planlananVaris: string | null; sira: number } | null;
  sonKonum: { enlem: number; boylam: number; zaman: string } | null; sonOlay: { tur: SeferOlayTuru; zaman: string; aciklama: string | null } | null;
}
export type TmsUyari = BelgeUyarisi & { tur: 'arac' | 'sofor' };
export interface MaliyetRaporu {
  seferler: { id: string; no: string; tarih: string; plaka: string; sahiplik: string; soforAdi: string | null; km: number | null; maliyet: number | null; navlun: number | null; durak: number; teslim: number; kg: number; yakit: number }[];
  cariler: { cariId: string; unvan: string; sevkiyat: number; kg: number; maliyet: number; siparisTutari: number }[];
  toplam: { sefer: number; km: number; maliyet: number; kg: number; durak: number; teslim: number; kmBasina: number | null; kgBasina: number | null; teslimOrani: number | null };
}

export interface LojistikApi {
  // WMS
  wmsLokasyonlar(firmaId: string, depoId?: string): Promise<Lokasyon[]>;
  wmsLokasyonKaydet(firmaId: string, g: LokasyonGirdisi, id?: string): Promise<unknown>;
  wmsTopluLokasyon(firmaId: string, g: TopluLokasyonIstegi): Promise<{ eklenen: number; mevcut: number }>;
  wmsSabitUrun(firmaId: string, lokasyonId: string, g: { urunId?: string; asgari: number; azami?: number }): Promise<unknown>;
  wmsStok(firmaId: string, s?: { depoId?: string; lokasyonId?: string; urunId?: string }): Promise<LokasyonStogu[]>;
  wmsMutabakat(firmaId: string, depoId: string): Promise<MutabakatSatiri[]>;
  wmsHareketler(firmaId: string, s?: { depoId?: string; lokasyonId?: string; urunId?: string; gorevId?: string }): Promise<WmsHareket[]>;
  wmsBarkod(firmaId: string, depoId: string, kod: string): Promise<BarkodSonucu>;
  wmsMalKabulListesi(firmaId: string, s?: { depoId?: string; hepsi?: boolean }): Promise<MalKabulIrsaliyesi[]>;
  wmsMalKabulDetay(firmaId: string, irsaliyeId: string): Promise<MalKabulDetay>;
  wmsMalKabul(firmaId: string, g: { irsaliyeId: string; lokasyonId?: string; satirlar?: WmsKalem[]; atanan?: string }): Promise<WmsGorevDetay>;
  wmsGorevler(firmaId: string, s?: { tur?: string; durum?: string; depoId?: string }): Promise<WmsGorevOzeti[]>;
  wmsGorev(firmaId: string, id: string): Promise<WmsGorevDetay>;
  wmsGorevGuncelle(firmaId: string, id: string, g: { atanan?: string; oncelik?: number; aciklama?: string }): Promise<WmsGorevDetay>;
  wmsYerlestirmeGorevi(firmaId: string, g: { depoId: string; satirlar: WmsKalem[]; atanan?: string }): Promise<WmsGorevDetay>;
  wmsToplanacak(firmaId: string, depoId?: string): Promise<ToplanacakSevkiyat[]>;
  wmsToplamaGorevi(firmaId: string, g: { sevkiyatIdler: string[]; atanan?: string; oncelik?: number }): Promise<WmsGorevDetay>;
  wmsSayimGorevi(firmaId: string, g: SayimGirdisi): Promise<WmsGorevDetay>;
  wmsSayimGir(firmaId: string, id: string, satirlar: SayimSatirGirdisi[]): Promise<WmsGorevDetay>;
  wmsSatirOnay(firmaId: string, id: string, satirId: string, g: { miktar: number; lokasyonId?: string; lotNo?: string; seriNo?: string; skt?: string }): Promise<WmsGorevDetay>;
  wmsGorevTamamla(firmaId: string, id: string, g?: { eksikKapat?: boolean; stogaYansit?: boolean; yerlesmemisSifirla?: boolean }): Promise<WmsGorevDetay>;
  wmsGorevIptal(firmaId: string, id: string): Promise<WmsGorevDetay>;
  wmsTransfer(firmaId: string, g: { kaynakLokasyonId: string; hedefLokasyonId: string; urunId: string; miktar: number; lotNo?: string; seriNo?: string; aciklama?: string }): Promise<unknown>;
  wmsIkmal(firmaId: string, depoId: string): Promise<IkmalOnerisiSatiri[]>;
  wmsIkmalGorevi(firmaId: string, depoId: string, atanan?: string): Promise<WmsGorevDetay>;
  wmsOzet(firmaId: string, depoId?: string): Promise<WmsOzet>;
  // TMS
  tmsAyar(firmaId: string): Promise<TmsAyari>;
  tmsAyarKaydet(firmaId: string, a: TmsAyari): Promise<TmsAyari>;
  tmsDepolar(firmaId: string): Promise<TmsDepo[]>;
  tmsDepoKonum(firmaId: string, depoId: string, g: { enlem?: number; boylam?: number; il?: string }): Promise<unknown>;
  tmsCariKonum(firmaId: string, cariId: string, g: { enlem?: number; boylam?: number }): Promise<unknown>;
  tmsSoforler(firmaId: string): Promise<Sofor[]>;
  tmsSoforKaydet(firmaId: string, g: SoforGirdisi, id?: string): Promise<unknown>;
  tmsAraclar(firmaId: string): Promise<TmsArac[]>;
  tmsAracKaydet(firmaId: string, g: TmsAracGirdisi, id?: string): Promise<unknown>;
  tmsTarifeler(firmaId: string): Promise<NavlunTarifeKaydi[]>;
  tmsTarifeKaydet(firmaId: string, g: NavlunTarifeGirdisi, id?: string): Promise<unknown>;
  tmsPlanlanacak(firmaId: string, depoId?: string): Promise<PlanlanacakSevkiyat[]>;
  tmsSeferler(firmaId: string, s?: { durum?: string; baslangic?: string; bitis?: string; aracId?: string }): Promise<SeferOzeti[]>;
  tmsSefer(firmaId: string, id: string): Promise<SeferDetay>;
  tmsSeferOlustur(firmaId: string, g: SeferGirdisi): Promise<SeferDetay>;
  tmsSeferGuncelle(firmaId: string, id: string, g: SeferGuncelleme): Promise<SeferDetay>;
  tmsSeferOptimize(firmaId: string, id: string): Promise<SeferDetay>;
  tmsSeferYukle(firmaId: string, id: string): Promise<SeferDetay>;
  tmsSeferCikis(firmaId: string, id: string, g: { baslangicKm?: number; soforAd?: string; soforTckn?: string; enlem?: number; boylam?: number }): Promise<SeferDetay>;
  tmsDurakVaris(firmaId: string, id: string, durakId: string, g?: { enlem?: number; boylam?: number }): Promise<SeferDetay>;
  tmsDurakTeslim(firmaId: string, id: string, durakId: string, g: { teslimAlan: string; notlar?: string; enlem?: number; boylam?: number }): Promise<SeferDetay>;
  tmsDurakTeslimEdilemedi(firmaId: string, id: string, durakId: string, g: { neden: string; notlar?: string }): Promise<SeferDetay>;
  tmsSeferOlay(firmaId: string, id: string, g: { tur: 'konum' | 'not' | 'ariza'; enlem?: number; boylam?: number; aciklama?: string }): Promise<SeferDetay>;
  tmsMasrafEkle(firmaId: string, id: string, g: { tur: MasrafTuru; tarih?: string; tutar: number; kdvOrani?: number; litre?: number; belgeNo?: string; aciklama?: string }): Promise<SeferDetay>;
  tmsMasrafSil(firmaId: string, id: string, masrafId: string): Promise<SeferDetay>;
  tmsSeferTamamla(firmaId: string, id: string, g: { bitisKm?: number; navlunBelgeNo?: string }): Promise<SeferDetay>;
  tmsSeferIptal(firmaId: string, id: string): Promise<SeferDetay>;
  tmsTakip(firmaId: string): Promise<TakipSatiri[]>;
  tmsUyarilar(firmaId: string, gun?: number): Promise<TmsUyari[]>;
  tmsMaliyetRaporu(firmaId: string, s?: { baslangic?: string; bitis?: string }): Promise<MaliyetRaporu>;
}
