-- Fiyat grupları ve stok kartı fiyat bilgileri.
-- Her firma kendi fiyat gruplarını tanımlar (ör. Bayi, Toptan, İndirimli) ve carilere atar.
-- Stok kartında grup bazında, birim ve asgari miktar kırılımlı, tarih aralıklı fiyat girilir.
-- Siparişte fiyat: carinin grubundaki geçerli fiyat → grupsuz (genel) fiyat → kartın varsayılan fiyatı.

CREATE TABLE erp.fiyat_grubu (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id    uuid NOT NULL REFERENCES erp.firma(id),
  kod         text NOT NULL CHECK (length(kod) BETWEEN 1 AND 20),
  ad          text NOT NULL CHECK (length(ad) BETWEEN 1 AND 50),
  tur         text NOT NULL DEFAULT 'satis' CHECK (tur IN ('satis', 'alis')),
  aciklama    text,
  aktif       boolean NOT NULL DEFAULT true,
  UNIQUE (firma_id, kod),
  UNIQUE (firma_id, ad)
);

ALTER TABLE erp.urun_fiyat
  ADD COLUMN fiyat_grubu_id uuid REFERENCES erp.fiyat_grubu(id),
  ADD COLUMN min_miktar numeric(18,3) NOT NULL DEFAULT 1 CHECK (min_miktar > 0);
CREATE INDEX ON erp.urun_fiyat (fiyat_grubu_id);

-- Kartın üst bölümündeki varsayılan fiyatlar; firmaya özeldir (ortak üründe her franchise kendi fiyatını girer).
CREATE TABLE erp.urun_fiyat_ayar (
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  urun_id          uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  satis_fiyati     numeric(18,4) CHECK (satis_fiyati >= 0),
  satis_doviz      text NOT NULL DEFAULT 'TRY' CHECK (satis_doviz IN ('TRY', 'USD', 'EUR')),
  satis_kdv_dahil  boolean NOT NULL DEFAULT false,
  satis_iskonto    numeric(5,2) NOT NULL DEFAULT 0 CHECK (satis_iskonto BETWEEN 0 AND 100),
  alis_fiyati      numeric(18,4) CHECK (alis_fiyati >= 0),
  alis_doviz       text NOT NULL DEFAULT 'TRY' CHECK (alis_doviz IN ('TRY', 'USD', 'EUR')),
  alis_kdv_dahil   boolean NOT NULL DEFAULT false,
  alis_iskonto     numeric(5,2) NOT NULL DEFAULT 0 CHECK (alis_iskonto BETWEEN 0 AND 100),
  hedef_karlilik   numeric(7,2) CHECK (hedef_karlilik >= 0),
  PRIMARY KEY (urun_id, firma_id)
);

ALTER TABLE erp.cari
  ADD COLUMN satis_fiyat_grubu_id uuid REFERENCES erp.fiyat_grubu(id),
  ADD COLUMN alis_fiyat_grubu_id uuid REFERENCES erp.fiyat_grubu(id);

GRANT SELECT, INSERT, UPDATE ON erp.fiyat_grubu TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON erp.urun_fiyat_ayar TO erp_app;
ALTER TABLE erp.fiyat_grubu ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_fiyat_ayar ENABLE ROW LEVEL SECURITY;
CREATE POLICY fiyat_grubu_oku ON erp.fiyat_grubu FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY fiyat_grubu_ekle ON erp.fiyat_grubu FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY fiyat_grubu_guncelle ON erp.fiyat_grubu FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY urun_fiyat_ayar_tum ON erp.urun_fiyat_ayar FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
