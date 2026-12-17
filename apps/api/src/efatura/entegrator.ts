/**
 * Özel entegratör katmanı. ERP faturayı UBL-TR XML'i olarak hazırlar; imzalama,
 * GİB'e iletim ve e-Arşiv raporlaması entegratörde yapılır.
 *
 * - test: hiçbir yere bağlanmaz, gönderimi taklit eder (geliştirme ve önizleme).
 * - edm, izibiz: SOAP web servisleri. İşlem ve alan adları entegratörlerin
 *   yayımladığı yapıya göre yazıldı; canlıya almadan önce her firmanın test
 *   hesabıyla doğrulanmalıdır (bkz. README, "e-Fatura").
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export type EntegratorDurumu = 'gonderildi' | 'kabul' | 'red' | 'hata';
export interface GonderimSonucu { durum: EntegratorDurumu; mesaj: string }

export interface GonderimGirdisi {
  xml: string;
  ettn: string;
  no: string;
  senaryo: 'TEMELFATURA' | 'TICARIFATURA' | 'EARSIVFATURA';
  gondericiVkn: string;
  gondericiEtiket?: string | null;
  aliciVkn: string;
  aliciEtiket?: string | null;
}

export interface IrsaliyeGirdisi {
  xml: string;
  ettn: string;
  no: string;
  gondericiVkn: string;
  gondericiEtiket?: string | null;
  aliciVkn: string;
  aliciEtiket?: string | null;
}

export interface Entegrator {
  ad: string;
  gonder(g: GonderimGirdisi): Promise<GonderimSonucu>;
  durumSorgula(g: { ettn: string; senaryo: GonderimGirdisi['senaryo'] }): Promise<GonderimSonucu>;
  /** e-İrsaliye (UBL-TR DespatchAdvice) gönderimi. */
  irsaliyeGonder(g: IrsaliyeGirdisi): Promise<GonderimSonucu>;
  irsaliyeDurumu(g: { ettn: string }): Promise<GonderimSonucu>;
}

export interface EntegratorAyari {
  saglayici: 'test' | 'edm' | 'izibiz';
  kullanici?: string | null;
  parola?: string | null;
  testOrtami: boolean;
  gondericiEtiket?: string | null;
}

// ---------------------------------------------------------------- Parola şifreleme
/** ENTEGRATOR_ANAHTAR: 32 baytlık anahtarın base64 hali. */
function anahtar(): Buffer {
  const a = process.env.ENTEGRATOR_ANAHTAR;
  const b = a ? Buffer.from(a, 'base64') : undefined;
  if (!b || b.length !== 32) throw new Error('ENTEGRATOR_ANAHTAR tanımlı değil ya da 32 bayt değil');
  return b;
}

export function sifrele(acik: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', anahtar(), iv);
  const veri = Buffer.concat([c.update(acik, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), veri].map((x) => x.toString('base64')).join('.');
}

export function coz(sifreli: string): string {
  const [iv, etiket, veri] = sifreli.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = createDecipheriv('aes-256-gcm', anahtar(), iv);
  d.setAuthTag(etiket);
  return Buffer.concat([d.update(veri), d.final()]).toString('utf8');
}

export const sifrelemeHazir = () => { try { anahtar(); return true; } catch { return false; } };

// ---------------------------------------------------------------- Test entegratörü
/** Gönderimi taklit eder: XML'de temel alanları denetler, ardından kabul eder. */
export class TestEntegrator implements Entegrator {
  ad = 'test';
  private readonly gonderilen = new Map<string, GonderimSonucu>();
  async gonder(g: GonderimGirdisi): Promise<GonderimSonucu> {
    for (const etiket of ['<cbc:ProfileID>', '<cbc:UUID>', '<cac:AccountingSupplierParty>', '<cac:LegalMonetaryTotal>']) {
      if (!g.xml.includes(etiket)) return { durum: 'hata', mesaj: `XML'de ${etiket} yok` };
    }
    if (g.senaryo !== 'EARSIVFATURA' && !g.aliciEtiket) return { durum: 'hata', mesaj: 'Alıcının e-Fatura posta kutusu etiketi yok' };
    const s: GonderimSonucu = g.senaryo === 'EARSIVFATURA'
      ? { durum: 'kabul', mesaj: 'Test: e-Arşiv faturası oluşturuldu ve rapora eklendi' }
      : { durum: 'gonderildi', mesaj: 'Test: fatura alıcının posta kutusuna iletildi' };
    this.gonderilen.set(g.ettn, s);
    return s;
  }
  async irsaliyeGonder(g: IrsaliyeGirdisi): Promise<GonderimSonucu> {
    for (const etiket of ['<cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>', '<cbc:UUID>', '<cac:DespatchSupplierParty>', '<cac:DeliveryCustomerParty>', '<cac:Shipment>']) {
      if (!g.xml.includes(etiket)) return { durum: 'hata', mesaj: `XML'de ${etiket} yok` };
    }
    if (!g.xml.includes('<cbc:LicensePlateID')) return { durum: 'hata', mesaj: 'İrsaliyede araç plakası yok' };
    if (!g.xml.includes('<cac:DriverPerson>')) return { durum: 'hata', mesaj: 'İrsaliyede şoför bilgisi yok' };
    if (!g.aliciEtiket) return { durum: 'hata', mesaj: 'Alıcının e-İrsaliye posta kutusu etiketi yok' };
    this.gonderilen.set(g.ettn, { durum: 'gonderildi', mesaj: 'Test: irsaliye alıcıya iletildi' });
    return { durum: 'gonderildi', mesaj: 'Test: irsaliye alıcının posta kutusuna iletildi' };
  }
  async irsaliyeDurumu(g: { ettn: string }): Promise<GonderimSonucu> {
    if (!this.gonderilen.has(g.ettn)) return { durum: 'gonderildi', mesaj: 'Test: irsaliye iletildi, yanıt bekleniyor' };
    return { durum: 'kabul', mesaj: 'Test: alıcı irsaliyeyi aldı (sistem yanıtı başarılı)' };
  }
  async durumSorgula(g: { ettn: string; senaryo: GonderimGirdisi['senaryo'] }): Promise<GonderimSonucu> {
    const s = this.gonderilen.get(g.ettn);
    if (!s) return { durum: 'gonderildi', mesaj: 'Test: fatura alıcıya iletildi, yanıt bekleniyor' };
    if (g.senaryo === 'TICARIFATURA') return { durum: 'kabul', mesaj: 'Test: alıcı faturayı kabul etti' };
    return { durum: 'kabul', mesaj: 'Test: fatura alıcıya ulaştı' };
  }
}

// ---------------------------------------------------------------- SOAP entegratörleri
const xmlKac = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
const etiketOku = (xml: string, ad: string) => xml.match(new RegExp(`<(?:\\w+:)?${ad}[^>]*>([^<]*)</(?:\\w+:)?${ad}>`))?.[1];

function durumCoz(ad: string, yanit: string): GonderimSonucu {
  const kod = etiketOku(yanit, 'STATUS') ?? '';
  const aciklama = etiketOku(yanit, 'STATUS_DESCRIPTION') ?? kod;
  const durum: EntegratorDurumu = /RED|REJECT/i.test(kod) ? 'red' : /KABUL|ACCEPT|SUCCEED|BASARI/i.test(kod) ? 'kabul' : /HATA|ERROR|FAIL/i.test(kod) ? 'hata' : 'gonderildi';
  return { durum, mesaj: `${ad}: ${aciklama}` };
}

interface SoapProfili {
  ad: 'edm' | 'izibiz';
  /** Oturum ve fatura servislerinin adresleri. */
  adresler: (test: boolean) => { oturum: string; fatura: string; irsaliye: string };
  isimAlani: string;
}

/** Ortama göre değiştirilebilen varsayılan adresler (EDM_*_URL, IZIBIZ_*_URL). */
const PROFILLER: Record<'edm' | 'izibiz', SoapProfili> = {
  izibiz: {
    ad: 'izibiz',
    isimAlani: 'http://schemas.i2i.com/ei/wsdl',
    adresler: (test) => ({
      oturum: process.env.IZIBIZ_OTURUM_URL ?? `https://${test ? 'efaturatest' : 'efatura'}.izibiz.com.tr/AuthenticationWS`,
      fatura: process.env.IZIBIZ_FATURA_URL ?? `https://${test ? 'efaturatest' : 'efatura'}.izibiz.com.tr/EInvoiceWS`,
      irsaliye: process.env.IZIBIZ_IRSALIYE_URL ?? `https://${test ? 'efaturatest' : 'efatura'}.izibiz.com.tr/EIrsaliyeWS/EIrsaliye`,
    }),
  },
  edm: {
    ad: 'edm',
    isimAlani: 'http://tempuri.org/',
    adresler: (test) => {
      const u = process.env.EDM_URL ?? (test ? 'https://test.edmbilisim.com.tr/EFaturaEDM21ea/EFaturaEDM.svc' : 'https://portal2.edmbilisim.com.tr/EFaturaEDM/EFaturaEDM.svc');
      return { oturum: u, fatura: u, irsaliye: process.env.EDM_IRSALIYE_URL ?? u };
    },
  },
};

export class SoapEntegrator implements Entegrator {
  readonly ad: string;
  private oturum?: string;
  constructor(private readonly profil: SoapProfili, private readonly ayar: EntegratorAyari,
              private readonly istemci: typeof fetch = fetch) {
    this.ad = profil.ad;
  }

  private async cagir(adres: string, islem: string, govde: string): Promise<string> {
    const zarf = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:w="${this.profil.isimAlani}">
  <soapenv:Body><w:${islem}Request>${govde}</w:${islem}Request></soapenv:Body>
</soapenv:Envelope>`;
    const r = await this.istemci(adres, {
      method: 'POST',
      headers: { 'content-type': 'text/xml; charset=utf-8', soapaction: `"${islem}"` },
      body: zarf,
      signal: AbortSignal.timeout(60_000),
    });
    const metin = await r.text();
    const hata = etiketOku(metin, 'faultstring') ?? etiketOku(metin, 'ERROR_SHORT_DES');
    if (!r.ok || hata) throw new Error(hata ?? `HTTP ${r.status}`);
    return metin;
  }

  private baslik() {
    return `<REQUEST_HEADER><SESSION_ID>${xmlKac(this.oturum ?? '-1')}</SESSION_ID><APPLICATION_NAME>Dawn ERP</APPLICATION_NAME><COMPRESSED>N</COMPRESSED></REQUEST_HEADER>`;
  }

  private async girisYap() {
    if (this.oturum) return;
    if (!this.ayar.kullanici || !this.ayar.parola) throw new Error('Entegratör kullanıcı adı ve parolası girilmemiş');
    const a = this.profil.adresler(this.ayar.testOrtami);
    const yanit = await this.cagir(a.oturum, 'Login',
      `${this.baslik()}<USER_NAME>${xmlKac(this.ayar.kullanici)}</USER_NAME><PASSWORD>${xmlKac(this.ayar.parola)}</PASSWORD>`);
    this.oturum = etiketOku(yanit, 'SESSION_ID');
    if (!this.oturum) throw new Error('Entegratör oturum açmadı');
  }

  async gonder(g: GonderimGirdisi): Promise<GonderimSonucu> {
    try {
      await this.girisYap();
      const a = this.profil.adresler(this.ayar.testOrtami);
      const icerik = Buffer.from(g.xml, 'utf8').toString('base64');
      const govde = `${this.baslik()}
        <SENDER vkn="${xmlKac(g.gondericiVkn)}" alias="${xmlKac(g.gondericiEtiket ?? '')}"/>
        <RECEIVER vkn="${xmlKac(g.aliciVkn)}" alias="${xmlKac(g.aliciEtiket ?? '')}"/>
        <INVOICE ID="${xmlKac(g.no)}" UUID="${g.ettn}"><CONTENT>${icerik}</CONTENT></INVOICE>`;
      const islem = g.senaryo === 'EARSIVFATURA' ? 'WriteToArchiveExtended' : 'SendInvoice';
      await this.cagir(a.fatura, islem, govde);
      return { durum: g.senaryo === 'EARSIVFATURA' ? 'kabul' : 'gonderildi', mesaj: `${this.ad}: fatura entegratöre iletildi` };
    } catch (e) {
      return { durum: 'hata', mesaj: `${this.ad}: ${(e as Error).message}` };
    }
  }

  /**
   * e-İrsaliye: entegratörlerin irsaliye servisine DESPATCHADVICE olarak iletilir.
   * İşlem adları test hesabıyla doğrulanmalıdır (README, "e-İrsaliye").
   */
  async irsaliyeGonder(g: IrsaliyeGirdisi): Promise<GonderimSonucu> {
    try {
      await this.girisYap();
      const a = this.profil.adresler(this.ayar.testOrtami);
      const icerik = Buffer.from(g.xml, 'utf8').toString('base64');
      await this.cagir(a.irsaliye, 'SendDespatchAdvice', `${this.baslik()}
        <SENDER vkn="${xmlKac(g.gondericiVkn)}" alias="${xmlKac(g.gondericiEtiket ?? '')}"/>
        <RECEIVER vkn="${xmlKac(g.aliciVkn)}" alias="${xmlKac(g.aliciEtiket ?? '')}"/>
        <DESPATCHADVICE ID="${xmlKac(g.no)}" UUID="${g.ettn}"><CONTENT>${icerik}</CONTENT></DESPATCHADVICE>`);
      return { durum: 'gonderildi', mesaj: `${this.ad}: irsaliye entegratöre iletildi` };
    } catch (e) {
      return { durum: 'hata', mesaj: `${this.ad}: ${(e as Error).message}` };
    }
  }

  async irsaliyeDurumu(g: { ettn: string }): Promise<GonderimSonucu> {
    try {
      await this.girisYap();
      const a = this.profil.adresler(this.ayar.testOrtami);
      const yanit = await this.cagir(a.irsaliye, 'GetDespatchAdviceStatus', `${this.baslik()}<UUID>${g.ettn}</UUID>`);
      return durumCoz(this.ad, yanit);
    } catch (e) {
      return { durum: 'hata', mesaj: `${this.ad}: ${(e as Error).message}` };
    }
  }

  async durumSorgula(g: { ettn: string; senaryo: GonderimGirdisi['senaryo'] }): Promise<GonderimSonucu> {
    try {
      await this.girisYap();
      const a = this.profil.adresler(this.ayar.testOrtami);
      const yanit = await this.cagir(a.fatura, 'GetInvoiceStatus', `${this.baslik()}<INVOICE UUID="${g.ettn}"/>`);
      return durumCoz(this.ad, yanit);
    } catch (e) {
      return { durum: 'hata', mesaj: `${this.ad}: ${(e as Error).message}` };
    }
  }
}

const testEntegrator = new TestEntegrator();

/** Firmanın ayarına göre entegratör. */
export function entegratorOlustur(ayar: EntegratorAyari, istemci?: typeof fetch): Entegrator {
  if (ayar.saglayici === 'test') return testEntegrator;
  return new SoapEntegrator(PROFILLER[ayar.saglayici], ayar, istemci);
}
