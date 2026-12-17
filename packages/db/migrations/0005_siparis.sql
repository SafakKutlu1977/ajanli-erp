-- Satış ve satınalma siparişleri.
-- Akış: taslak → onaylandi → (kismi) → tamamlandi; teslim edilmemiş sipariş iptal edilebilir.
-- Teslimat stok hareketi üretir: satışta 'sevk' (çıkış), satınalmada 'kabul' (giriş).

ALTER TABLE erp.stok_hareket DROP CONSTRAINT stok_hareket_tur_check;
ALTER TABLE erp.stok_hareket ADD CONSTRAINT stok_hareket_tur_check
  CHECK (tur IN ('acilis', 'giris', 'cikis', 'transfer', 'sayim_fazlasi', 'sayim_eksigi', 'fire', 'sevk', 'kabul'));
ALTER TABLE erp.stok_hareket ADD COLUMN siparis_id uuid;

CREATE TABLE erp.siparis (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('satis', 'satinalma')),
  sira             integer NOT NULL,
  no               text NOT NULL,
  cari_id          uuid NOT NULL REFERENCES erp.cari(id),
  depo_id          uuid NOT NULL REFERENCES erp.depo(id),
  tarih            date NOT NULL DEFAULT current_date,
  teslim_tarihi    date,
  durum            text NOT NULL DEFAULT 'taslak'
                   CHECK (durum IN ('taslak', 'onaylandi', 'kismi', 'tamamlandi', 'iptal')),
  aciklama         text,
  ara_toplam       numeric(18,2) NOT NULL DEFAULT 0,
  kdv_toplam       numeric(18,2) NOT NULL DEFAULT 0,
  genel_toplam     numeric(18,2) NOT NULL DEFAULT 0,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, tur, sira)
);
CREATE INDEX ON erp.siparis (firma_id, tur, tarih DESC);

CREATE TABLE erp.siparis_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  siparis_id       uuid NOT NULL REFERENCES erp.siparis(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sira             smallint NOT NULL,
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  miktar           numeric(18,3) NOT NULL CHECK (miktar > 0),
  birim_fiyat      numeric(18,4) NOT NULL CHECK (birim_fiyat >= 0),
  iskonto_orani    numeric(5,2) NOT NULL DEFAULT 0 CHECK (iskonto_orani BETWEEN 0 AND 100),
  kdv_orani        smallint NOT NULL CHECK (kdv_orani IN (0, 1, 10, 20)),
  tutar            numeric(18,2) NOT NULL,
  teslim_miktar    numeric(18,3) NOT NULL DEFAULT 0 CHECK (teslim_miktar >= 0 AND teslim_miktar <= miktar)
);
CREATE INDEX ON erp.siparis_satir (siparis_id);

GRANT SELECT, INSERT, UPDATE ON erp.siparis, erp.siparis_satir TO erp_app;
ALTER TABLE erp.siparis ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.siparis_satir ENABLE ROW LEVEL SECURITY;
CREATE POLICY siparis_oku ON erp.siparis FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY siparis_ekle ON erp.siparis FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY siparis_guncelle ON erp.siparis FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY siparis_satir_oku ON erp.siparis_satir FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY siparis_satir_ekle ON erp.siparis_satir FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY siparis_satir_guncelle ON erp.siparis_satir FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Rapor veri seti: sipariş satırları.
CREATE VIEW erp.rv_siparisler WITH (security_invoker = true) AS
SELECT s.firma_id,
       f.unvan AS firma,
       CASE s.tur WHEN 'satis' THEN 'Satış' ELSE 'Satınalma' END AS siparis_turu,
       s.no AS siparis_no,
       c.unvan AS cari,
       u.ad AS urun,
       u.kod AS urun_kodu,
       CASE s.durum WHEN 'taslak' THEN 'Taslak' WHEN 'onaylandi' THEN 'Onaylandı' WHEN 'kismi' THEN 'Kısmi teslim'
                    WHEN 'tamamlandi' THEN 'Tamamlandı' ELSE 'İptal' END AS durum,
       s.tarih::text AS gun,
       to_char(s.tarih, 'YYYY-MM') AS ay,
       ss.miktar, ss.teslim_miktar, ss.miktar - ss.teslim_miktar AS kalan_miktar,
       ss.tutar, round(ss.tutar * (1 + ss.kdv_orani / 100.0), 2) AS kdvli_tutar
FROM erp.siparis_satir ss
JOIN erp.siparis s ON s.id = ss.siparis_id
JOIN erp.firma f ON f.id = s.firma_id
JOIN erp.cari c ON c.id = s.cari_id
JOIN erp.urun u ON u.id = ss.urun_id;

CREATE OR REPLACE VIEW erp.rv_stok_hareketleri WITH (security_invoker = true) AS
SELECT h.firma_id,
       f.unvan AS firma,
       d.ad AS depo,
       u.ad AS urun,
       u.kod AS urun_kodu,
       CASE h.tur WHEN 'acilis' THEN 'Açılış' WHEN 'giris' THEN 'Giriş' WHEN 'cikis' THEN 'Çıkış'
                  WHEN 'sayim_fazlasi' THEN 'Sayım fazlası' WHEN 'sayim_eksigi' THEN 'Sayım eksiği'
                  WHEN 'fire' THEN 'Fire' WHEN 'transfer' THEN 'Transfer'
                  WHEN 'sevk' THEN 'Satış sevki' WHEN 'kabul' THEN 'Mal kabul' END AS tur,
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

GRANT SELECT ON erp.rv_siparisler TO erp_app;

UPDATE erp.rol SET izinler = izinler || ARRAY['siparis.oku', 'siparis.yaz']
WHERE kod = 'franchise_sahibi' AND NOT izinler @> ARRAY['siparis.oku'];
