import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { TxSql } from '@erp/db';
import { envanterHesapla, fiyatCoz, ortalamaBaslangici, ALIS_HAREKETLERI, type EnvanterUrunu } from '@erp/ortak';
import { bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const metin = z.preprocess(bos, z.string().trim().max(100).optional());
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

export const envanterSorgusu = z.object({
  tarih: z.preprocess(bos, z.string().date().optional()),
  depoId: z.preprocess(bos, z.string().uuid().optional()),
  haricDepoId: z.preprocess(bos, z.string().uuid().optional()),
  depoGruplu: z.preprocess((v) => v === 'true' || v === '1' || v === true, z.boolean()).default(false),
  maliyet: z.preprocess(bos, z.enum(['ortalama', 'sonAlis', 'ikisi']).default('ikisi')),
  ortalamaDonemi: z.preprocess(bos, z.enum(['3a', '6a', '1y', 'tum']).default('1y')),
  ortalamaYoksaSonAlis: z.preprocess((v) => v !== 'false' && v !== '0' && v !== false, z.boolean()).default(true),
  /** 'genel' genel satış fiyatı; uuid o fiyat grubunun fiyatı; boşsa fiyat sütunu yok. */
  fiyatGrubu: z.preprocess(bos, z.union([z.literal('genel'), z.string().uuid()]).optional()),
  bakiye: z.preprocess(bos, z.enum(['tumu', 'sifirOlmayan', 'pozitif', 'negatif', 'sifir']).default('tumu')),
  aktiflik: z.preprocess(bos, z.enum(['aktif', 'pasif', 'tumu']).default('aktif')),
  kodBas: metin, kodBit: metin, hesapTuru: metin, kategori: metin, marka: metin, ara: metin,
  siralama: z.preprocess(bos, z.enum(['kod', 'ad', 'miktar', 'tutar']).default('kod')),
});

/** Envanter hesabı; yönetim özeti de stok değeri için kullanır. */
export async function envanterGetir(tx: TxSql, firmaId: string, q: z.infer<typeof envanterSorgusu>) {
  const tarih = q.tarih ?? bugunIst();
  const ortBas = ortalamaBaslangici(tarih, q.ortalamaDonemi);
  const gun = tx`(h.tarih AT TIME ZONE 'Europe/Istanbul')::date`;
  let grupAdi: string | null = null;
  if (q.fiyatGrubu && q.fiyatGrubu !== 'genel') {
    const [g] = await tx`SELECT ad FROM erp.fiyat_grubu WHERE id = ${q.fiyatGrubu} AND firma_id = ${firmaId} AND tur = 'satis'`;
    if (!g) throw bulunamadi('Fiyat grubu');
    grupAdi = g.ad;
  }
  const urunSatirlari = await tx`
    SELECT u.id, u.kod, u.ad, u.birim, u.aktif, u.hesap_turu AS "hesapTuru", u.kategori1 AS kategori, u.marka, u.kdv_orani AS "kdvOrani"
    FROM erp.urun u WHERE u.firma_id = ${firmaId} OR u.ortak`;
  const depolar = await tx`SELECT id, kod, ad FROM erp.depo WHERE firma_id = ${firmaId}`;
  const miktarlar = await tx`
    SELECT h.urun_id AS "urunId", ${q.depoGruplu ? tx`h.depo_id` : tx`NULL::uuid`} AS "depoId", sum(h.yon * h.miktar)::float8 AS miktar
    FROM erp.stok_hareket h
    WHERE h.firma_id = ${firmaId} AND ${gun} <= ${tarih}
      ${q.depoId ? tx`AND h.depo_id = ${q.depoId}` : tx``}
      ${q.haricDepoId ? tx`AND h.depo_id <> ${q.haricDepoId}` : tx``}
    GROUP BY 1, 2`;
  const maliyetler = await tx`
    WITH alis AS (
      SELECT h.urun_id, h.miktar, h.birim_maliyet, h.tarih, h.olusturma_zamani, ${gun} AS gun
      FROM erp.stok_hareket h
      WHERE h.firma_id = ${firmaId} AND h.tur = ANY(${ALIS_HAREKETLERI as unknown as string[]}) AND h.yon = 1
        AND h.birim_maliyet IS NOT NULL AND ${gun} <= ${tarih}
    ), son AS (
      SELECT DISTINCT ON (urun_id) urun_id, birim_maliyet FROM alis ORDER BY urun_id, tarih DESC, olusturma_zamani DESC
    )
    SELECT a.urun_id AS "urunId",
      coalesce(sum(a.miktar) FILTER (WHERE ${ortBas}::date IS NULL OR a.gun >= ${ortBas}::date), 0)::float8 AS "girisMiktar",
      coalesce(sum(a.miktar * a.birim_maliyet) FILTER (WHERE ${ortBas}::date IS NULL OR a.gun >= ${ortBas}::date), 0)::float8 AS "girisTutar",
      max(s.birim_maliyet)::float8 AS "sonAlis"
    FROM alis a JOIN son s ON s.urun_id = a.urun_id GROUP BY a.urun_id`;

  const urunler: EnvanterUrunu[] = urunSatirlari.map((u) => ({ id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, aktif: u.aktif,
    hesapTuru: u.hesapTuru, kategori: u.kategori, marka: u.marka }));
  if (q.fiyatGrubu) {
    const fiyatlar = await tx`SELECT urun_id AS "urunId", tur, fiyat_grubu_id AS "fiyatGrubuId", birim, min_miktar::float8 AS "minMiktar",
        fiyat::float8 AS fiyat, para_birimi AS "paraBirimi", kdv_dahil AS "kdvDahil", baslangic::text, bitis::text
      FROM erp.urun_fiyat WHERE firma_id = ${firmaId} AND tur = 'satis'`;
    const ayarlar = await tx`SELECT urun_id AS "urunId", satis_fiyati::float8 AS fiyat, satis_doviz AS "paraBirimi",
        satis_kdv_dahil AS "kdvDahil", satis_iskonto::float8 AS iskonto
      FROM erp.urun_fiyat_ayar WHERE firma_id = ${firmaId}`;
    const ayar = new Map(ayarlar.map((a) => [a.urunId, a]));
    urunler.forEach((u, i) => {
      const sonuc = fiyatCoz(fiyatlar.filter((f) => f.urunId === u.id) as never, {
        tur: 'satis', fiyatGrubuId: q.fiyatGrubu === 'genel' ? null : q.fiyatGrubu, birim: u.birim, miktar: 1, tarih,
        kdvOrani: urunSatirlari[i].kdvOrani,
      }, (ayar.get(u.id) as never) ?? null);
      u.satisFiyati = sonuc && sonuc.paraBirimi === 'TRY' ? Math.round(sonuc.birimFiyat * (1 - sonuc.iskontoOrani / 100) * 10000) / 10000 : null;
    });
  }
  const sonuc = envanterHesapla({
    urunler, miktarlar: miktarlar as never, maliyetler: maliyetler as never,
    depoAdlari: Object.fromEntries(depolar.map((d) => [d.id, d.ad])), secenekler: { ...q, tarih },
  });
  return { tarih, ortalamaBaslangici: ortBas, fiyatGrubuAdi: q.fiyatGrubu === 'genel' ? 'Genel fiyat' : grupAdi, ...sonuc };
}

export async function envanterRotalari(app: FastifyInstance): Promise<void> {
  /** Stok envanter raporu: seçilen tarihteki miktar, ortalama ve son alış maliyetiyle değer. */
  app.get('/firmalar/:firmaId/raporlar/stok-envanteri', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = envanterSorgusu.parse(istek.query);
    return app.baglamla(istek, (tx) => envanterGetir(tx, firmaId, q));
  });
}
