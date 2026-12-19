/** Üretim modülü uçlarının tipleri. */
import type { Gs1Icerik, TasiyiciTanimi, TasiyiciTipi, ToleransDurumu, UretimAyari, UretimDurumu, UretimEtiketi, UretimMaliyeti } from '@erp/ortak';

export interface ReceteSatiri {
  id?: string; sira?: number; urunId: string; urunKodu?: string; urunAdi?: string; birim?: string; miktar: number; tolerans: number; sabit: boolean;
  aciklama?: string | null; lotTakibi?: boolean; birimMaliyet?: number; stok?: number | null;
}
export interface ReceteOzeti {
  id: string; kod: string; ad: string; urunId: string; urunKodu: string; urunAdi: string; birim: string; barkod: string | null; miktar: number;
  depoId: string | null; depoAdi: string | null; tuketimDepoId: string | null; tuketimDepoAdi: string | null; uretimGrubu: string | null;
  birimIsletmeGideri: number; rafOmruGun: number | null; kgBazli: boolean; tasiyiciZorunlu: boolean; qrOlustur: boolean; satilamaz: boolean;
  sablon: boolean; aktif: boolean; aciklama: string | null; tasiyiciTanimId: string | null; tasiyiciTanimAdi: string | null; satirSayisi?: number; fisSayisi: number; olusturmaZamani: string; guncellemeZamani: string;
}
export interface ReceteDetay extends ReceteOzeti {
  satirlar: (ReceteSatiri & { id: string; urunKodu: string; urunAdi: string; birim: string; birimMaliyet: number; stok: number | null })[];
  tahminiMaliyet: UretimMaliyeti; uretilebilir: number | null;
}
export interface ReceteGirdisi {
  kod: string; ad: string; urunId: string; miktar: number; depoId?: string; tuketimDepoId?: string; uretimGrubu?: string; birimIsletmeGideri: number;
  rafOmruGun?: number; kgBazli: boolean; tasiyiciZorunlu: boolean; tasiyiciTanimId?: string; qrOlustur: boolean; satilamaz: boolean; sablon: boolean; aktif: boolean; aciklama?: string;
  satirlar: { urunId: string; miktar: number; tolerans: number; sabit: boolean; aciklama?: string }[];
}
export interface IhtiyacListesi {
  depoId: string | null; miktar: number; uretilebilir: number; maliyet: UretimMaliyeti;
  satirlar: { urunId: string; urunKodu: string; urunAdi: string; birim: string; miktar: number; alt: number; ust: number; sabit: boolean; stok: number; eksik: number; birimMaliyet: number; tutar: number }[];
}

export interface UretimFisOzeti {
  id: string; no: string; tarih: string; durum: UretimDurumu; receteId: string; receteKodu: string; receteAdi: string; urunId: string; urunKodu: string;
  urunAdi: string; birim: string; barkod: string | null; depoId: string; depoAdi: string; tuketimDepoId: string; tuketimDepoAdi: string;
  planlananMiktar: number; uretilenMiktar: number; planlananBaslangic: string | null; planlananBitis: string | null; uretimTarihi: string; skt: string | null;
  lotNo: string; birimIsletmeGideri: number; ekGider: number; malzemeMaliyeti: number | null; giderToplami: number | null; toplamMaliyet: number | null;
  birimMaliyet: number | null; personel: string | null; aciklama: string | null; baslamaZamani: string | null; tamamlanmaZamani: string | null;
  olusturmaZamani: string; kayitSayisi: number; kayitMiktari: number;
}
export interface UretimFisSatiri {
  id: string; sira: number; urunId: string; urunKodu: string; urunAdi: string; birim: string; lotTakibi: boolean; planlanan: number; beklenen: number;
  miktar: number; tolerans: number; sabit: boolean; birimMaliyet: number; stok: number; toleransDurumu: ToleransDurumu;
}
export interface UretimKaydi {
  id: string; sira: number; seriNo: string; miktar: number; dara: number; tasiyiciId: string | null; sscc: string | null; personel: string | null;
  karekod: string; basimSayisi: number; zaman: string; etiket: UretimEtiketi;
}
export interface UretimTasiyici {
  id: string; sira: number; sscc: string; kapali: boolean; zaman: string; miktar: number; kayitSayisi: number; etiket: Gs1Icerik;
  tanimId: string | null; tanimKodu: string | null; tanimAdi: string | null; tip: TasiyiciTipi; dara: number; kapasiteAdet: number | null; kapasiteKg: number | null;
  /** Taşıyıcı darası + kayıtların darası (kg). */
  daraToplami: number; brutKg: number | null;
}
export type TasiyiciTanimKaydi = TasiyiciTanimi & { kullanimSayisi: number };
export type TasiyiciTanimGirdisi = Omit<TasiyiciTanimi, 'id' | 'aciklama' | 'kapasiteAdet' | 'kapasiteKg'> & { kapasiteAdet?: number | null; kapasiteKg?: number | null; aciklama?: string };
export interface UretimFisDetay extends UretimFisOzeti {
  kgBazli: boolean; tasiyiciZorunlu: boolean; tasiyiciTanimId: string | null; qrOlustur: boolean; satilamaz: boolean; receteMiktari: number; lotTakibi: boolean; sktTakibi: boolean;
  ayar: UretimAyari; satirlar: UretimFisSatiri[]; kayitlar: UretimKaydi[]; tasiyicilar: UretimTasiyici[];
  hareketler: { id: string; urunId: string; urunKodu: string; urunAdi: string; birim: string; depoId: string; depoAdi: string; tur: string; yon: 1 | -1;
    miktar: number; birimMaliyet: number | null; lotNo: string | null; skt: string | null; tarih: string }[];
  muhasebeFisId: string | null; muhasebeFisNo: string | null;
  /** Tamamlamada tolerans dışı tüketim uyarıları. */
  uyarilar?: string[];
}
export interface UretimFisGirdisi {
  receteId: string; planlananMiktar: number; tarih?: string; depoId?: string; tuketimDepoId?: string; planlananBaslangic?: string; planlananBitis?: string;
  uretimTarihi?: string; skt?: string; lotNo?: string; birimIsletmeGideri?: number; ekGider?: number; personel?: string; aciklama?: string;
  baslat?: boolean; tamamla?: boolean;
}
export type UretimFisGuncelle = Partial<Omit<UretimFisGirdisi, 'receteId' | 'baslat' | 'tamamla'>> & { satirlar?: { id: string; miktar: number }[] };
export interface UretimKayitGirdisi { miktar: number; dara?: number; adet?: number; personel?: string; tasiyiciId?: string; tasiyicisiz?: boolean }
export interface UretimTamamlaGirdisi { uretilen?: number; satirlar?: { id: string; miktar: number }[]; ekGider?: number }
export interface UretimRaporu {
  baslangic: string; bitis: string; durumlar: { planlandi: number; uretimde: number; tamamlandi: number };
  urunler: { urunId: string; urunKodu: string; urunAdi: string; birim: string; fisSayisi: number; planlanan: number; uretilen: number; malzeme: number; gider: number;
    toplam: number; birimMaliyet: number | null; etiketSayisi: number }[];
  tuketim: { urunId: string; urunKodu: string; urunAdi: string; birim: string; beklenen: number; miktar: number; tutar: number; sapma: number }[];
}
export type Izlenebilirlik =
  | { bulundu: false; kod: string }
  | { bulundu: true; kod: string; kayitId: string | null; fis: UretimFisDetay; sonrakiHareketler: { tur: string; yon: 1 | -1; miktar: number; tarih: string; belgeNo: string | null; depoAdi: string }[] };

export interface UretimApi {
  uretimAyar(firmaId: string): Promise<UretimAyari>;
  uretimAyarKaydet(firmaId: string, a: UretimAyari): Promise<UretimAyari>;
  receteler(firmaId: string, hepsi?: boolean): Promise<ReceteOzeti[]>;
  recete(firmaId: string, id: string): Promise<ReceteDetay>;
  receteKaydet(firmaId: string, g: ReceteGirdisi, id?: string): Promise<ReceteDetay>;
  receteSil(firmaId: string, id: string): Promise<{ silindi: boolean }>;
  receteIhtiyac(firmaId: string, id: string, miktar: number, depoId?: string): Promise<IhtiyacListesi>;
  uretimFisleri(firmaId: string, f?: { durum?: UretimDurumu; receteId?: string; baslangic?: string; bitis?: string }): Promise<UretimFisOzeti[]>;
  uretimFisi(firmaId: string, id: string): Promise<UretimFisDetay>;
  uretimFisiOlustur(firmaId: string, g: UretimFisGirdisi): Promise<UretimFisDetay>;
  uretimFisiGuncelle(firmaId: string, id: string, g: UretimFisGuncelle): Promise<UretimFisDetay>;
  uretimBaslat(firmaId: string, id: string): Promise<UretimFisDetay>;
  uretimKaydiEkle(firmaId: string, id: string, g: UretimKayitGirdisi): Promise<{ eklenen: Pick<UretimKaydi, 'id' | 'sira' | 'seriNo' | 'miktar' | 'etiket'>[]; fis: UretimFisDetay }>;
  uretimKaydiSil(firmaId: string, id: string, kayitId: string): Promise<UretimFisDetay>;
  uretimEtiketBasildi(firmaId: string, id: string, kayitId: string): Promise<{ basimSayisi: number }>;
  uretimTasiyiciAc(firmaId: string, id: string, tanimId?: string): Promise<UretimFisDetay>;
  uretimTasiyiciYenidenAc(firmaId: string, id: string, tasiyiciId: string): Promise<UretimFisDetay>;
  uretimKaydiTasi(firmaId: string, id: string, kayitId: string, tasiyiciId: string | null): Promise<UretimFisDetay>;
  tasiyiciTanimlari(firmaId: string, hepsi?: boolean): Promise<TasiyiciTanimKaydi[]>;
  tasiyiciTanimKaydet(firmaId: string, g: TasiyiciTanimGirdisi, id?: string): Promise<TasiyiciTanimKaydi>;
  tasiyiciTanimSil(firmaId: string, id: string): Promise<{ silindi: boolean }>;
  uretimTasiyiciKapat(firmaId: string, id: string, tasiyiciId: string): Promise<UretimFisDetay>;
  uretimTamamla(firmaId: string, id: string, g?: UretimTamamlaGirdisi): Promise<UretimFisDetay>;
  uretimGeriAl(firmaId: string, id: string): Promise<UretimFisDetay>;
  uretimIptal(firmaId: string, id: string): Promise<UretimFisDetay>;
  uretimRaporu(firmaId: string, f?: { baslangic?: string; bitis?: string }): Promise<UretimRaporu>;
  uretimIzle(firmaId: string, kod: string): Promise<Izlenebilirlik>;
}
