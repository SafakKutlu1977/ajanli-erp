-- Depodan sevkiyat yönetimi ve e-İrsaliye.
-- Akış: planlandi → toplandi → yolda → teslim_edildi; yola çıkmadan iptal edilebilir.
-- Yola çıkışta stoktan 'sevk' hareketi düşülür ve siparişin teslim miktarı artar.
-- İrsaliye numarası ve e-İrsaliye XML'i (UBL-TR DespatchAdvice) yola çıkışta üretilir.

ALTER TABLE erp.firma ADD COLUMN irsaliye_on_eki text CHECK (irsaliye_on_eki ~ '^[A-Z0-9]{3}$');
ALTER TABLE erp.stok_hareket ADD COLUMN sevkiyat_id uuid;
-- e-İrsaliye posta kutusu etiketi; boşsa irsaliye kâğıt basılır.
ALTER TABLE erp.cari ADD COLUMN eirsaliye_etiket text;

CREATE TABLE erp.arac (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  plaka            text NOT NULL CHECK (plaka ~ '^[0-9]{2}[A-Z]{1,3}[0-9]{2,4}$'),
  ad               text,
  sofor_ad         text,
  sofor_tckn       text CHECK (sofor_tckn ~ '^[1-9][0-9]{10}$'),
  kapasite_kg      numeric(12,2),
  aktif            boolean NOT NULL DEFAULT true,
  UNIQUE (firma_id, plaka)
);

CREATE TABLE erp.sevkiyat (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sira             integer NOT NULL,
  no               text NOT NULL,
  irsaliye_sira    integer,
  irsaliye_no      text,
  ettn             uuid NOT NULL DEFAULT gen_random_uuid(),
  siparis_id       uuid NOT NULL REFERENCES erp.siparis(id),
  cari_id          uuid NOT NULL REFERENCES erp.cari(id),
  depo_id          uuid NOT NULL REFERENCES erp.depo(id),
  plan_tarihi      date NOT NULL DEFAULT current_date,
  durum            text NOT NULL DEFAULT 'planlandi'
                   CHECK (durum IN ('planlandi', 'toplandi', 'yolda', 'teslim_edildi', 'iptal')),
  arac_id          uuid REFERENCES erp.arac(id),
  plaka            text,
  sofor_ad         text,
  sofor_tckn       text,
  teslim_adresi    text,
  il               text,
  ilce             text,
  aciklama         text,
  sevk_zamani      timestamptz,
  teslim_zamani    timestamptz,
  teslim_alan      text,
  -- e-İrsaliye süreci; kâğıt irsaliyede boş kalır.
  e_durum          text CHECK (e_durum IN ('hazir', 'gonderiliyor', 'gonderildi', 'kabul', 'red', 'hata')),
  entegrator       text,
  entegrator_mesaj text,
  gonderim_zamani  timestamptz,
  xml              text,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, sira),
  UNIQUE (firma_id, irsaliye_no),
  UNIQUE (ettn)
);
CREATE INDEX ON erp.sevkiyat (firma_id, durum, plan_tarihi);
CREATE INDEX ON erp.sevkiyat (siparis_id);

CREATE TABLE erp.sevkiyat_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sevkiyat_id      uuid NOT NULL REFERENCES erp.sevkiyat(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sira             smallint NOT NULL,
  siparis_satir_id uuid NOT NULL REFERENCES erp.siparis_satir(id),
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  miktar           numeric(18,3) NOT NULL CHECK (miktar > 0),
  -- Toplama sırasında okutulan miktar; yola çıkışta sevk edilen miktar budur.
  toplanan         numeric(18,3) CHECK (toplanan >= 0 AND toplanan <= miktar)
);
CREATE INDEX ON erp.sevkiyat_satir (sevkiyat_id);
CREATE INDEX ON erp.sevkiyat_satir (siparis_satir_id);

GRANT SELECT, INSERT, UPDATE ON erp.arac, erp.sevkiyat, erp.sevkiyat_satir TO erp_app;
ALTER TABLE erp.arac ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.sevkiyat ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.sevkiyat_satir ENABLE ROW LEVEL SECURITY;
CREATE POLICY arac_oku ON erp.arac FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY arac_ekle ON erp.arac FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY arac_guncelle ON erp.arac FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sevkiyat_oku ON erp.sevkiyat FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sevkiyat_ekle ON erp.sevkiyat FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sevkiyat_guncelle ON erp.sevkiyat FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sevkiyat_satir_oku ON erp.sevkiyat_satir FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sevkiyat_satir_ekle ON erp.sevkiyat_satir FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sevkiyat_satir_guncelle ON erp.sevkiyat_satir FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Rapor veri seti: sevkiyat satırları.
CREATE VIEW erp.rv_sevkiyatlar WITH (security_invoker = true) AS
SELECT sv.firma_id,
       f.unvan AS firma,
       sv.no AS sevkiyat_no,
       coalesce(sv.irsaliye_no, '-') AS irsaliye_no,
       s.no AS siparis_no,
       c.unvan AS cari,
       d.ad AS depo,
       u.ad AS urun,
       u.kod AS urun_kodu,
       CASE sv.durum WHEN 'planlandi' THEN 'Planlandı' WHEN 'toplandi' THEN 'Toplandı' WHEN 'yolda' THEN 'Yolda'
                     WHEN 'teslim_edildi' THEN 'Teslim edildi' ELSE 'İptal' END AS durum,
       coalesce(sv.plaka, '-') AS plaka,
       coalesce(sv.sofor_ad, '-') AS sofor,
       coalesce(sv.il, '-') AS il,
       sv.plan_tarihi::text AS gun,
       to_char(sv.plan_tarihi, 'YYYY-MM') AS ay,
       ss.miktar,
       coalesce(ss.toplanan, 0) AS toplanan,
       CASE WHEN sv.durum IN ('yolda', 'teslim_edildi') THEN coalesce(ss.toplanan, ss.miktar) ELSE 0 END AS sevk_edilen,
       CASE WHEN sv.teslim_zamani IS NOT NULL
            THEN round(extract(epoch FROM sv.teslim_zamani - sv.sevk_zamani) / 3600.0, 2) END AS yolda_saat
FROM erp.sevkiyat_satir ss
JOIN erp.sevkiyat sv ON sv.id = ss.sevkiyat_id
JOIN erp.siparis s ON s.id = sv.siparis_id
JOIN erp.firma f ON f.id = sv.firma_id
JOIN erp.cari c ON c.id = sv.cari_id
JOIN erp.depo d ON d.id = sv.depo_id
JOIN erp.urun u ON u.id = ss.urun_id;
GRANT SELECT ON erp.rv_sevkiyatlar TO erp_app;
