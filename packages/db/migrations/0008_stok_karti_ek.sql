-- Stok kartına boyutlu malzeme (varyant), karma koli / reçete, e-ticaret ve dökümanlar.

-- Boyut tanımları: [{"ad": "Renk", "degerler": ["Kırmızı", "Mavi"]}, ...]
-- E-ticaret: {"yayinda": true, "baslik": "...", "aciklama": "...", "url": "...", ...}
ALTER TABLE erp.urun
  ADD COLUMN boyutlar jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN eticaret jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ---------------------------------------------------------------- Varyantlar
CREATE TABLE erp.urun_varyant (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id    uuid NOT NULL REFERENCES erp.firma(id),
  urun_id     uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  kod         text NOT NULL CHECK (length(kod) BETWEEN 1 AND 50),
  ozellikler  jsonb NOT NULL,           -- {"Renk": "Kırmızı", "Beden": "M"}
  barkod      text,
  fiyat_farki numeric(18,4) NOT NULL DEFAULT 0,
  aktif       boolean NOT NULL DEFAULT true,
  UNIQUE (urun_id, kod)
);
CREATE UNIQUE INDEX urun_varyant_barkod ON erp.urun_varyant (firma_id, barkod) WHERE barkod IS NOT NULL;

-- ---------------------------------------------------------------- Karma koli / reçete
-- 1 ana birim ürün = bileşenlerin toplamı (menü, set, karma koli).
CREATE TABLE erp.urun_bilesen (
  urun_id    uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  bilesen_id uuid NOT NULL REFERENCES erp.urun(id),
  miktar     numeric(18,4) NOT NULL CHECK (miktar > 0),
  sira       int NOT NULL DEFAULT 0,
  PRIMARY KEY (urun_id, bilesen_id),
  CHECK (urun_id <> bilesen_id)
);

-- ---------------------------------------------------------------- Dökümanlar
-- Ürün fotoğrafı, teknik föy, analiz raporu, sertifika… Merkezin "ortak"
-- işaretlediği dökümanları tüm ağ görür.
CREATE TABLE erp.urun_dokuman (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  urun_id          uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  ortak            boolean NOT NULL DEFAULT false,
  ad               text NOT NULL CHECK (length(ad) BETWEEN 1 AND 200),
  tur              text NOT NULL,
  boyut            int NOT NULL CHECK (boyut BETWEEN 1 AND 5242880),
  kapak            boolean NOT NULL DEFAULT false,
  icerik           bytea NOT NULL,
  olusturan        uuid NOT NULL REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.urun_dokuman (urun_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.urun_varyant, erp.urun_bilesen, erp.urun_dokuman TO erp_app;
ALTER TABLE erp.urun_varyant ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_bilesen ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_dokuman ENABLE ROW LEVEL SECURITY;

-- Varyant ve bileşen ürüne aittir: ürünü gören görür, düzenleyen yazar.
CREATE POLICY urun_varyant_oku ON erp.urun_varyant FOR SELECT
  USING (EXISTS (SELECT 1 FROM erp.urun u WHERE u.id = urun_id));
CREATE POLICY urun_varyant_yaz ON erp.urun_varyant FOR ALL
  USING (erp.urun_duzenlenebilir(urun_id))
  WITH CHECK (erp.urun_duzenlenebilir(urun_id)
              AND firma_id = (SELECT u.firma_id FROM erp.urun u WHERE u.id = urun_id));
CREATE POLICY urun_bilesen_oku ON erp.urun_bilesen FOR SELECT
  USING (EXISTS (SELECT 1 FROM erp.urun u WHERE u.id = urun_id));
CREATE POLICY urun_bilesen_yaz ON erp.urun_bilesen FOR ALL
  USING (erp.urun_duzenlenebilir(urun_id)) WITH CHECK (erp.urun_duzenlenebilir(urun_id));

CREATE POLICY urun_dokuman_oku ON erp.urun_dokuman FOR SELECT
  USING (ag_id = erp.baglam_ag_id() AND (firma_id = ANY (erp.baglam_firma_idler()) OR ortak));
CREATE POLICY urun_dokuman_yaz ON erp.urun_dokuman FOR ALL
  USING (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler())
         AND (NOT ortak OR erp.baglam_merkez_yetkili()))
  WITH CHECK (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler())
              AND (NOT ortak OR erp.baglam_merkez_yetkili()));
