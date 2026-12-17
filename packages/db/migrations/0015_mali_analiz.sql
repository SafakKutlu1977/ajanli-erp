-- Mali analiz raporunda elle girilen kalemler (kasa, banka, çek/senet, vergi, SGK vb.).
-- Otomatik hesaplanan kalemlere girilen tutar düzeltme olarak eklenir. Kalem kodları @erp/ortak MALI_ANALIZ_KALEMLERI.

CREATE TABLE erp.mali_analiz_kalem (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id           uuid NOT NULL REFERENCES erp.firma(id),
  kod                text NOT NULL CHECK (kod ~ '^[a-z_]{2,40}$'),
  tutar              numeric(18,2) NOT NULL,
  aciklama           text CHECK (length(aciklama) <= 200),
  guncelleyen        uuid REFERENCES erp.kullanici(id),
  guncelleme_zamani  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.mali_analiz_kalem TO erp_app;
ALTER TABLE erp.mali_analiz_kalem ENABLE ROW LEVEL SECURITY;
CREATE POLICY mali_analiz_kalem_tum ON erp.mali_analiz_kalem FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
