-- Muhasebe modülü: hesap planı, muhasebe bağlantı kodları, genel bağlantılar (firma ayarı),
-- muhasebe fişleri. Fatura, finans, stok evrakları ve cari hareketler fişe dönüştürülür
-- (kaynak_tur + kaynak_id); her kaynağın en fazla bir fişi olur.

CREATE TABLE erp.muhasebe_hesap (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  kod              text NOT NULL CHECK (kod ~ '^[0-9]{3}(\.[0-9A-Za-z]{1,10}){0,5}$'),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 200),
  bakiye_turu      text NOT NULL DEFAULT 'serbest' CHECK (bakiye_turu IN ('borclu', 'alacakli', 'serbest')),
  aktif            boolean NOT NULL DEFAULT true,
  aciklama         text CHECK (length(aciklama) <= 500),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);

CREATE TABLE erp.muhasebe_baglanti (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('stok', 'cari', 'finans')),
  kod              text NOT NULL CHECK (length(kod) BETWEEN 1 AND 30),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 120),
  hesaplar         jsonb NOT NULL DEFAULT '{}',
  aktif            boolean NOT NULL DEFAULT true,
  UNIQUE (firma_id, tur, kod)
);

CREATE TABLE erp.muhasebe_ayar (
  firma_id         uuid PRIMARY KEY REFERENCES erp.firma(id),
  otomatik         boolean NOT NULL DEFAULT true,
  cari_hesap_ac    boolean NOT NULL DEFAULT true,
  hesaplar         jsonb NOT NULL DEFAULT '{}',
  kdv              jsonb NOT NULL DEFAULT '{}',
  guncelleme       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE erp.cari ADD COLUMN muhasebe_kodu text, ADD COLUMN muh_baglanti_id uuid REFERENCES erp.muhasebe_baglanti(id);
ALTER TABLE erp.urun ADD COLUMN muhasebe_kodu text, ADD COLUMN muh_baglanti_id uuid REFERENCES erp.muhasebe_baglanti(id);
ALTER TABLE erp.finans_hesap ADD COLUMN muhasebe_kodu text;

CREATE TABLE erp.muhasebe_fis (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('acilis', 'mahsup', 'tahsil', 'tediye', 'kapanis')),
  sira             integer NOT NULL,
  no               text NOT NULL,
  tarih            date NOT NULL,
  aciklama         text CHECK (length(aciklama) <= 500),
  kaynak_tur       text CHECK (kaynak_tur IN ('fatura', 'finans', 'stok', 'cari')),
  kaynak_id        uuid,
  kaynak_no        text,
  borc             numeric(18,2) NOT NULL DEFAULT 0,
  alacak           numeric(18,2) NOT NULL DEFAULT 0,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, no),
  UNIQUE (firma_id, kaynak_tur, kaynak_id),
  CHECK ((kaynak_tur IS NULL) = (kaynak_id IS NULL)),
  CHECK (borc = alacak)
);
CREATE INDEX ON erp.muhasebe_fis (firma_id, tarih DESC);

CREATE TABLE erp.muhasebe_fis_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fis_id           uuid NOT NULL REFERENCES erp.muhasebe_fis(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sira             smallint NOT NULL,
  hesap_kodu       text NOT NULL,
  aciklama         text CHECK (length(aciklama) <= 500),
  borc             numeric(18,2) NOT NULL DEFAULT 0 CHECK (borc >= 0),
  alacak           numeric(18,2) NOT NULL DEFAULT 0 CHECK (alacak >= 0),
  CHECK ((borc > 0) <> (alacak > 0)),
  FOREIGN KEY (firma_id, hesap_kodu) REFERENCES erp.muhasebe_hesap(firma_id, kod) ON UPDATE CASCADE,
  UNIQUE (fis_id, sira)
);
CREATE INDEX ON erp.muhasebe_fis_satir (firma_id, hesap_kodu);

-- Muavin bakiyeler; üst hesap toplamları uygulamada (mizan) hesaplanır.
CREATE VIEW erp.muhasebe_bakiye WITH (security_invoker = true) AS
  SELECT firma_id, hesap_kodu, sum(borc) AS borc, sum(alacak) AS alacak
  FROM erp.muhasebe_fis_satir GROUP BY firma_id, hesap_kodu;

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.muhasebe_hesap, erp.muhasebe_baglanti, erp.muhasebe_ayar,
  erp.muhasebe_fis, erp.muhasebe_fis_satir TO erp_app;
GRANT SELECT ON erp.muhasebe_bakiye TO erp_app;

ALTER TABLE erp.muhasebe_hesap ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.muhasebe_baglanti ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.muhasebe_ayar ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.muhasebe_fis ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.muhasebe_fis_satir ENABLE ROW LEVEL SECURITY;
CREATE POLICY muhasebe_hesap_tum ON erp.muhasebe_hesap FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY muhasebe_baglanti_tum ON erp.muhasebe_baglanti FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY muhasebe_ayar_tum ON erp.muhasebe_ayar FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY muhasebe_fis_tum ON erp.muhasebe_fis FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY muhasebe_fis_satir_tum ON erp.muhasebe_fis_satir FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Franchise sahibi kendi firmasının muhasebesini görür ve düzeltir.
UPDATE erp.rol SET izinler = izinler || ARRAY['muhasebe.oku', 'muhasebe.yaz']
WHERE kod = 'franchise_sahibi' AND NOT izinler @> ARRAY['muhasebe.oku'];
