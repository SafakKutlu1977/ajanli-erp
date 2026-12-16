import { baglantiOlustur } from '@erp/db';
import { uygulamaOlustur } from './uygulama.js';

const url = process.env.DATABASE_URL;
const jwtGizli = process.env.JWT_SECRET;
if (!url || !jwtGizli) throw new Error('DATABASE_URL ve JWT_SECRET tanımlı olmalı');

const app = uygulamaOlustur({ sql: baglantiOlustur(url), jwtGizli });
const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: '0.0.0.0' });
console.log(`API http://localhost:${port} adresinde çalışıyor`);
