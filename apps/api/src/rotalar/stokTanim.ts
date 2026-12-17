/**
 * Stok > Tanımlar listeleri, parti (lot) listesi, fiyat listeleri, stok eşleştirme ve toplu malzeme güncelleme.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { STOK_TANIM_TURLERI, STOK_TANIM_TUR_ADLARI, tanimEkiniDogrula, type StokTanimTuru } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const turSemasi = z.enum(STOK_TANIM_TUR_ADLARI as [StokTanimTuru, ...StokTanimTuru[]]);

const tanimGirdisi = z.object({
  tur: turSemasi,
  kod: z.string().trim().min(1).max(20),
  ad: z.string().trim().min(1).max(100),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  ek: z.record(z.union([z.string(), z.number(), z.null()])).optional(),
  aktif: z.boolean().default(true),
});

/** Türün stok kartındaki karşılığı (yalnızca sabit sütun adları). */
const URUN_SUTUNU = { marka: 'marka', kategori1: 'kategori1', kategori2: 'kategori2', kategori3: 'kategori3' } as const;
const urunSutunu = (tur: StokTanimTuru): string | undefined => (STOK_TANIM_TURLERI[tur] as { urunAlani?: keyof typeof URUN_SUTUNU }).urunAlani;

const TOPLU_ALANLAR = {
  marka: 'marka', kategori1: 'kategori1', kategori2: 'kategori2', kategori3: 'kategori3', rafReyon: 'raf_reyon',
  hesapTuru: 'hesap_turu', kdvOrani: 'kdv_orani', alisKdv: 'alis_kdv', kritikStok: 'kritik_stok', aktif: 'aktif',
} as const;
const kdv = z.union([z.literal(0), z.literal(1), z.literal(10), z.literal(20)]);
const metinAlan = z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(100).nullable());
const topluGirdi = z.object({
  urunIdler: z.array(z.string().uuid()).min(1).max(1000),
  alanlar: z.object({
    marka: metinAlan.optional(), kategori1: metinAlan.optional(), kategori2: metinAlan.optional(), kategori3: metinAlan.optional(),
    rafReyon: metinAlan.optional(),
    hesapTuru: z.enum(['ticari_mal', 'hammadde', 'yari_mamul', 'mamul', 'sarf', 'hizmet', 'demirbas']).optional(),
    kdvOrani: kdv.optional(), alisKdv: kdv.optional(),
    kritikStok: z.number().min(0).max(1e12).optional(),
    aktif: z.boolean().optional(),
  }).refine((a) => Object.values(a).some((v) => v !== undefined), 'Değiştirilecek en az bir alan seçin.'),
});

export async function stokTanimRotalari(app: FastifyInstance): Promise<void> {
  // ------------------------------------------------------------ Tanım listeleri
  app.get('/firmalar/:firmaId/stok-tanimlari', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const { tur } = z.object({ tur: turSemasi }).parse(istek.query);
    const sutun = urunSutunu(tur);
    return app.baglamla(istek, async (tx) => {
      const kayitlar = await tx`SELECT t.id, t.tur, t.kod, t.ad, t.aciklama, t.ek, t.aktif,
          ${sutun ? tx`(SELECT count(*)::int FROM erp.urun u WHERE (u.firma_id = ${firmaId} OR u.ortak) AND lower(u.${tx(sutun)}) = lower(t.ad))` : tx`NULL::int`} AS "kullanim"
        FROM erp.stok_tanim t WHERE t.firma_id = ${firmaId} AND t.tur = ${tur} ORDER BY t.aktif DESC, t.kod`;
      // Kartlarda yazılmış ama listede olmayan değerler: listeye tek tıkla aktarılabilir.
      const tanimsiz = sutun ? await tx`SELECT u.${tx(sutun)} AS ad, count(*)::int AS sayi FROM erp.urun u
          WHERE (u.firma_id = ${firmaId} OR u.ortak) AND u.${tx(sutun)} IS NOT NULL AND u.${tx(sutun)} <> ''
            AND NOT EXISTS (SELECT 1 FROM erp.stok_tanim t WHERE t.firma_id = ${firmaId} AND t.tur = ${tur} AND lower(t.ad) = lower(u.${tx(sutun)}))
          GROUP BY 1 ORDER BY 1` : [];
      return { kayitlar, tanimsiz };
    });
  });

  const tanimYaz = async (istek: Parameters<typeof app.baglamla>[0], firmaId: string, id?: string) => {
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = tanimGirdisi.parse(istek.body);
    const { ek, hata } = tanimEkiniDogrula(g.tur, g.ek ?? undefined);
    if (hata) throw new IsHatasi(400, 'gecersiz', hata);
    return app.baglamla(istek, async (tx) => {
      const [cakisan] = await tx`SELECT kod, ad FROM erp.stok_tanim WHERE firma_id = ${firmaId} AND tur = ${g.tur}
        AND (lower(kod) = lower(${g.kod}) OR lower(ad) = lower(${g.ad})) ${id ? tx`AND id <> ${id}` : tx``}`;
      if (cakisan) throw new IsHatasi(409, 'cakisma', `${cakisan.kod} kodlu "${cakisan.ad}" zaten var.`);
      if (!id) {
        const [t] = await tx`INSERT INTO erp.stok_tanim (firma_id, tur, kod, ad, aciklama, ek, aktif)
          VALUES (${firmaId}, ${g.tur}, ${g.kod}, ${g.ad}, ${g.aciklama ?? null}, ${tx.json(ek)}, ${g.aktif})
          RETURNING id, tur, kod, ad, aciklama, ek, aktif`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'stok_tanim', kayitId: t.id, sonraki: t });
        return t;
      }
      const [o] = await tx`SELECT id, tur, kod, ad, aciklama, ek, aktif FROM erp.stok_tanim WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!o) throw bulunamadi('Tanım');
      if (o.tur !== g.tur) throw new IsHatasi(400, 'gecersiz', 'Tanımın türü değiştirilemez.');
      const [t] = await tx`UPDATE erp.stok_tanim SET kod = ${g.kod}, ad = ${g.ad}, aciklama = ${g.aciklama ?? null}, ek = ${tx.json(ek)}, aktif = ${g.aktif}
        WHERE id = ${id} RETURNING id, tur, kod, ad, aciklama, ek, aktif`;
      // Ad değişirse firmanın kendi kartlarındaki değer de yeni ada geçer.
      const sutun = urunSutunu(g.tur);
      if (sutun && o.ad !== g.ad) {
        await tx`UPDATE erp.urun SET ${tx(sutun)} = ${g.ad}, guncelleme = now()
          WHERE firma_id = ${firmaId} AND lower(${tx(sutun)}) = lower(${o.ad}) AND erp.urun_duzenlenebilir(id)`;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'stok_tanim', kayitId: id, onceki: o, sonraki: t });
      return t;
    });
  };
  app.post('/firmalar/:firmaId/stok-tanimlari', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    return yanit.status(201).send(await tanimYaz(istek, firmaId));
  });
  app.put('/firmalar/:firmaId/stok-tanimlari/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    return tanimYaz(istek, firmaId, id);
  });
  app.delete('/firmalar/:firmaId/stok-tanimlari/:id', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    await app.baglamla(istek, async (tx) => {
      const [o] = await tx`SELECT id, tur, kod, ad FROM erp.stok_tanim WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!o) throw bulunamadi('Tanım');
      const sutun = urunSutunu(o.tur);
      if (sutun) {
        const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.urun WHERE (firma_id = ${firmaId} OR ortak) AND lower(${tx(sutun)}) = lower(${o.ad})`;
        if (n > 0) throw new IsHatasi(409, 'kullanimda', `"${o.ad}" ${n} stok kartında kullanılıyor; önce kartlardan kaldırın ya da pasife alın.`);
      }
      await tx`DELETE FROM erp.stok_tanim WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'stok_tanim', kayitId: id, onceki: o });
    });
    return yanit.status(204).send();
  });
  /** Kartlarda kullanılıp listede olmayan değerleri listeye ekler. */
  app.post('/firmalar/:firmaId/stok-tanimlari/aktar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const { tur } = z.object({ tur: turSemasi }).parse(istek.body);
    const sutun = urunSutunu(tur);
    if (!sutun) throw new IsHatasi(400, 'gecersiz', 'Bu liste stok kartlarından aktarılamaz.');
    return app.baglamla(istek, async (tx) => {
      const adlar = await tx`SELECT DISTINCT ON (lower(u.${tx(sutun)})) u.${tx(sutun)} AS ad FROM erp.urun u
        WHERE (u.firma_id = ${firmaId} OR u.ortak) AND u.${tx(sutun)} IS NOT NULL AND u.${tx(sutun)} <> ''
          AND NOT EXISTS (SELECT 1 FROM erp.stok_tanim t WHERE t.firma_id = ${firmaId} AND t.tur = ${tur} AND lower(t.ad) = lower(u.${tx(sutun)}))
        ORDER BY lower(u.${tx(sutun)})`;
      const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.stok_tanim WHERE firma_id = ${firmaId} AND tur = ${tur}`;
      let sira = n;
      for (const { ad } of adlar) {
        let kod = '';
        do { sira += 1; kod = String(sira).padStart(3, '0'); }
        while ((await tx`SELECT 1 FROM erp.stok_tanim WHERE firma_id = ${firmaId} AND tur = ${tur} AND kod = ${kod}`).length);
        const [t] = await tx`INSERT INTO erp.stok_tanim (firma_id, tur, kod, ad) VALUES (${firmaId}, ${tur}, ${kod}, ${String(ad).slice(0, 100)}) RETURNING id`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'stok_tanim', kayitId: t.id, sonraki: { tur, kod, ad } });
      }
      return { eklenen: adlar.length };
    });
  });

  // ------------------------------------------------------------ Partiler
  app.get('/firmalar/:firmaId/stok/partiler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = z.object({ depoId: z.string().uuid().optional(), urunId: z.string().uuid().optional(), bitenler: z.enum(['0', '1']).optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT p.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, p.depo_id AS "depoId", d.ad AS "depoAdi",
             p.lot_no AS "lotNo", p.skt::text, p.miktar::float8 AS miktar, p.ilk_tarih AS "ilkTarih", p.son_tarih AS "sonTarih",
             p.hareket_sayisi::int AS "hareketSayisi",
             CASE WHEN p.skt IS NULL THEN NULL ELSE (p.skt - (now() AT TIME ZONE 'Europe/Istanbul')::date) END AS "kalanGun"
      FROM erp.stok_parti_bakiye p
      JOIN erp.urun u ON u.id = p.urun_id
      JOIN erp.depo d ON d.id = p.depo_id
      WHERE p.firma_id = ${firmaId}
        ${q.depoId ? tx`AND p.depo_id = ${q.depoId}` : tx``}
        ${q.urunId ? tx`AND p.urun_id = ${q.urunId}` : tx``}
        ${q.bitenler === '1' ? tx`` : tx`AND p.miktar <> 0`}
      ORDER BY p.skt NULLS LAST, u.kod, p.lot_no`);
  });

  // ------------------------------------------------------------ Fiyat listesi
  app.get('/firmalar/:firmaId/fiyat-listesi', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const { tur } = z.object({ tur: z.enum(['satis', 'alis']).default('satis') }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT u.id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.aktif,
             ${tur === 'satis' ? tx`u.kdv_orani` : tx`u.alis_kdv`} AS "kdvOrani", u.kategori1, u.marka,
             ${tur === 'satis' ? tx`a.satis_fiyati::float8` : tx`a.alis_fiyati::float8`} AS fiyat,
             coalesce(${tur === 'satis' ? tx`a.satis_doviz` : tx`a.alis_doviz`}, 'TRY') AS "paraBirimi",
             coalesce(${tur === 'satis' ? tx`a.satis_kdv_dahil` : tx`a.alis_kdv_dahil`}, false) AS "kdvDahil",
             coalesce(${tur === 'satis' ? tx`a.satis_iskonto::float8` : tx`a.alis_iskonto::float8`}, 0) AS iskonto,
             coalesce((SELECT json_agg(json_build_object('grup', coalesce(g.ad, 'Genel'), 'birim', f.birim, 'minMiktar', f.min_miktar::float8,
                         'fiyat', f.fiyat::float8, 'paraBirimi', f.para_birimi, 'baslangic', f.baslangic::text, 'bitis', f.bitis::text)
                       ORDER BY g.ad NULLS FIRST, f.min_miktar)
                       FROM erp.urun_fiyat f LEFT JOIN erp.fiyat_grubu g ON g.id = f.fiyat_grubu_id
                       WHERE f.urun_id = u.id AND f.firma_id = ${firmaId} AND f.tur = ${tur}), '[]'::json) AS "grupFiyatlari"
      FROM erp.urun u
      LEFT JOIN erp.urun_fiyat_ayar a ON a.urun_id = u.id AND a.firma_id = ${firmaId}
      WHERE (u.firma_id = ${firmaId} OR u.ortak)
      ORDER BY u.kod`);
  });

  // ------------------------------------------------------------ Stok eşleştirme (tedarikçi kodları)
  app.get('/firmalar/:firmaId/stok-eslestirme', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, async (tx) => {
      const eslesmeler = await tx`
        SELECT t.id, t.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", t.cari_id AS "cariId", c.kod AS "cariKodu", c.unvan AS "cariUnvan",
               t.tedarikci_urun_kodu AS "tedarikciKodu", t.fiyat::float8 AS fiyat, t.tedarik_gun AS "tedarikGun", t.varsayilan
        FROM erp.urun_tedarikci t JOIN erp.urun u ON u.id = t.urun_id JOIN erp.cari c ON c.id = t.cari_id
        WHERE t.firma_id = ${firmaId} ORDER BY c.unvan, u.kod`;
      // Analiz: satın alınan ama tedarikçisi/kodu tanımlı olmayan stoklar.
      const eksikler = await tx`
        SELECT u.id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", c.id AS "cariId", c.unvan AS "cariUnvan", count(*)::int AS "siparisSayisi"
        FROM erp.siparis s JOIN erp.siparis_satir ss ON ss.siparis_id = s.id JOIN erp.urun u ON u.id = ss.urun_id JOIN erp.cari c ON c.id = s.cari_id
        WHERE s.firma_id = ${firmaId} AND s.tur = 'satinalma' AND s.durum <> 'iptal'
          AND NOT EXISTS (SELECT 1 FROM erp.urun_tedarikci t WHERE t.firma_id = ${firmaId} AND t.urun_id = u.id AND t.cari_id = c.id AND t.tedarikci_urun_kodu IS NOT NULL)
        GROUP BY u.id, u.kod, u.ad, c.id, c.unvan ORDER BY count(*) DESC, u.kod`;
      return { eslesmeler, eksikler };
    });
  });

  // ------------------------------------------------------------ Toplu malzeme güncelleme
  app.post('/firmalar/:firmaId/urunler/toplu-guncelle', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = topluGirdi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const uygun = await tx`SELECT id FROM erp.urun WHERE id = ANY (${g.urunIdler}::uuid[]) AND firma_id = ${firmaId} AND erp.urun_duzenlenebilir(id)`;
      const idler = uygun.map((x) => x.id as string);
      const degisen = Object.fromEntries(Object.entries(g.alanlar).filter(([, v]) => v !== undefined)
        .map(([k, v]) => [TOPLU_ALANLAR[k as keyof typeof TOPLU_ALANLAR], v])) as Record<string, unknown>;
      if (idler.length) {
        await tx`UPDATE erp.urun SET ${tx(degisen as never)}, guncelleme = now() WHERE id = ANY (${idler}::uuid[])`;
        for (const id of idler) {
          await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'urun', kayitId: id, sonraki: { toplu: g.alanlar } });
        }
      }
      return { guncellenen: idler.length, atlanan: g.urunIdler.length - idler.length };
    });
  });
}
