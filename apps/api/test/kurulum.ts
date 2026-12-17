import { randomBytes } from 'node:crypto';
import { expect } from 'vitest';
import { baglantiOlustur, migrationlariCalistir, ornekVeriYukle, type OrnekVeri, type Sql } from '@erp/db';
import { uygulamaOlustur, type UygulamaAyarlari } from '../src/uygulama.js';

const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? 'postgres://postgres@localhost:5433/postgres';
export const PAROLA = 'Test-Parola-123';

export interface TestOrtami {
  app: ReturnType<typeof uygulamaOlustur>;
  admin: Sql;
  appSql: Sql;
  veri: OrnekVeri;
  giris(eposta: string): Promise<string>;
  istek(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', yol: string, payload?: object): ReturnType<ReturnType<typeof uygulamaOlustur>['inject']>;
  kapat(): Promise<void>;
}

/** Geçici bir veritabanı açar, migration ve örnek veriyi yükler. */
export async function testOrtamiKur(ek: Partial<UygulamaAyarlari> = {}): Promise<TestOrtami> {
  const dbAdi = `erp_test_${randomBytes(4).toString('hex')}`;
  const url = (db: string) => { const x = new URL(ADMIN); x.pathname = `/${db}`; return x; };
  const kok = baglantiOlustur(ADMIN, 1);
  await kok.unsafe(`CREATE DATABASE ${dbAdi}`);
  const admin = baglantiOlustur(url(dbAdi).toString(), 2);
  await migrationlariCalistir(admin);
  await admin.unsafe(`ALTER ROLE erp_app LOGIN PASSWORD 'erp_app_test'`);
  const veri = await ornekVeriYukle(admin, PAROLA);
  const u = url(dbAdi);
  u.username = 'erp_app';
  u.password = 'erp_app_test';
  const appSql = baglantiOlustur(u.toString(), 5);
  const app = uygulamaOlustur({ sql: appSql, jwtGizli: 'test-gizli-anahtar-en-az-otuz-iki-karakter', ...ek });
  return {
    app, admin, appSql, veri,
    async giris(eposta) {
      const r = await app.inject({ method: 'POST', url: '/auth/giris', payload: { eposta, parola: PAROLA } });
      expect(r.statusCode).toBe(200);
      return r.json().token;
    },
    istek: (token, method, yol, payload) =>
      app.inject({ method, url: yol, payload, headers: { authorization: `Bearer ${token}` } }),
    async kapat() {
      await app.close();
      await appSql.end();
      await admin.end();
      await kok.unsafe(`DROP DATABASE IF EXISTS ${dbAdi} WITH (FORCE)`);
      await kok.end();
    },
  };
}
