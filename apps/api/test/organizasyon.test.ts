import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { OrnekVeri, Sql } from '@erp/db';
import { PAROLA, testOrtamiKur, type TestOrtami } from './kurulum.js';

let o: TestOrtami;
let app: TestOrtami['app'];
let admin: Sql;
let appSql: Sql;
let veri: OrnekVeri;
const giris = (e: string) => o.giris(e);
const istek: TestOrtami['istek'] = (...a) => o.istek(...a);

beforeAll(async () => {
  o = await testOrtamiKur();
  ({ app, admin, appSql, veri } = o);
});
afterAll(() => o?.kapat());

describe('kimlik doğrulama', () => {
  it('token olmadan 401 döner', async () => {
    const r = await app.inject({ method: 'GET', url: '/firmalar' });
    expect(r.statusCode).toBe(401);
  });

  it('yanlış parola ile giriş reddedilir', async () => {
    const r = await app.inject({
      method: 'POST', url: '/auth/giris', payload: { eposta: 'merkez@ornek.test', parola: 'yanlis' },
    });
    expect(r.statusCode).toBe(401);
  });

  it('olmayan kullanıcı aynı hatayı alır', async () => {
    const r = await app.inject({
      method: 'POST', url: '/auth/giris', payload: { eposta: 'yok@ornek.test', parola: PAROLA },
    });
    expect(r.statusCode).toBe(401);
    expect(r.json().kod).toBe('giris_hatali');
  });

  it('bozuk token reddedilir', async () => {
    const r = await istek('abc.def.ghi', 'GET', '/firmalar');
    expect(r.statusCode).toBe(401);
  });
});

describe('franchise görünürlüğü (RLS)', () => {
  it('merkez ağdaki tüm firmaları görür', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'GET', '/firmalar');
    expect(r.json().map((f: { id: string }) => f.id).sort()).toEqual(
      [veri.merkezId, veri.kadikoyId, veri.cankayaId].sort(),
    );
  });

  it('franchise sahibi yalnızca kendi firmasını görür', async () => {
    const t = await giris('kadikoy@ornek.test');
    const r = await istek(t, 'GET', '/firmalar');
    expect(r.json().map((f: { id: string }) => f.id)).toEqual([veri.kadikoyId]);
  });

  it('franchise sahibi başka franchise şubelerini göremez', async () => {
    const t = await giris('kadikoy@ornek.test');
    const r = await istek(t, 'GET', `/firmalar/${veri.cankayaId}/subeler`);
    expect(r.statusCode).toBe(404);
  });

  it('merkez franchise şubelerini görür', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'GET', `/firmalar/${veri.cankayaId}/subeler`);
    expect(r.json().map((s: { kod: string }) => s.kod)).toEqual(['ANK-01']);
  });

  it('bağlam olmadan uygulama kullanıcısı hiçbir satır göremez', async () => {
    const satirlar = await appSql`SELECT id FROM erp.firma`;
    expect(satirlar).toHaveLength(0);
  });

  it('bağlam elle değiştirilse bile başka ağın verisi görünmez', async () => {
    const satirlar = await appSql.begin(async (tx) => {
      await tx`SELECT set_config('app.ag_id', ${'00000000-0000-0000-0000-000000000000'}, true),
                      set_config('app.merkez_yetkili', '1', true)`;
      return tx`SELECT id FROM erp.firma`;
    });
    expect(satirlar).toHaveLength(0);
  });
});

describe('yazma işlemleri', () => {
  it('franchise sahibi firma açamaz', async () => {
    const t = await giris('kadikoy@ornek.test');
    const r = await istek(t, 'POST', '/firmalar', { tur: 'bagimsiz', unvan: 'Yeni Ltd.', vergiNo: '4444444444' });
    expect(r.statusCode).toBe(403);
  });

  it('franchise şubesi firma olarak açılamaz; cari kart olarak tutulur', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'POST', '/firmalar', { tur: 'franchise', unvan: 'Bornova Burger Ltd. Şti.', vergiNo: '5555555555' });
    expect(r.statusCode).toBe(400);
  });

  it('merkez yeni bağımsız firma açar; denetim kaydı ve olay yazılır', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'POST', '/firmalar', {
      tur: 'bagimsiz', unvan: 'Bornova Burger Ltd. Şti.', vergiNo: '5555555555', vergiDairesi: 'Bornova',
    });
    expect(r.statusCode).toBe(201);
    const id = r.json().id;
    const [d] = await admin`SELECT islem, tablo FROM erp.denetim_kaydi WHERE kayit_id = ${id}`;
    expect(d).toMatchObject({ islem: 'ekle', tablo: 'firma' });
    const [o] = await admin`SELECT olay_turu FROM erp.outbox WHERE kayit_id = ${id}`;
    expect(o.olay_turu).toBe('FirmaOlusturuldu');
  });

  it('aynı vergi no ile ikinci firma 409 döner', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'POST', '/firmalar', { tur: 'bagimsiz', unvan: 'Kopya', vergiNo: '2222222222' });
    expect(r.statusCode).toBe(409);
  });

  it('geçersiz vergi no 400 döner', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'POST', '/firmalar', { tur: 'bagimsiz', unvan: 'Hatalı', vergiNo: '12AB' });
    expect(r.statusCode).toBe(400);
  });

  it('franchise sahibi kendi firmasına şube açar', async () => {
    const t = await giris('kadikoy@ornek.test');
    const r = await istek(t, 'POST', `/firmalar/${veri.kadikoyId}/subeler`, { kod: 'KDK-02', ad: 'Kadıköy Bahariye' });
    expect(r.statusCode).toBe(201);
    const [o] = await admin`SELECT olay_turu, firma_id FROM erp.outbox WHERE kayit_id = ${r.json().id}`;
    expect(o).toMatchObject({ olay_turu: 'SubeOlusturuldu', firma_id: veri.kadikoyId });
  });

  it('franchise sahibi başka firmaya şube açamaz', async () => {
    const t = await giris('kadikoy@ornek.test');
    const r = await istek(t, 'POST', `/firmalar/${veri.cankayaId}/subeler`, { kod: 'X-01', ad: 'Sızma denemesi' });
    expect(r.statusCode).toBe(404);
    const satirlar = await admin`SELECT id FROM erp.sube WHERE kod = 'X-01'`;
    expect(satirlar).toHaveLength(0);
  });
});
