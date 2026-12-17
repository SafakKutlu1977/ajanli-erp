/**
 * Analiz > Mali analiz raporu: borçlar ve varlıklar. Cari bakiyeleri, KDV ve stok değerleri kayıtlardan,
 * modülü olmayan kalemler (kasa, banka, çek/senet, vergi, SGK...) firmanın elle girdiği tutarlardan gelir.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MALI_KALEM_KODLARI, maliAnaliz } from '@erp/ortak';
import { firmaIzniGerekli, izinVarMi } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { envanterGetir, envanterSorgusu } from './envanter.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

const raporSorgusu = z.object({
  tarih: z.preprocess(bos, z.string().date().optional()),
  maliyet: z.preprocess(bos, z.enum(['ortalama', 'sonAlis']).default('ortalama')),
  cariBas: z.preprocess(bos, z.string().trim().max(30).optional()),
  cariBit: z.preprocess(bos, z.string().trim().max(30).optional()),
});
const kalemGirdisi = z.object({
  kalemler: z.array(z.object({
    kod: z.string().refine((k) => MALI_KALEM_KODLARI.includes(k), 'Bilinmeyen kalem.'),
    tutar: z.number().min(-1e13).max(1e13),
    aciklama: z.preprocess(bos, z.string().trim().max(200).optional()),
  })).min(1).max(MALI_KALEM_KODLARI.length),
});

export async function analizRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/analiz/mali', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const q = raporSorgusu.parse(istek.query);
    const tarih = q.tarih ?? bugunIst();
    return app.baglamla(istek, async (tx) => {
      const cariler = await tx`SELECT id, kod, unvan, tur FROM erp.cari WHERE firma_id = ${firmaId}`;
      const cariHareketler = await tx`SELECT cari_id AS "cariId", tarih::text, borc::float8 AS borc, alacak::float8 AS alacak
        FROM erp.cari_hareket WHERE firma_id = ${firmaId} AND tarih <= ${tarih}`;
      const faturalar = await tx`SELECT yon, tip, tarih::text, kdv_toplam::float8 AS "kdvToplam", durum
        FROM erp.fatura WHERE firma_id = ${firmaId} AND tarih BETWEEN ${`${tarih.slice(0, 7)}-01`} AND ${tarih}`;
      const elle = await tx`SELECT kod, tutar::float8 AS tutar, aciklama FROM erp.mali_analiz_kalem WHERE firma_id = ${firmaId}`;
      let stok = null;
      if (izinVarMi(yetki, firmaId, 'stok.oku')) {
        const env = await envanterGetir(tx, firmaId, envanterSorgusu.parse({ tarih, maliyet: q.maliyet, aktiflik: 'tumu' }));
        stok = env.satirlar.map((s) => ({ hesapTuru: s.hesapTuru, kategori: s.kategori,
          tutar: (q.maliyet === 'sonAlis' ? s.sonAlisTutar : s.ortalamaTutar) ?? 0 }));
      }
      return maliAnaliz({ tarih, cariler: cariler as never, cariHareketler: cariHareketler as never, faturalar: faturalar as never,
        stok, elle: elle as never, cariBas: q.cariBas, cariBit: q.cariBit });
    });
  });

  /** Elle girilen kalemleri kaydeder; tutarı sıfır olan kalem silinir. */
  app.put('/firmalar/:firmaId/analiz/mali/kalemler', async (istek, cevap) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = kalemGirdisi.parse(istek.body);
    await app.baglamla(istek, async (tx) => {
      for (const k of g.kalemler) {
        const [onceki] = await tx`SELECT id, kod, tutar::float8 AS tutar, aciklama FROM erp.mali_analiz_kalem WHERE firma_id = ${firmaId} AND kod = ${k.kod}`;
        if (k.tutar === 0) {
          if (!onceki) continue;
          await tx`DELETE FROM erp.mali_analiz_kalem WHERE id = ${onceki.id}`;
          await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'mali_analiz_kalem', kayitId: onceki.id, onceki });
          continue;
        }
        if (onceki && onceki.tutar === k.tutar && (onceki.aciklama ?? undefined) === k.aciklama) continue;
        const [s] = await tx`INSERT INTO erp.mali_analiz_kalem (firma_id, kod, tutar, aciklama, guncelleyen)
          VALUES (${firmaId}, ${k.kod}, ${k.tutar}, ${k.aciklama ?? null}, ${yetki.kullaniciId})
          ON CONFLICT (firma_id, kod) DO UPDATE SET tutar = excluded.tutar, aciklama = excluded.aciklama,
            guncelleyen = excluded.guncelleyen, guncelleme_zamani = now()
          RETURNING id, kod, tutar::float8 AS tutar, aciklama`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: onceki ? 'guncelle' : 'ekle', tablo: 'mali_analiz_kalem', kayitId: s.id, onceki, sonraki: s });
      }
    });
    return cevap.code(204).send();
  });
}
