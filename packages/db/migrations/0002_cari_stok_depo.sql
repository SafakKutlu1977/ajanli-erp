-- Faz 1: Cari, Ürün (stok kartı), Depo ve stok hareketleri.

-- ---------------------------------------------------------------- Cari
CREATE TABLE erp.cari (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  kod              text NOT NULL,
  tur              text NOT NULL CHECK (tur IN ('musteri', 'tedarikci', 'her_ikisi')),
  unvan            text NOT NULL,
  vergi_no         text CHECK (vergi_no ~ '^[0-9]{10,11}$'),
  vergi_dairesi    text,
  telefon          text,
  eposta           text,
  adres            text,
  risk_limiti      numeric(18,2),
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);

-- Cari hareketler değiştirilmez; düzeltme ters kayıtla yapılır.
CREATE TABLE erp.cari_hareket (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  cari_id          uuid NOT NULL REFERENCES erp.cari(id),
  tarih            date NOT NULL DEFAULT current_date,
  belge_turu       text NOT NULL CHECK (belge_turu IN ('acilis', 'fatura', 'tahsilat', 'odeme', 'iade', 'duzeltme')),
  belge_no         text,
  aciklama         text,
  borc             numeric(18,2) NOT NULL DEFAULT 0 CHECK (borc >= 0),
  alacak           numeric(18,2) NOT NULL DEFAULT 0 CHECK (alacak >= 0),
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  CHECK ((borc > 0) <> (alacak > 0))
);
CREATE INDEX ON erp.cari_hareket (cari_id, tarih);

-- ---------------------------------------------------------------- Ürün
-- ortak = merkezin tanımlayıp tüm ağla paylaştığı ürün (franchise menüsü vb.).
CREATE TABLE erp.urun (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  ortak            boolean NOT NULL DEFAULT false,
  kod              text NOT NULL,
  ad               text NOT NULL,
  barkod           text,
  birim            text NOT NULL DEFAULT 'ADET',
  kdv_orani        int NOT NULL DEFAULT 20 CHECK (kdv_orani IN (0, 1, 10, 20)),
  kritik_stok      numeric(18,3) NOT NULL DEFAULT 0 CHECK (kritik_stok >= 0),
  lot_takibi       boolean NOT NULL DEFAULT false,
  skt_takibi       boolean NOT NULL DEFAULT false,
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);
CREATE UNIQUE INDEX urun_barkod ON erp.urun (firma_id, barkod) WHERE barkod IS NOT NULL;

-- ---------------------------------------------------------------- Depo
CREATE TABLE erp.depo (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sube_id          uuid REFERENCES erp.sube(id),
  kod              text NOT NULL,
  ad               text NOT NULL,
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);

-- yon: +1 stoğa giriş, -1 stoktan çıkış. Hareketler değiştirilmez.
CREATE TABLE erp.stok_hareket (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  depo_id          uuid NOT NULL REFERENCES erp.depo(id),
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  tarih            timestamptz NOT NULL DEFAULT now(),
  tur              text NOT NULL CHECK (tur IN ('acilis', 'giris', 'cikis', 'transfer', 'sayim_fazlasi', 'sayim_eksigi', 'fire')),
  yon              smallint NOT NULL CHECK (yon IN (-1, 1)),
  miktar           numeric(18,3) NOT NULL CHECK (miktar > 0),
  birim_maliyet    numeric(18,4) CHECK (birim_maliyet >= 0),
  lot_no           text,
  skt              date,
  belge_no         text,
  aciklama         text,
  transfer_id      uuid,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.stok_hareket (depo_id, urun_id);
CREATE INDEX ON erp.stok_hareket (urun_id, tarih);

-- Anlık stok. security_invoker sayesinde sorgulayanın RLS'i uygulanır.
CREATE VIEW erp.stok_bakiye WITH (security_invoker = true) AS
  SELECT firma_id, depo_id, urun_id, sum(yon * miktar) AS miktar
  FROM erp.stok_hareket
  GROUP BY firma_id, depo_id, urun_id;

CREATE VIEW erp.cari_bakiye WITH (security_invoker = true) AS
  SELECT firma_id, cari_id, sum(borc) AS borc, sum(alacak) AS alacak, sum(borc - alacak) AS bakiye
  FROM erp.cari_hareket
  GROUP BY firma_id, cari_id;

-- ---------------------------------------------------------------- Yetkiler + RLS
GRANT SELECT, INSERT, UPDATE ON erp.cari, erp.urun, erp.depo TO erp_app;
GRANT SELECT, INSERT ON erp.cari_hareket, erp.stok_hareket TO erp_app;
GRANT SELECT ON erp.stok_bakiye, erp.cari_bakiye TO erp_app;

ALTER TABLE erp.cari         ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.cari_hareket ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun         ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.depo         ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.stok_hareket ENABLE ROW LEVEL SECURITY;

CREATE POLICY cari_oku ON erp.cari FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY cari_ekle ON erp.cari FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY cari_guncelle ON erp.cari FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

CREATE POLICY cari_hareket_oku ON erp.cari_hareket FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY cari_hareket_ekle ON erp.cari_hareket FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Ortak ürünler ağdaki herkes tarafından görülür, yalnızca merkez ekler/değiştirir.
CREATE POLICY urun_oku ON erp.urun FOR SELECT
  USING (ag_id = erp.baglam_ag_id() AND (firma_id = ANY (erp.baglam_firma_idler()) OR ortak));
CREATE POLICY urun_ekle ON erp.urun FOR INSERT
  WITH CHECK (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler())
              AND (NOT ortak OR erp.baglam_merkez_yetkili()));
CREATE POLICY urun_guncelle ON erp.urun FOR UPDATE
  USING (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler()))
  WITH CHECK (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler())
              AND (NOT ortak OR erp.baglam_merkez_yetkili()));

CREATE POLICY depo_oku ON erp.depo FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY depo_ekle ON erp.depo FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY depo_guncelle ON erp.depo FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

CREATE POLICY stok_hareket_oku ON erp.stok_hareket FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY stok_hareket_ekle ON erp.stok_hareket FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Franchise sahibi rolüne Faz 1 izinleri.
UPDATE erp.rol SET izinler = izinler || ARRAY['cari.oku', 'cari.yaz', 'stok.oku', 'stok.yaz']
WHERE kod = 'franchise_sahibi' AND NOT izinler @> ARRAY['cari.oku'];
