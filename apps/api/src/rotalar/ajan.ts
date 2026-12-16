import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { baglamIleCalistir, type Sql } from '@erp/db';
import { IsHatasi } from '../hata.js';
import { AJANLAR } from '../ajan/ajanlar.js';
import { AjanHatasi, ajanCalistir, type CalismaBaglami, type MesajOlustur } from '../ajan/cekirdek.js';

export interface AjanAyarlari { sql: Sql; model: MesajOlustur }

const HATA_DURUMU: Record<AjanHatasi['kod'], number> = { reddedildi: 422, sinir: 422, yapilandirma: 503, servis: 503 };

export function ajanRotalari(ayar: AjanAyarlari) {
  return async (app: FastifyInstance): Promise<void> => {
    app.post('/ajan/sor', async (istek) => {
      const g = z.object({
        mesaj: z.string().trim().min(1).max(4000),
        ajan: z.enum(['orkestrator', 'raporlama', 'stok']).default('orkestrator'),
      }).parse(istek.body);
      const yetki = istek.yetki!;
      const [kayit] = await app.baglamla(istek, (tx) => tx<{ id: string }[]>`
        INSERT INTO erp.ajan_calisma (ag_id, kullanici_id, ajan, istek)
        VALUES (${yetki.agId}, ${yetki.kullaniciId}, ${g.ajan}, ${g.mesaj}) RETURNING id`);

      const b: CalismaBaglami = {
        yetki,
        tx: (fn) => baglamIleCalistir(ayar.sql, yetki, fn),
        model: ayar.model,
        adimlar: [],
        kullanim: { giris: 0, cikis: 0 },
        ciktilar: {},
      };
      const bitir = (durum: string, yanit: string) => app.baglamla(istek, (tx) => tx`
        UPDATE erp.ajan_calisma SET durum = ${durum}, yanit = ${yanit}, sonuc = ${tx.json(b.ciktilar as never)},
          adimlar = ${tx.json(b.adimlar as never)}, giris_token = ${b.kullanim.giris}, cikis_token = ${b.kullanim.cikis}, bitis = now()
        WHERE id = ${kayit.id}`);

      try {
        const yanit = await ajanCalistir(AJANLAR[g.ajan], `Bugünün tarihi: ${new Date().toISOString().slice(0, 10)}\n\n${g.mesaj}`, b);
        await bitir('tamamlandi', yanit);
        return { calismaId: kayit.id, yanit, ...b.ciktilar, adimlar: b.adimlar, kullanim: b.kullanim };
      } catch (e) {
        const ajanHatasi = e instanceof AjanHatasi;
        await bitir(ajanHatasi && e.kod === 'reddedildi' ? 'reddedildi' : 'hata', ajanHatasi ? e.message : 'Beklenmeyen hata');
        if (ajanHatasi) throw new IsHatasi(HATA_DURUMU[e.kod], `ajan_${e.kod}`, e.message);
        throw e;
      }
    });

    app.get('/ajan/calismalar', (istek) => app.baglamla(istek, (tx) => tx`
      SELECT c.id, c.ajan, c.istek, c.durum, c.yanit, c.giris_token AS "girisToken", c.cikis_token AS "cikisToken",
             c.baslangic, c.bitis, k.ad_soyad AS "kullanici"
      FROM erp.ajan_calisma c JOIN erp.kullanici k ON k.id = c.kullanici_id
      ORDER BY c.baslangic DESC LIMIT 30`));
  };
}
