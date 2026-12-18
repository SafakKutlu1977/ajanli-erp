/**
 * UBL-TR 1.2 fatura XML'i. GİB e-Fatura (TEMELFATURA, TICARIFATURA) ve
 * e-Arşiv (EARSIVFATURA) senaryoları için ortak gövde üretir. İmza ve
 * XSLT görüntüsünü entegratör ekler; burada imza bloğu yalnızca referans içerir.
 */

export interface UblTaraf {
  vknTckn: string;
  unvan: string;
  vergiDairesi?: string | null;
  adres?: string | null;
  il?: string | null;
  ilce?: string | null;
  eposta?: string | null;
  telefon?: string | null;
}

export interface UblSatir {
  sira: number;
  urunKodu: string;
  urunAdi: string;
  miktar: number;
  birim: string;
  birimFiyat: number;
  iskontoOrani: number;
  kdvOrani: number;
  tutar: number;
}

export interface UblFatura {
  senaryo: 'TEMELFATURA' | 'TICARIFATURA' | 'EARSIVFATURA';
  tip: 'SATIS' | 'IADE' | 'ISTISNA' | 'IHRACKAYITLI' | 'TEVKIFAT';
  no: string;
  /** %0 KDV'li satırlar için muafiyet sebebi (varsayılan 351). */
  istisna?: { kod: string; ad: string };
  /** KDV tevkifatı: kod, ad ve oran (0,5 = 5/10). */
  tevkifat?: { kod: string; ad: string; oran: number };
  /** İade faturasında iade edilen fatura. */
  iadeFatura?: { no: string; tarih: string };
  ettn: string;
  tarih: string;
  saat: string;
  paraBirimi: string;
  notlar: string[];
  siparis?: { no: string; tarih: string };
  satici: UblTaraf;
  alici: UblTaraf;
  satirlar: UblSatir[];
}

/** ERP birimleri → UN/ECE Rec 20 birim kodları. */
export const BIRIM_KODLARI: Record<string, string> = {
  ADET: 'C62', KG: 'KGM', GR: 'GRM', LT: 'LTR', ML: 'MLT', PAKET: 'PA', KOLI: 'BX', PORSIYON: 'C62',
};

const kac = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
const tutar = (n: number) => (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2);
const yuvarla = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function taraf(t: UblTaraf): string {
  const tckn = t.vknTckn.length === 11;
  // Gerçek kişide (TCKN) ad ve soyad ayrıca gönderilir.
  const parcalar = t.unvan.trim().split(/\s+/);
  const kisi = tckn
    ? `<cac:Person><cbc:FirstName>${kac(parcalar.slice(0, -1).join(' ') || parcalar[0])}</cbc:FirstName><cbc:FamilyName>${kac(parcalar.length > 1 ? parcalar.at(-1)! : '-')}</cbc:FamilyName></cac:Person>`
    : '';
  return `<cac:Party>
      <cac:PartyIdentification><cbc:ID schemeID="${tckn ? 'TCKN' : 'VKN'}">${kac(t.vknTckn)}</cbc:ID></cac:PartyIdentification>
      ${tckn ? '' : `<cac:PartyName><cbc:Name>${kac(t.unvan)}</cbc:Name></cac:PartyName>`}
      <cac:PostalAddress>
        <cbc:StreetName>${kac(t.adres || '-')}</cbc:StreetName>
        <cbc:CitySubdivisionName>${kac(t.ilce || '-')}</cbc:CitySubdivisionName>
        <cbc:CityName>${kac(t.il || '-')}</cbc:CityName>
        <cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country>
      </cac:PostalAddress>
      ${t.vergiDairesi ? `<cac:PartyTaxScheme><cac:TaxScheme><cbc:Name>${kac(t.vergiDairesi)}</cbc:Name></cac:TaxScheme></cac:PartyTaxScheme>` : ''}
      ${t.telefon || t.eposta ? `<cac:Contact>${t.telefon ? `<cbc:Telephone>${kac(t.telefon)}</cbc:Telephone>` : ''}${t.eposta ? `<cbc:ElectronicMail>${kac(t.eposta)}</cbc:ElectronicMail>` : ''}</cac:Contact>` : ''}
      ${kisi}
    </cac:Party>`;
}

function vergiAlt(matrah: number, kdv: number, oran: number, pb: string, istisna?: { kod: string; ad: string }): string {
  // %0 KDV'de muafiyet sebebi zorunludur; varsayılan 351 "KDV - İstisna olmayan diğer".
  const m = istisna ?? { kod: '351', ad: 'İstisna olmayan diğer' };
  const muafiyet = oran === 0 ? `<cbc:TaxExemptionReasonCode>${kac(m.kod)}</cbc:TaxExemptionReasonCode><cbc:TaxExemptionReason>${kac(m.ad)}</cbc:TaxExemptionReason>` : '';
  return `<cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${pb}">${tutar(matrah)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${pb}">${tutar(kdv)}</cbc:TaxAmount>
        <cbc:Percent>${oran}</cbc:Percent>
        <cac:TaxCategory>${muafiyet}<cac:TaxScheme><cbc:Name>KDV</cbc:Name><cbc:TaxTypeCode>0015</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>
      </cac:TaxSubtotal>`;
}

/** Fatura toplamları, satırların KDV oranına göre gruplanmış halleriyle. */
export function ublToplamlari(satirlar: UblSatir[]) {
  const oranlar = new Map<number, { matrah: number; kdv: number }>();
  let brut = 0; let iskonto = 0;
  for (const s of satirlar) {
    const b = yuvarla(s.miktar * s.birimFiyat);
    brut += b; iskonto += yuvarla(b - s.tutar);
    const o = oranlar.get(s.kdvOrani) ?? { matrah: 0, kdv: 0 };
    o.matrah += s.tutar; o.kdv += yuvarla(s.tutar * s.kdvOrani / 100);
    oranlar.set(s.kdvOrani, o);
  }
  const matrah = yuvarla([...oranlar.values()].reduce((t, o) => t + o.matrah, 0));
  const kdv = yuvarla([...oranlar.values()].reduce((t, o) => t + o.kdv, 0));
  return { brut: yuvarla(brut), iskonto: yuvarla(iskonto), matrah, kdv, odenecek: yuvarla(matrah + kdv), oranlar };
}

export function ublFaturaXml(f: UblFatura): string {
  const pb = f.paraBirimi;
  const t = ublToplamlari(f.satirlar);
  const earsiv = f.senaryo === 'EARSIVFATURA';
  const tevkifat = f.tevkifat ? yuvarla(t.kdv * f.tevkifat.oran) : 0;
  const satirlar = f.satirlar.map((s) => {
    const brut = yuvarla(s.miktar * s.birimFiyat);
    const kdv = yuvarla(s.tutar * s.kdvOrani / 100);
    const iskonto = s.iskontoOrani > 0
      ? `<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:MultiplierFactorNumeric>${(s.iskontoOrani / 100).toFixed(4)}</cbc:MultiplierFactorNumeric><cbc:Amount currencyID="${pb}">${tutar(brut - s.tutar)}</cbc:Amount><cbc:BaseAmount currencyID="${pb}">${tutar(brut)}</cbc:BaseAmount></cac:AllowanceCharge>`
      : '';
    return `<cac:InvoiceLine>
    <cbc:ID>${s.sira}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="${BIRIM_KODLARI[s.birim] ?? 'C62'}">${s.miktar}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${pb}">${tutar(s.tutar)}</cbc:LineExtensionAmount>
    ${iskonto}
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${pb}">${tutar(kdv)}</cbc:TaxAmount>
      ${vergiAlt(s.tutar, kdv, s.kdvOrani, pb, f.istisna)}
    </cac:TaxTotal>
    <cac:Item><cbc:Name>${kac(s.urunAdi)}</cbc:Name><cac:SellersItemIdentification><cbc:ID>${kac(s.urunKodu)}</cbc:ID></cac:SellersItemIdentification></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="${pb}">${s.birimFiyat.toFixed(4)}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`;
  }).join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
  xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">
  <ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent/></ext:UBLExtension></ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>
  <cbc:ProfileID>${f.senaryo}</cbc:ProfileID>
  <cbc:ID>${kac(f.no)}</cbc:ID>
  <cbc:CopyIndicator>false</cbc:CopyIndicator>
  <cbc:UUID>${f.ettn}</cbc:UUID>
  <cbc:IssueDate>${f.tarih}</cbc:IssueDate>
  <cbc:IssueTime>${f.saat}</cbc:IssueTime>
  <cbc:InvoiceTypeCode>${f.tip}</cbc:InvoiceTypeCode>
  ${f.notlar.map((n) => `<cbc:Note>${kac(n)}</cbc:Note>`).join('\n  ')}
  <cbc:DocumentCurrencyCode>${pb}</cbc:DocumentCurrencyCode>
  <cbc:LineCountNumeric>${f.satirlar.length}</cbc:LineCountNumeric>
  ${f.iadeFatura ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${kac(f.iadeFatura.no)}</cbc:ID><cbc:IssueDate>${f.iadeFatura.tarih}</cbc:IssueDate><cbc:DocumentTypeCode>IADE</cbc:DocumentTypeCode></cac:InvoiceDocumentReference></cac:BillingReference>` : ''}
  ${f.siparis ? `<cac:OrderReference><cbc:ID>${kac(f.siparis.no)}</cbc:ID><cbc:IssueDate>${f.siparis.tarih}</cbc:IssueDate></cac:OrderReference>` : ''}
  ${earsiv ? `<cac:AdditionalDocumentReference><cbc:ID>ELEKTRONIK</cbc:ID><cbc:IssueDate>${f.tarih}</cbc:IssueDate><cbc:DocumentTypeCode>SEND_TYPE</cbc:DocumentTypeCode></cac:AdditionalDocumentReference>` : ''}
  <cac:Signature>
    <cbc:ID schemeID="VKN_TCKN">${kac(f.satici.vknTckn)}</cbc:ID>
    <cac:SignatoryParty><cac:PartyIdentification><cbc:ID schemeID="VKN">${kac(f.satici.vknTckn)}</cbc:ID></cac:PartyIdentification>
      <cac:PostalAddress><cbc:CitySubdivisionName>${kac(f.satici.ilce || '-')}</cbc:CitySubdivisionName><cbc:CityName>${kac(f.satici.il || '-')}</cbc:CityName><cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country></cac:PostalAddress>
    </cac:SignatoryParty>
    <cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#Signature_${kac(f.no)}</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment>
  </cac:Signature>
  <cac:AccountingSupplierParty>
    ${taraf(f.satici)}
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    ${taraf(f.alici)}
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${pb}">${tutar(t.kdv)}</cbc:TaxAmount>
    ${[...t.oranlar.entries()].sort((a, b) => a[0] - b[0]).map(([oran, o]) => vergiAlt(o.matrah, o.kdv, oran, pb, f.istisna)).join('\n    ')}
  </cac:TaxTotal>
  ${tevkifat ? `<cac:WithholdingTaxTotal>
    <cbc:TaxAmount currencyID="${pb}">${tutar(tevkifat)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${pb}">${tutar(t.kdv)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${pb}">${tutar(tevkifat)}</cbc:TaxAmount>
      <cbc:Percent>${Math.round(f.tevkifat!.oran * 100)}</cbc:Percent>
      <cac:TaxCategory><cac:TaxScheme><cbc:Name>${kac(f.tevkifat!.ad)}</cbc:Name><cbc:TaxTypeCode>${kac(f.tevkifat!.kod)}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:WithholdingTaxTotal>` : ''}
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${pb}">${tutar(t.matrah)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${pb}">${tutar(t.matrah)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${pb}">${tutar(t.odenecek)}</cbc:TaxInclusiveAmount>
    <cbc:AllowanceTotalAmount currencyID="${pb}">${tutar(t.iskonto)}</cbc:AllowanceTotalAmount>
    <cbc:PayableAmount currencyID="${pb}">${tutar(t.odenecek - tevkifat)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  ${satirlar}
</Invoice>
`;
}

/** GİB fatura numarası: 3 karakter seri + yıl + 9 haneli sıra (16 karakter). */
export const faturaNo = (onEk: string, yil: number, sira: number) => `${onEk}${yil}${String(sira).padStart(9, '0')}`;
