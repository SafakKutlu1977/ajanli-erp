import { baglantiOlustur } from './baglanti.js';
import { migrationlariCalistir } from './migrate-lib.js';

const url = process.env.DATABASE_ADMIN_URL;
if (!url) throw new Error('DATABASE_ADMIN_URL tanımlı değil');
const sql = baglantiOlustur(url, 1);
try {
  const yeni = await migrationlariCalistir(sql);
  console.log(yeni.length ? `Uygulandı: ${yeni.join(', ')}` : 'Yeni migration yok.');
} finally {
  await sql.end();
}
