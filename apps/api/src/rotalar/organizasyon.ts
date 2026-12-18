import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { IsHatasi, bulunamadi, yasak } from '../hata.js';
import { firmaIzniGerekli, izinVarMi } from '../yetki.js';
import { adresBirlestir, sirketBilgileriHatasi, sirketKunyeTemizle } from '@erp/ortak';
import { degisiklikKaydet } from '../kayit.js';

const idParam = z.object({ id: z.string().uuid() });

// ERP merkezin ERP'sidir: franchise şubeleri ayrı firma olarak açılmaz, merkezde cari kart olarak tutulur.
const firmaGirdisi = z.object({
  tur: z.enum(['bagimsiz'], { message: 'Franchise şubeleri firma olarak değil, cari kart olarak açılır.' }),
  unvan: z.string().trim().min(2).max(250),
  vergiNo: z.string().regex(/^[0-9]{10,11}$/, 'Vergi no 10, TC kimlik no 11 haneli olmalı'),
  vergiDairesi: z.string().trim().max(100).optional(),
});

const firmaIdParam = z.object({ firmaId: z.string().uuid() });
const bosNull = (v: unknown) => (typeof v === 'string' && !v.trim() ? null : v);
const sirketGirdisi = z.object({
  unvan: z.string().trim().min(2).max(250),
  vergiNo: z.string().trim(),
  vergiDairesi: z.preprocess(bosNull, z.string().trim().max(100).nullable()),
  il: z.preprocess(bosNull, z.string().trim().max(50).nullable()),
  ilce: z.preprocess(bosNull, z.string().trim().max(50).nullable()),
  telefon: z.preprocess(bosNull, z.string().trim().max(40).nullable()),
  eposta: z.preprocess(bosNull, z.string().trim().max(254).nullable()),
  web: z.preprocess(bosNull, z.string().trim().max(200).nullable()),
  iban: z.preprocess(bosNull, z.string().trim().toUpperCase().max(40).nullable()),
  logo: z.preprocess(bosNull, z.string().max(420000).nullable()),
  kunye: z.unknown(),
});
const SIRKET_ALANLARI = `tur, unvan, vergi_no AS "vergiNo", vergi_dairesi AS "vergiDairesi", il, ilce, adres, telefon, eposta, web, iban, logo, kunye`;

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

  // ------------------------------------------------------------ Şirket bilgileri (yalnızca merkez / bağımsız firma)
  app.get('/firmalar/:firmaId/sirket-bilgileri', async (istek) => {
    const { firmaId } = firmaIdParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'firma.oku');
    return app.baglamla(istek, async (tx) => {
      const [f] = await tx.unsafe(`SELECT ${SIRKET_ALANLARI} FROM erp.firma WHERE id = $1`, [firmaId]);
      if (!f) throw bulunamadi('Firma');
      return f;
    });
  });

  app.put('/firmalar/:firmaId/sirket-bilgileri', async (istek) => {
    const { firmaId } = firmaIdParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'firma.yaz');
    const g0 = sirketGirdisi.parse(istek.body);
    let kunye;
    try { kunye = sirketKunyeTemizle(g0.kunye); } catch (e) { throw new IsHatasi(400, 'gecersiz_girdi', (e as Error).message); }
    const g = { ...g0, kunye };
    return app.baglamla(istek, async (tx) => {
      const [once] = await tx`SELECT tur, vergi_no, adres FROM erp.firma WHERE id = ${firmaId} FOR UPDATE`;
      if (!once) throw bulunamadi('Firma');
      if (once.tur === 'franchise') throw new IsHatasi(403, 'yalniz_merkez', 'Şirket bilgilerini yalnızca merkez düzenler.');
      const h = sirketBilgileriHatasi(g, once.vergi_no);
      if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
      const adres = adresBirlestir(kunye) ?? once.adres;
      try {
        await tx`UPDATE erp.firma SET unvan = ${g.unvan}, vergi_no = ${g.vergiNo}, vergi_dairesi = ${g.vergiDairesi}, il = ${g.il}, ilce = ${g.ilce},
          adres = ${adres}, telefon = ${g.telefon}, eposta = ${g.eposta}, web = ${g.web}, iban = ${g.iban}, logo = ${g.logo},
          kunye = ${tx.json(kunye as never)} WHERE id = ${firmaId}`;
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new IsHatasi(409, 'vergi_no_kullaniliyor', 'Bu vergi numarası başka bir firmada kayıtlı.');
        throw e;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'firma', kayitId: firmaId,
        sonraki: { ...g, logo: g.logo ? `(${g.logo.length} karakter)` : null, kunye: { ...kunye, dokumanlar: kunye.dokumanlar?.map((d) => d.ad) } } });
      const [f] = await tx.unsafe(`SELECT ${SIRKET_ALANLARI} FROM erp.firma WHERE id = $1`, [firmaId]);
      return f;
    });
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
