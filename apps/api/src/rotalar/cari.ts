import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { grupDenetle } from './fiyat.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const cariParam = firmaParam.extend({ cariId: z.string().uuid() });

const bosuNullYap = (v: unknown) => (v === '' ? undefined : v);
const cariGirdisi = z.object({
  kod: z.string().trim().min(1).max(30),
  tur: z.enum(['musteri', 'tedarikci', 'her_ikisi']),
  unvan: z.string().trim().min(2).max(250),
  vergiNo: z.preprocess(bosuNullYap, z.string().regex(/^[0-9]{10,11}$/, 'Vergi no 10, TC kimlik no 11 haneli olmalı').optional()),
  vergiDairesi: z.preprocess(bosuNullYap, z.string().trim().max(100).optional()),
  telefon: z.preprocess(bosuNullYap, z.string().trim().max(30).optional()),
  eposta: z.preprocess(bosuNullYap, z.string().email().optional()),
  adres: z.preprocess(bosuNullYap, z.string().trim().max(500).optional()),
  riskLimiti: z.preprocess(bosuNullYap, z.coerce.number().nonnegative().optional()),
  il: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
  ilce: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
  efaturaMukellefi: z.boolean().default(false),
  efaturaEtiket: z.preprocess(bosuNullYap, z.string().trim().regex(/^urn:mail:.+@.+$/, 'Etiket urn:mail:...@... biçiminde olmalı').optional()),
  eirsaliyeEtiket: z.preprocess(bosuNullYap, z.string().trim().regex(/^urn:mail:.+@.+$/, 'e-İrsaliye etiketi urn:mail:...@... biçiminde olmalı').optional()),
  satisFiyatGrubuId: z.preprocess(bosuNullYap, z.string().uuid().optional()),
  alisFiyatGrubuId: z.preprocess(bosuNullYap, z.string().uuid().optional()),
});

const hareketGirdisi = z.object({
  tarih: z.string().date().optional(),
  belgeTuru: z.enum(['acilis', 'fatura', 'tahsilat', 'odeme', 'iade', 'duzeltme']),
  belgeNo: z.string().trim().max(50).optional(),
  aciklama: z.string().trim().max(500).optional(),
  borc: z.coerce.number().nonnegative().default(0),
  alacak: z.coerce.number().nonnegative().default(0),
}).refine((h) => (h.borc > 0) !== (h.alacak > 0), 'Borç veya alacaktan yalnızca biri girilmeli');

const CARI_ALANLARI = `c.id, c.kod, c.tur, c.unvan, c.vergi_no AS "vergiNo", c.vergi_dairesi AS "vergiDairesi",
  c.telefon, c.eposta, c.adres, c.risk_limiti::float8 AS "riskLimiti", c.aktif, c.il, c.ilce,
  c.efatura_mukellefi AS "efaturaMukellefi", c.efatura_etiket AS "efaturaEtiket", c.eirsaliye_etiket AS "eirsaliyeEtiket",
  c.satis_fiyat_grubu_id AS "satisFiyatGrubuId", c.alis_fiyat_grubu_id AS "alisFiyatGrubuId",
  (SELECT ad FROM erp.fiyat_grubu WHERE id = c.satis_fiyat_grubu_id) AS "satisFiyatGrubu",
  (SELECT ad FROM erp.fiyat_grubu WHERE id = c.alis_fiyat_grubu_id) AS "alisFiyatGrubu",
  coalesce(b.bakiye, 0)::float8 AS bakiye`;

export async function cariRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/cariler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const { ara } = z.object({ ara: z.string().optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT ${tx.unsafe(CARI_ALANLARI)}
      FROM erp.cari c LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id
      WHERE c.firma_id = ${firmaId}
        ${ara ? tx`AND (c.unvan ILIKE ${'%' + ara + '%'} OR c.kod ILIKE ${'%' + ara + '%'} OR c.vergi_no = ${ara})` : tx``}
      ORDER BY c.kod`);
  });

  app.post('/firmalar/:firmaId/cariler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = cariGirdisi.parse(istek.body);
    const cari = await app.baglamla(istek, async (tx) => {
      await grupDenetle(tx, firmaId, g.tur, g.satisFiyatGrubuId, g.alisFiyatGrubuId);
      const [c] = await tx`
        INSERT INTO erp.cari (firma_id, kod, tur, unvan, vergi_no, vergi_dairesi, telefon, eposta, adres, risk_limiti,
                              il, ilce, efatura_mukellefi, efatura_etiket, eirsaliye_etiket, satis_fiyat_grubu_id, alis_fiyat_grubu_id)
        VALUES (${firmaId}, ${g.kod}, ${g.tur}, ${g.unvan}, ${g.vergiNo ?? null}, ${g.vergiDairesi ?? null},
                ${g.telefon ?? null}, ${g.eposta ?? null}, ${g.adres ?? null}, ${g.riskLimiti ?? null},
                ${g.il ?? null}, ${g.ilce ?? null}, ${g.efaturaMukellefi}, ${g.efaturaEtiket ?? null}, ${g.eirsaliyeEtiket ?? null},
                ${g.satisFiyatGrubuId ?? null}, ${g.alisFiyatGrubuId ?? null})
        RETURNING id`;
      const [tam] = await tx`SELECT ${tx.unsafe(CARI_ALANLARI)} FROM erp.cari c
        LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${c.id}`;
      await degisiklikKaydet(tx, yetki, {
        firmaId, islem: 'ekle', tablo: 'cari', kayitId: c.id, sonraki: tam, olay: 'CariOlusturuldu',
      });
      return tam;
    });
    return yanit.status(201).send(cari);
  });

  app.get('/firmalar/:firmaId/cariler/:cariId', async (istek) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT ${tx.unsafe(CARI_ALANLARI)} FROM erp.cari c
        LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${cariId} AND c.firma_id = ${firmaId}`;
      if (!c) throw bulunamadi('Cari');
      const hareketler = await tx`
        SELECT id, tarih::text, belge_turu AS "belgeTuru", belge_no AS "belgeNo", aciklama,
               borc::float8, alacak::float8,
               (sum(borc - alacak) OVER (ORDER BY tarih, olusturma_zamani, id))::float8 AS bakiye
        FROM erp.cari_hareket WHERE cari_id = ${cariId}
        ORDER BY tarih DESC, olusturma_zamani DESC, id DESC`;
      return { ...c, hareketler };
    });
  });

  app.post('/firmalar/:firmaId/cariler/:cariId/hareketler', async (istek, yanit) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = hareketGirdisi.parse(istek.body);
    const h = await app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT id FROM erp.cari WHERE id = ${cariId} AND firma_id = ${firmaId}`;
      if (!c) throw bulunamadi('Cari');
      const [h] = await tx`
        INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, olusturan)
        VALUES (${firmaId}, ${cariId}, ${g.tarih ?? tx`current_date`}, ${g.belgeTuru}, ${g.belgeNo ?? null},
                ${g.aciklama ?? null}, ${g.borc}, ${g.alacak}, ${yetki.kullaniciId})
        RETURNING id, tarih::text, belge_turu AS "belgeTuru", belge_no AS "belgeNo", aciklama, borc::float8, alacak::float8`;
      await degisiklikKaydet(tx, yetki, {
        firmaId, islem: 'ekle', tablo: 'cari_hareket', kayitId: h.id, sonraki: { ...h, cariId }, olay: 'CariHareketOlustu',
      });
      return h;
    });
    return yanit.status(201).send(h);
  });
}
