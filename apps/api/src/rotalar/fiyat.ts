import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { fiyatCoz, type FiyatSonucu } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

const grupGirdisi = z.object({
  kod: z.string().trim().min(1).max(20),
  ad: z.string().trim().min(1).max(50),
  tur: z.enum(['satis', 'alis']).default('satis'),
  aciklama: z.preprocess(bos, z.string().trim().max(300).optional()),
  aktif: z.boolean().default(true),
});

const GRUP_ALANLARI = `g.id, g.kod, g.ad, g.tur, g.aciklama, g.aktif,
  (SELECT count(*)::int FROM erp.cari c WHERE (CASE g.tur WHEN 'satis' THEN c.satis_fiyat_grubu_id ELSE c.alis_fiyat_grubu_id END) = g.id) AS "cariSayisi",
  (SELECT count(DISTINCT p.urun_id)::int FROM erp.urun_fiyat p WHERE p.fiyat_grubu_id = g.id) AS "urunSayisi"`;

/**
 * Bir ürünün bir cari için fiyatı. Carinin fiyat grubu (satışta satış grubu, alışta alış grubu),
 * kartın fiyat listesi ve varsayılan fiyatından `fiyatCoz` kuralıyla seçilir.
 */
export async function fiyatBul(tx: TxSql, firmaId: string, s: { urunId: string; cariId?: string; tur: 'satis' | 'alis'; birim?: string; miktar?: number; tarih?: string }) {
  const [u] = await tx`SELECT birim, kdv_orani, alis_kdv FROM erp.urun WHERE id = ${s.urunId} AND (firma_id = ${firmaId} OR ortak)`;
  if (!u) throw bulunamadi('Ürün');
  let grupId: string | null = null;
  let grupAdi: string | null = null;
  if (s.cariId) {
    const [c] = await tx`SELECT g.id, g.ad FROM erp.cari c
      LEFT JOIN erp.fiyat_grubu g ON g.id = ${s.tur === 'satis' ? tx`c.satis_fiyat_grubu_id` : tx`c.alis_fiyat_grubu_id`} AND g.aktif
      WHERE c.id = ${s.cariId} AND c.firma_id = ${firmaId}`;
    if (!c) throw bulunamadi('Cari');
    grupId = c.id; grupAdi = c.ad;
  }
  const satirlar = await tx`SELECT tur, fiyat_grubu_id AS "fiyatGrubuId", birim, min_miktar::float8 AS "minMiktar", fiyat::float8 AS fiyat,
      para_birimi AS "paraBirimi", kdv_dahil AS "kdvDahil", baslangic::text, bitis::text
    FROM erp.urun_fiyat WHERE urun_id = ${s.urunId} AND firma_id = ${firmaId} AND tur = ${s.tur}`;
  const [a] = await tx`SELECT satis_fiyati::float8 AS sf, satis_doviz AS sd, satis_kdv_dahil AS sk, satis_iskonto::float8 AS si,
      alis_fiyati::float8 AS af, alis_doviz AS ad, alis_kdv_dahil AS ak, alis_iskonto::float8 AS ai
    FROM erp.urun_fiyat_ayar WHERE urun_id = ${s.urunId} AND firma_id = ${firmaId}`;
  const varsayilan = a ? (s.tur === 'satis'
    ? { fiyat: a.sf, paraBirimi: a.sd, kdvDahil: a.sk, iskonto: a.si }
    : { fiyat: a.af, paraBirimi: a.ad, kdvDahil: a.ak, iskonto: a.ai }) : null;
  const sonuc: FiyatSonucu | null = fiyatCoz(satirlar as never, {
    tur: s.tur, fiyatGrubuId: grupId, birim: s.birim ?? u.birim, miktar: s.miktar ?? 1, tarih: s.tarih ?? bugunIst(),
    kdvOrani: s.tur === 'satis' ? u.kdv_orani : u.alis_kdv,
  }, varsayilan);
  return { sonuc, grupAdi };
}

export async function fiyatRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/fiyat-gruplari', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, (tx) => tx`SELECT ${tx.unsafe(GRUP_ALANLARI)} FROM erp.fiyat_grubu g
      WHERE g.firma_id = ${firmaId} ORDER BY g.tur DESC, g.aktif DESC, g.kod`);
  });

  const grupYaz = async (istek: Parameters<typeof app.baglamla>[0], firmaId: string, id?: string) => {
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = grupGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [cakisan] = await tx`SELECT kod, ad FROM erp.fiyat_grubu WHERE firma_id = ${firmaId}
        AND (lower(kod) = lower(${g.kod}) OR lower(ad) = lower(${g.ad})) ${id ? tx`AND id <> ${id}` : tx``}`;
      if (cakisan) throw new IsHatasi(409, 'cakisma', `${cakisan.kod} kodlu "${cakisan.ad}" grubu zaten var.`);
      let kayitId = id;
      if (id) {
        const [o] = await tx`SELECT tur FROM erp.fiyat_grubu WHERE id = ${id} AND firma_id = ${firmaId}`;
        if (!o) throw bulunamadi('Fiyat grubu');
        if (o.tur !== g.tur) {
          const [{ var: kullanilir }] = await tx`SELECT EXISTS (SELECT 1 FROM erp.urun_fiyat WHERE fiyat_grubu_id = ${id})
            OR EXISTS (SELECT 1 FROM erp.cari WHERE satis_fiyat_grubu_id = ${id} OR alis_fiyat_grubu_id = ${id}) AS var`;
          if (kullanilir) throw new IsHatasi(409, 'cakisma', 'Fiyatı ya da carisi olan grubun türü değiştirilemez.');
        }
        await tx`UPDATE erp.fiyat_grubu SET kod = ${g.kod}, ad = ${g.ad}, tur = ${g.tur}, aciklama = ${g.aciklama ?? null}, aktif = ${g.aktif} WHERE id = ${id}`;
        // Fiyat satırlarında grup adı da tutulur (raporlar ve eski ekranlar için).
        await tx`UPDATE erp.urun_fiyat SET liste = ${g.ad} WHERE fiyat_grubu_id = ${id}`;
      } else {
        [{ id: kayitId }] = await tx`INSERT INTO erp.fiyat_grubu (firma_id, kod, ad, tur, aciklama, aktif)
          VALUES (${firmaId}, ${g.kod}, ${g.ad}, ${g.tur}, ${g.aciklama ?? null}, ${g.aktif}) RETURNING id`;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'fiyat_grubu', kayitId: kayitId!, sonraki: g });
      const [tam] = await tx`SELECT ${tx.unsafe(GRUP_ALANLARI)} FROM erp.fiyat_grubu g WHERE g.id = ${kayitId!}`;
      return tam;
    });
  };
  app.post('/firmalar/:firmaId/fiyat-gruplari', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    return yanit.status(201).send(await grupYaz(istek, firmaId));
  });
  app.put('/firmalar/:firmaId/fiyat-gruplari/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    return grupYaz(istek, firmaId, id);
  });

  /** Grubun carileri: verilen liste grubun tam cari listesi olur (eklenen atanır, çıkarılanın grubu boşalır). */
  app.put('/firmalar/:firmaId/fiyat-gruplari/:id/cariler', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const { cariIdler } = z.object({ cariIdler: z.array(z.string().uuid()).max(5000) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [g] = await tx`SELECT tur, ad FROM erp.fiyat_grubu WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!g) throw bulunamadi('Fiyat grubu');
      const kolon = g.tur === 'satis' ? 'satis_fiyat_grubu_id' : 'alis_fiyat_grubu_id';
      const uygunTur = g.tur === 'satis' ? ['musteri', 'her_ikisi'] : ['tedarikci', 'her_ikisi'];
      const idler = [...new Set(cariIdler)];
      if (idler.length) {
        const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.cari WHERE id = ANY(${idler}::uuid[]) AND firma_id = ${firmaId} AND tur = ANY(${uygunTur})`;
        if (n !== idler.length) throw new IsHatasi(400, 'gecersiz_girdi', g.tur === 'satis' ? 'Satış fiyat grubu yalnızca müşterilere uygulanır.' : 'Alış fiyat grubu yalnızca tedarikçilere uygulanır.');
      }
      const cikan = await tx`UPDATE erp.cari SET ${tx(kolon)} = NULL WHERE firma_id = ${firmaId} AND ${tx(kolon)} = ${id}
        AND NOT (id = ANY(${idler}::uuid[])) RETURNING id`;
      const giren = idler.length ? await tx`UPDATE erp.cari SET ${tx(kolon)} = ${id} WHERE id = ANY(${idler}::uuid[]) AND firma_id = ${firmaId}
        AND ${tx(kolon)} IS DISTINCT FROM ${id} RETURNING id` : [];
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'fiyat_grubu', kayitId: id,
        sonraki: { cariler: idler, eklenen: giren.length, cikarilan: cikan.length }, olay: 'FiyatGrubuCarileriDegisti' });
      return { eklenen: giren.length, cikarilan: cikan.length, toplam: idler.length };
    });
  });

  /**
   * Grubun fiyat listesi: firmanın gördüğü her aktif stok için genel fiyat, kart fiyatı ve bu grubun temel fiyatı
   * (ana birim, 1 ve üstü, tarihsiz). Kademeli ya da tarihli grup fiyatları stok kartında yönetilir; burada sayısı gösterilir.
   */
  app.get('/firmalar/:firmaId/fiyat-gruplari/:id/fiyatlar', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, async (tx) => {
      const [g] = await tx`SELECT id, kod, ad, tur, aktif FROM erp.fiyat_grubu WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!g) throw bulunamadi('Fiyat grubu');
      const satirlar = await tx`
        SELECT u.id AS "urunId", u.kod, u.ad, u.birim, u.kategori1 AS kategori, u.marka,
          (SELECT p.fiyat::float8 FROM erp.urun_fiyat p WHERE p.urun_id = u.id AND p.firma_id = ${firmaId} AND p.tur = ${g.tur}
             AND p.fiyat_grubu_id IS NULL AND p.birim = u.birim AND p.min_miktar <= 1 AND p.para_birimi = 'TRY'
             AND (p.baslangic IS NULL OR p.baslangic <= current_date) AND (p.bitis IS NULL OR p.bitis >= current_date)
           ORDER BY p.baslangic DESC NULLS LAST LIMIT 1) AS "genelFiyat",
          (SELECT CASE WHEN ${g.tur} = 'satis' THEN a.satis_fiyati ELSE a.alis_fiyati END::float8 FROM erp.urun_fiyat_ayar a
           WHERE a.urun_id = u.id AND a.firma_id = ${firmaId}) AS "kartFiyati",
          (SELECT p.fiyat::float8 FROM erp.urun_fiyat p WHERE p.urun_id = u.id AND p.firma_id = ${firmaId} AND p.fiyat_grubu_id = ${id}
             AND p.birim = u.birim AND p.min_miktar = 1 AND p.baslangic IS NULL AND p.bitis IS NULL LIMIT 1) AS "grupFiyati",
          (SELECT count(*)::int FROM erp.urun_fiyat p WHERE p.urun_id = u.id AND p.firma_id = ${firmaId} AND p.fiyat_grubu_id = ${id}
             AND NOT (p.birim = u.birim AND p.min_miktar = 1 AND p.baslangic IS NULL AND p.bitis IS NULL)) AS "digerSatir"
        FROM erp.urun u
        WHERE (u.firma_id = ${firmaId} OR u.ortak) AND u.aktif AND u.hesap_turu <> 'demirbas'
        ORDER BY u.kod`;
      return { grup: g, satirlar };
    });
  });

  /** Grubun temel fiyatlarını toplu yazar; fiyatı boş (null) gelen stokun grup fiyatı silinir. */
  app.put('/firmalar/:firmaId/fiyat-gruplari/:id/fiyatlar', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const { fiyatlar } = z.object({
      fiyatlar: z.array(z.object({ urunId: z.string().uuid(), fiyat: z.number().min(0).max(1e12).nullable() })).min(1).max(5000),
    }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [g] = await tx`SELECT id, ad, tur FROM erp.fiyat_grubu WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!g) throw bulunamadi('Fiyat grubu');
      const idler = [...new Set(fiyatlar.map((f) => f.urunId))];
      const urunler = await tx`SELECT id, birim FROM erp.urun WHERE id = ANY(${idler}::uuid[]) AND (firma_id = ${firmaId} OR ortak)`;
      if (urunler.length !== idler.length) throw bulunamadi('Ürün');
      const birim = new Map(urunler.map((u) => [u.id as string, u.birim as string]));
      let yazilan = 0; let silinen = 0;
      for (const f of fiyatlar) {
        const b = birim.get(f.urunId)!;
        const silindi = await tx`DELETE FROM erp.urun_fiyat WHERE urun_id = ${f.urunId} AND firma_id = ${firmaId} AND fiyat_grubu_id = ${id}
          AND birim = ${b} AND min_miktar = 1 AND baslangic IS NULL AND bitis IS NULL RETURNING id`;
        if (f.fiyat === null) { silinen += silindi.length; continue; }
        await tx`INSERT INTO erp.urun_fiyat (ag_id, firma_id, urun_id, ortak, tur, liste, fiyat_grubu_id, min_miktar, birim, fiyat, para_birimi, kdv_dahil)
          VALUES (${yetki.agId}, ${firmaId}, ${f.urunId}, false, ${g.tur}, ${g.ad}, ${id}, 1, ${b}, ${f.fiyat}, 'TRY', false)`;
        yazilan++;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'fiyat_grubu', kayitId: id, sonraki: { fiyatlar } });
      return { yazilan, silinen };
    });
  });

  /** Tek carinin fiyat grupları (cari kartından). */
  app.put('/firmalar/:firmaId/cariler/:id/fiyat-gruplari', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = z.object({
      satisFiyatGrubuId: z.preprocess(bos, z.string().uuid().nullable().default(null)),
      alisFiyatGrubuId: z.preprocess(bos, z.string().uuid().nullable().default(null)),
    }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT tur FROM erp.cari WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!c) throw bulunamadi('Cari');
      await grupDenetle(tx, firmaId, c.tur, g.satisFiyatGrubuId, g.alisFiyatGrubuId);
      await tx`UPDATE erp.cari SET satis_fiyat_grubu_id = ${g.satisFiyatGrubuId}, alis_fiyat_grubu_id = ${g.alisFiyatGrubuId} WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'cari', kayitId: id, sonraki: g });
      return g;
    });
  });

  app.get('/firmalar/:firmaId/fiyat', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const s = z.object({
      urunId: z.string().uuid(), cariId: z.preprocess(bos, z.string().uuid().optional()),
      tur: z.enum(['satis', 'alis']).default('satis'), birim: z.preprocess(bos, z.string().optional()),
      miktar: z.preprocess(bos, z.coerce.number().positive().optional()), tarih: z.preprocess(bos, z.string().date().optional()),
    }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const { sonuc, grupAdi } = await fiyatBul(tx, firmaId, s);
      return { ...(sonuc ?? { birimFiyat: null }), grupAdi };
    });
  });
}

/** Carinin türüne uygun, firmaya ait gruplar mı? */
export async function grupDenetle(tx: TxSql, firmaId: string, cariTur: string, satis?: string | null, alis?: string | null) {
  for (const [id, tur] of [[satis, 'satis'], [alis, 'alis']] as const) {
    if (!id) continue;
    const [g] = await tx`SELECT tur FROM erp.fiyat_grubu WHERE id = ${id} AND firma_id = ${firmaId}`;
    if (!g) throw bulunamadi('Fiyat grubu');
    if (g.tur !== tur) throw new IsHatasi(400, 'gecersiz_girdi', 'Fiyat grubunun türü uyuşmuyor.');
    if (tur === 'satis' && cariTur === 'tedarikci') throw new IsHatasi(400, 'gecersiz_girdi', 'Tedarikçiye satış fiyat grubu verilemez.');
    if (tur === 'alis' && cariTur === 'musteri') throw new IsHatasi(400, 'gecersiz_girdi', 'Müşteriye alış fiyat grubu verilemez.');
  }
}
