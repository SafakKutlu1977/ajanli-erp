import { HEDEF_ALANLAR, type AktarimTuru } from '@erp/ortak';
import { xlsxYaz, type Hucre, type Sayfa } from '../bilesenler/xlsxYaz';

export interface OrnekTablo { sutunlar: string[]; satirlar: Hucre[][] }

/** Dawn ERP'nin kendi şablonu: başlıklar otomatik eşleşir, satırlar hatasız aktarılır. */
export const STANDART: Record<AktarimTuru, OrnekTablo> = {
  cari: {
    sutunlar: ['Cari kodu', 'Unvan', 'Tür', 'Vergi no', 'Vergi dairesi', 'Telefon', 'E-posta', 'Adres', 'Risk limiti', 'Bakiye'],
    satirlar: [
      ['M-0001', 'Moda Kafe Gıda Ltd. Şti.', 'Müşteri', '6110012345', 'Kadıköy', '0216 555 21 21', 'muhasebe@modakafe.com.tr', 'Caferağa Mah. Moda Cad. No:12 Kadıköy/İstanbul', 50000, 4250],
      ['M-0002', 'Yeldeğirmeni Pastanesi', 'Müşteri', '12345678901', '', '0216 555 22 22', '', 'Rasimpaşa Mah. Kadıköy/İstanbul', 15000, 1180.5],
      ['M-0003', 'Bostancı Otel İşletmeleri A.Ş.', 'Müşteri', '1870045566', 'Erenköy', '0216 555 40 40', 'satinalma@bostanciotel.com.tr', 'Bostancı Mah. Kadıköy/İstanbul', 100000, 0],
      ['T-0001', 'Ege Sebze Meyve Toptan', 'Tedarikçi', '3330098765', 'Bornova', '0232 555 30 30', 'siparis@egesebze.com.tr', 'Hal Kompleksi No:45 Bornova/İzmir', '', -7940],
      ['T-0002', 'Marmara Ambalaj San. Tic. Ltd. Şti.', 'Tedarikçi', '6080011223', 'Gebze', '0262 555 10 10', '', 'OSB 3. Cad. No:8 Gebze/Kocaeli', '', -2300],
      ['T-0003', 'Kuzey İçecek Dağıtım', 'Her ikisi', '4567890123', 'Ümraniye', '0216 555 60 60', '', 'Dudullu OSB Ümraniye/İstanbul', 25000, ''],
    ],
  },
  hesap: {
    sutunlar: ['Hesap kodu', 'Hesap adı', 'Bakiye türü', 'Aktif', 'Açıklama'],
    satirlar: [
      ['100', 'KASA', 'Borçlu', 'Evet', ''],
      ['100.01', 'MERKEZ TL KASA', 'Borçlu', 'Evet', 'Muavin hesap: hareket görür'],
      ['102', 'BANKALAR', 'Borçlu', 'Evet', ''],
      ['102.01', 'ZİRAAT BANKASI TL', 'Borçlu', 'Evet', ''],
      ['120', 'ALICILAR', 'Borçlu', 'Evet', ''],
      ['120.01', 'YURT İÇİ ALICILAR', 'Borçlu', 'Evet', 'Cari kartlarına bunun altında hesap açılabilir'],
      ['153', 'TİCARİ MALLAR', 'Borçlu', 'Evet', ''],
      ['153.01', 'TİCARİ MALLAR', 'Borçlu', 'Evet', ''],
      ['191', 'İNDİRİLECEK KDV', 'Borçlu', 'Evet', ''],
      ['191.20', '%20 İNDİRİLECEK KDV', 'Borçlu', 'Evet', ''],
      ['320', 'SATICILAR', 'Alacaklı', 'Evet', ''],
      ['320.01', 'YURT İÇİ SATICILAR', 'Alacaklı', 'Evet', ''],
      ['391', 'HESAPLANAN KDV', 'Alacaklı', 'Evet', ''],
      ['391.20', '%20 HESAPLANAN KDV', 'Alacaklı', 'Evet', ''],
      ['600', 'YURT İÇİ SATIŞLAR', 'Alacaklı', 'Evet', ''],
      ['600.20', '%20 KDV\'Lİ SATIŞLAR', 'Alacaklı', 'Evet', ''],
    ],
  },
  urun: {
    sutunlar: ['Stok kodu', 'Ürün adı', 'Barkod', 'Birim', 'KDV oranı', 'Kritik stok', 'Açılış stoğu', 'Birim maliyet'],
    satirlar: [
      ['HAM-0101', 'Dana kıyma', '', 'KG', 1, 10, 35, 420],
      ['HAM-0102', 'Hamburger ekmeği', '8690000000011', 'ADET', 1, 100, 480, 6.75],
      ['SOS-0101', 'Burger sosu 1 kg', '8690000000028', 'KG', 1, 5, 24, 185],
      ['ICE-0101', 'Kola 330 ml', '8690000000035', 'ADET', 20, 48, 240, 17.25],
      ['ICE-0102', 'Ayran 300 ml', '8690000000042', 'ADET', 1, 48, 96, 11.4],
      ['AMB-0101', 'Paket servis kutusu', '', 'KOLI', 20, 2, 10, 650],
      ['TEM-0101', 'Yüzey temizleyici', '', 'LT', 20, 5, 6, 95],
    ],
  },
};

const ACIKLAMA: Record<AktarimTuru, Record<string, string>> = {
  cari: {
    kod: 'Benzersiz cari kodu. Aynı kod iki kez yazılırsa ikinci satır atlanır.',
    unvan: 'Firma unvanı veya kişinin adı soyadı.',
    tur: 'Müşteri, Tedarikçi veya Her ikisi. Alıcı / Satıcı da kabul edilir. Boşsa Müşteri sayılır.',
    vergiNo: '10 haneli vergi no veya 11 haneli TC kimlik no.',
    vergiDairesi: 'Vergi dairesinin adı.',
    telefon: 'Serbest biçim.',
    eposta: 'Fatura ve ekstre gönderimi için.',
    adres: 'Tek hücrede açık adres.',
    riskLimiti: 'TL cinsinden. Boş bırakılabilir.',
    bakiye: 'Açılış bakiyesi. Pozitif: cari bize borçlu. Negatif: biz cariye borçluyuz.',
  },
  hesap: {
    kod: 'Hesap kodu: 3 haneli ana hesap ve noktayla ayrılmış alt kırılımlar (ör. 120.01.001). Üst hesap da dosyada ya da planda olmalı.',
    ad: 'Hesabın adı.',
    bakiyeTuru: 'Borçlu, Alacaklı veya Serbest. Boşsa hesap grubundan tahmin edilir (1-2 borçlu, 3-5 alacaklı…).',
    aktif: 'Evet / Hayır (Seçili de kabul edilir). Boşsa aktif.',
    aciklama: 'Serbest not.',
  },
  urun: {
    kod: 'Benzersiz stok kodu. Sistemde aynı kod varsa satır atlanır.',
    ad: 'Ürünün adı.',
    barkod: 'EAN-13 vb. Boş bırakılabilir.',
    birim: 'ADET, KG, GR, LT, ML, PAKET, KOLI veya PORSIYON.',
    kdvOrani: '0, 1, 10 veya 20. Boşsa 20 sayılır.',
    kritikStok: 'Bu miktarın altına düşünce uyarı verilir.',
    miktar: 'Seçilen depoya açılış stoğu olarak girilir.',
    birimMaliyet: 'Açılış stoğunun birim maliyeti (TL).',
  },
};

function aciklamaSayfasi(tur: AktarimTuru, sutunlar: string[]): Sayfa {
  const alanlar = HEDEF_ALANLAR[tur];
  return {
    ad: 'Açıklamalar',
    genislikler: [22, 34, 12, 80],
    satirlar: [
      ['Sütun', 'Dawn ERP alanı', 'Zorunlu', 'Açıklama'],
      ...alanlar.map((a, i) => [sutunlar[i] ?? a.baslik, a.baslik, a.zorunlu ? 'Evet' : 'Hayır', ACIKLAMA[tur][a.ad] ?? '']),
      [],
      ['Not', 'Sütun adları farklı olabilir; aktarım ekranında her sütunu bir alanla eşleştirebilirsiniz. Yalnızca ilk sayfa okunur.'],
    ],
  };
}

export const SABLON_ADI: Record<AktarimTuru, string> = { cari: 'dawn-cari-sablonu.xlsx', urun: 'dawn-stok-sablonu.xlsx', hesap: 'dawn-hesap-plani-sablonu.xlsx' };
export const ORNEK_ADI: Record<AktarimTuru, string> = { cari: 'logo-cari-listesi-ornek.xlsx', urun: 'mikro-stok-listesi-ornek.xlsx', hesap: 'hesap-plani-ornek.xlsx' };
const SAYFA_ADI: Record<AktarimTuru, [string, string]> = { cari: ['Cariler', 'Cari Listesi'], urun: ['Stok kartları', 'Stok Listesi'], hesap: ['Hesap planı', 'Hesap Planı'] };

/** Standart şablon: veri sayfası + açıklamalar. */
export function sablonXlsx(tur: AktarimTuru): Uint8Array {
  const t = STANDART[tur];
  return xlsxYaz([
    { ad: SAYFA_ADI[tur][0], satirlar: [t.sutunlar, ...t.satirlar] },
    aciklamaSayfasi(tur, t.sutunlar),
  ]);
}

/** Başka programdan alınmış gibi görünen örnek (farklı sütun adları, birkaç hatalı satır). */
export function ornekXlsx(tur: AktarimTuru, t: OrnekTablo): Uint8Array {
  return xlsxYaz([{ ad: SAYFA_ADI[tur][1], satirlar: [t.sutunlar, ...t.satirlar] }]);
}
