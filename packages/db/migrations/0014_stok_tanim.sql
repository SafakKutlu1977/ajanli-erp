-- Stok modülü tanım listeleri (marka, sezon, kategoriler, gider/ÖTV/indirim grupları, fiyat şablonları,
-- ek hizmetler, boyut/asorti, sevkiyat rut/grup/firma, sayım şablonları, yazar, nitelik).
-- Hepsi tek tabloda türüne göre tutulur; türe özgü alanlar "ek" içinde. Türlerin listesi @erp/ortak STOK_TANIM_TURLERI.

CREATE TABLE erp.stok_tanim (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('marka', 'sezon', 'kategori1', 'kategori2', 'kategori3', 'gider_grubu',
                     'otv_grubu', 'indirim_grubu', 'fiyat_sablonu', 'ek_hizmet', 'boyut', 'boyut_grubu', 'asorti',
                     'sevk_rutu', 'sevk_grubu', 'sevk_firmasi', 'sayim_sablonu', 'yazar', 'nitelik')),
  kod              text NOT NULL CHECK (length(kod) BETWEEN 1 AND 20),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 1 AND 100),
  aciklama         text CHECK (length(aciklama) <= 500),
  ek               jsonb NOT NULL DEFAULT '{}'::jsonb,
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, tur, kod)
);
CREATE UNIQUE INDEX stok_tanim_ad_tekil ON erp.stok_tanim (firma_id, tur, lower(ad));

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.stok_tanim TO erp_app;
ALTER TABLE erp.stok_tanim ENABLE ROW LEVEL SECURITY;
CREATE POLICY stok_tanim_tum ON erp.stok_tanim FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Parti (lot) bakiyeleri: lot ve SKT kırılımında depo bazlı kalan miktar.
CREATE VIEW erp.stok_parti_bakiye WITH (security_invoker = true) AS
  SELECT firma_id, depo_id, urun_id, lot_no, skt, sum(yon * miktar) AS miktar,
         min(tarih) AS ilk_tarih, max(tarih) AS son_tarih, count(*) AS hareket_sayisi
  FROM erp.stok_hareket
  WHERE lot_no IS NOT NULL
  GROUP BY firma_id, depo_id, urun_id, lot_no, skt;
GRANT SELECT ON erp.stok_parti_bakiye TO erp_app;
