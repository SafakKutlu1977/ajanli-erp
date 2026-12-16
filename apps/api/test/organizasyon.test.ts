import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { baglantiOlustur, migrationlariCalistir, ornekVeriYukle, type OrnekVeri, type Sql } from '@erp/db';
import { uygulamaOlustur } from '../src/uygulama.js';

// Test için ayrı, geçici bir veritabanı açılır ve sonunda silinir.
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? 'postgres://postgres@localhost:5433/postgres';
const dbAdi = `erp_test_${randomBytes(4).toString('hex')}`;
const PAROLA = 'Test-Parola-123';

let kok: Sql;
let admin: Sql;
let appSql: Sql;
let veri: OrnekVeri;
let app: ReturnType<typeof uygulamaOlustur>;

const url = (u: string, db: string) => {
  const x = new URL(u);
  x.pathname = `/${db}`;
  return x;
};

async function giris(eposta: string): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/auth/giris', payload: { eposta, parola: PAROLA } });
  expect(r.statusCode).toBe(200);
  return r.json().token;
}
const istek = (token: string, method: 'GET' | 'POST', yol: string, payload?: object) =>
  app.inject({ method, url: yol, payload, headers: { authorization: `Bearer ${token}` } });

beforeAll(async () => {
  kok = baglantiOlustur(ADMIN, 1);
  await kok.unsafe(`CREATE DATABASE ${dbAdi}`);
  admin = baglantiOlustur(url(ADMIN, dbAdi).toString(), 2);
  await migrationlariCalistir(admin);
  await admin.unsafe(`ALTER ROLE erp_app LOGIN PASSWORD 'erp_app_test'`);
  veri = await ornekVeriYukle(admin, PAROLA);
  const u = url(ADMIN, dbAdi);
  u.username = 'erp_app';
  u.password = 'erp_app_test';
  appSql = baglantiOlustur(u.toString(), 5);
  app = uygulamaOlustur({ sql: appSql, jwtGizli: 'test-gizli-anahtar-en-az-otuz-iki-karakter' });
});

afterAll(async () => {
  await app?.close();
  await appSql?.end();
  await admin?.end();
  await kok?.unsafe(`DROP DATABASE IF EXISTS ${dbAdi} WITH (FORCE)`);
  await kok?.end();
});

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
    const r = await istek(t, 'POST', '/firmalar', { tur: 'franchise', unvan: 'Yeni Ltd.', vergiNo: '4444444444' });
    expect(r.statusCode).toBe(403);
  });

  it('merkez yeni franchise firması açar; denetim kaydı ve olay yazılır', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'POST', '/firmalar', {
      tur: 'franchise', unvan: 'Bornova Burger Ltd. Şti.', vergiNo: '5555555555', vergiDairesi: 'Bornova',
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
    const r = await istek(t, 'POST', '/firmalar', { tur: 'franchise', unvan: 'Kopya', vergiNo: '2222222222' });
    expect(r.statusCode).toBe(409);
  });

  it('geçersiz vergi no 400 döner', async () => {
    const t = await giris('merkez@ornek.test');
    const r = await istek(t, 'POST', '/firmalar', { tur: 'franchise', unvan: 'Hatalı', vergiNo: '12AB' });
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
