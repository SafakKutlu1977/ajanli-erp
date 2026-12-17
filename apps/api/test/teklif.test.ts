import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';
import type { EpostaMesaji } from '../src/eposta.js';

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
const k: Record<string, string> = {};
const gidenler: EpostaMesaji[] = [];
let postaBozuk = false;

beforeAll(async () => {
  o = await testOrtamiKur({
    epostaGonderici: { async gonder(m) { if (postaBozuk) throw new Error('smtp'); gidenler.push(m); } },
  });
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
  const [m] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'F-001'`;
  const [t] = await o.admin`SELECT id FROM erp.cari WHERE kod = 'T-001'`;
  const [d] = await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`;
  const [u1] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`;
  const [u2] = await o.admin`SELECT id FROM erp.urun WHERE kod = 'AMB-001'`;
  Object.assign(k, { musteri: m.id, tedarikci: t.id, depo: d.id, kofte: u1.id, kutu: u2.id });
  await o.admin`UPDATE erp.cari SET eposta = 'satinalma@musteri.test' WHERE id = ${m.id}`;
});
afterAll(() => o?.kapat());

const yol = (s = '') => `/firmalar/${o.veri.merkezId}/teklifler${s}`;
const yeniTeklif = (ek: object = {}) => o.istek(merkez, 'POST', yol(), {
  cariId: k.musteri, depoId: k.depo, tarih: '2026-12-15', gecerlilikTarihi: '2026-12-31',
  satirlar: [{ urunId: k.kofte, miktar: 100, birimFiyat: 50, iskontoOrani: 10 }, { urunId: k.kutu, miktar: 200, birimFiyat: 2 }],
  ...ek,
});

describe('satış teklifleri', () => {
  it('teklif oluşturur, numaralar ve toplamları hesaplar', async () => {
    const r = await yeniTeklif();
    expect(r.statusCode).toBe(201);
    const t = r.json();
    expect(t.no).toBe('TKL-2026-00001');
    expect(t.durum).toBe('taslak');
    expect(t.cariEposta).toBe('satinalma@musteri.test');
    // 100 × 50 × %90 = 4.500 + 200 × 2 = 400 → 4.900
    expect(t.araToplam).toBe(4900);
    expect(t.satirlar).toHaveLength(2);
    expect((await yeniTeklif()).json().no).toBe('TKL-2026-00002');

    const liste = (await o.istek(merkez, 'GET', yol())).json();
    expect(liste.length).toBeGreaterThanOrEqual(2);
    expect(liste[0]).toMatchObject({ satirSayisi: 2 });
  });

  it('tedarikciye teklif verilemez, geçerlilik tarihi tekliften önce olamaz', async () => {
    expect((await yeniTeklif({ cariId: k.tedarikci })).statusCode).toBe(400);
    expect((await yeniTeklif({ gecerlilikTarihi: '2026-12-01' })).statusCode).toBe(400);
  });

  it('düzenlenir, e-postayla gönderilir ve gönderim kaydı tutulur', async () => {
    const t = (await yeniTeklif()).json();
    const d = await o.istek(merkez, 'PUT', yol(`/${t.id}`), {
      cariId: k.musteri, depoId: k.depo, tarih: '2026-12-15', aciklama: 'Nakliye dahil',
      satirlar: [{ urunId: k.kofte, miktar: 10, birimFiyat: 60 }],
    });
    expect(d.statusCode).toBe(200);
    expect(d.json()).toMatchObject({ araToplam: 600, aciklama: 'Nakliye dahil' });
    expect(d.json().satirlar).toHaveLength(1);

    expect((await o.istek(merkez, 'POST', yol(`/${t.id}/gonder`), { kime: 'gecersiz' })).statusCode).toBe(400);
    const g = await o.istek(merkez, 'POST', yol(`/${t.id}/gonder`), { kime: 'satinalma@musteri.test', not: 'Merhaba, teklifimiz ektedir.' });
    expect(g.statusCode).toBe(200);
    expect(g.json().durum).toBe('gonderildi');
    expect(g.json().epostalar[0]).toMatchObject({ alici: 'satinalma@musteri.test', gonderen: 'Merkez Yönetici' });
    const m = gidenler.at(-1)!;
    expect(m.kime).toBe('satinalma@musteri.test');
    expect(m.konu).toContain(t.no);
    expect(m.html).toContain('FİYAT TEKLİFİ');
    expect(m.html).toContain('Merhaba, teklifimiz ektedir.');
    expect(m.yanitAdresi).toBe('merkez@ornek.test');

    // SMTP hatasında durum değişmez, kayıt düşmez
    postaBozuk = true;
    const h = await o.istek(merkez, 'POST', yol(`/${t.id}/gonder`), { kime: 'satinalma@musteri.test' });
    postaBozuk = false;
    expect(h.statusCode).toBe(502);
    expect((await o.istek(merkez, 'GET', yol(`/${t.id}`))).json().epostalar).toHaveLength(1);
  });

  it('onaylanan teklif aynı fiyatlarla onaylı satış siparişine düşer', async () => {
    const t = (await yeniTeklif({ teslimTarihi: '2026-12-20' })).json();
    const r = await o.istek(merkez, 'POST', yol(`/${t.id}/onayla`));
    expect(r.statusCode).toBe(200);
    const d = r.json();
    expect(d.durum).toBe('onaylandi');
    expect(d.siparisNo).toMatch(/^SS-/);

    const sp = (await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/siparisler/${d.siparisId}`)).json();
    expect(sp).toMatchObject({ durum: 'onaylandi', tur: 'satis', cariId: k.musteri, araToplam: 4900, teslimTarihi: '2026-12-20' });
    expect(sp.teklif).toEqual({ id: t.id, no: t.no });
    expect(sp.satirlar.map((s: { birimFiyat: number; iskontoOrani: number }) => [s.birimFiyat, s.iskontoOrani])).toEqual([[50, 10], [2, 0]]);

    // Onaylanan teklif tekrar onaylanamaz, düzenlenemez, reddedilemez
    expect((await o.istek(merkez, 'POST', yol(`/${t.id}/onayla`))).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', yol(`/${t.id}/reddet`), {})).statusCode).toBe(409);
  });

  it('reddedilir ve iptal edilir', async () => {
    const t1 = (await yeniTeklif()).json();
    const r = (await o.istek(merkez, 'POST', yol(`/${t1.id}/reddet`), { neden: 'Fiyat yüksek' })).json();
    expect(r).toMatchObject({ durum: 'reddedildi', redNedeni: 'Fiyat yüksek' });
    expect((await o.istek(merkez, 'POST', yol(`/${t1.id}/gonder`), { kime: 'a@b.test' })).statusCode).toBe(409);
    const t2 = (await yeniTeklif()).json();
    expect((await o.istek(merkez, 'POST', yol(`/${t2.id}/iptal`))).json().durum).toBe('iptal');
  });

  it('başka firmanın teklifi görünmez', async () => {
    const t = (await yeniTeklif()).json();
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/teklifler/${t.id}`)).statusCode).toBe(404);
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.merkezId}/teklifler`)).statusCode).toBe(404);
  });

  it('SMTP ayarlı değilse anlaşılır hata döner', async () => {
    const o2 = await testOrtamiKur({ epostaGonderici: null });
    try {
      const tok = await o2.giris('merkez@ornek.test');
      const [m] = await o2.admin`SELECT id FROM erp.cari WHERE kod = 'F-001'`;
      const [d] = await o2.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`;
      const [u] = await o2.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-001'`;
      const t = (await o2.istek(tok, 'POST', `/firmalar/${o2.veri.merkezId}/teklifler`, { cariId: m.id, depoId: d.id, satirlar: [{ urunId: u.id, miktar: 1, birimFiyat: 1 }] })).json();
      const r = await o2.istek(tok, 'POST', `/firmalar/${o2.veri.merkezId}/teklifler/${t.id}/gonder`, { kime: 'a@b.test' });
      expect(r.statusCode).toBe(503);
      expect(r.json().kod).toBe('eposta_kapali');
    } finally { await o2.kapat(); }
  });
});

describe('belge ayarları', () => {
  const ayar = (s: string) => `/firmalar/${o.veri.merkezId}/belge-ayarlari${s}`;
  it('logo, renk ve koşulları kaydeder; teklif detayında firmaya gelir; geçersiz logo reddedilir', async () => {
    const logo = 'data:image/png;base64,iVBORw0KGgo=';
    const p = await o.istek(merkez, 'PUT', ayar(''), { logo, telefon: '0212 000 00 00', eposta: 'satis@dawn.test', web: 'dawn.test', belgeRengi: '#1f6feb', teklifKosullari: 'Nakliye dahildir.', iban: 'TR12 0006 4000 0011 2345 6789 01' });
    expect(p.statusCode).toBe(200);
    expect((await o.istek(merkez, 'GET', ayar(''))).json()).toMatchObject({ logo, belgeRengi: '#1f6feb', iban: 'TR12 0006 4000 0011 2345 6789 01' });
    const t = (await yeniTeklif()).json();
    const d = (await o.istek(merkez, 'GET', yol(`/${t.id}`))).json();
    expect(d.firma).toMatchObject({ logo, telefon: '0212 000 00 00', teklifKosullari: 'Nakliye dahildir.' });
    expect((await o.istek(merkez, 'PUT', ayar(''), { logo: 'data:image/svg+xml;base64,PHN2Zz4=' })).statusCode).toBe(400);
    expect((await o.istek(merkez, 'PUT', ayar(''), { belgeRengi: 'red' })).statusCode).toBe(400);
    expect((await o.istek(kadikoy, 'PUT', ayar(''), { logo: null })).statusCode).toBe(404);
  });
});
