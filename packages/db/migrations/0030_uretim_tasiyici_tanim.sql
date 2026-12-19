-- Üretim: taşıyıcı tanımları (palet, kasa, koli...) ve üretim kaydının seçilen taşıyıcıya atanması.
-- Açılan taşıyıcı, tanımın darasını ve kapasitesini o anki haliyle saklar (tanım sonradan değişse de geçmiş bozulmaz).

CREATE TABLE erp.uretim_tasiyici_tanim (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id          uuid NOT NULL REFERENCES erp.firma(id),
  kod               text NOT NULL CHECK (length(kod) BETWEEN 1 AND 30),
  ad                text NOT NULL CHECK (length(ad) BETWEEN 2 AND 100),
  tip               text NOT NULL DEFAULT 'palet' CHECK (tip IN ('palet', 'kasa', 'koli', 'sepet', 'diger')),
  dara              numeric(12, 3) NOT NULL DEFAULT 0 CHECK (dara >= 0),
  kapasite_adet     int CHECK (kapasite_adet > 0),
  kapasite_kg       numeric(12, 3) CHECK (kapasite_kg > 0),
  aktif             boolean NOT NULL DEFAULT true,
  aciklama          text CHECK (length(aciklama) <= 500),
  olusturma_zamani  timestamptz NOT NULL DEFAULT now(),
  guncelleme_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);

ALTER TABLE erp.uretim_tasiyici
  ADD COLUMN tanim_id uuid REFERENCES erp.uretim_tasiyici_tanim(id),
  ADD COLUMN dara numeric(12, 3) NOT NULL DEFAULT 0 CHECK (dara >= 0),
  ADD COLUMN kapasite_adet int CHECK (kapasite_adet > 0),
  ADD COLUMN kapasite_kg numeric(12, 3) CHECK (kapasite_kg > 0);

-- Reçetenin varsayılan taşıyıcısı: kayıt girilirken açık taşıyıcı yoksa bu tanımla yenisi açılır.
ALTER TABLE erp.uretim_recete ADD COLUMN tasiyici_tanim_id uuid REFERENCES erp.uretim_tasiyici_tanim(id);

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.uretim_tasiyici_tanim TO erp_app;
ALTER TABLE erp.uretim_tasiyici_tanim ENABLE ROW LEVEL SECURITY;
CREATE POLICY uretim_tasiyici_tanim_tum ON erp.uretim_tasiyici_tanim FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
