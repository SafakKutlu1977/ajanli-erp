-- Satış teklifleri.
-- Akış: taslak → gonderildi (müşteriye e-postayla) → onaylandi (satış siparişi oluşur) | reddedildi | iptal.
-- Onaylanan teklif, aynı satırlar ve fiyatlarla onaylı bir satış siparişine dönüşür.

CREATE TABLE erp.teklif (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id           uuid NOT NULL REFERENCES erp.firma(id),
  sira               integer NOT NULL,
  no                 text NOT NULL,
  cari_id            uuid NOT NULL REFERENCES erp.cari(id),
  depo_id            uuid NOT NULL REFERENCES erp.depo(id),
  tarih              date NOT NULL DEFAULT current_date,
  gecerlilik_tarihi  date,
  teslim_tarihi      date,
  durum              text NOT NULL DEFAULT 'taslak'
                     CHECK (durum IN ('taslak', 'gonderildi', 'onaylandi', 'reddedildi', 'iptal')),
  aciklama           text,
  red_nedeni         text,
  ara_toplam         numeric(18,2) NOT NULL DEFAULT 0,
  kdv_toplam         numeric(18,2) NOT NULL DEFAULT 0,
  genel_toplam       numeric(18,2) NOT NULL DEFAULT 0,
  siparis_id         uuid REFERENCES erp.siparis(id),
  olusturan          uuid REFERENCES erp.kullanici(id),
  olusturma_zamani   timestamptz NOT NULL DEFAULT now(),
  sonuc_zamani       timestamptz,
  UNIQUE (firma_id, sira),
  CHECK (gecerlilik_tarihi IS NULL OR gecerlilik_tarihi >= tarih)
);
CREATE INDEX ON erp.teklif (firma_id, tarih DESC);

CREATE TABLE erp.teklif_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teklif_id        uuid NOT NULL REFERENCES erp.teklif(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sira             smallint NOT NULL,
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  miktar           numeric(18,3) NOT NULL CHECK (miktar > 0),
  birim_fiyat      numeric(18,4) NOT NULL CHECK (birim_fiyat >= 0),
  iskonto_orani    numeric(5,2) NOT NULL DEFAULT 0 CHECK (iskonto_orani BETWEEN 0 AND 100),
  kdv_orani        smallint NOT NULL CHECK (kdv_orani IN (0, 1, 10, 20)),
  tutar            numeric(18,2) NOT NULL
);
CREATE INDEX ON erp.teklif_satir (teklif_id);

-- Gönderilen teklif e-postalarının kaydı.
CREATE TABLE erp.teklif_eposta (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teklif_id        uuid NOT NULL REFERENCES erp.teklif(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  alici            text NOT NULL,
  bilgi            text,
  konu             text NOT NULL,
  gonderen         uuid REFERENCES erp.kullanici(id),
  zaman            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.teklif_eposta (teklif_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.teklif_satir TO erp_app;
GRANT SELECT, INSERT, UPDATE ON erp.teklif, erp.teklif_eposta TO erp_app;
ALTER TABLE erp.teklif ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.teklif_satir ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.teklif_eposta ENABLE ROW LEVEL SECURITY;
CREATE POLICY teklif_oku ON erp.teklif FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_ekle ON erp.teklif FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_guncelle ON erp.teklif FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_satir_oku ON erp.teklif_satir FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_satir_ekle ON erp.teklif_satir FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_satir_guncelle ON erp.teklif_satir FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_satir_sil ON erp.teklif_satir FOR DELETE USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_eposta_oku ON erp.teklif_eposta FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY teklif_eposta_ekle ON erp.teklif_eposta FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
