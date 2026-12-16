import { baglantiOlustur } from './baglanti.js';
import { ornekVeriYukle } from './ornek-veri.js';

const url = process.env.DATABASE_ADMIN_URL;
if (!url) throw new Error('DATABASE_ADMIN_URL tanımlı değil');
const sql = baglantiOlustur(url, 1);
const appParola = process.env.ERP_APP_PAROLA ?? 'erp_app';

try {
  await sql.unsafe(`ALTER ROLE erp_app LOGIN PASSWORD '${appParola.replace(/'/g, "''")}'`);
  await ornekVeriYukle(sql, process.env.SEED_PAROLA ?? 'Gelistirme123!');
  console.log('Seed tamam. Kullanıcılar: merkez@ornek.test, kadikoy@ornek.test');
} finally {
  await sql.end();
}
