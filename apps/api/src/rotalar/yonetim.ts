import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { karlilikAraligi, urunKarliligi, yonetimOzeti, type YonetimOzeti } from '@erp/ortak';
import { firmaIzniGerekli, izinVarMi } from '../yetki.js';
import { envanterGetir, envanterSorgusu } from './envanter.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

/** Bir firmanın yönetim özeti. Stok değeri yalnızca stok okuma izni varsa hesaplanır. */
export async function ozetHesapla(tx: TxSql, firmaId: string, bugun: string, stokIzni: boolean): Promise<YonetimOzeti> {
  const yilBasi = `${Number(bugun.slice(0, 4)) - 1}-12-01`; // geçen ayı da kapsasın
  const cariler = await tx`
    SELECT c.id, c.kod, c.unvan, c.tur, c.risk_limiti::float8 AS "riskLimiti",
           coalesce(b.borc, 0)::float8 AS borc, coalesce(b.alacak, 0)::float8 AS alacak
    FROM erp.cari c LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id
    WHERE c.firma_id = ${firmaId}`;
  const cariHareketler = await tx`
    SELECT cari_id AS "cariId", tarih::text, belge_turu AS "belgeTuru", borc::float8 AS borc, alacak::float8 AS alacak
    FROM erp.cari_hareket WHERE firma_id = ${firmaId}`;
  const faturalar = await tx`
    SELECT yon, tip, tarih::text, ara_toplam::float8 AS "araToplam", durum
    FROM erp.fatura WHERE firma_id = ${firmaId} AND (tarih >= ${yilBasi} OR durum IN ('hata', 'red', 'gonderiliyor'))`;
  const siparisSatirlari = await tx`
    SELECT s.id AS "siparisId", s.tur, s.durum, s.teslim_tarihi::text AS "teslimTarihi",
           ss.tutar::float8 AS tutar, ss.miktar::float8 AS miktar, ss.teslim_miktar::float8 AS "teslimMiktar"
    FROM erp.siparis s JOIN erp.siparis_satir ss ON ss.siparis_id = s.id
    WHERE s.firma_id = ${firmaId} AND s.durum IN ('onaylandi', 'kismi')`;
  const sevkiyat = await tx`SELECT durum FROM erp.sevkiyat WHERE firma_id = ${firmaId} AND durum IN ('planlandi', 'toplandi', 'yolda')`;
  let stok = null;
  if (stokIzni) {
    const env = await envanterGetir(tx, firmaId, envanterSorgusu.parse({ tarih: bugun, maliyet: 'ortalama' }));
    const [k] = await tx`
      SELECT count(*) FILTER (WHERE u.kritik_stok > 0 AND b.miktar <= u.kritik_stok)::int AS kritik,
             count(*) FILTER (WHERE b.miktar < 0)::int AS eksi
      FROM erp.stok_bakiye b JOIN erp.urun u ON u.id = b.urun_id WHERE b.firma_id = ${firmaId} AND u.aktif`;
    stok = { deger: env.toplam.ortalamaTutar, kalem: env.satirlar.filter((s) => s.miktar !== 0).length, kritik: k.kritik, eksi: k.eksi };
  }
  return yonetimOzeti({
    bugun, cariler: cariler as never, cariHareketler: cariHareketler as never, faturalar: faturalar as never,
    siparisSatirlari: siparisSatirlari as never, sevkiyatDurumlari: sevkiyat.map((s) => s.durum), stok,
  });
}

const karlilikSorgusu = z.object({
  donem: z.enum(['buAy', 'gecenAy', 'son3Ay', 'buYil']).default('buAy'),
  depoId: z.preprocess((v) => (v === '' ? undefined : v), z.string().uuid().optional()),
});

export async function yonetimRotalari(app: FastifyInstance): Promise<void> {
  /**
   * Ürün kârlılığı: dönemdeki satış faturası satırları (iade düşülür, alt birim ana birime çevrilir)
   * ve ortalama alış maliyetiyle kâr. Depo seçilirse yalnızca o deponun siparişlerinden kesilen faturalar sayılır.
   */
  app.get('/firmalar/:firmaId/yonetim/karlilik', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = karlilikSorgusu.parse(istek.query);
    const bugun = bugunIst();
    const { baslangic, bitis } = karlilikAraligi(bugun, q.donem);
    return app.baglamla(istek, async (tx) => {
      const satislar = await tx`
        SELECT fs.urun_id AS "urunId",
               (CASE WHEN f.tip = 'IADE' THEN -1 ELSE 1 END * fs.miktar * coalesce(ub.carpan, 1))::float8 AS miktar,
               (CASE WHEN f.tip = 'IADE' THEN -1 ELSE 1 END * fs.tutar)::float8 AS tutar
        FROM erp.fatura f
        JOIN erp.fatura_satir fs ON fs.fatura_id = f.id
        JOIN erp.urun u ON u.id = fs.urun_id
        LEFT JOIN erp.urun_birim ub ON ub.urun_id = fs.urun_id AND ub.birim = fs.birim AND fs.birim <> u.birim
        ${q.depoId ? tx`JOIN erp.siparis s ON s.id = f.siparis_id AND s.depo_id = ${q.depoId}` : tx``}
        WHERE f.firma_id = ${firmaId} AND f.yon = 'satis' AND f.durum <> 'iptal' AND f.tarih BETWEEN ${baslangic} AND ${bitis}`;
      const env = await envanterGetir(tx, firmaId, envanterSorgusu.parse({ tarih: bitis, maliyet: 'ortalama', aktiflik: 'tumu', depoId: q.depoId }));
      const urunler = env.satirlar.map((x) => ({ id: x.urunId, kod: x.kod, ad: x.ad, birim: x.birim, kategori: x.kategori, birimMaliyet: x.ortalama, stok: x.miktar }));
      return urunKarliligi({ bugun, donem: q.donem, satislar: satislar as never, urunler });
    });
  });

  /**
   * Yönetim özeti: alacak/borç toplu listesi, yaşlandırma, dönem karşılaştırması, açık siparişler, stok değeri.
   * Kullanıcı birden çok firmayı görüyorsa her firmanın kısa özeti de döner (franchise ağı karşılaştırması).
   */
  app.get('/firmalar/:firmaId/yonetim/ozet', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const bugun = bugunIst();
    return app.baglamla(istek, async (tx) => {
      const ozet = await ozetHesapla(tx, firmaId, bugun, izinVarMi(yetki, firmaId, 'stok.oku'));
      const digerleri = [...yetki.izinler.keys()].filter((id) => izinVarMi(yetki, id, 'cari.oku'));
      let ag: { firmaId: string; unvan: string; alacak: number; borc: number; fark: number; stokDegeri: number | null; buAySatis: number; netDurum: number }[] = [];
      if (digerleri.length > 1) {
        const firmalar = await tx`SELECT id, unvan FROM erp.firma WHERE id = ANY(${digerleri}) ORDER BY tur, unvan`;
        for (const f of firmalar) {
          const o = f.id === firmaId ? ozet : await ozetHesapla(tx, f.id, bugun, izinVarMi(yetki, f.id, 'stok.oku'));
          ag.push({ firmaId: f.id, unvan: f.unvan, alacak: o.alacaklar.toplam, borc: o.borclar.toplam, fark: o.fark,
            stokDegeri: o.stok?.deger ?? null, buAySatis: o.donem.buAy.satis, netDurum: o.netDurum });
        }
      } else ag = [];
      return { ...ozet, ag };
    });
  });
}
