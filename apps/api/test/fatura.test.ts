import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SoapEntegrator, TestEntegrator, coz, entegratorOlustur, sifrele } from '../src/efatura/entegrator.js';
import { faturaNo, ublFaturaXml, ublToplamlari } from '@erp/ortak';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

process.env.ENTEGRATOR_ANAHTAR = Buffer.alloc(32, 7).toString('base64');

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
const k: Record<string, string> = {};
const AYAR = { vergiDairesi: 'Kozyatağı', adres: 'Örnek Cad. No:1', il: 'İstanbul', ilce: 'Ataşehir', faturaOnEki: 'ORB',
  entegrator: { saglayici: 'test', testOrtami: true, gondericiEtiket: 'urn:mail:defaultgb@ornekburger.example' } };

beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
  for (const [ad, kod] of [['tedarikci', 'T-001'], ['musteri', 'F-001']]) k[ad] = (await o.admin`SELECT id FROM erp.cari WHERE kod = ${kod}`)[0].id;
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.kofte = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`)[0].id;
  k.kutu = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'AMB-001'`)[0].id;
});
afterAll(() => o?.kapat());

const f = (s: string) => `/firmalar/${o.veri.merkezId}${s}`;

async function teslimEdilmisSiparis(tur: 'satis' | 'satinalma', satirlar: object[], teslim?: number[]) {
  const s = (await o.istek(merkez, 'POST', f('/siparisler'), { tur, cariId: tur === 'satis' ? k.musteri : k.tedarikci, depoId: k.depo, satirlar })).json();
  await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/onayla`));
  const r = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/teslim`), {
    satirlar: s.satirlar.map((x: { id: string; miktar: number }, i: number) => ({ satirId: x.id, miktar: teslim?.[i] ?? x.miktar })) });
  expect(r.statusCode).toBe(200);
  return s;
}

describe('UBL-TR', () => {
  it('fatura numarası 16 karakter', () => {
    expect(faturaNo('ORB', 2026, 1)).toBe('ORB2026000000001');
  });

  it('toplamlar KDV oranına göre gruplanır, iskonto ayrı gösterilir', () => {
    const t = ublToplamlari([
      { sira: 1, urunKodu: 'A', urunAdi: 'A', miktar: 10, birim: 'ADET', birimFiyat: 10, iskontoOrani: 10, kdvOrani: 20, tutar: 90 },
      { sira: 2, urunKodu: 'B', urunAdi: 'B', miktar: 1, birim: 'KG', birimFiyat: 50, iskontoOrani: 0, kdvOrani: 1, tutar: 50 },
    ]);
    expect(t).toMatchObject({ brut: 150, iskonto: 10, matrah: 140, kdv: 18.5, odenecek: 158.5 });
  });

  it('özel karakterler kaçırılır, TCKN alıcı kişi olarak yazılır', () => {
    const xml = ublFaturaXml({ senaryo: 'EARSIVFATURA', tip: 'SATIS', no: 'ORB2026000000009', ettn: '00000000-0000-4000-8000-000000000000',
      tarih: '2026-12-17', saat: '10:00:00', paraBirimi: 'TRY', notlar: ['<script>'],
      satici: { vknTckn: '1111111111', unvan: 'A & B Gıda' }, alici: { vknTckn: '12345678901', unvan: 'Ayşe Nur Yılmaz' },
      satirlar: [{ sira: 1, urunKodu: 'X', urunAdi: 'Köfte "özel"', miktar: 1, birim: 'ADET', birimFiyat: 10, iskontoOrani: 0, kdvOrani: 0, tutar: 10 }] });
    expect(xml).toContain('A &amp; B Gıda');
    expect(xml).toContain('&lt;script&gt;');
    expect(xml).toContain('<cbc:ID schemeID="TCKN">12345678901</cbc:ID>');
    expect(xml).toContain('<cbc:FirstName>Ayşe Nur</cbc:FirstName><cbc:FamilyName>Yılmaz</cbc:FamilyName>');
    expect(xml).toContain('<cbc:TaxExemptionReasonCode>351</cbc:TaxExemptionReasonCode>');
    expect(xml).toContain('<cbc:DocumentTypeCode>SEND_TYPE</cbc:DocumentTypeCode>');
  });
});

describe('entegratör', () => {
  it('parolalar şifreli saklanır ve geri çözülür', () => {
    const s = sifrele('gizli-parola');
    expect(s).not.toContain('gizli');
    expect(coz(s)).toBe('gizli-parola');
  });

  it('SOAP entegratörü önce oturum açar, faturayı base64 olarak gönderir', async () => {
    const cagrilar: { adres: string; govde: string }[] = [];
    const sahte = (async (adres: string, init: RequestInit) => {
      cagrilar.push({ adres, govde: String(init.body) });
      const yanit = String(init.body).includes('LoginRequest')
        ? '<s:Envelope><s:Body><LoginResponse><SESSION_ID>oturum-123</SESSION_ID></LoginResponse></s:Body></s:Envelope>'
        : '<s:Envelope><s:Body><SendInvoiceResponse><REQUEST_RETURN><RETURN_CODE>0</RETURN_CODE></REQUEST_RETURN></SendInvoiceResponse></s:Body></s:Envelope>';
      return new Response(yanit, { status: 200 });
    }) as typeof fetch;
    const e = entegratorOlustur({ saglayici: 'izibiz', kullanici: 'kul', parola: 'p<a>s', testOrtami: true }, sahte);
    expect(e).toBeInstanceOf(SoapEntegrator);
    const s = await e.gonder({ xml: '<Invoice/>', ettn: 'e1', no: 'ORB2026000000001', senaryo: 'TICARIFATURA',
      gondericiVkn: '1111111111', aliciVkn: '2222222222', aliciEtiket: 'urn:mail:a@b' });
    expect(s.durum).toBe('gonderildi');
    expect(cagrilar[0].adres).toContain('efaturatest.izibiz.com.tr/AuthenticationWS');
    expect(cagrilar[0].govde).toContain('<PASSWORD>p&lt;a&gt;s</PASSWORD>');
    expect(cagrilar[1].govde).toContain('<SESSION_ID>oturum-123</SESSION_ID>');
    expect(cagrilar[1].govde).toContain(`<CONTENT>${Buffer.from('<Invoice/>').toString('base64')}</CONTENT>`);
  });

  it('SOAP hatası fatura durumuna hata olarak yansır', async () => {
    const sahte = (async () => new Response('<s:Fault><faultstring>Kullanıcı adı hatalı</faultstring></s:Fault>', { status: 500 })) as typeof fetch;
    const s = await entegratorOlustur({ saglayici: 'edm', kullanici: 'x', parola: 'y', testOrtami: true }, sahte)
      .gonder({ xml: '', ettn: 'e', no: 'n', senaryo: 'EARSIVFATURA', gondericiVkn: '1', aliciVkn: '2' });
    expect(s).toEqual({ durum: 'hata', mesaj: 'edm: Kullanıcı adı hatalı' });
  });

  it('test entegratörü e-Fatura alıcısında posta kutusu etiketi ister', async () => {
    const s = await new TestEntegrator().gonder({ xml: '<cbc:ProfileID><cbc:UUID><cac:AccountingSupplierParty><cac:LegalMonetaryTotal>', ettn: 'x', no: 'n',
      senaryo: 'TICARIFATURA', gondericiVkn: '1', aliciVkn: '2' });
    expect(s.durum).toBe('hata');
  });
});

describe('faturalama', () => {
  it('fatura ayarı yokken satış faturası kesilmez', async () => {
    await o.admin`UPDATE erp.firma SET fatura_on_eki = NULL WHERE id = ${o.veri.merkezId}`;
    const s = await teslimEdilmisSiparis('satis', [{ urunId: k.kofte, miktar: 10, birimFiyat: 25 }]);
    const r = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), {});
    expect(r.statusCode).toBe(409);
    expect(r.json().kod).toBe('fatura_ayari_yok');
  });

  it('ayarlar kaydedilir, parola yanıtta ve denetim kaydında görünmez', async () => {
    const r = await o.istek(merkez, 'PUT', f('/fatura-ayarlari'), { ...AYAR, entegrator: { ...AYAR.entegrator, kullanici: 'k', parola: 'cok-gizli' } });
    expect(r.statusCode).toBe(200);
    const g = (await o.istek(merkez, 'GET', f('/fatura-ayarlari'))).json();
    expect(g.entegrator).toMatchObject({ saglayici: 'test', parolaKayitli: true });
    expect(JSON.stringify(g)).not.toContain('cok-gizli');
    const [d] = await o.admin`SELECT count(*)::int AS n FROM erp.denetim_kaydi WHERE sonraki::text LIKE '%cok-gizli%'`;
    expect(d.n).toBe(0);
    const [a] = await o.admin`SELECT parola_sifreli FROM erp.entegrator_ayar WHERE firma_id = ${o.veri.merkezId}`;
    expect(a.parola_sifreli).not.toContain('cok-gizli');
  });

  it('kısmi teslim faturalanır, e-Fatura XML\'i üretilir, cari borçlanır, gönderim ve durum sorgusu çalışır', async () => {
    const s = await teslimEdilmisSiparis('satis', [{ urunId: k.kofte, miktar: 100, birimFiyat: 24 }, { urunId: k.kutu, miktar: 1000, birimFiyat: 2, iskontoOrani: 10 }], [60, 1000]);
    const [once] = await o.admin`SELECT coalesce(sum(borc - alacak), 0)::float8 AS b FROM erp.cari_hareket WHERE cari_id = ${k.musteri}`;
    const r = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), { aciklama: 'Haftalık ikmal' });
    expect(r.statusCode).toBe(201);
    const fa = r.json();
    // 60×24 = 1440 (%1 KDV 14,40) + 1000×2×0,9 = 1800 (%20 KDV 360)
    expect(fa).toMatchObject({ yon: 'satis', senaryo: 'TICARIFATURA', durum: 'kesildi', araToplam: 3240, kdvToplam: 374.4, genelToplam: 3614.4 });
    // Kesimde sistem numarası; GİB numarası gönderimde seriden verilir.
    expect(fa.no).toMatch(/^SF-\d{4}-00001$/);
    expect(fa.ebelgeNo).toBeNull();
    const [sonra] = await o.admin`SELECT coalesce(sum(borc - alacak), 0)::float8 AS b FROM erp.cari_hareket WHERE cari_id = ${k.musteri}`;
    expect(sonra.b - once.b).toBeCloseTo(3614.4, 2);

    const xml = await o.istek(merkez, 'GET', f(`/faturalar/${fa.id}/xml`));
    expect(xml.headers['content-type']).toContain('application/xml');
    expect(xml.body).toContain('<cbc:ProfileID>TICARIFATURA</cbc:ProfileID>');
    expect(xml.body).toContain(`<cbc:UUID>${fa.ettn}</cbc:UUID>`);
    expect(xml.body).toContain('<cbc:PayableAmount currencyID="TRY">3614.40</cbc:PayableAmount>');
    expect(xml.body).toContain('<cbc:InvoicedQuantity unitCode="C62">60</cbc:InvoicedQuantity>');

    // Aynı teslimat ikinci kez faturalanmaz
    expect((await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), {})).statusCode).toBe(409);
    // Kalan 40 adet sevk edilince yeni fatura kesilir ve numara ilerler
    await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/teslim`), { satirlar: [{ satirId: s.satirlar[0].id, miktar: 40 }] });
    const ikinci = (await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), {})).json();
    expect(ikinci.no).toMatch(/2$/);
    expect(ikinci.satirlar).toHaveLength(1);

    const g = (await o.istek(merkez, 'POST', f(`/faturalar/${fa.id}/gonder`))).json();
    expect(g).toMatchObject({ durum: 'gonderildi', entegrator: 'test', ebelgeSeri: 'ORB' });
    expect(g.ebelgeNo).toMatch(/^ORB\d{4}0{8}1$/);
    const gx = await o.istek(merkez, 'GET', f(`/faturalar/${fa.id}/xml`));
    expect(gx.body).toContain(`<cbc:ID>${g.ebelgeNo}</cbc:ID>`);
    expect(gx.body).not.toContain(fa.no);
    expect((await o.istek(merkez, 'POST', f(`/faturalar/${fa.id}/gonder`))).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', f(`/faturalar/${fa.id}/durum`))).json().durum).toBe('kabul');
  });

  it('alış faturası tedarikçinin numarasıyla kaydedilir ve cariyi alacaklandırır', async () => {
    const s = await teslimEdilmisSiparis('satinalma', [{ urunId: k.kofte, miktar: 50, birimFiyat: 18 }]);
    expect((await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), {})).statusCode).toBe(400);
    const r = await o.istek(merkez, 'POST', f(`/siparisler/${s.id}/faturala`), { belgeNo: 'AET2026000000555' });
    expect(r.json()).toMatchObject({ yon: 'alis', no: 'AET2026000000555', senaryo: 'KAGIT', genelToplam: 909 });
    const [h] = await o.admin`SELECT alacak::float8 FROM erp.cari_hareket WHERE fatura_id = ${r.json().id}`;
    expect(h.alacak).toBe(909);
    expect((await o.istek(merkez, 'POST', f(`/faturalar/${r.json().id}/gonder`))).statusCode).toBe(409);
  });

  it('franchise merkezin faturalarını göremez', async () => {
    expect((await o.istek(kadikoy, 'GET', f('/faturalar'))).statusCode).toBe(404);
  });

  it('fatura veri seti raporda kullanılır', async () => {
    const r = await o.istek(merkez, 'POST', '/raporlar/calistir', { tanim: {
      veriSeti: 'faturalar', satirlar: ['faturaYonu'], sutunlar: [], degerler: ['kdv'], filtreler: [], gorunum: 'tablo', firmaIdler: [o.veri.merkezId] } });
    expect(r.statusCode).toBe(200);
    expect(r.json().satirlar.length).toBe(2);
  });
});
