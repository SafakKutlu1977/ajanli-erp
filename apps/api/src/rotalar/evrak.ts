import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { kaynakFisiniSil, otomatikMuhasebe } from './muhasebe.js';
import { degisiklikKaydet } from '../kayit.js';
import { depoKontrol, hareketYaz, urunKontrol } from './stok.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const tarihAlani = z.preprocess(bos, z.string().date().optional());

export const EVRAK_TURLERI = ['acilis', 'giris', 'cikis', 'fire', 'sayim', 'transfer'] as const;
export type EvrakTuru = typeof EVRAK_TURLERI[number];

const satirGirdisi = z.object({
  urunId: z.string().uuid(),
  miktar: z.coerce.number().positive(),
  /** Yalnızca sayım evrakında: 1 sayım fazlası, -1 sayım eksiği. */
  yon: z.union([z.literal(1), z.literal(-1)]).optional(),
  birimMaliyet: z.preprocess(bos, z.coerce.number().nonnegative().optional()),
  lotNo: z.preprocess(bos, z.string().trim().max(50).optional()),
  skt: tarihAlani,
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
});

const evrakGirdisi = z.object({
  tur: z.enum(EVRAK_TURLERI),
  tarih: tarihAlani,
  depoId: z.string().uuid(),
  hedefDepoId: z.preprocess(bos, z.string().uuid().optional()),
  belgeNo: z.preprocess(bos, z.string().trim().max(50).optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  satirlar: z.array(satirGirdisi).min(1, 'En az bir satır girilmeli.').max(500),
}).superRefine((e, c) => {
  if (e.tur === 'transfer' && !e.hedefDepoId) c.addIssue({ code: 'custom', message: 'Transferde hedef depo seçilmeli.', path: ['hedefDepoId'] });
  if (e.tur === 'transfer' && e.hedefDepoId === e.depoId) c.addIssue({ code: 'custom', message: 'Kaynak ve hedef depo aynı olamaz.', path: ['hedefDepoId'] });
  if (e.tur === 'sayim' && e.satirlar.some((s) => !s.yon)) c.addIssue({ code: 'custom', message: 'Sayım satırında fazla ya da eksik seçilmeli.', path: ['satirlar'] });
});
type EvrakGirdisi = z.infer<typeof evrakGirdisi>;

const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

/** Hareketin yönü ve stok hareket türü. */
function hareketTuru(tur: EvrakTuru, yon?: 1 | -1): { tur: string; yon: 1 | -1 } {
  switch (tur) {
    case 'acilis': return { tur: 'acilis', yon: 1 };
    case 'giris': return { tur: 'giris', yon: 1 };
    case 'cikis': return { tur: 'cikis', yon: -1 };
    case 'fire': return { tur: 'fire', yon: -1 };
    case 'sayim': return yon === -1 ? { tur: 'sayim_eksigi', yon: -1 } : { tur: 'sayim_fazlasi', yon: 1 };
    case 'transfer': return { tur: 'transfer', yon: -1 };
  }
}

/** Yeni evrak başlığı açar ve numara verir (GRS-2026-00001). */
export async function evrakAc(tx: TxSql, yetki: Yetki, firmaId: string,
  e: { tur: EvrakTuru; tarih?: string; depoId: string; hedefDepoId?: string; belgeNo?: string; aciklama?: string }) {
  const tarih = e.tarih ?? bugunIst();
  const yil = tarih.slice(0, 4);
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`evrak:${firmaId}:${e.tur}:${yil}`}, 0))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.stok_evrak
    WHERE firma_id = ${firmaId} AND tur = ${e.tur} AND extract(year FROM tarih) = ${Number(yil)}`;
  const [ev] = await tx`INSERT INTO erp.stok_evrak (firma_id, tur, no, sira, tarih, depo_id, hedef_depo_id, belge_no, aciklama, olusturan)
    VALUES (${firmaId}, ${e.tur}, erp.stok_evrak_on_eki(${e.tur}) || '-' || ${yil} || '-' || lpad(${sira}::text, 5, '0'),
            ${sira}, ${tarih}, ${e.depoId}, ${e.hedefDepoId ?? null}, ${e.belgeNo ?? null}, ${e.aciklama ?? null}, ${yetki.kullaniciId})
    RETURNING id, no, olusturma_zamani`;
  return ev as { id: string; no: string; olusturma_zamani: Date };
}

/** Evrak tarihindeki saat: evrakın açıldığı an (İstanbul saatiyle) aynı gün içinde korunur. */
async function hareketZamani(tx: TxSql, evrakId: string): Promise<string> {
  const [r] = await tx`SELECT ((e.tarih + (e.olusturma_zamani AT TIME ZONE 'Europe/Istanbul')::time) AT TIME ZONE 'Europe/Istanbul')::text AS z
    FROM erp.stok_evrak e WHERE e.id = ${evrakId}`;
  return r.z;
}

/** Evrakın satırlarını stok hareketi olarak yazar. Çıkışlarda stok yeterliliği hareketYaz'da denetlenir. */
export async function evrakSatirlariniYaz(tx: TxSql, yetki: Yetki, firmaId: string, evrakId: string, e: EvrakGirdisi) {
  const tarih = await hareketZamani(tx, evrakId);
  for (const s of e.satirlar) {
    const urun = await urunKontrol(tx, s.urunId);
    const { tur, yon } = hareketTuru(e.tur, s.yon);
    const ortak = { urun, tur, miktar: s.miktar, birimMaliyet: s.birimMaliyet, lotNo: s.lotNo, skt: s.skt,
      belgeNo: e.belgeNo, aciklama: s.aciklama ?? e.aciklama, evrakId, tarih };
    if (e.tur === 'transfer') {
      const [ilk, ikinci] = [e.depoId, e.hedefDepoId!].sort();
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${ilk + ':' + urun.id}, 0)),
                      pg_advisory_xact_lock(hashtextextended(${ikinci + ':' + urun.id}, 0))`;
      await hareketYaz(tx, yetki, firmaId, { ...ortak, depoId: e.depoId, yon: -1, transferId: evrakId });
      await hareketYaz(tx, yetki, firmaId, { ...ortak, depoId: e.hedefDepoId!, yon: 1, transferId: evrakId });
    } else {
      await hareketYaz(tx, yetki, firmaId, { ...ortak, depoId: e.depoId, yon });
    }
  }
}

/** Silinen girişler yüzünden eksiye düşen depo/ürün var mı? (Bakiye kontrolü kapalı ürünler hariç.) */
async function eksiStokDenetle(tx: TxSql, ciftler: { depoId: string; urunId: string }[]) {
  for (const c of ciftler) {
    const [r] = await tx`SELECT u.ad, d.ad AS depo, coalesce((SELECT sum(yon * miktar) FROM erp.stok_hareket
        WHERE depo_id = ${c.depoId} AND urun_id = ${c.urunId}), 0)::float8 AS m, u.bakiye_kontrolu
      FROM erp.urun u, erp.depo d WHERE u.id = ${c.urunId} AND d.id = ${c.depoId}`;
    if (r && r.bakiye_kontrolu !== false && r.m < -1e-9) {
      throw new IsHatasi(409, 'yetersiz_stok', `Bu değişiklikle ${r.depo} deposunda ${r.ad} stoğu eksiye düşer (${r.m}). Önce çıkışları düzeltin.`);
    }
  }
}

const EVRAK_ALANLARI = `e.id, e.tur, e.no, e.tarih::text, e.depo_id AS "depoId", d.ad AS "depoAdi",
  e.hedef_depo_id AS "hedefDepoId", hd.ad AS "hedefDepoAdi", e.belge_no AS "belgeNo", e.aciklama,
  e.olusturma_zamani AS "olusturmaZamani", e.guncelleme_zamani AS "guncellemeZamani"`;

async function evrakOku(tx: TxSql, firmaId: string, id: string) {
  const [e] = await tx<({ tur: string; tarih: string } & Record<string, unknown>)[]>`SELECT ${tx.unsafe(EVRAK_ALANLARI)} FROM erp.stok_evrak e
    JOIN erp.depo d ON d.id = e.depo_id LEFT JOIN erp.depo hd ON hd.id = e.hedef_depo_id
    WHERE e.id = ${id} AND e.firma_id = ${firmaId}`;
  if (!e) throw bulunamadi('Evrak');
  // Transferde her satır için yalnızca kaynak depodaki çıkış hareketi satır sayılır.
  const satirlar = await tx`SELECT h.id, h.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim,
      h.miktar::float8 AS miktar, h.yon, h.tur, h.birim_maliyet::float8 AS "birimMaliyet", h.lot_no AS "lotNo", h.skt::text, h.aciklama
    FROM erp.stok_hareket h JOIN erp.urun u ON u.id = h.urun_id
    WHERE h.evrak_id = ${id} ${e.tur === 'transfer' ? tx`AND h.yon = -1` : tx``}
    ORDER BY h.olusturma_zamani, h.id`;
  return { ...e, kaynak: 'evrak', duzenlenebilir: true, satirlar };
}

export async function evrakRotalari(app: FastifyInstance): Promise<void> {
  /**
   * Evrak listesi: elle girilen evraklar ile sipariş teslimi ve sevkiyattan doğan hareket grupları.
   * Sistem belgeleri burada düzenlenmez; kaynağından (sipariş, sevkiyat) yönetilir.
   */
  app.get('/firmalar/:firmaId/stok/evraklar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = z.object({
      tur: z.preprocess(bos, z.string().optional()), depoId: z.preprocess(bos, z.string().uuid().optional()),
      urunId: z.preprocess(bos, z.string().uuid().optional()), baslangic: tarihAlani, bitis: tarihAlani,
      ara: z.preprocess(bos, z.string().trim().max(50).optional()),
    }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      WITH sistem AS (
        SELECT CASE WHEN h.sevkiyat_id IS NOT NULL THEN 'sevkiyat' ELSE 'siparis' END AS kaynak,
               coalesce(h.sevkiyat_id, h.siparis_id) AS kaynak_id, min(h.tur) AS tur,
               (h.tarih AT TIME ZONE 'Europe/Istanbul')::date AS tarih, h.depo_id, h.belge_no,
               count(*)::int AS satir, sum(h.miktar)::float8 AS miktar, max(h.olusturma_zamani) AS zaman,
               bool_or(h.urun_id = ${q.urunId ?? null}::uuid) AS urunlu
        FROM erp.stok_hareket h
        WHERE h.firma_id = ${firmaId} AND h.evrak_id IS NULL AND (h.siparis_id IS NOT NULL OR h.sevkiyat_id IS NOT NULL)
        GROUP BY 1, 2, 4, 5, 6
      ), birlesik AS (
        SELECT 'evrak' AS kaynak, e.id, e.id AS "kaynakId", e.tur, e.no, e.tarih, e.depo_id, e.hedef_depo_id, e.belge_no AS "belgeNo", e.aciklama,
               (SELECT count(*)::int FROM erp.stok_hareket h WHERE h.evrak_id = e.id AND (e.tur <> 'transfer' OR h.yon = -1)) AS "satirSayisi",
               (SELECT coalesce(sum(h.miktar), 0)::float8 FROM erp.stok_hareket h WHERE h.evrak_id = e.id AND (e.tur <> 'transfer' OR h.yon = -1)) AS "toplamMiktar",
               e.guncelleme_zamani AS zaman, true AS duzenlenebilir,
               ${q.urunId ? tx`EXISTS (SELECT 1 FROM erp.stok_hareket h WHERE h.evrak_id = e.id AND h.urun_id = ${q.urunId})` : tx`true`} AS urunlu
        FROM erp.stok_evrak e WHERE e.firma_id = ${firmaId}
        UNION ALL
        SELECT s.kaynak, md5(s.kaynak || s.kaynak_id || s.tarih || s.depo_id || coalesce(s.belge_no, ''))::uuid, s.kaynak_id, s.tur,
               coalesce(sv.irsaliye_no, sv.no, sp.no) AS no, s.tarih, s.depo_id, NULL, s.belge_no, NULL,
               s.satir, s.miktar, s.zaman, false, ${q.urunId ? tx`s.urunlu` : tx`true`}
        FROM sistem s
        LEFT JOIN erp.sevkiyat sv ON s.kaynak = 'sevkiyat' AND sv.id = s.kaynak_id
        LEFT JOIN erp.siparis sp ON s.kaynak = 'siparis' AND sp.id = s.kaynak_id
      )
      SELECT b.kaynak, b.id, b."kaynakId", b.tur, b.no, b.tarih::text, b.depo_id AS "depoId", d.ad AS "depoAdi",
             b.hedef_depo_id AS "hedefDepoId", hd.ad AS "hedefDepoAdi", b."belgeNo", b.aciklama, b."satirSayisi", b."toplamMiktar", b.duzenlenebilir
      FROM birlesik b JOIN erp.depo d ON d.id = b.depo_id LEFT JOIN erp.depo hd ON hd.id = b.hedef_depo_id
      WHERE b.urunlu
        ${q.tur ? tx`AND b.tur = ${q.tur}` : tx``}
        ${q.depoId ? tx`AND (b.depo_id = ${q.depoId} OR b.hedef_depo_id = ${q.depoId})` : tx``}
        ${q.baslangic ? tx`AND b.tarih >= ${q.baslangic}` : tx``}
        ${q.bitis ? tx`AND b.tarih <= ${q.bitis}` : tx``}
        ${q.ara ? tx`AND (b.no ILIKE ${'%' + q.ara + '%'} OR b."belgeNo" ILIKE ${'%' + q.ara + '%'} OR b.aciklama ILIKE ${'%' + q.ara + '%'})` : tx``}
      ORDER BY b.tarih DESC, b.zaman DESC
      LIMIT 500`);
  });

  app.get('/firmalar/:firmaId/stok/evraklar/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, (tx) => evrakOku(tx, firmaId, id));
  });

  const girdiDenetle = async (tx: TxSql, firmaId: string, g: EvrakGirdisi) => {
    await depoKontrol(tx, firmaId, g.depoId);
    if (g.hedefDepoId) await depoKontrol(tx, firmaId, g.hedefDepoId);
    if (g.tur !== 'transfer' && g.hedefDepoId) throw new IsHatasi(400, 'gecersiz_girdi', 'Hedef depo yalnızca transferde seçilir.');
    if (g.tarih && g.tarih > bugunIst()) throw new IsHatasi(400, 'gecersiz_girdi', 'Evrak tarihi ileri bir gün olamaz.');
  };

  app.post('/firmalar/:firmaId/stok/evraklar', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = evrakGirdisi.parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      await girdiDenetle(tx, firmaId, g);
      const ev = await evrakAc(tx, yetki, firmaId, g);
      await evrakSatirlariniYaz(tx, yetki, firmaId, ev.id, g);
      await otomatikMuhasebe(tx, yetki, firmaId, 'stok', ev.id);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'stok_evrak', kayitId: ev.id, sonraki: { no: ev.no, ...g }, olay: 'StokEvrakiOlustu' });
      return evrakOku(tx, firmaId, ev.id);
    });
    return yanit.status(201).send(sonuc);
  });

  /** Evrakı düzenler: eski hareketler silinir, yenileri yazılır. Stok eksiye düşerse işlem geri alınır. */
  app.put('/firmalar/:firmaId/stok/evraklar/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = evrakGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const onceki = await evrakOku(tx, firmaId, id);
      if (onceki.tur !== g.tur) throw new IsHatasi(400, 'gecersiz_girdi', 'Evrak türü değiştirilemez; yeni evrak açın.');
      await girdiDenetle(tx, firmaId, g);
      const eski = await tx`DELETE FROM erp.stok_hareket WHERE evrak_id = ${id} RETURNING depo_id AS "depoId", urun_id AS "urunId"`;
      await tx`UPDATE erp.stok_evrak SET tarih = ${g.tarih ?? onceki.tarih}, depo_id = ${g.depoId}, hedef_depo_id = ${g.hedefDepoId ?? null},
        belge_no = ${g.belgeNo ?? null}, aciklama = ${g.aciklama ?? null}, guncelleme_zamani = now() WHERE id = ${id}`;
      await evrakSatirlariniYaz(tx, yetki, firmaId, id, g);
      await eksiStokDenetle(tx, eski as never);
      await kaynakFisiniSil(tx, firmaId, 'stok', id);
      await otomatikMuhasebe(tx, yetki, firmaId, 'stok', id);
      const sonraki = await evrakOku(tx, firmaId, id);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'stok_evrak', kayitId: id, onceki, sonraki, olay: 'StokEvrakiDegisti' });
      return sonraki;
    });
  });

  app.delete('/firmalar/:firmaId/stok/evraklar/:id', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    await app.baglamla(istek, async (tx) => {
      const onceki = await evrakOku(tx, firmaId, id);
      const eski = await tx`DELETE FROM erp.stok_hareket WHERE evrak_id = ${id} RETURNING depo_id AS "depoId", urun_id AS "urunId"`;
      for (const c of eski) await tx`SELECT pg_advisory_xact_lock(hashtextextended(${c.depoId + ':' + c.urunId}, 0))`;
      await eksiStokDenetle(tx, eski as never);
      await kaynakFisiniSil(tx, firmaId, 'stok', id);
      await tx`DELETE FROM erp.stok_evrak WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'stok_evrak', kayitId: id, onceki, olay: 'StokEvrakiSilindi' });
    });
    return yanit.status(204).send();
  });

  // ------------------------------------------------------------ Ekstreler
  const ekstreSorgu = z.object({ baslangic: tarihAlani, bitis: tarihAlani, depoId: z.preprocess(bos, z.string().uuid().optional()) });

  /** Stok ekstresi: dönem öncesi devir, dönem içi her hareket ve yürüyen bakiye. */
  app.get('/firmalar/:firmaId/urunler/:id/ekstre', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = ekstreSorgu.parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const [urun] = await tx`SELECT id, kod, ad, birim FROM erp.urun WHERE id = ${id}`;
      if (!urun) throw bulunamadi('Ürün');
      const gun = tx`(h.tarih AT TIME ZONE 'Europe/Istanbul')::date`;
      const depoF = q.depoId ? tx`AND h.depo_id = ${q.depoId}` : tx``;
      const [{ devir }] = q.baslangic ? await tx`SELECT coalesce(sum(h.yon * h.miktar), 0)::float8 AS devir FROM erp.stok_hareket h
        WHERE h.firma_id = ${firmaId} AND h.urun_id = ${id} ${depoF} AND ${gun} < ${q.baslangic}` : [{ devir: 0 }];
      const satirlar = await tx`
        SELECT h.id, ${gun}::text AS tarih, h.tur, h.yon, h.miktar::float8 AS miktar, h.birim_maliyet::float8 AS "birimMaliyet",
               h.belge_no AS "belgeNo", h.aciklama, d.ad AS "depoAdi", h.depo_id AS "depoId",
               h.evrak_id AS "evrakId", e.no AS "evrakNo", h.siparis_id AS "siparisId", sp.no AS "siparisNo",
               h.sevkiyat_id AS "sevkiyatId", coalesce(sv.irsaliye_no, sv.no) AS "sevkiyatNo"
        FROM erp.stok_hareket h JOIN erp.depo d ON d.id = h.depo_id
        LEFT JOIN erp.stok_evrak e ON e.id = h.evrak_id
        LEFT JOIN erp.siparis sp ON sp.id = h.siparis_id
        LEFT JOIN erp.sevkiyat sv ON sv.id = h.sevkiyat_id
        WHERE h.firma_id = ${firmaId} AND h.urun_id = ${id} ${depoF}
          ${q.baslangic ? tx`AND ${gun} >= ${q.baslangic}` : tx``}
          ${q.bitis ? tx`AND ${gun} <= ${q.bitis}` : tx``}
        ORDER BY h.tarih, h.olusturma_zamani, h.id
        LIMIT 5000`;
      let bakiye = devir as number;
      let toplamGiris = 0; let toplamCikis = 0;
      const r4 = (n: number) => Math.round(n * 1000) / 1000;
      const liste = satirlar.map((s) => {
        const giris = s.yon === 1 ? s.miktar : 0; const cikis = s.yon === -1 ? s.miktar : 0;
        toplamGiris += giris; toplamCikis += cikis; bakiye = r4(bakiye + giris - cikis);
        return { ...s, giris, cikis, bakiye };
      });
      return { urun, devir, satirlar: liste, toplamGiris: r4(toplamGiris), toplamCikis: r4(toplamCikis), sonBakiye: bakiye };
    });
  });

  /** Cari ekstresi: devreden bakiye, dönem hareketleri ve yürüyen bakiye. */
  app.get('/firmalar/:firmaId/cariler/:id/ekstre', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const q = ekstreSorgu.parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const [cari] = await tx`SELECT id, kod, unvan, tur, vergi_no AS "vergiNo", vergi_dairesi AS "vergiDairesi", adres, il, ilce, telefon
        FROM erp.cari WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!cari) throw bulunamadi('Cari');
      const [{ devir }] = q.baslangic ? await tx`SELECT coalesce(sum(borc - alacak), 0)::float8 AS devir FROM erp.cari_hareket
        WHERE cari_id = ${id} AND tarih < ${q.baslangic}` : [{ devir: 0 }];
      const satirlar = await tx`SELECT h.id, h.tarih::text, h.belge_turu AS "belgeTuru", h.belge_no AS "belgeNo", h.aciklama,
          h.borc::float8 AS borc, h.alacak::float8 AS alacak, h.fatura_id AS "faturaId"
        FROM erp.cari_hareket h WHERE h.cari_id = ${id}
          ${q.baslangic ? tx`AND h.tarih >= ${q.baslangic}` : tx``} ${q.bitis ? tx`AND h.tarih <= ${q.bitis}` : tx``}
        ORDER BY h.tarih, h.olusturma_zamani, h.id`;
      let bakiye = devir as number; let toplamBorc = 0; let toplamAlacak = 0;
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const liste = satirlar.map((s) => {
        toplamBorc += s.borc; toplamAlacak += s.alacak; bakiye = r2(bakiye + s.borc - s.alacak);
        return { ...s, bakiye };
      });
      return { cari, devir, satirlar: liste, toplamBorc: r2(toplamBorc), toplamAlacak: r2(toplamAlacak), sonBakiye: bakiye };
    });
  });

  /** Tüm carilerin hareket listesi (süzülebilir). */
  app.get('/firmalar/:firmaId/cari-hareketler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const q = z.object({ cariId: z.preprocess(bos, z.string().uuid().optional()), belgeTuru: z.preprocess(bos, z.string().optional()),
      baslangic: tarihAlani, bitis: tarihAlani, ara: z.preprocess(bos, z.string().trim().max(50).optional()) }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT h.id, h.tarih::text, h.belge_turu AS "belgeTuru", h.belge_no AS "belgeNo", h.aciklama,
             h.borc::float8 AS borc, h.alacak::float8 AS alacak, h.fatura_id AS "faturaId",
             c.id AS "cariId", c.kod AS "cariKod", c.unvan AS "cariUnvan"
      FROM erp.cari_hareket h JOIN erp.cari c ON c.id = h.cari_id
      WHERE h.firma_id = ${firmaId}
        ${q.cariId ? tx`AND h.cari_id = ${q.cariId}` : tx``}
        ${q.belgeTuru ? tx`AND h.belge_turu = ${q.belgeTuru}` : tx``}
        ${q.baslangic ? tx`AND h.tarih >= ${q.baslangic}` : tx``}
        ${q.bitis ? tx`AND h.tarih <= ${q.bitis}` : tx``}
        ${q.ara ? tx`AND (c.unvan ILIKE ${'%' + q.ara + '%'} OR h.belge_no ILIKE ${'%' + q.ara + '%'} OR h.aciklama ILIKE ${'%' + q.ara + '%'})` : tx``}
      ORDER BY h.tarih DESC, h.olusturma_zamani DESC
      LIMIT 1000`);
  });

  // ------------------------------------------------------------ Stok kartı silme
  /** Hareketi olmayan stok kartı silinir. Sipariş, fatura, reçete gibi bağlantılar da silmeyi engeller. */
  app.delete('/firmalar/:firmaId/urunler/:id', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    await app.baglamla(istek, async (tx) => {
      const [u] = await tx`SELECT id, kod, ad, firma_id, ortak FROM erp.urun WHERE id = ${id}`;
      if (!u) throw bulunamadi('Ürün');
      if (u.firma_id !== firmaId) throw new IsHatasi(403, 'yasak', 'Merkezin ortak kartını yalnızca merkez silebilir.');
      const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.stok_hareket WHERE urun_id = ${id}`;
      if (n > 0) throw new IsHatasi(409, 'kullaniliyor', `${u.kod} kartında ${n} stok hareketi var; silinemez. Kartı pasife alabilirsiniz.`);
      const [b] = await tx`SELECT
          EXISTS (SELECT 1 FROM erp.siparis_satir WHERE urun_id = ${id}) AS siparis,
          EXISTS (SELECT 1 FROM erp.urun_bilesen WHERE bilesen_id = ${id}) AS recete`;
      if (b.siparis) throw new IsHatasi(409, 'kullaniliyor', `${u.kod} siparişlerde geçtiği için silinemez. Kartı pasife alabilirsiniz.`);
      if (b.recete) throw new IsHatasi(409, 'kullaniliyor', `${u.kod} başka bir kartın reçetesinde (karma koli) kullanılıyor; önce oradan çıkarın.`);
      const silinen = await tx`DELETE FROM erp.urun WHERE id = ${id} RETURNING id`;
      if (!silinen.length) throw new IsHatasi(403, 'yasak', 'Bu kartı silme yetkiniz yok.');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'urun', kayitId: id, onceki: { kod: u.kod, ad: u.ad }, olay: 'UrunSilindi' });
    });
    return yanit.status(204).send();
  });

  // ------------------------------------------------------------ Pasife alma
  /** Hareketi olmayan ya da tüm depolarda bakiyesi sıfırlanmış stok pasife alınabilir. */
  app.post('/firmalar/:firmaId/urunler/:id/aktiflik', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const { aktif } = z.object({ aktif: z.boolean() }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'urun:' + id}, 0))`;
      const [u] = await tx`SELECT id, kod, ad, firma_id, aktif FROM erp.urun WHERE id = ${id} AND (firma_id = ${firmaId} OR ortak)`;
      if (!u) throw bulunamadi('Ürün');
      if (u.firma_id !== firmaId) throw new IsHatasi(403, 'yasak', 'Merkezin ortak kartını yalnızca merkez pasife alabilir.');
      if (u.aktif === aktif) return { id, aktif };
      if (!aktif) await pasifEngeli(tx, id, u.kod);
      await tx`UPDATE erp.urun SET aktif = ${aktif}, guncelleme = clock_timestamp() WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'urun', kayitId: id,
        onceki: { aktif: u.aktif }, sonraki: { aktif }, olay: aktif ? 'UrunAktifEdildi' : 'UrunPasifeAlindi' });
      return { id, aktif };
    });
  });
}

/** Stokta miktar kalan kart pasife alınamaz; önce stok fişiyle sıfırlanmalı. */
export async function pasifEngeli(tx: TxSql, urunId: string, kod: string) {
  const kalan = await tx`
    SELECT d.ad, sum(h.yon * h.miktar)::float8 AS miktar
    FROM erp.stok_hareket h JOIN erp.depo d ON d.id = h.depo_id
    WHERE h.urun_id = ${urunId} GROUP BY d.ad HAVING round(sum(h.yon * h.miktar), 3) <> 0 ORDER BY d.ad`;
  if (kalan.length) {
    const liste = kalan.map((x) => `${x.ad}: ${new Intl.NumberFormat('tr-TR').format(x.miktar)}`).join(', ');
    throw new IsHatasi(409, 'stok_var', `${kod} stokta miktar varken pasife alınamaz (${liste}). Önce çıkış ya da sayım fişiyle sıfıra çekin.`);
  }
}
