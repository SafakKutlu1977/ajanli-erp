import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { bulunamadi, yasak } from '../hata.js';
import { izinVarMi } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

const idParam = z.object({ id: z.string().uuid() });

const firmaGirdisi = z.object({
  tur: z.enum(['franchise', 'bagimsiz']),
  unvan: z.string().trim().min(2).max(250),
  vergiNo: z.string().regex(/^[0-9]{10,11}$/, 'Vergi no 10, TC kimlik no 11 haneli olmalı'),
  vergiDairesi: z.string().trim().max(100).optional(),
});

const subeGirdisi = z.object({
  kod: z.string().trim().min(1).max(20),
  ad: z.string().trim().min(2).max(150),
  adres: z.string().trim().max(500).optional(),
});

export async function organizasyonRotalari(app: FastifyInstance): Promise<void> {
  // RLS sayesinde kullanıcı yalnızca yetkili olduğu firmaları görür.
  app.get('/firmalar', (istek) =>
    app.baglamla(istek, (tx) => tx`
      SELECT id, tur, unvan, vergi_no AS "vergiNo", vergi_dairesi AS "vergiDairesi", aktif
      FROM erp.firma ORDER BY tur, unvan`),
  );

  app.post('/firmalar', async (istek, yanit) => {
    const g = firmaGirdisi.parse(istek.body);
    if (!istek.yetki!.merkezYetkili) throw yasak();
    const firma = await app.baglamla(istek, async (tx) => {
      const [f] = await tx`
        INSERT INTO erp.firma (ag_id, tur, unvan, vergi_no, vergi_dairesi)
        VALUES (${istek.yetki!.agId}, ${g.tur}, ${g.unvan}, ${g.vergiNo}, ${g.vergiDairesi ?? null})
        RETURNING id, tur, unvan, vergi_no AS "vergiNo", vergi_dairesi AS "vergiDairesi", aktif`;
      await degisiklikKaydet(tx, istek.yetki!, {
        firmaId: f.id, islem: 'ekle', tablo: 'firma', kayitId: f.id, sonraki: f, olay: 'FirmaOlusturuldu',
      });
      return f;
    });
    return yanit.status(201).send(firma);
  });

  app.get('/firmalar/:id/subeler', async (istek) => {
    const { id } = idParam.parse(istek.params);
    return app.baglamla(istek, async (tx) => {
      const [f] = await tx`SELECT id FROM erp.firma WHERE id = ${id}`;
      if (!f) throw bulunamadi('Firma');
      return tx`
        SELECT id, kod, ad, adres, aktif FROM erp.sube WHERE firma_id = ${id} ORDER BY kod`;
    });
  });

  app.post('/firmalar/:id/subeler', async (istek, yanit) => {
    const { id } = idParam.parse(istek.params);
    const g = subeGirdisi.parse(istek.body);
    if (!istek.yetki!.izinler.has(id)) throw bulunamadi('Firma');
    if (!izinVarMi(istek.yetki!, id, 'sube.yaz')) throw yasak();
    const sube = await app.baglamla(istek, async (tx) => {
      const [s] = await tx`
        INSERT INTO erp.sube (firma_id, kod, ad, adres)
        VALUES (${id}, ${g.kod}, ${g.ad}, ${g.adres ?? null})
        RETURNING id, kod, ad, adres, aktif`;
      await degisiklikKaydet(tx, istek.yetki!, {
        firmaId: id, islem: 'ekle', tablo: 'sube', kayitId: s.id, sonraki: s, olay: 'SubeOlusturuldu',
      });
      return s;
    });
    return yanit.status(201).send(sube);
  });
}
