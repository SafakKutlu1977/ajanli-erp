-- Üretim modülü: üretim reçeteleri (ürün ağacı), üretim fişleri (üretim emri), üretim kayıtları
-- (her biri etiketli bir koli / kasa / parça) ve taşıyıcılar (SSCC numaralı palet).
--
-- Üretim fişi tamamlanınca reçetedeki malzemeler tüketim deposundan düşer (lot takipli malzemede
-- son kullanma tarihi en yakın lottan, FEFO), mamul üretim maliyetiyle ve lot / SKT ile üretim
-- deposuna girer; muhasebe fişi (710 / 150, 152 / 711 + 731) aynı transaction'da oluşur.

-- ---------------------------------------------------------------- Ayarlar
CREATE TABLE erp.uretim_ayar (
  firma_id               uuid PRIMARY KEY REFERENCES erp.firma(id),
  gs1_firma_oneki        text CHECK (gs1_firma_oneki ~ '^[0-9]{6,12}$'),
  sscc_uzanti            smallint NOT NULL DEFAULT 0 CHECK (sscc_uzanti BETWEEN 0 AND 9),
  sscc_sira              bigint NOT NULL DEFAULT 0 CHECK (sscc_sira >= 0),
  karekod_tipi           text NOT NULL DEFAULT 'gs1datamatrix' CHECK (karekod_tipi IN ('gs1datamatrix', 'gs1qrcode', 'dijitalLink')),
  dijital_link_alan_adi  text NOT NULL DEFAULT 'https://id.gs1.org' CHECK (length(dijital_link_alan_adi) <= 200),
  etiket_boyutu          text NOT NULL DEFAULT '100x70' CHECK (etiket_boyutu IN ('100x150', '100x100', '100x70', '80x50', '60x40')),
  firma_bilgisi          boolean NOT NULL DEFAULT true,
  tolerans_engelle       boolean NOT NULL DEFAULT false,
  guncelleyen            uuid REFERENCES erp.kullanici(id),
  guncelleme_zamani      timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- Reçeteler
CREATE TABLE erp.uretim_recete (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id               uuid NOT NULL REFERENCES erp.firma(id),
  kod                    text NOT NULL CHECK (length(kod) BETWEEN 1 AND 30),
  ad                     text NOT NULL CHECK (length(ad) BETWEEN 2 AND 150),
  urun_id                uuid NOT NULL REFERENCES erp.urun(id),
  -- Satırlardaki miktarlar bu kadar mamul içindir (ör. 25 kg).
  miktar                 numeric(18,4) NOT NULL CHECK (miktar > 0),
  depo_id                uuid REFERENCES erp.depo(id),
  tuketim_depo_id        uuid REFERENCES erp.depo(id),
  uretim_grubu           text CHECK (length(uretim_grubu) <= 60),
  birim_isletme_gideri   numeric(18,4) NOT NULL DEFAULT 0 CHECK (birim_isletme_gideri >= 0),
  raf_omru_gun           int CHECK (raf_omru_gun BETWEEN 1 AND 3650),
  -- Kg bazlı giriş: her üretim kaydında tartılan ağırlık girilir. Taşıyıcı zorunlu: kayıt bir palete bağlanmalı.
  kg_bazli               boolean NOT NULL DEFAULT false,
  tasiyici_zorunlu       boolean NOT NULL DEFAULT false,
  -- Üretim kaydında karekodlu etiket; satılamaz ise GS1 yerine "satılamaz" iç karekodu.
  qr_olustur             boolean NOT NULL DEFAULT true,
  satilamaz              boolean NOT NULL DEFAULT false,
  sablon                 boolean NOT NULL DEFAULT false,
  aktif                  boolean NOT NULL DEFAULT true,
  aciklama               text CHECK (length(aciklama) <= 500),
  olusturan              uuid REFERENCES erp.kullanici(id),
  olusturma_zamani       timestamptz NOT NULL DEFAULT now(),
  guncelleme_zamani      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);
CREATE INDEX ON erp.uretim_recete (firma_id, urun_id);

CREATE TABLE erp.uretim_recete_satir (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recete_id   uuid NOT NULL REFERENCES erp.uretim_recete(id) ON DELETE CASCADE,
  firma_id    uuid NOT NULL REFERENCES erp.firma(id),
  sira        int NOT NULL,
  urun_id     uuid NOT NULL REFERENCES erp.urun(id),
  miktar      numeric(18,6) NOT NULL CHECK (miktar > 0),
  tolerans    numeric(6,2) NOT NULL DEFAULT 0 CHECK (tolerans BETWEEN 0 AND 100),
  sabit       boolean NOT NULL DEFAULT false,
  aciklama    text CHECK (length(aciklama) <= 250),
  UNIQUE (recete_id, urun_id)
);

-- ---------------------------------------------------------------- Üretim fişleri
CREATE TABLE erp.uretim_fis (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id               uuid NOT NULL REFERENCES erp.firma(id),
  sira                   int NOT NULL,
  no                     text NOT NULL,
  tarih                  date NOT NULL,
  recete_id              uuid NOT NULL REFERENCES erp.uretim_recete(id),
  urun_id                uuid NOT NULL REFERENCES erp.urun(id),
  depo_id                uuid NOT NULL REFERENCES erp.depo(id),
  tuketim_depo_id        uuid NOT NULL REFERENCES erp.depo(id),
  durum                  text NOT NULL DEFAULT 'planlandi' CHECK (durum IN ('planlandi', 'uretimde', 'tamamlandi', 'iptal')),
  planlanan_miktar       numeric(18,4) NOT NULL CHECK (planlanan_miktar > 0),
  uretilen_miktar        numeric(18,4) NOT NULL DEFAULT 0 CHECK (uretilen_miktar >= 0),
  planlanan_baslangic    timestamptz,
  planlanan_bitis        timestamptz,
  uretim_tarihi          date NOT NULL,
  skt                    date,
  lot_no                 text NOT NULL CHECK (length(lot_no) BETWEEN 1 AND 20),
  birim_isletme_gideri   numeric(18,4) NOT NULL DEFAULT 0 CHECK (birim_isletme_gideri >= 0),
  ek_gider               numeric(18,2) NOT NULL DEFAULT 0 CHECK (ek_gider >= 0),
  malzeme_maliyeti       numeric(18,2),
  gider_toplami          numeric(18,2),
  toplam_maliyet         numeric(18,2),
  birim_maliyet          numeric(18,4),
  personel               text CHECK (length(personel) <= 120),
  aciklama               text CHECK (length(aciklama) <= 500),
  baslama_zamani         timestamptz,
  tamamlanma_zamani      timestamptz,
  olusturan              uuid REFERENCES erp.kullanici(id),
  olusturma_zamani       timestamptz NOT NULL DEFAULT now(),
  guncelleme_zamani      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, no),
  CHECK (skt IS NULL OR skt >= uretim_tarihi)
);
CREATE INDEX ON erp.uretim_fis (firma_id, tarih DESC);
CREATE INDEX ON erp.uretim_fis (firma_id, lot_no);

CREATE TABLE erp.uretim_fis_satir (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fis_id        uuid NOT NULL REFERENCES erp.uretim_fis(id) ON DELETE CASCADE,
  firma_id      uuid NOT NULL REFERENCES erp.firma(id),
  sira          int NOT NULL,
  urun_id       uuid NOT NULL REFERENCES erp.urun(id),
  -- Planlanan miktar için reçeteden hesaplanan ihtiyaç; miktar gerçekleşen tüketimdir.
  planlanan     numeric(18,6) NOT NULL CHECK (planlanan >= 0),
  miktar        numeric(18,6) NOT NULL CHECK (miktar >= 0),
  tolerans      numeric(6,2) NOT NULL DEFAULT 0,
  sabit         boolean NOT NULL DEFAULT false,
  birim_maliyet numeric(18,4),
  UNIQUE (fis_id, urun_id)
);

-- Taşıyıcı (palet / koli): SSCC ile tekil lojistik birim.
CREATE TABLE erp.uretim_tasiyici (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  fis_id           uuid NOT NULL REFERENCES erp.uretim_fis(id) ON DELETE CASCADE,
  sira             int NOT NULL,
  sscc             text NOT NULL CHECK (sscc ~ '^[0-9]{18}$'),
  kapali           boolean NOT NULL DEFAULT false,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, sscc),
  UNIQUE (fis_id, sira)
);

-- Üretim kaydı: tartılan / sayılan her birim; her biri seri numaralı karekodlu etiketle basılır.
CREATE TABLE erp.uretim_kayit (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  fis_id           uuid NOT NULL REFERENCES erp.uretim_fis(id) ON DELETE CASCADE,
  sira             int NOT NULL,
  seri_no          text NOT NULL CHECK (length(seri_no) BETWEEN 1 AND 20),
  miktar           numeric(18,4) NOT NULL CHECK (miktar > 0),
  dara             numeric(18,4) NOT NULL DEFAULT 0 CHECK (dara >= 0),
  tasiyici_id      uuid REFERENCES erp.uretim_tasiyici(id),
  personel         text CHECK (length(personel) <= 120),
  karekod          text NOT NULL,
  basim_sayisi     int NOT NULL DEFAULT 0,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fis_id, sira),
  UNIQUE (fis_id, seri_no)
);
CREATE INDEX ON erp.uretim_kayit (firma_id, seri_no);

-- ---------------------------------------------------------------- Stok ve muhasebe bağı
ALTER TABLE erp.stok_hareket DROP CONSTRAINT stok_hareket_tur_check;
ALTER TABLE erp.stok_hareket ADD CONSTRAINT stok_hareket_tur_check
  CHECK (tur IN ('acilis', 'giris', 'cikis', 'transfer', 'sayim_fazlasi', 'sayim_eksigi', 'fire', 'sevk', 'kabul', 'iade', 'uretim_giris', 'uretim_cikis'));
ALTER TABLE erp.stok_hareket ADD COLUMN uretim_fis_id uuid REFERENCES erp.uretim_fis(id);
CREATE INDEX ON erp.stok_hareket (uretim_fis_id) WHERE uretim_fis_id IS NOT NULL;
-- Tamamlanan üretim geri alınırken hareketleri silinebilir.
DROP POLICY stok_hareket_sil ON erp.stok_hareket;
CREATE POLICY stok_hareket_sil ON erp.stok_hareket FOR DELETE
  USING (firma_id = ANY (erp.baglam_firma_idler()) AND (evrak_id IS NOT NULL OR uretim_fis_id IS NOT NULL));

ALTER TABLE erp.muhasebe_fis DROP CONSTRAINT muhasebe_fis_kaynak_tur_check;
ALTER TABLE erp.muhasebe_fis ADD CONSTRAINT muhasebe_fis_kaynak_tur_check
  CHECK (kaynak_tur IN ('fatura', 'finans', 'stok', 'cari', 'ik', 'uretim'));

-- Hesap planı olan firmalara 7/A üretim hesapları (aynı ana hesabı hiç kullanmıyorsa) eklenir.
INSERT INTO erp.muhasebe_hesap (firma_id, kod, ad, bakiye_turu)
SELECT f.firma_id, h.kod, h.ad, 'borclu'
FROM (SELECT DISTINCT firma_id FROM erp.muhasebe_hesap) f
CROSS JOIN (VALUES
  ('710', 'DİREKT İLK MADDE VE MALZEME GİDERLERİ'), ('710.01', 'DİREKT İLK MADDE VE MALZEME GİDERLERİ'),
  ('711', 'DİREKT İLK MADDE VE MALZEME YANSITMA HESABI'), ('711.01', 'DİREKT İLK MADDE VE MALZEME YANSITMA'),
  ('730', 'GENEL ÜRETİM GİDERLERİ'), ('730.01', 'GENEL ÜRETİM GİDERLERİ'),
  ('731', 'GENEL ÜRETİM GİDERLERİ YANSITMA HESABI'), ('731.01', 'GENEL ÜRETİM GİDERLERİ YANSITMA')
) AS h(kod, ad)
WHERE NOT EXISTS (SELECT 1 FROM erp.muhasebe_hesap x WHERE x.firma_id = f.firma_id AND left(x.kod, 3) = left(h.kod, 3))
ON CONFLICT (firma_id, kod) DO NOTHING;

-- ---------------------------------------------------------------- Yetki
GRANT SELECT, INSERT, UPDATE ON erp.uretim_ayar, erp.uretim_fis TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON erp.uretim_recete, erp.uretim_recete_satir, erp.uretim_fis_satir, erp.uretim_tasiyici, erp.uretim_kayit TO erp_app;

ALTER TABLE erp.uretim_ayar ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.uretim_recete ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.uretim_recete_satir ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.uretim_fis ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.uretim_fis_satir ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.uretim_tasiyici ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.uretim_kayit ENABLE ROW LEVEL SECURITY;
CREATE POLICY uretim_ayar_tum ON erp.uretim_ayar FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY uretim_recete_tum ON erp.uretim_recete FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY uretim_recete_satir_tum ON erp.uretim_recete_satir FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY uretim_fis_tum ON erp.uretim_fis FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY uretim_fis_satir_tum ON erp.uretim_fis_satir FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY uretim_tasiyici_tum ON erp.uretim_tasiyici FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY uretim_kayit_tum ON erp.uretim_kayit FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
