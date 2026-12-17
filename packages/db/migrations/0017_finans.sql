-- Finans modülü: kasa/banka/POS hesapları, çek-senet portföyü, finans evrakları (çift taraflı satırlar).
-- Cari sınıfı (normal / perakende / aday), cari hareketlerine vade ve finans evrakı bağı.

ALTER TABLE erp.cari ADD COLUMN sinif text NOT NULL DEFAULT 'normal' CHECK (sinif IN ('normal', 'perakende', 'aday'));

ALTER TABLE erp.cari_hareket DROP CONSTRAINT cari_hareket_belge_turu_check;
ALTER TABLE erp.cari_hareket ADD CONSTRAINT cari_hareket_belge_turu_check
  CHECK (belge_turu IN ('acilis', 'fatura', 'tahsilat', 'odeme', 'iade', 'duzeltme', 'cek', 'mahsup'));
ALTER TABLE erp.cari_hareket ADD COLUMN vade date;

CREATE TABLE erp.finans_hesap (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('kasa', 'banka', 'pos')),
  kod              text NOT NULL CHECK (length(kod) BETWEEN 1 AND 30),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 120),
  para_birimi      text NOT NULL DEFAULT 'TRY' CHECK (para_birimi ~ '^[A-Z]{3}$'),
  banka_adi        text CHECK (length(banka_adi) <= 100),
  sube             text CHECK (length(sube) <= 100),
  hesap_no         text CHECK (length(hesap_no) <= 40),
  iban             text CHECK (iban ~ '^TR[0-9]{24}$'),
  banka_hesap_id   uuid REFERENCES erp.finans_hesap(id),
  komisyon_orani   numeric(5,2) CHECK (komisyon_orani BETWEEN 0 AND 100),
  aciklama         text CHECK (length(aciklama) <= 500),
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);

CREATE TABLE erp.finans_evrak (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('kasa_tahsilat', 'kasa_odeme', 'banka_gelen', 'banka_giden', 'pos_tahsilat', 'virman',
                                                'cek_giris', 'cek_cikis', 'cek_tahsil', 'cek_odeme', 'mahsup')),
  sira             integer NOT NULL,
  no               text NOT NULL,
  tarih            date NOT NULL,
  belge_no         text CHECK (length(belge_no) <= 50),
  aciklama         text CHECK (length(aciklama) <= 500),
  iptal_edilen_id  uuid REFERENCES erp.finans_evrak(id),
  iptal_eden_id    uuid REFERENCES erp.finans_evrak(id),
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, tur, sira),
  UNIQUE (firma_id, no)
);

CREATE TABLE erp.cek_senet (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('cek', 'senet')),
  yon              text NOT NULL CHECK (yon IN ('alinan', 'verilen')),
  no               text NOT NULL CHECK (length(no) BETWEEN 1 AND 40),
  banka            text CHECK (length(banka) <= 100),
  sube             text CHECK (length(sube) <= 100),
  hesap_no         text CHECK (length(hesap_no) <= 40),
  kesideci         text CHECK (length(kesideci) <= 200),
  tutar            numeric(18,2) NOT NULL CHECK (tutar > 0),
  vade             date NOT NULL,
  durum            text NOT NULL DEFAULT 'portfoy' CHECK (durum IN ('portfoy', 'tahsil', 'ciro', 'odendi')),
  cari_id          uuid REFERENCES erp.cari(id),
  son_cari_id      uuid REFERENCES erp.cari(id),
  giris_evrak_id   uuid NOT NULL REFERENCES erp.finans_evrak(id),
  son_evrak_id     uuid NOT NULL REFERENCES erp.finans_evrak(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.cek_senet (firma_id, durum, vade);

CREATE TABLE erp.finans_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  evrak_id         uuid NOT NULL REFERENCES erp.finans_evrak(id),
  sira             smallint NOT NULL,
  hesap_id         uuid REFERENCES erp.finans_hesap(id),
  cari_id          uuid REFERENCES erp.cari(id),
  cek_id           uuid REFERENCES erp.cek_senet(id),
  borc             numeric(18,2) NOT NULL DEFAULT 0 CHECK (borc >= 0),
  alacak           numeric(18,2) NOT NULL DEFAULT 0 CHECK (alacak >= 0),
  vade             date,
  aciklama         text CHECK (length(aciklama) <= 500),
  CHECK ((borc > 0) <> (alacak > 0)),
  CHECK (num_nonnulls(hesap_id, cari_id, cek_id) = 1),
  UNIQUE (evrak_id, sira)
);
CREATE INDEX ON erp.finans_satir (hesap_id) WHERE hesap_id IS NOT NULL;

ALTER TABLE erp.cari_hareket ADD COLUMN finans_evrak_id uuid REFERENCES erp.finans_evrak(id);

CREATE VIEW erp.finans_hesap_bakiye WITH (security_invoker = true) AS
  SELECT firma_id, hesap_id, sum(borc) AS giris, sum(alacak) AS cikis, sum(borc - alacak) AS bakiye
  FROM erp.finans_satir WHERE hesap_id IS NOT NULL
  GROUP BY firma_id, hesap_id;

CREATE OR REPLACE VIEW erp.rv_cari_hareketleri WITH (security_invoker = true) AS
SELECT h.firma_id,
       f.unvan AS firma,
       c.unvan AS cari,
       c.kod AS cari_kodu,
       CASE c.tur WHEN 'musteri' THEN 'Müşteri' WHEN 'tedarikci' THEN 'Tedarikçi' ELSE 'Müşteri ve tedarikçi' END AS cari_turu,
       CASE h.belge_turu WHEN 'acilis' THEN 'Açılış' WHEN 'fatura' THEN 'Fatura' WHEN 'tahsilat' THEN 'Tahsilat'
                         WHEN 'odeme' THEN 'Ödeme' WHEN 'iade' THEN 'İade' WHEN 'cek' THEN 'Çek/senet'
                         WHEN 'mahsup' THEN 'Mahsup' ELSE 'Düzeltme' END AS belge_turu,
       h.tarih::text AS gun,
       to_char(h.tarih, 'YYYY-MM') AS ay,
       h.borc, h.alacak, h.borc - h.alacak AS bakiye
FROM erp.cari_hareket h
JOIN erp.firma f ON f.id = h.firma_id
JOIN erp.cari c ON c.id = h.cari_id;

-- Evrak ve satırlar değiştirilmez; iptal ters evrakla yapılır (yalnızca iptal bağı güncellenir).
GRANT SELECT, INSERT, UPDATE ON erp.finans_hesap, erp.cek_senet TO erp_app;
GRANT SELECT, INSERT ON erp.finans_satir TO erp_app;
GRANT SELECT, INSERT ON erp.finans_evrak TO erp_app;
GRANT UPDATE (iptal_eden_id) ON erp.finans_evrak TO erp_app;
GRANT SELECT ON erp.finans_hesap_bakiye TO erp_app;

ALTER TABLE erp.finans_hesap ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.finans_evrak ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.finans_satir ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.cek_senet ENABLE ROW LEVEL SECURITY;
CREATE POLICY finans_hesap_oku ON erp.finans_hesap FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY finans_hesap_ekle ON erp.finans_hesap FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY finans_hesap_guncelle ON erp.finans_hesap FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY finans_evrak_oku ON erp.finans_evrak FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY finans_evrak_ekle ON erp.finans_evrak FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY finans_evrak_guncelle ON erp.finans_evrak FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY finans_satir_oku ON erp.finans_satir FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY finans_satir_ekle ON erp.finans_satir FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY cek_senet_oku ON erp.cek_senet FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY cek_senet_ekle ON erp.cek_senet FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY cek_senet_guncelle ON erp.cek_senet FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
