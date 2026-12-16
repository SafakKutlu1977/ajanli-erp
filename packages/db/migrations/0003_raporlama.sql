-- Rapor tasarımcısı: rapor veri setleri (görünümler) ve kayıtlı raporlar.
-- Görünümler security_invoker'dır: sorgulayan kullanıcının RLS kuralları geçerlidir.

CREATE VIEW erp.rv_stok_hareketleri WITH (security_invoker = true) AS
SELECT h.firma_id,
       f.unvan AS firma,
       d.ad AS depo,
       u.ad AS urun,
       u.kod AS urun_kodu,
       CASE h.tur WHEN 'acilis' THEN 'Açılış' WHEN 'giris' THEN 'Giriş' WHEN 'cikis' THEN 'Çıkış'
                  WHEN 'sayim_fazlasi' THEN 'Sayım fazlası' WHEN 'sayim_eksigi' THEN 'Sayım eksiği'
                  WHEN 'fire' THEN 'Fire' WHEN 'transfer' THEN 'Transfer' END AS tur,
       CASE WHEN h.yon = 1 THEN 'Giriş' ELSE 'Çıkış' END AS yon,
       u.birim,
       (h.tarih AT TIME ZONE 'Europe/Istanbul')::date::text AS gun,
       to_char(h.tarih AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM') AS ay,
       h.yon * h.miktar AS net_miktar,
       CASE WHEN h.yon = 1 THEN h.miktar ELSE 0 END AS giris,
       CASE WHEN h.yon = -1 THEN h.miktar ELSE 0 END AS cikis,
       CASE WHEN h.tur = 'fire' THEN h.miktar ELSE 0 END AS fire,
       CASE WHEN h.yon = 1 THEN h.miktar * coalesce(h.birim_maliyet, 0) ELSE 0 END AS giris_tutari
FROM erp.stok_hareket h
JOIN erp.firma f ON f.id = h.firma_id
JOIN erp.depo d ON d.id = h.depo_id
JOIN erp.urun u ON u.id = h.urun_id;

CREATE VIEW erp.rv_anlik_stok WITH (security_invoker = true) AS
SELECT b.firma_id,
       f.unvan AS firma,
       d.ad AS depo,
       u.ad AS urun,
       u.kod AS urun_kodu,
       u.birim,
       CASE WHEN u.kritik_stok > 0 AND b.miktar <= u.kritik_stok THEN 'Kritik' ELSE 'Normal' END AS durum,
       b.miktar
FROM erp.stok_bakiye b
JOIN erp.firma f ON f.id = b.firma_id
JOIN erp.depo d ON d.id = b.depo_id
JOIN erp.urun u ON u.id = b.urun_id
WHERE b.miktar <> 0;

CREATE VIEW erp.rv_cari_hareketleri WITH (security_invoker = true) AS
SELECT h.firma_id,
       f.unvan AS firma,
       c.unvan AS cari,
       c.kod AS cari_kodu,
       CASE c.tur WHEN 'musteri' THEN 'Müşteri' WHEN 'tedarikci' THEN 'Tedarikçi' ELSE 'Müşteri ve tedarikçi' END AS cari_turu,
       CASE h.belge_turu WHEN 'acilis' THEN 'Açılış' WHEN 'fatura' THEN 'Fatura' WHEN 'tahsilat' THEN 'Tahsilat'
                         WHEN 'odeme' THEN 'Ödeme' WHEN 'iade' THEN 'İade' ELSE 'Düzeltme' END AS belge_turu,
       h.tarih::text AS gun,
       to_char(h.tarih, 'YYYY-MM') AS ay,
       h.borc, h.alacak, h.borc - h.alacak AS bakiye
FROM erp.cari_hareket h
JOIN erp.firma f ON f.id = h.firma_id
JOIN erp.cari c ON c.id = h.cari_id;

GRANT SELECT ON erp.rv_stok_hareketleri, erp.rv_anlik_stok, erp.rv_cari_hareketleri TO erp_app;

-- Kayıtlı raporlar. 'ag' paylaşımlı raporları ağdaki herkes görür; veriyi
-- yine her kullanıcı kendi yetkisi kadar görür.
CREATE TABLE erp.rapor (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  olusturan        uuid NOT NULL REFERENCES erp.kullanici(id),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 150),
  tanim            jsonb NOT NULL,
  paylasim         text NOT NULL DEFAULT 'kisisel' CHECK (paylasim IN ('kisisel', 'ag')),
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON erp.rapor TO erp_app;
ALTER TABLE erp.rapor ENABLE ROW LEVEL SECURITY;
CREATE POLICY rapor_oku ON erp.rapor FOR SELECT
  USING (ag_id = erp.baglam_ag_id() AND (olusturan = erp.baglam_kullanici_id() OR paylasim = 'ag'));
CREATE POLICY rapor_ekle ON erp.rapor FOR INSERT
  WITH CHECK (ag_id = erp.baglam_ag_id() AND olusturan = erp.baglam_kullanici_id()
              AND (paylasim = 'kisisel' OR erp.baglam_merkez_yetkili()));
CREATE POLICY rapor_sil ON erp.rapor FOR DELETE
  USING (ag_id = erp.baglam_ag_id() AND olusturan = erp.baglam_kullanici_id());
