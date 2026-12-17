/**
 * Sevkiyat ve e-İrsaliye. XML, GİB e-İrsaliye UBL-TR 1.2.1 kılavuzundaki
 * DespatchAdvice yapısına göre üretilir (TEMELIRSALIYE, SEVK). İmza ve
 * GİB iletimi entegratörde yapılır.
 */
import { BIRIM_KODLARI, type UblTaraf } from './ubl.js';

export type SevkiyatDurumu = 'planlandi' | 'toplandi' | 'yolda' | 'teslim_edildi' | 'iptal';

export const SEVKIYAT_DURUMLARI: Record<SevkiyatDurumu, string> = {
  planlandi: 'Planlandı', toplandi: 'Toplandı', yolda: 'Yolda', teslim_edildi: 'Teslim edildi', iptal: 'İptal',
};

export const sevkiyatNo = (yil: number, sira: number) => `SV-${yil}-${String(sira).padStart(5, '0')}`;

/** GİB irsaliye numarası, fatura gibi 3 karakter seri + yıl + 9 haneli sıra. */
export const irsaliyeNo = (onEk: string, yil: number, sira: number) => `${onEk}${yil}${String(sira).padStart(9, '0')}`;

/** "34 abc 123" → "34ABC123". Geçersizse undefined. */
export function plakaDuzenle(plaka: string): string | undefined {
  const p = plaka.toLocaleUpperCase('tr').replace(/[\s-]/g, '');
  return /^(0[1-9]|[1-7][0-9]|8[01])[A-Z]{1,3}[0-9]{2,4}$/.test(p) ? p : undefined;
}

/** T.C. kimlik numarası denetimi (10. ve 11. hane). */
export function tcknGecerli(t: string): boolean {
  if (!/^[1-9][0-9]{10}$/.test(t)) return false;
  const h = [...t].map(Number);
  const tek = h[0] + h[2] + h[4] + h[6] + h[8];
  const cift = h[1] + h[3] + h[5] + h[7];
  if (((tek * 7 - cift) % 10 + 10) % 10 !== h[9]) return false;
  return h.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === h[10];
}

export interface ToplamaKalemi {
  urunId: string; urunKodu: string; urunAdi: string; birim: string; rafReyon?: string | null;
  miktar: number; sevkiyatNo: string; cari: string;
}

export interface ToplamaSatiri {
  urunId: string; urunKodu: string; urunAdi: string; birim: string; rafReyon: string;
  miktar: number; dagilim: { sevkiyatNo: string; cari: string; miktar: number }[];
}

/**
 * Bekleyen sevkiyatların kalemlerini ürün bazında birleştirir ve depoda
 * yürüme sırasına (raf/reyon kodu) dizer. Rafı olmayanlar sona kalır.
 */
export function toplamaListesi(kalemler: ToplamaKalemi[]): ToplamaSatiri[] {
  const m = new Map<string, ToplamaSatiri>();
  for (const k of kalemler) {
    const s = m.get(k.urunId) ?? { urunId: k.urunId, urunKodu: k.urunKodu, urunAdi: k.urunAdi, birim: k.birim,
      rafReyon: k.rafReyon || '', miktar: 0, dagilim: [] };
    s.miktar = Math.round((s.miktar + k.miktar) * 1000) / 1000;
    s.dagilim.push({ sevkiyatNo: k.sevkiyatNo, cari: k.cari, miktar: k.miktar });
    m.set(k.urunId, s);
  }
  return [...m.values()].sort((a, b) =>
    (a.rafReyon ? 0 : 1) - (b.rafReyon ? 0 : 1) || a.rafReyon.localeCompare(b.rafReyon, 'tr', { numeric: true })
    || a.urunKodu.localeCompare(b.urunKodu, 'tr'));
}

export interface UblIrsaliye {
  no: string;
  ettn: string;
  tarih: string;
  saat: string;
  notlar: string[];
  siparis?: { no: string; tarih: string };
  gonderici: UblTaraf;
  alici: UblTaraf;
  teslimAdresi: { adres?: string | null; il?: string | null; ilce?: string | null };
  sevk: { tarih: string; saat: string; plaka?: string | null; sofor?: { ad: string; tckn: string } | null };
  satirlar: { sira: number; urunKodu: string; urunAdi: string; miktar: number; birim: string; siparisSatirSira?: number }[];
}

const kac = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);

function taraf(t: UblTaraf): string {
  const tckn = t.vknTckn.length === 11;
  const parcalar = t.unvan.trim().split(/\s+/);
  return `<cac:Party>
      <cac:PartyIdentification><cbc:ID schemeID="${tckn ? 'TCKN' : 'VKN'}">${kac(t.vknTckn)}</cbc:ID></cac:PartyIdentification>
      ${tckn ? '' : `<cac:PartyName><cbc:Name>${kac(t.unvan)}</cbc:Name></cac:PartyName>`}
      ${adres(t)}
      ${t.vergiDairesi ? `<cac:PartyTaxScheme><cac:TaxScheme><cbc:Name>${kac(t.vergiDairesi)}</cbc:Name></cac:TaxScheme></cac:PartyTaxScheme>` : ''}
      ${tckn ? `<cac:Person><cbc:FirstName>${kac(parcalar.slice(0, -1).join(' ') || parcalar[0])}</cbc:FirstName><cbc:FamilyName>${kac(parcalar.length > 1 ? parcalar.at(-1)! : '-')}</cbc:FamilyName></cac:Person>` : ''}
    </cac:Party>`;
}

function adres(a: { adres?: string | null; il?: string | null; ilce?: string | null }, etiket = 'PostalAddress'): string {
  return `<cac:${etiket}>
        <cbc:StreetName>${kac(a.adres || '-')}</cbc:StreetName>
        <cbc:CitySubdivisionName>${kac(a.ilce || '-')}</cbc:CitySubdivisionName>
        <cbc:CityName>${kac(a.il || '-')}</cbc:CityName>
        <cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country>
      </cac:${etiket}>`;
}

export function ublIrsaliyeXml(i: UblIrsaliye): string {
  const soforParca = i.sevk.sofor ? i.sevk.sofor.ad.trim().split(/\s+/) : [];
  const sofor = i.sevk.sofor
    ? `<cac:DriverPerson>
          <cbc:FirstName>${kac(soforParca.slice(0, -1).join(' ') || soforParca[0])}</cbc:FirstName>
          <cbc:FamilyName>${kac(soforParca.length > 1 ? soforParca.at(-1)! : '-')}</cbc:FamilyName>
          <cbc:Title>Şoför</cbc:Title>
          <cbc:NationalityID>${kac(i.sevk.sofor.tckn)}</cbc:NationalityID>
        </cac:DriverPerson>`
    : '';
  const satirlar = i.satirlar.map((s) => `<cac:DespatchLine>
    <cbc:ID>${s.sira}</cbc:ID>
    <cbc:DeliveredQuantity unitCode="${BIRIM_KODLARI[s.birim] ?? 'C62'}">${s.miktar}</cbc:DeliveredQuantity>
    <cac:OrderLineReference><cbc:LineID>${s.siparisSatirSira ?? s.sira}</cbc:LineID></cac:OrderLineReference>
    <cac:Item><cbc:Name>${kac(s.urunAdi)}</cbc:Name><cac:SellersItemIdentification><cbc:ID>${kac(s.urunKodu)}</cbc:ID></cac:SellersItemIdentification></cac:Item>
  </cac:DespatchLine>`).join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
  xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">
  <ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent/></ext:UBLExtension></ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2.1</cbc:CustomizationID>
  <cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>
  <cbc:ID>${kac(i.no)}</cbc:ID>
  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>${i.ettn}</cbc:UUID>
  <cbc:IssueDate>${i.tarih}</cbc:IssueDate>
  <cbc:IssueTime>${i.saat}</cbc:IssueTime>
  <cbc:DespatchAdviceTypeCode>SEVK</cbc:DespatchAdviceTypeCode>
  ${i.notlar.map((n) => `<cbc:Note>${kac(n)}</cbc:Note>`).join('\n  ')}
  <cbc:LineCountNumeric>${i.satirlar.length}</cbc:LineCountNumeric>
  ${i.siparis ? `<cac:OrderReference><cbc:ID>${kac(i.siparis.no)}</cbc:ID><cbc:IssueDate>${i.siparis.tarih}</cbc:IssueDate></cac:OrderReference>` : ''}
  <cac:Signature>
    <cbc:ID schemeID="VKN_TCKN">${kac(i.gonderici.vknTckn)}</cbc:ID>
    <cac:SignatoryParty><cac:PartyIdentification><cbc:ID schemeID="VKN">${kac(i.gonderici.vknTckn)}</cbc:ID></cac:PartyIdentification>
      <cac:PostalAddress><cbc:CitySubdivisionName>${kac(i.gonderici.ilce || '-')}</cbc:CitySubdivisionName><cbc:CityName>${kac(i.gonderici.il || '-')}</cbc:CityName><cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country></cac:PostalAddress>
    </cac:SignatoryParty>
    <cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#Signature_${kac(i.no)}</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment>
  </cac:Signature>
  <cac:DespatchSupplierParty>
    ${taraf(i.gonderici)}
  </cac:DespatchSupplierParty>
  <cac:DeliveryCustomerParty>
    ${taraf(i.alici)}
  </cac:DeliveryCustomerParty>
  <cac:Shipment>
    <cbc:ID>1</cbc:ID>
    <cac:ShipmentStage>
      ${i.sevk.plaka ? `<cac:TransportMeans><cac:RoadTransport><cbc:LicensePlateID schemeID="PLAKA">${kac(i.sevk.plaka)}</cbc:LicensePlateID></cac:RoadTransport></cac:TransportMeans>` : ''}
      ${sofor}
    </cac:ShipmentStage>
    <cac:Delivery>
      ${adres(i.teslimAdresi, 'DeliveryAddress')}
      <cac:Despatch><cbc:ActualDespatchDate>${i.sevk.tarih}</cbc:ActualDespatchDate><cbc:ActualDespatchTime>${i.sevk.saat}</cbc:ActualDespatchTime></cac:Despatch>
    </cac:Delivery>
  </cac:Shipment>
  ${satirlar}
</DespatchAdvice>
`;
}
