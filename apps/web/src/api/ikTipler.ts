/** İnsan kaynakları modülünün API sözleşmesi (gerçek API ve tarayıcı önizlemesi aynı arayüzü uygular). */
import type {
  BordroRaporSatiri, BordroSatirGirdisi, BordroSonucu, BordroToplami, HamSatir, IkAyari, IkFisTuru, IkTanimEk, IkTanimTuru, SgkDurumu, UcretTipi,
} from '@erp/ortak';

export interface IkTanim { id: string; tur: IkTanimTuru; kod: string; ad: string; ek: IkTanimEk; aktif: boolean; kullanim: number }
export interface IkTanimGirdisi { tur: IkTanimTuru; kod: string; ad: string; ek?: IkTanimEk; aktif: boolean }

export interface PersonelGirdisi {
  kod: string; ad: string; soyad: string; tckn: string | null; cinsiyet: 'E' | 'K' | null; dogumTarihi: string | null;
  medeniDurum: 'bekar' | 'evli' | null; cocukSayisi: number; telefon: string | null; eposta: string | null; adres: string | null; iban: string | null;
  subeId: string | null; departmanId: string | null; unvanId: string | null; bolumId: string | null; vardiyaId: string | null; yoneticiId: string | null;
  iseGiris: string; cikisTarihi: string | null; cikisNedeni: string | null;
  ucretTipi: UcretTipi; ucret: number; sgkDurumu: SgkDurumu; engellilik: 0 | 1 | 2 | 3; tesvik: boolean; izinDevir: number;
  ekOdemeler: { anahtarId: string; tutar: number }[]; notlar: string | null;
}
export interface Personel extends PersonelGirdisi {
  id: string; adSoyad: string; sube: string | null; departman: string | null; unvan: string | null; bolum: string | null; vardiya: string | null;
  yonetici: string | null; aktif: boolean;
}

export type IzinDurum = 'talep' | 'onaylandi' | 'reddedildi';
export interface IzinGirdisi { personelId: string; izinTuruId: string; baslangic: string; bitis: string; durum: IzinDurum; aciklama?: string | null }
export interface Izin extends IzinGirdisi {
  id: string; personelKod: string; adSoyad: string; departman: string | null; izinTuru: string; ucretli: boolean; yillik: boolean; gun: number;
}
export interface IzinDurumSatiri {
  personelId: string; kod: string; adSoyad: string; departman: string | null; iseGiris: string; kidem: number; devir: number;
  hakEdilen: number; kullanilan: number; kalan: number; sonrakiHakTarihi: string; sonrakiHakGun: number;
}
export interface ResmiTatilKaydi { id: string; tarih: string; ad: string; yarim: boolean }

export interface PdksGirdisi { personelId: string; tarih: string; giris: string; cikis: string; vardiyaId?: string | null; aciklama?: string | null }
export interface PdksKaydi extends PdksGirdisi {
  id: string; personelKod: string; adSoyad: string; vardiya: string | null; kaynak: 'elle' | 'cihaz' | 'aktarim';
  calisma: number; gecKalma: number; erkenCikis: number; fazlaMesai: number; eksik: number;
}

export type BordroDurumu = 'taslak' | 'tahakkuk' | 'odendi';
export interface IkFisKaydi {
  id: string; bordroId: string; donem: string; tur: IkFisTuru; no: string; tarih: string; tutar: number; odemeHesabi: 'banka' | 'kasa' | null;
  aciklama: string | null; muhasebeFisId: string | null; muhasebeFisNo: string | null;
}
export interface BordroOzeti {
  id: string; donem: string; durum: BordroDurumu; kaynak: 'hesap' | 'aktarim'; kaynakProgram: string | null; aciklama: string | null;
  kisi: number; brut: number; net: number; odenecek: number; maliyet: number; tahakkukFisi: IkFisKaydi | null; odemeFisi: IkFisKaydi | null;
}
export interface BordroSatiri {
  id: string; personelId: string; personelKod: string; adSoyad: string; tckn: string | null; departman: string | null;
  girdi: BordroSatirGirdisi; elle: boolean; sonuc: BordroSonucu;
}
export interface BordroDetay extends BordroOzeti { satirlar: BordroSatiri[]; toplam: BordroToplami }

export interface BordroAktarimIstegi { donem: string; kaynakProgram?: string; satirlar: HamSatir[]; personelAc: boolean; kaydet: boolean }
export interface BordroAktarimSonucu {
  gecerli: number; eslesen: number; yeniPersonel: number; bordroId?: string; uyariSayisi: number;
  satirlar: { satir: number; adSoyad: string; personel: string | null; yeni: boolean; brut: number | null; net: number | null; hatalar: string[]; uyarilar: string[] }[];
}

export type KatilimDurumu = 'kayitli' | 'katildi' | 'katilmadi';
export interface EgitimGirdisi {
  ad: string; kategoriId: string | null; grupId: string | null; baslangic: string; bitis: string; sureSaat: number; egitmen: string | null; yer: string | null;
  aciklama: string | null; sinavTarihi: string | null; gecmeNotu: number | null; soruKategoriId: string | null;
  katilimcilar: { personelId: string; durum: KatilimDurumu; puan: number | null }[];
}
export interface Egitim extends EgitimGirdisi {
  id: string; kategori: string | null; grup: string | null; soruKategori: string | null;
  katilimcilar: { personelId: string; adSoyad: string; durum: KatilimDurumu; puan: number | null }[];
}

export interface IkApi {
  ikTanimlari(firmaId: string, tur?: IkTanimTuru): Promise<IkTanim[]>;
  ikTanimKaydet(firmaId: string, g: IkTanimGirdisi, id?: string): Promise<IkTanim>;
  ikAyari(firmaId: string): Promise<IkAyari>;
  ikAyariKaydet(firmaId: string, a: IkAyari): Promise<IkAyari>;
  personeller(firmaId: string): Promise<Personel[]>;
  personelKaydet(firmaId: string, g: PersonelGirdisi, id?: string): Promise<Personel>;
  personelSil(firmaId: string, id: string): Promise<void>;
  izinler(firmaId: string, q?: { yil?: number; personelId?: string }): Promise<Izin[]>;
  izinKaydet(firmaId: string, g: IzinGirdisi, id?: string): Promise<Izin>;
  izinSil(firmaId: string, id: string): Promise<void>;
  izinDurumlari(firmaId: string, tarih?: string): Promise<IzinDurumSatiri[]>;
  resmiTatiller(firmaId: string, yil: number): Promise<ResmiTatilKaydi[]>;
  resmiTatilKaydet(firmaId: string, g: Omit<ResmiTatilKaydi, 'id'>, id?: string): Promise<ResmiTatilKaydi>;
  resmiTatilSil(firmaId: string, id: string): Promise<void>;
  resmiTatilleriYukle(firmaId: string, yil: number): Promise<{ eklenen: number }>;
  pdksKayitlari(firmaId: string, q: { baslangic: string; bitis: string; personelId?: string }): Promise<PdksKaydi[]>;
  pdksKaydet(firmaId: string, g: PdksGirdisi, id?: string): Promise<PdksKaydi>;
  pdksSil(firmaId: string, id: string): Promise<void>;
  bordrolar(firmaId: string, yil?: number): Promise<BordroOzeti[]>;
  bordro(firmaId: string, id: string): Promise<BordroDetay>;
  bordroHesapla(firmaId: string, donem: string, tumunu?: boolean): Promise<BordroDetay>;
  bordroSatirGuncelle(firmaId: string, bordroId: string, satirId: string, g: BordroSatirGirdisi): Promise<BordroDetay>;
  bordroSil(firmaId: string, id: string): Promise<void>;
  bordroTahakkuk(firmaId: string, id: string, tarih?: string): Promise<BordroDetay>;
  bordroOde(firmaId: string, id: string, g: { tarih?: string; hesap: 'banka' | 'kasa' }): Promise<BordroDetay>;
  bordroGeriAl(firmaId: string, id: string): Promise<BordroDetay>;
  bordroAktar(firmaId: string, g: BordroAktarimIstegi): Promise<BordroAktarimSonucu>;
  bordroRaporu(firmaId: string, yil: number): Promise<BordroRaporSatiri[]>;
  ikFisleri(firmaId: string, tur?: IkFisTuru): Promise<IkFisKaydi[]>;
  egitimler(firmaId: string): Promise<Egitim[]>;
  egitimKaydet(firmaId: string, g: EgitimGirdisi, id?: string): Promise<Egitim>;
  egitimSil(firmaId: string, id: string): Promise<void>;
}
