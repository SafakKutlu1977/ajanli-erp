/**
 * Analiz > Maliyet analizi: satış faturası satırlarının maliyeti, brüt kâr ve marj.
 * Hesap @erp/ortak maliyetAnalizi ile yapılır; yöntem ve paylar firmanın maliyet ayarından gelir.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { TxSql } from '@erp/db';
import { ALIS_HAREKETLERI, MALIYET_YONTEMLERI, VARSAYILAN_MALIYET_AYARI, maliyetAnalizi, maliyetAyariHatasi, type MaliyetAyari } from '@erp/ortak';
import { IsHatasi } from '../hata.js';
import { degisiklikKaydet } from '../kayit.js';
import { firmaIzniGerekli } from '../yetki.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const yontemler = MALIYET_YONTEMLERI.map((y) => y.kod) as [MaliyetAyari['yontem'], ...MaliyetAyari['yontem'][]];

const ayarGirdisi = z.object({
  yontem: z.enum(yontemler),
  receteMaliyeti: z.boolean(),
  firePayi: z.number().min(0).max(100),
  giderPayi: z.number().min(0).max(500),
  maliyetYoksa: z.enum(['standart', 'sonAlis', 'sifir']),
  hedefMarj: z.number().min(0).max(99.99),
  iadeleriDus: z.boolean(),
});
const raporSorgusu = z.object({
  baslangic: z.preprocess(bos, z.string().date().optional()),
  bitis: z.preprocess(bos, z.string().date().optional()),
  /** Ayardaki yöntemin yerine bu raporda kullanılacak yöntem. */
  yontem: z.preprocess(bos, z.enum(yontemler).optional()),
});

async function ayarOku(tx: TxSql, firmaId: string): Promise<MaliyetAyari> {
  const [a] = await tx`SELECT yontem, recete_maliyeti AS "receteMaliyeti", fire_payi::float8 AS "firePayi", gider_payi::float8 AS "giderPayi",
      maliyet_yoksa AS "maliyetYoksa", hedef_marj::float8 AS "hedefMarj", iadeleri_dus AS "iadeleriDus"
    FROM erp.maliyet_ayar WHERE firma_id = ${firmaId}`;
  return a ? (a as unknown as MaliyetAyari) : { ...VARSAYILAN_MALIYET_AYARI };
}

export async function maliyetRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/analiz/maliyet-ayari', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, (tx) => ayarOku(tx, firmaId));
  });

  app.put('/firmalar/:firmaId/analiz/maliyet-ayari', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const g = ayarGirdisi.parse(istek.body);
    const h = maliyetAyariHatasi(g);
    if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
    return app.baglamla(istek, async (tx) => {
      const onceki = await ayarOku(tx, firmaId);
      await tx`INSERT INTO erp.maliyet_ayar (firma_id, yontem, recete_maliyeti, fire_payi, gider_payi, maliyet_yoksa, hedef_marj, iadeleri_dus, guncelleyen)
        VALUES (${firmaId}, ${g.yontem}, ${g.receteMaliyeti}, ${g.firePayi}, ${g.giderPayi}, ${g.maliyetYoksa}, ${g.hedefMarj}, ${g.iadeleriDus}, ${yetki.kullaniciId})
        ON CONFLICT (firma_id) DO UPDATE SET yontem = excluded.yontem, recete_maliyeti = excluded.recete_maliyeti, fire_payi = excluded.fire_payi,
          gider_payi = excluded.gider_payi, maliyet_yoksa = excluded.maliyet_yoksa, hedef_marj = excluded.hedef_marj,
          iadeleri_dus = excluded.iadeleri_dus, guncelleyen = excluded.guncelleyen, guncelleme_zamani = now()`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'maliyet_ayar', kayitId: firmaId, onceki, sonraki: g });
      return ayarOku(tx, firmaId);
    });
  });

  app.get('/firmalar/:firmaId/analiz/maliyet', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = raporSorgusu.parse(istek.query);
    const bitis = q.bitis ?? bugunIst();
    const baslangic = q.baslangic ?? `${bitis.slice(0, 7)}-01`;
    if (baslangic > bitis) throw new IsHatasi(400, 'gecersiz_girdi', 'Başlangıç tarihi bitişten sonra olamaz.');
    return app.baglamla(istek, async (tx) => {
      const ayar = await ayarOku(tx, firmaId);
      if (q.yontem) ayar.yontem = q.yontem;
      const urunler = await tx`
        SELECT u.id, u.kod, u.ad, u.birim, u.kategori1 AS kategori, u.hesap_turu AS "hesapTuru",
               CASE WHEN a.alis_doviz = 'TRY' THEN a.alis_fiyati::float8 END AS standart, a.hedef_karlilik::float8 AS "hedefMarj"
        FROM erp.urun u LEFT JOIN erp.urun_fiyat_ayar a ON a.urun_id = u.id AND a.firma_id = ${firmaId}
        WHERE u.firma_id = ${firmaId} OR u.ortak`;
      const hareketler = await tx`
        SELECT h.urun_id AS "urunId", (h.tarih AT TIME ZONE 'Europe/Istanbul')::date::text AS tarih,
               (extract(epoch FROM h.olusturma_zamani) * 1000)::float8 AS sira, h.yon, h.miktar::float8 AS miktar,
               h.birim_maliyet::float8 AS "birimMaliyet", (h.yon = 1 AND h.tur = ANY(${ALIS_HAREKETLERI as unknown as string[]})) AS alis
        FROM erp.stok_hareket h
        WHERE h.firma_id = ${firmaId} AND h.tur <> 'transfer' AND (h.tarih AT TIME ZONE 'Europe/Istanbul')::date <= ${bitis}`;
      const satislar = await tx`
        SELECT f.id AS "faturaId", f.no AS "faturaNo", f.tarih::text, f.cari_id AS "cariId", c.unvan AS "cariAd", fs.urun_id AS "urunId",
               (fs.miktar * coalesce(ub.carpan, 1))::float8 AS miktar, fs.tutar::float8 AS tutar, (f.tip = 'IADE') AS iade
        FROM erp.fatura f
        JOIN erp.fatura_satir fs ON fs.fatura_id = f.id
        JOIN erp.cari c ON c.id = f.cari_id
        JOIN erp.urun u ON u.id = fs.urun_id
        LEFT JOIN erp.urun_birim ub ON ub.urun_id = fs.urun_id AND ub.birim = fs.birim AND fs.birim <> u.birim
        WHERE f.firma_id = ${firmaId} AND f.yon = 'satis' AND f.durum <> 'iptal' AND f.tarih BETWEEN ${baslangic} AND ${bitis}`;
      const bilesenler = await tx`
        SELECT b.urun_id AS "urunId", b.bilesen_id AS "bilesenId", b.miktar::float8 AS miktar
        FROM erp.urun_bilesen b JOIN erp.urun u ON u.id = b.urun_id`;
      return maliyetAnalizi({ baslangic, bitis, ayar, urunler: urunler as never, hareketler: hareketler as never,
        satislar: satislar as never, bilesenler: bilesenler as never });
    });
  });
}
