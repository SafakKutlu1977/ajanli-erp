import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { IsHatasi, bulunamadi, yasak } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const bosuNullYap = (v: unknown) => (v === '' ? undefined : v);

const urunGirdisi = z.object({
  kod: z.string().trim().min(1).max(30),
  ad: z.string().trim().min(2).max(250),
  barkod: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
  birim: z.enum(['ADET', 'KG', 'GR', 'LT', 'ML', 'PAKET', 'KOLI', 'PORSIYON']).default('ADET'),
  kdvOrani: z.coerce.number().pipe(z.union([z.literal(0), z.literal(1), z.literal(10), z.literal(20)])).default(20),
  kritikStok: z.coerce.number().nonnegative().default(0),
  lotTakibi: z.boolean().default(false),
  sktTakibi: z.boolean().default(false),
  ortak: z.boolean().default(false),
});

const depoGirdisi = z.object({
  kod: z.string().trim().min(1).max(30),
  ad: z.string().trim().min(2).max(150),
  subeId: z.preprocess(bosuNullYap, z.string().uuid().optional()),
});

const GIRIS_TURLERI = ['acilis', 'giris', 'sayim_fazlasi'] as const;
const CIKIS_TURLERI = ['cikis', 'sayim_eksigi', 'fire'] as const;

const hareketGirdisi = z.object({
  depoId: z.string().uuid(),
  urunId: z.string().uuid(),
  tur: z.enum([...GIRIS_TURLERI, ...CIKIS_TURLERI]),
  miktar: z.coerce.number().positive(),
  birimMaliyet: z.preprocess(bosuNullYap, z.coerce.number().nonnegative().optional()),
  lotNo: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
  skt: z.preprocess(bosuNullYap, z.string().date().optional()),
  belgeNo: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
  aciklama: z.preprocess(bosuNullYap, z.string().trim().max(500).optional()),
});

const transferGirdisi = z.object({
  kaynakDepoId: z.string().uuid(),
  hedefDepoId: z.string().uuid(),
  urunId: z.string().uuid(),
  miktar: z.coerce.number().positive(),
  aciklama: z.preprocess(bosuNullYap, z.string().trim().max(500).optional()),
}).refine((t) => t.kaynakDepoId !== t.hedefDepoId, 'Kaynak ve hedef depo aynı olamaz');

const URUN_ALANLARI = `u.id, u.kod, u.ad, u.barkod, u.birim, u.kdv_orani AS "kdvOrani",
  u.kritik_stok::float8 AS "kritikStok", u.lot_takibi AS "lotTakibi", u.skt_takibi AS "sktTakibi",
  u.ortak, u.aktif, u.firma_id AS "sahipFirmaId"`;

interface UrunSatiri { id: string; kod: string; ad: string; kritik_stok: string }

export async function depoKontrol(tx: TxSql, firmaId: string, depoId: string) {
  const [d] = await tx`SELECT id FROM erp.depo WHERE id = ${depoId} AND firma_id = ${firmaId} AND aktif`;
  if (!d) throw bulunamadi('Depo');
}

export async function urunKontrol(tx: TxSql, urunId: string): Promise<UrunSatiri> {
  // RLS: yalnızca firmanın kendi ürünleri ve merkezin ortak ürünleri görünür.
  const [u] = await tx<UrunSatiri[]>`SELECT id, kod, ad, kritik_stok FROM erp.urun WHERE id = ${urunId} AND aktif`;
  if (!u) throw bulunamadi('Ürün');
  return u;
}

/** Aynı depo+ürün için eşzamanlı çıkışları sıraya sokar ve güncel bakiyeyi döner. */
async function kilitleVeBakiye(tx: TxSql, depoId: string, urunId: string): Promise<number> {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${depoId + ':' + urunId}, 0))`;
  const [b] = await tx`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m
    FROM erp.stok_hareket WHERE depo_id = ${depoId} AND urun_id = ${urunId}`;
  return b.m as number;
}

export async function hareketYaz(
  tx: TxSql, yetki: Yetki, firmaId: string,
  h: { depoId: string; urun: UrunSatiri; tur: string; yon: 1 | -1; miktar: number; birimMaliyet?: number;
       lotNo?: string; skt?: string; belgeNo?: string; aciklama?: string; transferId?: string; siparisId?: string },
) {
  const once = await kilitleVeBakiye(tx, h.depoId, h.urun.id);
  if (h.yon === -1 && once < h.miktar) {
    throw new IsHatasi(409, 'yetersiz_stok',
      `Yetersiz stok: ${h.urun.ad} için depoda ${once} var, ${h.miktar} çıkılmak isteniyor.`);
  }
  const [s] = await tx`
    INSERT INTO erp.stok_hareket (firma_id, depo_id, urun_id, tur, yon, miktar, birim_maliyet, lot_no, skt,
                                  belge_no, aciklama, transfer_id, siparis_id, olusturan)
    VALUES (${firmaId}, ${h.depoId}, ${h.urun.id}, ${h.tur}, ${h.yon}, ${h.miktar}, ${h.birimMaliyet ?? null},
            ${h.lotNo ?? null}, ${h.skt ?? null}, ${h.belgeNo ?? null}, ${h.aciklama ?? null},
            ${h.transferId ?? null}, ${h.siparisId ?? null}, ${yetki.kullaniciId})
    RETURNING id, tarih, tur, yon, miktar::float8`;
  const sonra = once + h.yon * h.miktar;
  const veri = { ...s, depoId: h.depoId, urunId: h.urun.id, oncekiMiktar: once, sonrakiMiktar: sonra };
  await degisiklikKaydet(tx, yetki, {
    firmaId, islem: 'ekle', tablo: 'stok_hareket', kayitId: s.id, sonraki: veri, olay: 'StokHareketiOlustu',
  });
  const kritik = Number(h.urun.kritik_stok);
  if (h.yon === -1 && kritik > 0 && once > kritik && sonra <= kritik) {
    // Satın alma ajanı bu olayı dinleyip sipariş taslağı hazırlayacak.
    await tx`INSERT INTO erp.outbox (ag_id, firma_id, olay_turu, kayit_id, veri)
      VALUES (${yetki.agId}, ${firmaId}, 'StokKritikSeviyede', ${h.urun.id},
              ${tx.json({ depoId: h.depoId, urunId: h.urun.id, urunAdi: h.urun.ad, miktar: sonra, kritikStok: kritik })})`;
  }
  return { ...s, bakiye: sonra };
}

export async function stokRotalari(app: FastifyInstance): Promise<void> {
  // ------------------------------------------------------------ Ürünler
  app.get('/firmalar/:firmaId/urunler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, (tx) => tx`
      SELECT ${tx.unsafe(URUN_ALANLARI)},
             coalesce((SELECT sum(yon * miktar) FROM erp.stok_hareket h
                       WHERE h.urun_id = u.id AND h.firma_id = ${firmaId}), 0)::float8 AS "toplamStok"
      FROM erp.urun u
      WHERE u.firma_id = ${firmaId} OR u.ortak
      ORDER BY u.kod`);
  });

  app.post('/firmalar/:firmaId/urunler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = urunGirdisi.parse(istek.body);
    if (g.ortak && !yetki.merkezYetkili) throw yasak();
    const urun = await app.baglamla(istek, async (tx) => {
      if (g.ortak) {
        const [f] = await tx`SELECT tur FROM erp.firma WHERE id = ${firmaId}`;
        if (f?.tur !== 'merkez') throw new IsHatasi(400, 'gecersiz_girdi', 'Ortak ürün yalnızca merkez firmada tanımlanır.');
      }
      const [u] = await tx`
        INSERT INTO erp.urun (ag_id, firma_id, ortak, kod, ad, barkod, birim, kdv_orani, kritik_stok, lot_takibi, skt_takibi)
        VALUES (${yetki.agId}, ${firmaId}, ${g.ortak}, ${g.kod}, ${g.ad}, ${g.barkod ?? null}, ${g.birim},
                ${g.kdvOrani}, ${g.kritikStok}, ${g.lotTakibi}, ${g.sktTakibi})
        RETURNING id`;
      const [tam] = await tx`SELECT ${tx.unsafe(URUN_ALANLARI)}, 0::float8 AS "toplamStok" FROM erp.urun u WHERE u.id = ${u.id}`;
      await degisiklikKaydet(tx, yetki, {
        firmaId, islem: 'ekle', tablo: 'urun', kayitId: u.id, sonraki: tam, olay: 'UrunOlusturuldu',
      });
      return tam;
    });
    return yanit.status(201).send(urun);
  });

  // ------------------------------------------------------------ Depolar
  app.get('/firmalar/:firmaId/depolar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, (tx) => tx`
      SELECT d.id, d.kod, d.ad, d.aktif, d.sube_id AS "subeId", s.ad AS "subeAdi",
             (SELECT count(*) FROM erp.stok_bakiye b WHERE b.depo_id = d.id AND b.miktar > 0)::int AS "urunSayisi"
      FROM erp.depo d LEFT JOIN erp.sube s ON s.id = d.sube_id
      WHERE d.firma_id = ${firmaId} ORDER BY d.kod`);
  });

  app.post('/firmalar/:firmaId/depolar', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = depoGirdisi.parse(istek.body);
    const depo = await app.baglamla(istek, async (tx) => {
      if (g.subeId) {
        const [s] = await tx`SELECT id FROM erp.sube WHERE id = ${g.subeId} AND firma_id = ${firmaId}`;
        if (!s) throw bulunamadi('Şube');
      }
      const [d] = await tx`
        INSERT INTO erp.depo (firma_id, sube_id, kod, ad) VALUES (${firmaId}, ${g.subeId ?? null}, ${g.kod}, ${g.ad})
        RETURNING id, kod, ad, aktif, sube_id AS "subeId"`;
      await degisiklikKaydet(tx, yetki, {
        firmaId, islem: 'ekle', tablo: 'depo', kayitId: d.id, sonraki: d, olay: 'DepoOlusturuldu',
      });
      return { ...d, urunSayisi: 0 };
    });
    return yanit.status(201).send(depo);
  });

  // ------------------------------------------------------------ Stok
  app.get('/firmalar/:firmaId/stok', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const { depoId } = z.object({ depoId: z.string().uuid().optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT b.depo_id AS "depoId", d.ad AS "depoAdi", b.urun_id AS "urunId", u.kod AS "urunKodu",
             u.ad AS "urunAdi", u.birim, b.miktar::float8 AS miktar, u.kritik_stok::float8 AS "kritikStok",
             (u.kritik_stok > 0 AND b.miktar <= u.kritik_stok) AS kritik
      FROM erp.stok_bakiye b
      JOIN erp.depo d ON d.id = b.depo_id
      JOIN erp.urun u ON u.id = b.urun_id
      WHERE b.firma_id = ${firmaId} ${depoId ? tx`AND b.depo_id = ${depoId}` : tx``}
      ORDER BY d.kod, u.kod`);
  });

  app.get('/firmalar/:firmaId/stok/hareketler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = z.object({ depoId: z.string().uuid().optional(), urunId: z.string().uuid().optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT h.id, h.tarih, h.tur, h.yon, h.miktar::float8 AS miktar, h.birim_maliyet::float8 AS "birimMaliyet",
             h.lot_no AS "lotNo", h.skt::text, h.belge_no AS "belgeNo", h.aciklama,
             h.depo_id AS "depoId", d.ad AS "depoAdi", h.urun_id AS "urunId", u.ad AS "urunAdi", u.birim
      FROM erp.stok_hareket h
      JOIN erp.depo d ON d.id = h.depo_id
      JOIN erp.urun u ON u.id = h.urun_id
      WHERE h.firma_id = ${firmaId}
        ${q.depoId ? tx`AND h.depo_id = ${q.depoId}` : tx``}
        ${q.urunId ? tx`AND h.urun_id = ${q.urunId}` : tx``}
      ORDER BY h.tarih DESC, h.olusturma_zamani DESC
      LIMIT 200`);
  });

  app.post('/firmalar/:firmaId/stok/hareketler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = hareketGirdisi.parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      await depoKontrol(tx, firmaId, g.depoId);
      const urun = await urunKontrol(tx, g.urunId);
      const yon = (GIRIS_TURLERI as readonly string[]).includes(g.tur) ? 1 : -1;
      return hareketYaz(tx, yetki, firmaId, { ...g, urun, yon });
    });
    return yanit.status(201).send(sonuc);
  });

  app.post('/firmalar/:firmaId/stok/transfer', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = transferGirdisi.parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      await depoKontrol(tx, firmaId, g.kaynakDepoId);
      await depoKontrol(tx, firmaId, g.hedefDepoId);
      const urun = await urunKontrol(tx, g.urunId);
      const [{ id: transferId }] = await tx`SELECT gen_random_uuid() AS id`;
      // Kilitler her zaman aynı sırada alınır (kilitlenme olmasın diye).
      const [ilk, ikinci] = [g.kaynakDepoId, g.hedefDepoId].sort();
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${ilk + ':' + urun.id}, 0)),
                      pg_advisory_xact_lock(hashtextextended(${ikinci + ':' + urun.id}, 0))`;
      const cikis = await hareketYaz(tx, yetki, firmaId, {
        depoId: g.kaynakDepoId, urun, tur: 'transfer', yon: -1, miktar: g.miktar, aciklama: g.aciklama, transferId,
      });
      const giris = await hareketYaz(tx, yetki, firmaId, {
        depoId: g.hedefDepoId, urun, tur: 'transfer', yon: 1, miktar: g.miktar, aciklama: g.aciklama, transferId,
      });
      return { transferId, cikis, giris };
    });
    return yanit.status(201).send(sonuc);
  });
}
