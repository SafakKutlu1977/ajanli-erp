import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Sql } from './baglanti.js';

const varsayilanKlasor = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

/** migrations/ klasöründeki .sql dosyalarını sırayla ve bir kez uygular. */
export async function migrationlariCalistir(sql: Sql, klasor = varsayilanKlasor): Promise<string[]> {
  await sql`CREATE TABLE IF NOT EXISTS public.schema_migrations (
    ad text PRIMARY KEY, uygulama_zamani timestamptz NOT NULL DEFAULT now())`;
  const uygulanmis = new Set(
    (await sql<{ ad: string }[]>`SELECT ad FROM public.schema_migrations`).map((r) => r.ad),
  );
  const dosyalar = (await readdir(klasor)).filter((d) => d.endsWith('.sql')).sort();
  const yeni: string[] = [];
  for (const dosya of dosyalar) {
    if (uygulanmis.has(dosya)) continue;
    const icerik = await readFile(join(klasor, dosya), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(icerik);
      await tx`INSERT INTO public.schema_migrations (ad) VALUES (${dosya})`;
    });
    yeni.push(dosya);
  }
  return yeni;
}
